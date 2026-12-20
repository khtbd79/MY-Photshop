/**
 * Studio-grade local in-browser AI background removal & edge color-matting engine.
 * - Zero paid API keys; runs locally via WebGPU (when available) or WebAssembly.
 * - Models are downloaded once and cached automatically inside the browser.
 * - Primary engines:
 *   1) rmbg-1.4  -> briaai/RMBG-1.4 (commercial-grade, crisp hair & portrait edges)
 *   2) birefnet  -> onnx-community/BiRefNet-ONNX (ultra-fine wispy hair & complex scenes)
 *   3) modnet    -> onnx-community/MODNet (fast passport/ID portrait hair matting)
 *   4) isnet     -> @imgly/background-removal full FP32 precision backup
 * - True Photoshop/Clipdrop post-processing:
 *   Local-background alpha unmixing + outer JPEG halo spill suppression + matte cleanup.
 */

export type AiModelQuality = 'rmbg-1.4' | 'birefnet' | 'modnet' | 'isnet';

export interface AiRefineParams {
  feather: number;       // 0 to 6 px (default 0 preserves razor-sharp neural edges)
  expand: number;        // -4 to +4 px (negative trims edge halo, positive expands)
  matteClean: number;    // 0 to 40 (clips ghostly background haze & solidifies interior)
  decontaminate: number; // 0 to 100 % (local-background unmixing + blue/green halo removal)
}

export const DEFAULT_AI_REFINE: AiRefineParams = {
  feather: 0.0,
  expand: 0,
  matteClean: 18,
  decontaminate: 90,
};

export interface AiProgressInfo {
  stage: 'loading' | 'processing' | 'done';
  percent: number;
  label: string;
}

export interface AiModelMeta {
  id: AiModelQuality;
  label: string;
  shortDesc: string;
}

export const AI_MODEL_OPTIONS: AiModelMeta[] = [
  { id: 'rmbg-1.4', label: 'RMBG-1.4 Pro (Best for Shop)', shortDesc: 'Commercial-grade sharp cutouts' },
  { id: 'birefnet', label: 'BiRefNet Ultra (Finest Hair)', shortDesc: 'Highest precision for trees & hair' },
  { id: 'modnet', label: 'MODNet Portrait (Fast Hair)', shortDesc: 'Lightweight passport portrait matting' },
  { id: 'isnet', label: 'ISNet Full (Backup)', shortDesc: 'Full-precision general cutout' },
];

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

// Module-level cache so every photo after the first runs fast with zero re-downloading
type LoadedHfBundle = {
  model: any;
  processor: any;
  RawImage: any;
  inputKey: string;
};

const hfModelCache = new Map<string, LoadedHfBundle>();

function detectWebGpuAvailable(): boolean {
  try {
    return typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean((navigator as any).gpu);
  } catch {
    return false;
  }
}

async function getHfModelBundle(
  modelId: string,
  repoId: string,
  inputKey: string,
  onProgress?: (info: AiProgressInfo) => void
): Promise<LoadedHfBundle> {
  const cached = hfModelCache.get(modelId);
  if (cached) return cached;

  const hf = await import('@huggingface/transformers');
  const { AutoModel, AutoProcessor, RawImage, env } = hf;
  env.allowLocalModels = false;
  env.useBrowserCache = true;

  const fileProgressMap = new Map<string, { loaded: number; total: number }>();
  const progressCallback = (p: any) => {
    if (!onProgress || !p) return;
    if (p.status === 'progress' && p.file) {
      fileProgressMap.set(p.file, {
        loaded: Number(p.loaded) || 0,
        total: Number(p.total) || 1,
      });
      let sumLoaded = 0;
      let sumTotal = 0;
      fileProgressMap.forEach((v) => {
        sumLoaded += v.loaded;
        sumTotal += v.total;
      });
      const pct = sumTotal > 0 ? Math.min(99, Math.round((sumLoaded / sumTotal) * 100)) : 50;
      onProgress({
        stage: 'loading',
        percent: Math.max(5, Math.min(78, Math.round(pct * 0.78))),
        label: `Loading AI model (${pct}%)...`,
      });
    } else if (p.status === 'ready') {
      onProgress({
        stage: 'processing',
        percent: 82,
        label: 'Analyzing hair, face & background...',
      });
    }
  };

  onProgress?.({ stage: 'loading', percent: 6, label: 'Initializing AI engine...' });
  const processor = await AutoProcessor.from_pretrained(repoId, {
    progress_callback: progressCallback,
  });

  const preferGpu = detectWebGpuAvailable();
  let model: any;
  if (preferGpu) {
    try {
      model = await AutoModel.from_pretrained(repoId, {
        device: 'webgpu',
        dtype: 'fp32',
        progress_callback: progressCallback,
      });
    } catch {
      model = await AutoModel.from_pretrained(repoId, {
        device: 'wasm',
        progress_callback: progressCallback,
      });
    }
  } else {
    model = await AutoModel.from_pretrained(repoId, {
      device: 'wasm',
      progress_callback: progressCallback,
    });
  }

  const bundle: LoadedHfBundle = { model, processor, RawImage, inputKey };
  hfModelCache.set(modelId, bundle);
  return bundle;
}

