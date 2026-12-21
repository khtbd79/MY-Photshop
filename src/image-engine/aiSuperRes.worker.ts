/// <reference lib="webworker" />
/**
 * Dedicated Web Worker for Free Local AI HD Enhance (Swin2SR 2x).
 * Runs completely off the main UI thread so the editor canvas, cursor,
 * progress bar, and Cancel button ALWAYS stay 100% responsive and never hang.
 */

export interface WorkerInMessage {
  type: 'run';
  jobId: number;
  width: number;
  height: number;
  rgbaBuffer: ArrayBuffer;
}

export interface WorkerOutProgress {
  type: 'progress';
  jobId: number;
  percent: number;
  label: string;
}

export interface WorkerOutDone {
  type: 'done';
  jobId: number;
  width: number;
  height: number;
  rgbaBuffer: ArrayBuffer;
  usedDevice: 'webgpu' | 'wasm';
}

export interface WorkerOutError {
  type: 'error';
  jobId: number;
  message: string;
}

let cachedPipe: any = null;
let cachedDevice: 'webgpu' | 'wasm' = 'wasm';

async function hasWebGpu(): Promise<boolean> {
  try {
    const nav = self.navigator as any;
    if (!nav?.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function ensurePipeline(
  jobId: number
): Promise<{ pipe: any; device: 'webgpu' | 'wasm' }> {
  if (cachedPipe) return { pipe: cachedPipe, device: cachedDevice };

  const hf = await import('@huggingface/transformers');
  const { pipeline, env } = hf;
  env.allowLocalModels = false;
  env.useBrowserCache = true;
  if (env.backends?.onnx?.wasm) {
    // Keep single-thread safe inside worker (no COOP/COEP SharedArrayBuffer requirement)
    env.backends.onnx.wasm.proxy = false;
  }

  const progressMap = new Map<string, { loaded: number; total: number }>();
  const progressCb = (info: any) => {
    if (!info) return;
    if (info.status === 'progress' && info.file) {
      progressMap.set(info.file, {
        loaded: Number(info.loaded) || 0,
        total: Number(info.total) || 1,
      });
      let loaded = 0;
      let total = 0;
      progressMap.forEach((v) => {
        loaded += v.loaded;
        total += v.total;
      });
      const pct = total > 0 ? Math.min(98, Math.round((loaded / total) * 100)) : 40;
      const msg: WorkerOutProgress = {
        type: 'progress',
        jobId,
        percent: Math.max(8, Math.round(pct * 0.52)),
        label: `Loading AI HD model (${pct}%)...`,
      };
      self.postMessage(msg);
    }
  };

  const gpuOk = await hasWebGpu();
  const attempts: Array<{ device: 'webgpu' | 'wasm'; dtype: 'fp32' | 'fp16' | 'q8' }> = gpuOk
    ? [
        { device: 'webgpu', dtype: 'fp32' },
        { device: 'wasm', dtype: 'q8' },
        { device: 'wasm', dtype: 'fp32' },
      ]
    : [
        { device: 'wasm', dtype: 'q8' },
        { device: 'wasm', dtype: 'fp32' },
      ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    try {
      const pipe = await pipeline('image-to-image', 'Xenova/swin2SR-lightweight-x2-64', {
        device: attempt.device,
        dtype: attempt.dtype,
        progress_callback: progressCb,
      });
      cachedPipe = pipe;
      cachedDevice = attempt.device;
      return { pipe, device: attempt.device };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Failed to load AI HD model');
}

function rawImageToRgba(rawImg: any): { width: number; height: number; rgba: Uint8ClampedArray } {
  const w = Number(rawImg.width);
  const h = Number(rawImg.height);
  const ch = Number(rawImg.channels) || 3;
  const src: Uint8Array | Uint8ClampedArray = rawImg.data;
  const n = w * h;
  const rgba = new Uint8ClampedArray(n * 4);

  if (ch === 4) {
    rgba.set(src.subarray(0, n * 4));
  } else if (ch === 3) {
    for (let i = 0, s = 0, d = 0; i < n; i++, s += 3, d += 4) {
      rgba[d] = src[s];
      rgba[d + 1] = src[s + 1];
      rgba[d + 2] = src[s + 2];
      rgba[d + 3] = 255;
    }
  } else {
    for (let i = 0, d = 0; i < n; i++, d += 4) {
      const v = src[i];
      rgba[d] = v;
      rgba[d + 1] = v;
      rgba[d + 2] = v;
      rgba[d + 3] = 255;
    }
  }
  return { width: w, height: h, rgba };
}

self.onmessage = async (event: MessageEvent<WorkerInMessage>) => {
  const msg = event.data;
  if (!msg || msg.type !== 'run') return;
  const { jobId, width, height, rgbaBuffer } = msg;

  try {
    const startMsg: WorkerOutProgress = {
      type: 'progress',
      jobId,
      percent: 6,
      label: 'Starting AI HD in background...',
    };
    self.postMessage(startMsg);

    const { pipe, device } = await ensurePipeline(jobId);

    const hf = await import('@huggingface/transformers');
    const { RawImage } = hf;

    // Keep working input fast & safe:
    // - WebGPU handles up to 320px comfortably (~1-2s)
    // - WASM CPU uses 224px (~3-5x faster than 448px while keeping UI 100% responsive!)
    const maxIn = device === 'webgpu' ? 320 : 224;
    const scale = Math.min(1, maxIn / Math.max(width, height));
    const inW = Math.max(64, Math.round(width * scale));
    const inH = Math.max(64, Math.round(height * scale));

    const srcRgba = new Uint8ClampedArray(rgbaBuffer);
    let inputImg: any;

    if (typeof OffscreenCanvas !== 'undefined') {
      const srcC = new OffscreenCanvas(width, height);
      srcC.getContext('2d')!.putImageData(new ImageData(srcRgba, width, height), 0, 0);

      const inC = new OffscreenCanvas(inW, inH);
      const ictx = inC.getContext('2d')!;
      ictx.imageSmoothingEnabled = true;
      ictx.imageSmoothingQuality = 'high';
      ictx.drawImage(srcC, 0, 0, inW, inH);
      const scaledData = ictx.getImageData(0, 0, inW, inH);
      inputImg = new RawImage(scaledData.data, inW, inH, 4);
    } else {
      inputImg = new RawImage(srcRgba, width, height, 4);
    }

    const inferMsg: WorkerOutProgress = {
      type: 'progress',
      jobId,
      percent: 64,
      label:
        device === 'webgpu'
          ? 'Enhancing HD details (GPU)...'
          : 'Enhancing HD details in background...',
    };
    self.postMessage(inferMsg);

    const outputRaw = await pipe(inputImg);
    const outObj = Array.isArray(outputRaw) ? outputRaw[0] : outputRaw;
    const { width: outW, height: outH, rgba } = rawImageToRgba(outObj);

    const doneMsg: WorkerOutDone = {
      type: 'done',
      jobId,
      width: outW,
      height: outH,
      rgbaBuffer: rgba.buffer as ArrayBuffer,
      usedDevice: device,
    };
    self.postMessage(doneMsg, [doneMsg.rgbaBuffer]);
  } catch (err: any) {
    const errMsg: WorkerOutError = {
      type: 'error',
      jobId,
      message: err?.message || 'AI HD enhancement failed',
    };
    self.postMessage(errMsg);
  }
};
