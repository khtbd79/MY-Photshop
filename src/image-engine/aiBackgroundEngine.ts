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
  feather: number;          // 0 to 6 px (default 0 preserves razor-sharp neural edges)
  expand: number;           // -4 to +4 px (negative trims edge halo, positive expands)
  matteClean: number;       // 0 to 40 (clips ghostly background haze & solidifies interior)
  decontaminate: number;    // 0 to 100 % (local-background unmixing + blue/green halo removal)
  protectInterior: boolean; // Keeps enclosed interior colors solid (logos, white letters, shirts, eyes)
}

export const DEFAULT_AI_REFINE: AiRefineParams = {
  feather: 0.4,
  expand: 0,
  matteClean: 8,
  decontaminate: 75,
  protectInterior: true,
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

const modelRepoMap: Record<'rmbg-1.4' | 'birefnet' | 'modnet', { repoId: string; inputKey: string }> = {
  'rmbg-1.4': { repoId: 'briaai/RMBG-1.4', inputKey: 'input' },
  birefnet: { repoId: 'onnx-community/BiRefNet-ONNX', inputKey: 'input_image' },
  modnet: { repoId: 'onnx-community/MODNet', inputKey: 'input' },
};

/**
 * Checks whether the selected model is already warm in memory for near-instant removal.
 */
export function isAiModelWarm(model: AiModelQuality): boolean {
  return model !== 'isnet' && hfModelCache.has(model);
}

/**
 * Silently pre-warms the AI model in the background so customer cutouts run with zero download wait.
 */
export async function preloadAiModel(
  model: AiModelQuality,
  onStatus?: (state: 'warming' | 'ready' | 'idle') => void
): Promise<void> {
  if (model === 'isnet') {
    onStatus?.('idle');
    return;
  }
  if (hfModelCache.has(model)) {
    onStatus?.('ready');
    return;
  }
  try {
    onStatus?.('warming');
    const { repoId, inputKey } = modelRepoMap[model];
    await getHfModelBundle(model, repoId, inputKey);
    onStatus?.('ready');
  } catch {
    onStatus?.('idle');
  }
}

/**
 * Yields back to the browser paint loop briefly so UI stays responsive on low-spec shop PCs.
 */
function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => window.setTimeout(resolve, 0));
  });
}

/**
 * Creates a fast, downscaled (<= 1024px) illumination-normalized copy of the image ONLY for AI analysis.
 * Automatically lifts dim/shadowy photos and tames blown highlights so hair, clothes, and paper edges
 * separate cleanly in any lighting condition while keeping 100% untouched original pixels in the output!
 */