/**
 * Resizes a 2D single-channel Float32/Uint8 alpha map cleanly to exact target dimensions.
 */
function resizeAlphaMask(
  srcData: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number
): Uint8ClampedArray {
  if (srcW === targetW && srcH === targetH) {
    return new Uint8ClampedArray(srcData);
  }
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const sctx = srcCanvas.getContext('2d')!;
  const img = sctx.createImageData(srcW, srcH);
  const nSrc = srcW * srcH;
  for (let i = 0, p = 0; i < nSrc; i++, p += 4) {
    const v = srcData[i];
    img.data[p] = v;
    img.data[p + 1] = v;
    img.data[p + 2] = v;
    img.data[p + 3] = 255;
  }
  sctx.putImageData(img, 0, 0);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = targetW;
  dstCanvas.height = targetH;
  const dctx = dstCanvas.getContext('2d')!;
  dctx.imageSmoothingEnabled = true;
  dctx.imageSmoothingQuality = 'high';
  dctx.drawImage(srcCanvas, 0, 0, targetW, targetH);

  const outData = dctx.getImageData(0, 0, targetW, targetH).data;
  const alpha = new Uint8ClampedArray(targetW * targetH);
  for (let i = 0, p = 0; i < targetW * targetH; i++, p += 4) {
    alpha[i] = outData[p];
  }
  return alpha;
}

/**
 * Runs a Hugging Face ONNX matting/segmentation model directly in the browser.
 */
async function runTransformersMatting(
  source: ImageData,
  modelId: 'rmbg-1.4' | 'birefnet' | 'modnet',
  onProgress?: (info: AiProgressInfo) => void
): Promise<Uint8ClampedArray> {
  const repoMap: Record<'rmbg-1.4' | 'birefnet' | 'modnet', { repoId: string; inputKey: string }> = {
    'rmbg-1.4': { repoId: 'briaai/RMBG-1.4', inputKey: 'input' },
    birefnet: { repoId: 'onnx-community/BiRefNet-ONNX', inputKey: 'input_image' },
    modnet: { repoId: 'onnx-community/MODNet', inputKey: 'input' },
  };
  const { repoId, inputKey } = repoMap[modelId];
  const bundle = await getHfModelBundle(modelId, repoId, inputKey, onProgress);

  onProgress?.({ stage: 'processing', percent: 84, label: 'Detecting subject & fine hair...' });

  // Prepare RGBA -> RGB RawImage
  const rgbCanvas = document.createElement('canvas');
  rgbCanvas.width = source.width;
  rgbCanvas.height = source.height;
  const rctx = rgbCanvas.getContext('2d')!;
  rctx.fillStyle = '#FFFFFF';
  rctx.fillRect(0, 0, source.width, source.height);
  rctx.putImageData(source, 0, 0);
  const rawImg = await bundle.RawImage.fromCanvas(rgbCanvas);

  const { pixel_values } = await bundle.processor(rawImg);

  // Feed using model's expected input key (with safe fallback)
  let outputs: any;
  try {
    outputs = await bundle.model({ [bundle.inputKey]: pixel_values });
  } catch {
    const fallbackKey = bundle.inputKey === 'input' ? 'input_image' : 'input';
    outputs = await bundle.model({ [fallbackKey]: pixel_values });
  }

  onProgress?.({ stage: 'processing', percent: 94, label: 'Refining edges & removing halos...' });

  // Extract first output tensor cleanly across RMBG / BiRefNet / MODNet signatures
  const outTensor =
    outputs.output_image ??
    outputs.output ??
    outputs.logits ??
    outputs[Object.keys(outputs)[0]];

  if (!outTensor) {
    throw new Error('AI model did not return a segmentation mask');
  }

  const tensorSlice = outTensor[0] ?? outTensor;
  const rawData: Float32Array | number[] = tensorSlice.data;
  const dims: number[] = tensorSlice.dims || outTensor.dims || [];
  const maskH = dims[dims.length - 2] || source.height;
  const maskW = dims[dims.length - 1] || source.width;

  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < rawData.length; i++) {
    const v = rawData[i];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  // Decide whether output is raw logits (apply sigmoid) or already [0..1] matte
  const isLogits = minV < -0.05 || maxV > 1.05;
  const len = Math.min(rawData.length, maskW * maskH);
  const alphaSmall = new Uint8ClampedArray(maskW * maskH);

  if (isLogits) {
    for (let i = 0; i < len; i++) {
      const s = 1 / (1 + Math.exp(-rawData[i]));
      alphaSmall[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
    }
  } else {
    const span = maxV - minV;
    if (span > 1e-4 && (minV > 0.02 || maxV < 0.98)) {
      for (let i = 0; i < len; i++) {
        const norm = (rawData[i] - minV) / span;
        alphaSmall[i] = Math.max(0, Math.min(255, Math.round(norm * 255)));
      }
    } else {
      for (let i = 0; i < len; i++) {
        alphaSmall[i] = Math.max(0, Math.min(255, Math.round(rawData[i] * 255)));
      }
    }
  }

  return resizeAlphaMask(alphaSmall, maskW, maskH, source.width, source.height);
}

/**
 * Converts ImageData to a PNG Blob for @imgly/background-removal backup.
 */
async function imageDataToBlob(img: ImageData): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.putImageData(img, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to encode image');
  return blob;
}

async function blobToImageData(blob: Blob, targetW: number, targetH: number): Promise<ImageData> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode AI cutout image'));
      el.src = url;
    });
    const c = document.createElement('canvas');
    c.width = targetW;
    c.height = targetH;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return ctx.getImageData(0, 0, targetW, targetH);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function runImglyFull(
  source: ImageData,
  onProgress?: (info: AiProgressInfo) => void
): Promise<Uint8ClampedArray> {
  onProgress?.({ stage: 'loading', percent: 5, label: 'Loading ISNet Full model...' });
  const imgly = await import('@imgly/background-removal');
  const blob = await imageDataToBlob(source);

  const cutoutBlob = await imgly.removeBackground(blob, {
    model: 'isnet',
    output: { format: 'image/png', quality: 1 },
    progress: (key: string, current: number, total: number) => {
      const ratio = total > 0 ? Math.min(1, current / total) : 0;
      const pct = Math.round(ratio * 100);
      if (key.includes('fetch')) {
        onProgress?.({
          stage: 'loading',
          percent: Math.max(5, Math.min(82, Math.round(pct * 0.8))),
          label: `Loading ISNet Full (${pct}%)...`,
        });
      } else {
        onProgress?.({
          stage: 'processing',
          percent: Math.max(82, Math.min(98, 82 + Math.round(pct * 0.16))),
          label: 'Cutting out subject...',
        });
      }
    },
  });

  const cutoutImg = await blobToImageData(cutoutBlob, source.width, source.height);
  const n = source.width * source.height;
  const alpha = new Uint8ClampedArray(n);
  for (let i = 0, p = 3; i < n; i++, p += 4) alpha[i] = cutoutImg.data[p];
  return alpha;
}