function createAiNormalizedCanvas(source: ImageData, maxDim = 1024): HTMLCanvasElement {
  const { width, height } = source;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const tw = Math.max(64, Math.round(width * scale));
  const th = Math.max(64, Math.round(height * scale));

  // Put full source on temp canvas and draw smoothly to target analysis size
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
  srcCanvas.getContext('2d')!.putImageData(source, 0, 0);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = tw;
  dstCanvas.height = th;
  const dctx = dstCanvas.getContext('2d')!;
  dctx.fillStyle = '#FFFFFF';
  dctx.fillRect(0, 0, tw, th);
  dctx.imageSmoothingEnabled = true;
  dctx.imageSmoothingQuality = 'high';
  dctx.drawImage(srcCanvas, 0, 0, tw, th);

  // Measure luminance distribution (5th, 50th, 95th percentile)
  const img = dctx.getImageData(0, 0, tw, th);
  const d = img.data;
  const hist = new Uint32Array(256);
  const step = Math.max(1, Math.floor((tw * th) / 40000));
  let total = 0;
  for (let i = 0; i < d.length; i += 4 * step) {
    const lum = Math.min(255, Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
    hist[lum]++;
    total++;
  }

  let acc = 0;
  let p5 = 0;
  let p50 = 128;
  let p95 = 255;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= total * 0.05 && p5 === 0) p5 = i;
    if (acc >= total * 0.5 && p50 === 128) p50 = i;
    if (acc >= total * 0.95) {
      p95 = i;
      break;
    }
  }

  // Apply gentle adaptive contrast & gamma ONLY when image is truly dim, flat, or overexposed
  // (Leaves crisp logos, graphics, and well-exposed photos 100% untouched!)
  const range = Math.max(30, p95 - p5);
  const needsStretch = range < 140;
  const needsGamma = p50 < 80 || p50 > 195;

  if (needsStretch || needsGamma) {
    // Compute safe mild gamma to pull midtones toward neutral ~128 without clipping
    const gamma = p50 < 80
      ? Math.max(0.72, Math.log(0.45) / Math.log(Math.max(0.12, p50 / 255)))
      : p50 > 195
      ? Math.min(1.36, Math.log(0.58) / Math.log(Math.min(0.92, p50 / 255)))
      : 1.0;

    const stretchLow = needsStretch ? Math.max(0, p5 * 0.6) : 0;
    const stretchHigh = needsStretch ? Math.min(255, p95 + (255 - p95) * 0.4) : 255;
    const invSpan = 255 / Math.max(80, stretchHigh - stretchLow);

    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      const stretched = Math.max(0, Math.min(255, (v - stretchLow) * invSpan));
      lut[v] = Math.round(Math.pow(stretched / 255, gamma) * 255);
    }

    for (let i = 0; i < d.length; i += 4) {
      d[i] = lut[d[i]];
      d[i + 1] = lut[d[i + 1]];
      d[i + 2] = lut[d[i + 2]];
    }
    dctx.putImageData(img, 0, 0);
  }

  return dstCanvas;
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
  const { repoId, inputKey } = modelRepoMap[modelId];
  const bundle = await getHfModelBundle(modelId, repoId, inputKey, onProgress);

  onProgress?.({ stage: 'processing', percent: 84, label: 'Detecting subject & fine details...' });
  await yieldToBrowser();

  // Downscale & normalize lighting ONLY for the AI model input (fast, low RAM, works in low/bright light)
  const analysisCanvas = createAiNormalizedCanvas(source, 1024);
  const rawImg = await bundle.RawImage.fromCanvas(analysisCanvas);

  const { pixel_values } = await bundle.processor(rawImg);
  await yieldToBrowser();

  // Feed using model's expected input key (with safe fallback)
  let outputs: any;
  try {
    outputs = await bundle.model({ [bundle.inputKey]: pixel_values });
  } catch {
    const fallbackKey = bundle.inputKey === 'input' ? 'input_image' : 'input';
    outputs = await bundle.model({ [fallbackKey]: pixel_values });
  }

  onProgress?.({ stage: 'processing', percent: 94, label: 'Refining edges & removing halos...' });
  await yieldToBrowser();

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
  // Use illumination-normalized <=1024px copy for faster, low-memory inference in any lighting
  const analysisCanvas = createAiNormalizedCanvas(source, 1024);
  const blob = await new Promise<Blob | null>((resolve) =>
    analysisCanvas.toBlob(resolve, 'image/png')
  );
  if (!blob) throw new Error('Failed to encode analysis image');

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
 * Automatically removes detached ghostly background artifacts (e.g. stray leaves,
 * tree branches, wall smudges, or floating dust) returned by neural segmentation models.
 * Preserves:
 * - Multi-person subjects and separate solid objects/logo text (high average alpha)
 * - Fine wispy hair strands close to the main subject bounding box
 * - Manual Keep/Erase brush strokes (runs once right after AI detection)
 */
function removeStrayBackgroundIslands(
  alpha: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const n = width * height;
  const labels = new Int32Array(n); // 0 = unvisited/empty
  const queue = new Int32Array(n);
  const CONN_THRESH = 10;

  interface CompStat {
    id: number;
    area: number;
    sumAlpha: number;
    peakAlpha: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  }

  const comps: CompStat[] = [];
  let nextId = 1;

  for (let start = 0; start < n; start++) {
    if (labels[start] !== 0 || alpha[start] < CONN_THRESH) continue;
    const id = nextId++;
    labels[start] = id;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;

    let area = 0;
    let sumAlpha = 0;
    let peakAlpha = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;

    while (head < tail) {
      const idx = queue[head++];
      const a = alpha[idx];
      area++;
      sumAlpha += a;
      if (a > peakAlpha) peakAlpha = a;

      const x = idx % width;
      const y = (idx - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x > 0) {
        const ni = idx - 1;
        if (labels[ni] === 0 && alpha[ni] >= CONN_THRESH) {
          labels[ni] = id;
          queue[tail++] = ni;
        }
      }
      if (x < width - 1) {
        const ni = idx + 1;
        if (labels[ni] === 0 && alpha[ni] >= CONN_THRESH) {
          labels[ni] = id;
          queue[tail++] = ni;
        }
      }
      if (y > 0) {
        const ni = idx - width;
        if (labels[ni] === 0 && alpha[ni] >= CONN_THRESH) {
          labels[ni] = id;
          queue[tail++] = ni;
        }
      }
      if (y < height - 1) {
        const ni = idx + width;
        if (labels[ni] === 0 && alpha[ni] >= CONN_THRESH) {
          labels[ni] = id;
          queue[tail++] = ni;
        }
      }
    }

    comps.push({ id, area, sumAlpha, peakAlpha, minX, maxX, minY, maxY });
  }

  if (comps.length <= 1) return alpha;

  // Identify primary subject component (largest total alpha mass)
  let mainComp = comps[0];
  for (let i = 1; i < comps.length; i++) {
    if (comps[i].sumAlpha > mainComp.sumAlpha) {
      mainComp = comps[i];
    }
  }
  const maxSumAlpha = mainComp.sumAlpha;
  const nearMargin = Math.max(20, Math.round(Math.min(width, height) * 0.025));

  const dropIds = new Uint8Array(nextId);
  let anyDropped = false;

  for (let i = 0; i < comps.length; i++) {
    const c = comps[i];
    if (c.id === mainComp.id) continue;

    const avgAlpha = c.sumAlpha / Math.max(1, c.area);
    const ratio = c.sumAlpha / Math.max(1, maxSumAlpha);

    // Distance between this component's bounding box and the primary subject's bounding box
    const dx = Math.max(0, mainComp.minX - c.maxX, c.minX - mainComp.maxX);
    const dy = Math.max(0, mainComp.minY - c.maxY, c.minY - mainComp.maxY);
    const boxDist = Math.hypot(dx, dy);

    // 1) Very faint dust specks anywhere
    const isFaintDust = ratio < 0.002 && avgAlpha < 95;
    // 2) Detached ghostly background artifact (stray leaf, branch, shadow, smudge)
    const isDetachedGhost =
      boxDist > nearMargin &&
      (
        (ratio < 0.14 && avgAlpha < 195) ||
        (ratio < 0.08 && avgAlpha < 220 && c.peakAlpha < 252) ||
        (ratio < 0.005 && avgAlpha < 225)
      );

    if (isFaintDust || isDetachedGhost) {
      dropIds[c.id] = 1;
      anyDropped = true;
    }
  }

  if (!anyDropped) return alpha;

  const out = new Uint8ClampedArray(alpha);
  for (let i = 0; i < n; i++) {
    const lbl = labels[i];
    if (lbl > 0 && dropIds[lbl]) {
      out[i] = 0;
    }
  }
  return out;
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
      const rawAlpha = await runTransformersMatting(source, model, onProgress);
      const alpha = removeStrayBackgroundIslands(rawAlpha, source.width, source.height);
      onProgress?.({ stage: 'done', percent: 100, label: 'Background removed' });
      return { alpha, usedEngine: model };
    } catch (err) {
      console.warn(`Model ${model} failed, trying RMBG/ISNet fallback:`, err);
    }
  }

  // Backup 1: ISNet Full FP32 via @imgly/background-removal
  try {
    const rawAlpha = await runImglyFull(source, onProgress);
    const alpha = removeStrayBackgroundIslands(rawAlpha, source.width, source.height);
    onProgress?.({ stage: 'done', percent: 100, label: 'Background removed' });
    return { alpha, usedEngine: 'isnet' };
  } catch (err) {
    console.warn('ISNet Full unavailable, using local offline edge remover:', err);
  }

  // Backup 2: Pure zero-network border color-cluster fallback
  onProgress?.({ stage: 'processing', percent: 65, label: 'Using local offline remover...' });
  const fallbackAlpha = removeStrayBackgroundIslands(
    computeLocalOfflineFallbackAlpha(source),
    source.width,
    source.height
  );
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
 * Restores DEEPLY enclosed interior pockets (like white letters "W"/"A" inside a logo,
 * clouds, white shirts, eyeglasses, teeth, and document interiors) to 100% solid opaque
 * using an O(N) border-connected BFS flood fill.
 *
 * Critical portrait safeguard:
 * - Flood fills through all non-solid pixels (alpha < 215) so wispy hair fringes stay
 *   connected to the outside background and are NEVER hardened into solid color halos.
 * - Keeps a 2px soft edge buffer inside the outside boundary untouched so anti-aliased
 *   edges and fine gray hair tips remain naturally semi-transparent.
 */