/**
 * Runs the selected high-precision neural network background remover (zero paid API keys).
 * Falls back gracefully to ISNet Full and then local offline edge matting if unavailable.
 */
export async function runLocalAiCutout(
  source: ImageData,
  model: AiModelQuality,
  onProgress?: (info: AiProgressInfo) => void
): Promise<{ alpha: Uint8ClampedArray; usedEngine: string }> {
  // Primary path: selected Hugging Face model
  if (model !== 'isnet') {
    try {
      const alpha = await runTransformersMatting(source, model, onProgress);
      onProgress?.({ stage: 'done', percent: 100, label: 'Background removed' });
      return { alpha, usedEngine: model };
    } catch (err) {
      console.warn(`Model ${model} failed, trying RMBG/ISNet fallback:`, err);
    }
  }

  // Backup 1: ISNet Full FP32 via @imgly/background-removal
  try {
    const alpha = await runImglyFull(source, onProgress);
    onProgress?.({ stage: 'done', percent: 100, label: 'Background removed' });
    return { alpha, usedEngine: 'isnet' };
  } catch (err) {
    console.warn('ISNet Full unavailable, using local offline edge remover:', err);
  }

  // Backup 2: Pure zero-network border color-cluster fallback
  onProgress?.({ stage: 'processing', percent: 65, label: 'Using local offline remover...' });
  const fallbackAlpha = computeLocalOfflineFallbackAlpha(source);
  onProgress?.({ stage: 'done', percent: 100, label: 'Background removed (offline mode)' });
  return { alpha: fallbackAlpha, usedEngine: 'offline-fallback' };
}

function computeLocalOfflineFallbackAlpha(source: ImageData): Uint8ClampedArray {
  const { width, height, data } = source;
  const n = width * height;
  const visited = new Uint8Array(n);
  const bgMask = new Uint8Array(n);

  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));
  for (let x = 0; x < width; x += stepX) {
    const t = x * 4;
    samples.push([data[t], data[t + 1], data[t + 2]]);
  }
  for (let y = 0; y < Math.floor(height * 0.85); y += stepY) {
    const l = y * width * 4;
    const r = (y * width + width - 1) * 4;
    samples.push([data[l], data[l + 1], data[l + 2]]);
    samples.push([data[r], data[r + 1], data[r + 2]]);
  }

  const stack = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const pushSeed = (x: number, y: number) => {
    const idx = y * width + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    bgMask[idx] = 1;
    stack[tail++] = idx;
  };

  for (let x = 0; x < width; x += 2) pushSeed(x, 0);
  for (let y = 0; y < Math.floor(height * 0.85); y += 2) {
    pushSeed(0, y);
    pushSeed(width - 1, y);
  }

  const localThreshSq = 28 * 28;
  const clusterThreshSq = 58 * 58;

  while (head < tail) {
    const idx = stack[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    const pi = idx * 4;
    const pr = data[pi];
    const pg = data[pi + 1];
    const pb = data[pi + 2];

    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x < width - 1 ? idx + 1 : -1,
      y > 0 ? idx - width : -1,
      y < height - 1 ? idx + width : -1,
    ];

    for (let k = 0; k < 4; k++) {
      const ni = neighbors[k];
      if (ni < 0 || visited[ni]) continue;

      const np = ni * 4;
      const dr = data[np] - pr;
      const dg = data[np + 1] - pg;
      const db = data[np + 2] - pb;
      const dLocalSq = dr * dr + dg * dg + db * db;

      if (dLocalSq <= localThreshSq) {
        visited[ni] = 1;
        bgMask[ni] = 1;
        stack[tail++] = ni;
        continue;
      }

      for (let s = 0; s < samples.length; s += 3) {
        const sr = data[np] - samples[s][0];
        const sg = data[np + 1] - samples[s][1];
        const sb = data[np + 2] - samples[s][2];
        if (sr * sr + sg * sg + sb * sb <= clusterThreshSq && dLocalSq <= clusterThreshSq * 1.15) {
          visited[ni] = 1;
          bgMask[ni] = 1;
          stack[tail++] = ni;
          break;
        }
      }
    }
  }

  const alpha = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) alpha[i] = bgMask[i] ? 0 : 255;
  return alpha;
}