function protectInteriorPixels(
  alpha: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const n = width * height;
  const outsideBg = new Uint8ClampedArray(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const SOLID_WALL_ALPHA = 215;

  const pushIfOutside = (idx: number) => {
    if (outsideBg[idx] || alpha[idx] >= SOLID_WALL_ALPHA) return;
    outsideBg[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < width; x++) {
    pushIfOutside(x);
    pushIfOutside((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    pushIfOutside(y * width);
    pushIfOutside(y * width + width - 1);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) pushIfOutside(idx - 1);
    if (x < width - 1) pushIfOutside(idx + 1);
    if (y > 0) pushIfOutside(idx - width);
    if (y < height - 1) pushIfOutside(idx + width);
  }

  // Dilate outsideBg inward by 2px so wispy hair strands & outer anti-alias edges stay soft
  const edgeBuffer = morphAlpha(outsideBg, width, height, 2, true);

  const out = new Uint8ClampedArray(alpha);
  for (let y = 2; y < height - 2; y++) {
    const row = y * width;
    for (let x = 2; x < width - 2; x++) {
      const i = row + x;
      if (outsideBg[i] || edgeBuffer[i] > 0 || out[i] >= 255) continue;
      out[i] = 255;
    }
  }
  return out;
}

/**
 * Builds the transparent RGBA foreground cutout layer ONCE per refine change
 * so moving the subject and swapping solid background colors runs at 60 FPS on the GPU.
 */
export function buildSubjectCutout(
  original: ImageData,
  baseAlpha: Uint8ClampedArray,
  refine: AiRefineParams,
  scale = 1
): ImageData {
  return compositeAiResult(original, baseAlpha, refine, 'transparent', scale);
}

/**
 * Clipdrop-grade edge composition:
 * 1) Interior hole protection (keeps logos, white text, eyes, shirts 100% solid!)
 * 2) Matte contrast cleanup (kills background haze & ghostly halos)
 * 3) Optional morphological trim/grow & single-pass soft feather
 * 4) Fast local-background alpha unmixing + outer JPEG fringe color decontamination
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

  if (refine.protectInterior) {
    alpha = protectInteriorPixels(alpha, width, height);
  }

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
  const fringeRingPx = Math.max(2, Math.round(3.0 * Math.max(0.65, scale)));
  const fringeRing = decontam > 0
    ? buildOuterFringeMask(alpha, width, height, fringeRingPx)
    : null;
  // Tight 2px outermost rim mask for safe background-matched alpha melt on wispy hair gaps
  const outerRimMask = decontam > 0
    ? buildOuterFringeMask(alpha, width, height, Math.max(2, Math.round(2 * Math.max(0.7, scale))))
    : null;

  const out = new Uint8ClampedArray(data.length);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const p = i * 4;
      let aByte = alpha[i];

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

      // Studio-grade color-line decontamination + ear/skin-safe halo removal:
      // - Destroys sky-blue / green / white halos trapped behind gray hair & collars
      // - Protects warm skin/ear rims from being eaten into by gold/tan/red curtains or dark hair smear
      if (decontam > 0 && fringeRing && fringeRing[i]) {
        const curLum = 0.299 * fr + 0.587 * fg + 0.114 * fb;
        const curCb = 128 - 0.168736 * fr - 0.331264 * fg + 0.5 * fb;
        const curCr = 128 + 0.5 * fr - 0.418688 * fg - 0.081312 * fb;
        const isSkinPixel =
          fr > fg + 5 &&
          fr > fb + 10 &&
          curLum > 52 &&
          curCb >= 88 &&
          curCb <= 130 &&
          curCr >= 132 &&
          curCr <= 176;

        let fgR = 0, fgG = 0, fgB = 0, fgW = 0;
        let bgR = 0, bgG = 0, bgB = 0, bgCount = 0;

        const rad = 6;
        const y0 = y - rad < 0 ? 0 : y - rad;
        const y1 = y + rad >= height ? height - 1 : y + rad;
        const x0 = x - rad < 0 ? 0 : x - rad;
        const x1 = x + rad >= width ? width - 1 : x + rad;

        for (let ny = y0; ny <= y1; ny += 2) {
          const nrow = ny * width;
          for (let nx = x0; nx <= x1; nx += 2) {
            const ni = nrow + nx;
            const np = ni * 4;
            const na = alpha[ni];
            if (na >= 242 && !fringeRing[ni]) {
              const sr = data[np];
              const sg = data[np + 1];
              const sb = data[np + 2];
              // Avoid smearing dark black hair color onto bright skin/ear rims or white collars!
              let w = 1;
              if (isSkinPixel) {
                const sLum = 0.299 * sr + 0.587 * sg + 0.114 * sb;
                const dLum = Math.abs(sLum - curLum);
                w = dLum > 65 ? 0.1 : dLum > 35 ? 0.45 : 1.0;
              }
              fgR += sr * w;
              fgG += sg * w;
              fgB += sb * w;
              fgW += w;
            } else if (na <= 16) {
              bgR += data[np];
              bgG += data[np + 1];
              bgB += data[np + 2];
              bgCount++;
            }
          }
        }

        // Fallback wider search for clean interior color on thin hair strands
        if (fgW < 0.5) {
          const radWide = 11;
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
                fgW += 1;
              }
            }
          }
        }

        const meanFgR = fgW > 0 ? fgR / fgW : fr;
        const meanFgG = fgW > 0 ? fgG / fgW : fg;
        const meanFgB = fgW > 0 ? fgB / fgW : fb;
        const meanFgLum = 0.299 * meanFgR + 0.587 * meanFgG + 0.114 * meanFgB;

        if (bgCount > 0 && fgW > 0) {
          const meanBgR = bgR / bgCount;
          const meanBgG = bgG / bgCount;
          const meanBgB = bgB / bgCount;

          const vx = meanBgR - meanFgR;
          const vy = meanBgG - meanFgG;
          const vz = meanBgB - meanFgB;
          const spanSq = vx * vx + vy * vy + vz * vz;
          const dSpan = Math.sqrt(spanSq);

          if (dSpan > 22) {
            // Exact orthogonal projection onto the Foreground -> Background RGB segment
            const tRaw = ((fr - meanFgR) * vx + (fg - meanFgG) * vy + (fb - meanFgB) * vz) / spanSq;
            const tc = tRaw < 0 ? 0 : tRaw > 1 ? 1 : tRaw;
            const projR = meanFgR + tc * vx;
            const projG = meanFgG + tc * vy;
            const projB = meanFgB + tc * vz;
            const perpDist = Math.hypot(fr - projR, fg - projG, fb - projB);
            const dBg = Math.hypot(fr - meanBgR, fg - meanBgG, fb - meanBgB);

            // Vibrant logo outlines sit far off the Fg->Bg line -> onLineScore drops to 0 (protected!)
            const onLineScore = perpDist >= 44 ? 0 : perpDist <= 14 ? 1 : (44 - perpDist) / 30;
            // Guard against hair->ear or gold-curtain->skin color smears
            const lumJumpGuard = Math.abs(meanFgLum - curLum) > 70 && aByte >= 200 ? 0.2 : 1.0;

            // 1) Semi-transparent fringe: closed-form unmixing + clean pull toward matching foreground color
            if (aByte < 246) {
              const aNorm = Math.max(0.32, aByte / 255);
              const unmixR = Math.max(0, Math.min(255, (fr - (1 - aNorm) * meanBgR) / aNorm));
              const unmixG = Math.max(0, Math.min(255, (fg - (1 - aNorm) * meanBgG) / aNorm));
              const unmixB = Math.max(0, Math.min(255, (fb - (1 - aNorm) * meanBgB) / aNorm));

              const spillPush =
                Math.min(1, Math.max((1 - aByte / 255) * 1.1, tc * onLineScore * 1.15)) *
                decontam *
                lumJumpGuard;
              fr = unmixR * (1 - spillPush * 0.78) + meanFgR * (spillPush * 0.78);
              fg = unmixG * (1 - spillPush * 0.78) + meanFgG * (spillPush * 0.78);
              fb = unmixB * (1 - spillPush * 0.78) + meanFgB * (spillPush * 0.78);
            } else if (tc > 0.22 && onLineScore > 0.25 && dSpan > 48) {
              // 2) Opaque outer rim with clear background spill (never smudges warm ear against gold curtain)
              const replaceW = Math.min(0.88, tc * onLineScore * decontam * lumJumpGuard * 1.1);
              fr = fr * (1 - replaceW) + meanFgR * replaceW;
              fg = fg * (1 - replaceW) + meanFgG * replaceW;
              fb = fb * (1 - replaceW) + meanFgB * replaceW;
            }

            // 3) Melt away ONLY faint leftover non-skin background trapped behind wispy hair (NEVER eat ears!)
            if (!isSkinPixel && dSpan > 55 && onLineScore > 0.5 && dBg < 40) {
              const inOuterRim = Boolean(outerRimMask && outerRimMask[i]);
              if (aByte < 175 && tc > 0.70) {
                const cut = Math.min(1, (tc - 0.70) / 0.24) * onLineScore * decontam;
                aByte = Math.round(aByte * (1 - cut));
              } else if (inOuterRim && aByte < 210 && tc > 0.80 && dBg < 24) {
                const cut = Math.min(0.85, (tc - 0.80) / 0.16) * onLineScore * decontam;
                aByte = Math.round(aByte * (1 - cut));
              }
            }
          } else if (aByte < 228) {
            const blendW = (1 - aByte / 255) * decontam * 0.45;
            fr = fr * (1 - blendW) + meanFgR * blendW;
            fg = fg * (1 - blendW) + meanFgG * blendW;
            fb = fb * (1 - blendW) + meanFgB * blendW;
          }
        } else if (fgW > 0 && aByte < 236 && Math.abs(meanFgLum - curLum) < 75) {
          const blendW = (1 - aByte / 255) * decontam * 0.6;
          fr = fr * (1 - blendW) + meanFgR * blendW;
          fg = fg * (1 - blendW) + meanFgG * blendW;
          fb = fb * (1 - blendW) + meanFgB * blendW;
        }
      }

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
      } else if (isTransparent) {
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