/**
 * Separable morphological erode (shrink) or dilate (grow) on a single alpha channel.
 */
function morphAlpha(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  isGrow: boolean
): Uint8ClampedArray {
  const r = Math.max(1, Math.min(6, Math.round(radius)));
  const temp = new Uint8ClampedArray(src.length);
  const out = new Uint8ClampedArray(src.length);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let best = isGrow ? 0 : 255;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let kx = x0; kx <= x1; kx++) {
        const v = src[row + kx];
        if (isGrow ? v > best : v < best) best = v;
      }
      temp[row + x] = best;
    }
  }

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let best = isGrow ? 0 : 255;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(height - 1, y + r);
      for (let ky = y0; ky <= y1; ky++) {
        const v = temp[ky * width + x];
        if (isGrow ? v > best : v < best) best = v;
      }
      out[y * width + x] = best;
    }
  }
  return out;
}

/**
 * Fast O(N) separable box blur on a single alpha channel (only applied when feather > 0).
 */
function boxBlurAlpha(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  const r = Math.max(1, Math.min(10, Math.round(radius)));
  const win = r * 2 + 1;
  const temp = new Uint8ClampedArray(src.length);
  const out = new Uint8ClampedArray(src.length);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const cx = k < 0 ? 0 : k >= width ? width - 1 : k;
      sum += src[row + cx];
    }
    for (let x = 0; x < width; x++) {
      temp[row + x] = sum / win;
      const ox = x - r < 0 ? 0 : x - r;
      const ix = x + r + 1 >= width ? width - 1 : x + r + 1;
      sum += src[row + ix] - src[row + ox];
    }
  }

  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const cy = k < 0 ? 0 : k >= height ? height - 1 : k;
      sum += temp[cy * width + x];
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / win;
      const oy = y - r < 0 ? 0 : y - r;
      const iy = y + r + 1 >= height ? height - 1 : y + r + 1;
      sum += temp[iy * width + x] - temp[oy * width + x];
    }
  }
  return out;
}

/**
 * Smooth matte levels cleanup: kills faint ghostly haze (0..low) and solidifies subject core (high..255).
 */
function cleanAlphaLevels(src: Uint8ClampedArray, strength: number): Uint8ClampedArray {
  if (strength <= 0) return src;
  const low = Math.min(90, Math.round(strength * 1.4));
  const high = Math.max(low + 20, Math.min(255, 255 - Math.round(strength * 0.7)));
  const invSpan = 255 / (high - low);
  const out = new Uint8ClampedArray(src.length);

  for (let i = 0; i < src.length; i++) {
    const a = src[i];
    if (a <= low) {
      out[i] = 0;
    } else if (a >= high) {
      out[i] = 255;
    } else {
      out[i] = Math.round((a - low) * invSpan);
    }
  }
  return out;
}

/**
 * Marks pixels inside the outer 2px opaque edge ring that touch removed background
 * so JPEG blue/green bleed right on hair tips & white collars gets completely removed.
 */
function buildOuterFringeMask(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  ringPx: number
): Uint8Array {
  const n = width * height;
  const eroded = morphAlpha(alpha, width, height, ringPx, false);
  const fringe = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    // True if pixel is part of the subject boundary band (semi-transparent OR outer opaque rim)
    if (alpha[i] > 2 && eroded[i] < 200) {
      fringe[i] = 1;
    }
  }
  return fringe;
}

/**
 * Clipdrop-grade edge composition:
 * 1) Optional morphological trim/grow
 * 2) Matte contrast cleanup (kills background haze & ghostly halos)
 * 3) Optional single-pass soft feather (default 0 px for razor-sharp cuts)
 * 4) True local-background alpha unmixing + outer JPEG fringe color decontamination
 *    (eliminates cyan/blue/green halos around gray hair, beards, ears, and white shirts)
 */
export function compositeAiResult(
  original: ImageData,
  baseAlpha: Uint8ClampedArray,
  refine: AiRefineParams,
  bgHex: string,
  scale = 1
): ImageData {
  const { width, height, data } = original;
  let alpha = baseAlpha;

  if (refine.matteClean > 0) {
    alpha = cleanAlphaLevels(alpha, refine.matteClean);
  }

  if (Math.abs(refine.expand) >= 0.5) {
    const scaledR = Math.max(1, Math.round(Math.abs(refine.expand) * Math.max(0.5, scale)));
    alpha = morphAlpha(alpha, width, height, scaledR, refine.expand > 0);
  }

  if (refine.feather >= 0.3) {
    const scaledF = Math.max(1, Math.round(refine.feather * Math.max(0.5, scale)));
    alpha = boxBlurAlpha(alpha, width, height, scaledF);
  }

  const isTransparent = bgHex === 'transparent';
  const [targetR, targetG, targetB] = isTransparent ? [0, 0, 0] : hexToRgbTuple(bgHex);
  const decontam = Math.max(0, Math.min(1, refine.decontaminate / 100));
  const fringeRing = decontam > 0
    ? buildOuterFringeMask(alpha, width, height, Math.max(2, Math.round(2.5 * Math.max(0.6, scale))))
    : null;

  const out = new Uint8ClampedArray(data.length);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const p = i * 4;
      const aByte = alpha[i];

      if (aByte <= 2) {
        if (isTransparent) {
          out[p] = 0;
          out[p + 1] = 0;
          out[p + 2] = 0;
          out[p + 3] = 0;
        } else {
          out[p] = targetR;
          out[p + 1] = targetG;
          out[p + 2] = targetB;
          out[p + 3] = 255;
        }
        continue;
      }

      let fr = data[p];
      let fg = data[p + 1];
      let fb = data[p + 2];

      // True local-background alpha unmixing + spill suppression on BOTH semi-transparent AND outer JPEG rim
      if (decontam > 0 && fringeRing && fringeRing[i]) {
        // Sample clean interior foreground color (deep inside subject, NOT in fringe band)
        let fgR = 0, fgG = 0, fgB = 0, fgCount = 0;
        // Sample real local background color just outside the cutout edge
        let bgR = 0, bgG = 0, bgB = 0, bgCount = 0;

        const radFg = 5;
        const y0F = y - radFg < 0 ? 0 : y - radFg;
        const y1F = y + radFg >= height ? height - 1 : y + radFg;
        const x0F = x - radFg < 0 ? 0 : x - radFg;
        const x1F = x + radFg >= width ? width - 1 : x + radFg;

        for (let ny = y0F; ny <= y1F; ny += 2) {
          const nrow = ny * width;
          for (let nx = x0F; nx <= x1F; nx += 2) {
            const ni = nrow + nx;
            const np = ni * 4;
            const na = alpha[ni];
            if (na >= 245 && !fringeRing[ni]) {
              fgR += data[np];
              fgG += data[np + 1];
              fgB += data[np + 2];
              fgCount++;
            } else if (na <= 12) {
              bgR += data[np];
              bgG += data[np + 1];
              bgB += data[np + 2];
              bgCount++;
            }
          }
        }

        // Fallback wider search for interior foreground color if hair strand is very thin
        if (fgCount === 0) {
          const radWide = 9;
          const y0W = y - radWide < 0 ? 0 : y - radWide;
          const y1W = y + radWide >= height ? height - 1 : y + radWide;
          const x0W = x - radWide < 0 ? 0 : x - radWide;
          const x1W = x + radWide >= width ? width - 1 : x + radWide;
          for (let ny = y0W; ny <= y1W; ny += 3) {
            const nrow = ny * width;
            for (let nx = x0W; nx <= x1W; nx += 3) {
              const ni = nrow + nx;
              if (alpha[ni] >= 240) {
                const np = ni * 4;
                fgR += data[np];
                fgG += data[np + 1];
                fgB += data[np + 2];
                fgCount++;
              }
            }
          }
        }

        const meanFgR = fgCount > 0 ? fgR / fgCount : fr;
        const meanFgG = fgCount > 0 ? fgG / fgCount : fg;
        const meanFgB = fgCount > 0 ? fgB / fgCount : fb;

        // 1) Closed-form alpha un-mixing on semi-transparent edges (removes bright sky/blue/green glow)
        if (aByte < 245 && bgCount > 0) {
          const meanBgR = bgR / bgCount;
          const meanBgG = bgG / bgCount;
          const meanBgB = bgB / bgCount;
          const aNorm = Math.max(0.32, aByte / 255);
          const unmixR = Math.max(0, Math.min(255, (fr - (1 - aNorm) * meanBgR) / aNorm));
          const unmixG = Math.max(0, Math.min(255, (fg - (1 - aNorm) * meanBgG) / aNorm));
          const unmixB = Math.max(0, Math.min(255, (fb - (1 - aNorm) * meanBgB) / aNorm));

          // Blend unmixed result with true interior hair/shirt color weighted by transparency
          const pullToInterior = Math.min(1, (1 - aByte / 255) * 1.15) * decontam;
          fr = unmixR * (1 - pullToInterior * 0.65) + meanFgR * (pullToInterior * 0.65);
          fg = unmixG * (1 - pullToInterior * 0.65) + meanFgG * (pullToInterior * 0.65);
          fb = unmixB * (1 - pullToInterior * 0.65) + meanFgB * (pullToInterior * 0.65);
        }

        // 2) Directional spill detection on outer opaque rim (kills JPEG blue/green bleed on gray hair & white shirts!)
        if (bgCount > 0 && fgCount > 0) {
          const meanBgR = bgR / bgCount;
          const meanBgG = bgG / bgCount;
          const meanBgB = bgB / bgCount;

          const dBg = Math.hypot(fr - meanBgR, fg - meanBgG, fb - meanBgB);
          const dFg = Math.hypot(fr - meanFgR, fg - meanFgG, fb - meanFgB);
          const dSpan = Math.hypot(meanBgR - meanFgR, meanBgG - meanFgG, meanBgB - meanFgB);

          if (dSpan > 18 && dBg < dSpan * 0.88 && dFg > dBg * 0.35) {
            // Pixel color is noticeably pulled toward the old background — replace spill with true interior color
            const spillFactor = Math.min(1, Math.max(0, (dSpan - dBg) / dSpan)) * decontam;
            const replaceW = Math.min(0.95, spillFactor * (aByte < 240 ? 1.15 : 0.82));
            fr = fr * (1 - replaceW) + meanFgR * replaceW;
            fg = fg * (1 - replaceW) + meanFgG * replaceW;
            fb = fb * (1 - replaceW) + meanFgB * replaceW;
          } else if (aByte < 240) {
            const blendW = (1 - aByte / 255) * decontam * 0.6;
            fr = fr * (1 - blendW) + meanFgR * blendW;
            fg = fg * (1 - blendW) + meanFgG * blendW;
            fb = fb * (1 - blendW) + meanFgB * blendW;
          }
        } else if (fgCount > 0 && aByte < 242) {
          const blendW = (1 - aByte / 255) * decontam * 0.72;
          fr = fr * (1 - blendW) + meanFgR * blendW;
          fg = fg * (1 - blendW) + meanFgG * blendW;
          fb = fb * (1 - blendW) + meanFgB * blendW;
        }
      }

      if (isTransparent) {
        out[p] = Math.round(fr);
        out[p + 1] = Math.round(fg);
        out[p + 2] = Math.round(fb);
        out[p + 3] = aByte;
      } else {
        const a = aByte / 255;
        const inv = 1 - a;
        out[p] = Math.round(fr * a + targetR * inv);
        out[p + 1] = Math.round(fg * a + targetG * inv);
        out[p + 2] = Math.round(fb * a + targetB * inv);
        out[p + 3] = 255;
      }
    }
  }

  return new ImageData(out, width, height);
}
