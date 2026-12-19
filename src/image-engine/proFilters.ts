export type FilterDialogKind =
  | 'cameraRaw'
  | 'gaussianBlur'
  | 'boxBlur'
  | 'surfaceBlur'
  | 'highPass'
  | 'minimum'
  | 'maximum'
  | 'offset';

export interface CameraRawParams {
  sharpening: number;          // 0 to 150
  noiseReduction: number;      // 0 to 100
  colorNoiseReduction: number; // 0 to 100
}

export const DEFAULT_CAMERA_RAW: CameraRawParams = {
  sharpening: 0,
  noiseReduction: 0,
  colorNoiseReduction: 0,
};

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Fast O(N) separable box blur pass (horizontal + vertical).
 */
function boxBlurPass(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.max(1, Math.min(45, Math.round(radius)));
  const temp = new Uint8ClampedArray(src.length);
  const win = r * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    let sr = 0, sg = 0, sb = 0, sa = 0;
    const row = y * width;
    for (let k = -r; k <= r; k++) {
      const cx = k < 0 ? 0 : k >= width ? width - 1 : k;
      const idx = (row + cx) * 4;
      sr += src[idx];
      sg += src[idx + 1];
      sb += src[idx + 2];
      sa += src[idx + 3];
    }
    for (let x = 0; x < width; x++) {
      const idx = (row + x) * 4;
      temp[idx] = sr / win;
      temp[idx + 1] = sg / win;
      temp[idx + 2] = sb / win;
      temp[idx + 3] = sa / win;

      const ox = x - r < 0 ? 0 : x - r;
      const ix = x + r + 1 >= width ? width - 1 : x + r + 1;
      const oi = (row + ox) * 4;
      const ii = (row + ix) * 4;
      sr += src[ii] - src[oi];
      sg += src[ii + 1] - src[oi + 1];
      sb += src[ii + 2] - src[oi + 2];
      sa += src[ii + 3] - src[oi + 3];
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x++) {
    let sr = 0, sg = 0, sb = 0, sa = 0;
    for (let k = -r; k <= r; k++) {
      const cy = k < 0 ? 0 : k >= height ? height - 1 : k;
      const idx = (cy * width + x) * 4;
      sr += temp[idx];
      sg += temp[idx + 1];
      sb += temp[idx + 2];
      sa += temp[idx + 3];
    }
    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      dst[idx] = sr / win;
      dst[idx + 1] = sg / win;
      dst[idx + 2] = sb / win;
      dst[idx + 3] = sa / win;

      const oy = y - r < 0 ? 0 : y - r;
      const iy = y + r + 1 >= height ? height - 1 : y + r + 1;
      const oi = (oy * width + x) * 4;
      const ii = (iy * width + x) * 4;
      sr += temp[ii] - temp[oi];
      sg += temp[ii + 1] - temp[oi + 1];
      sb += temp[ii + 2] - temp[oi + 2];
      sa += temp[ii + 3] - temp[oi + 3];
    }
  }
}

/**
 * Box Blur filter (single separable box pass).
 */
export function applyBoxBlurFilter(source: ImageData, radius: number): ImageData {
  const { width, height, data } = source;
  if (radius < 1) return new ImageData(new Uint8ClampedArray(data), width, height);
  const out = new Uint8ClampedArray(data.length);
  boxBlurPass(data, out, width, height, radius);
  return new ImageData(out, width, height);
}

/**
 * Gaussian Blur filter (3-pass separable box blur closely matching true Gaussian sigma).
 */
export function applyGaussianBlurFilter(source: ImageData, radius: number): ImageData {
  const { width, height, data } = source;
  if (radius < 0.3) return new ImageData(new Uint8ClampedArray(data), width, height);
  const passR = Math.max(1, Math.round(radius * 0.58));
  let cur = new Uint8ClampedArray(data);
  let nxt = new Uint8ClampedArray(data.length);
  for (let i = 0; i < 3; i++) {
    boxBlurPass(cur, nxt, width, height, passR);
    const swap = cur;
    cur = nxt;
    nxt = swap;
  }
  return new ImageData(cur, width, height);
}

/**
 * Surface Blur filter (edge-preserving smoothing ideal for skin retouching & flat tones).
 */
export function applySurfaceBlurFilter(source: ImageData, radius: number, threshold: number): ImageData {
  const { width, height, data } = source;
  const r = Math.max(1, Math.min(8, Math.round(radius)));
  const thresh = Math.max(2, Math.min(255, threshold));
  const out = new Uint8ClampedArray(data.length);
  const invThresh = 1 / thresh;

  for (let y = 0; y < height; y++) {
    const yMin = Math.max(0, y - r);
    const yMax = Math.min(height - 1, y + r);
    for (let x = 0; x < width; x++) {
      const ci = (y * width + x) * 4;
      const cr = data[ci];
      const cg = data[ci + 1];
      const cb = data[ci + 2];
      let wr = 0, wg = 0, wb = 0;
      let tr = 0, tg = 0, tb = 0;

      const xMin = Math.max(0, x - r);
      const xMax = Math.min(width - 1, x + r);
      for (let ny = yMin; ny <= yMax; ny++) {
        const row = ny * width;
        for (let nx = xMin; nx <= xMax; nx++) {
          const ni = (row + nx) * 4;
          const dr = Math.abs(data[ni] - cr);
          const dg = Math.abs(data[ni + 1] - cg);
          const db = Math.abs(data[ni + 2] - cb);
          if (dr < thresh) {
            const w = 1 - dr * invThresh;
            tr += data[ni] * w;
            wr += w;
          }
          if (dg < thresh) {
            const w = 1 - dg * invThresh;
            tg += data[ni + 1] * w;
            wg += w;
          }
          if (db < thresh) {
            const w = 1 - db * invThresh;
            tb += data[ni + 2] * w;
            wb += w;
          }
        }
      }
      out[ci] = wr > 0 ? Math.round(tr / wr) : cr;
      out[ci + 1] = wg > 0 ? Math.round(tg / wg) : cg;
      out[ci + 2] = wb > 0 ? Math.round(tb / wb) : cb;
      out[ci + 3] = data[ci + 3];
    }
  }

  return new ImageData(out, width, height);
}

/**
 * High Pass filter (classic Photoshop detail isolation centered at mid-gray 128).
 */
export function applyHighPassFilter(source: ImageData, radius: number): ImageData {
  const blurred = applyGaussianBlurFilter(source, radius);
  const src = source.data;
  const blr = blurred.data;
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    out[i] = clampByte(src[i] - blr[i] + 128);
    out[i + 1] = clampByte(src[i + 1] - blr[i + 1] + 128);
    out[i + 2] = clampByte(src[i + 2] - blr[i + 2] + 128);
    out[i + 3] = src[i + 3];
  }
  return new ImageData(out, source.width, source.height);
}

/**
 * Morphological Minimum (erode) or Maximum (dilate) filter.
 */
function applyMorphFilter(source: ImageData, radius: number, isMax: boolean): ImageData {
  const { width, height, data } = source;
  const r = Math.max(1, Math.min(10, Math.round(radius)));
  const temp = new Uint8ClampedArray(data.length);
  const out = new Uint8ClampedArray(data.length);

  // Separable horizontal pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let vr = isMax ? 0 : 255;
      let vg = isMax ? 0 : 255;
      let vb = isMax ? 0 : 255;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let kx = x0; kx <= x1; kx++) {
        const idx = (row + kx) * 4;
        if (isMax) {
          if (data[idx] > vr) vr = data[idx];
          if (data[idx + 1] > vg) vg = data[idx + 1];
          if (data[idx + 2] > vb) vb = data[idx + 2];
        } else {
          if (data[idx] < vr) vr = data[idx];
          if (data[idx + 1] < vg) vg = data[idx + 1];
          if (data[idx + 2] < vb) vb = data[idx + 2];
        }
      }
      const oi = (row + x) * 4;
      temp[oi] = vr;
      temp[oi + 1] = vg;
      temp[oi + 2] = vb;
      temp[oi + 3] = data[oi + 3];
    }
  }

  // Separable vertical pass
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let vr = isMax ? 0 : 255;
      let vg = isMax ? 0 : 255;
      let vb = isMax ? 0 : 255;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(height - 1, y + r);
      for (let ky = y0; ky <= y1; ky++) {
        const idx = (ky * width + x) * 4;
        if (isMax) {
          if (temp[idx] > vr) vr = temp[idx];
          if (temp[idx + 1] > vg) vg = temp[idx + 1];
          if (temp[idx + 2] > vb) vb = temp[idx + 2];
        } else {
          if (temp[idx] < vr) vr = temp[idx];
          if (temp[idx + 1] < vg) vg = temp[idx + 1];
          if (temp[idx + 2] < vb) vb = temp[idx + 2];
        }
      }
      const oi = (y * width + x) * 4;
      out[oi] = vr;
      out[oi + 1] = vg;
      out[oi + 2] = vb;
      out[oi + 3] = temp[oi + 3];
    }
  }

  return new ImageData(out, width, height);
}

export function applyMinimumFilter(source: ImageData, radius: number): ImageData {
  return applyMorphFilter(source, radius, false);
}

export function applyMaximumFilter(source: ImageData, radius: number): ImageData {
  return applyMorphFilter(source, radius, true);
}

/**
 * Offset filter (wraps image pixels horizontally & vertically — great for seamless textures).
 */
export function applyOffsetFilter(source: ImageData, offsetX: number, offsetY: number): ImageData {
  const { width, height, data } = source;
  const ox = ((Math.round(offsetX) % width) + width) % width;
  const oy = ((Math.round(offsetY) % height) + height) % height;
  const out = new Uint8ClampedArray(data.length);

  for (let y = 0; y < height; y++) {
    const sy = (y - oy + height) % height;
    const dstRow = y * width;
    const srcRow = sy * width;
    for (let x = 0; x < width; x++) {
      const sx = (x - ox + width) % width;
      const si = (srcRow + sx) * 4;
      const di = (dstRow + x) * 4;
      out[di] = data[si];
      out[di + 1] = data[si + 1];
      out[di + 2] = data[si + 2];
      out[di + 3] = data[si + 3];
    }
  }

  return new ImageData(out, width, height);
}

/**
 * Fast O(N) separable box blur on a single Float32 channel.
 */
function boxBlurFloat(
  src: Float32Array,
  dst: Float32Array,
  temp: Float32Array,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.max(1, Math.min(20, Math.round(radius)));
  const win = r * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    let sum = 0;
    const row = y * width;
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

  // Vertical pass
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const cy = k < 0 ? 0 : k >= height ? height - 1 : k;
      sum += temp[cy * width + x];
    }
    for (let y = 0; y < height; y++) {
      dst[y * width + x] = sum / win;
      const oy = y - r < 0 ? 0 : y - r;
      const iy = y + r + 1 >= height ? height - 1 : y + r + 1;
      sum += temp[iy * width + x] - temp[oy * width + x];
    }
  }
}

/**
 * Edge-aware chroma blur guided by luminance Y (prevents color bleeding across edges).
 */
function blurChromaGuided(
  chroma: Float32Array,
  luma: Float32Array,
  dst: Float32Array,
  temp: Float32Array,
  width: number,
  height: number,
  radius: number,
  edgeSigma: number
): void {
  const r = Math.max(1, Math.min(10, Math.round(radius)));
  const invSigma2 = 1 / Math.max(4, edgeSigma * edgeSigma);
  const expLut = new Float32Array(256);
  for (let d = 0; d < 256; d++) {
    expLut[d] = Math.exp(-d * d * invSigma2);
  }

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const cy = luma[row + x];
      const x0 = x - r < 0 ? 0 : x - r;
      const x1 = x + r >= width ? width - 1 : x + r;
      let wSum = 0;
      let cSum = 0;
      for (let kx = x0; kx <= x1; kx++) {
        const dy = luma[row + kx] - cy;
        const ady = dy < 0 ? -dy : dy;
        const di = ady >= 255 ? 255 : ady | 0;
        const w = expLut[di];
        wSum += w;
        cSum += chroma[row + kx] * w;
      }
      temp[row + x] = wSum > 0 ? cSum / wSum : chroma[row + x];
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const y0 = y - r < 0 ? 0 : y - r;
    const y1 = y + r >= height ? height - 1 : y + r;
    for (let x = 0; x < width; x++) {
      const cy = luma[row + x];
      let wSum = 0;
      let cSum = 0;
      for (let ky = y0; ky <= y1; ky++) {
        const idx = ky * width + x;
        const dy = luma[idx] - cy;
        const ady = dy < 0 ? -dy : dy;
        const di = ady >= 255 ? 255 : ady | 0;
        const w = expLut[di];
        wSum += w;
        cSum += temp[idx] * w;
      }
      dst[row + x] = wSum > 0 ? cSum / wSum : temp[row + x];
    }
  }
}

/**
 * Adobe Camera Raw Detail Engine (YCbCr):
 * - Color Noise Reduction: edge-aware Cb/Cr smoothing (zero color blotches, keeps edges crisp)
 * - Noise Reduction: O(N) self-guided luminance variance filter (smooths ISO grain, preserves eyes/hair)
 * - Sharpening: adaptive halo-protected luminance unsharp mask with noise coring (zero RGB color fringes)
 */
export function applyCameraRaw(
  source: ImageData,
  params: CameraRawParams,
  scale = 1
): ImageData {
  const { width, height, data } = source;
  const n = width * height;

  if (
    params.sharpening <= 0 &&
    params.noiseReduction <= 0 &&
    params.colorNoiseReduction <= 0
  ) {
    return new ImageData(new Uint8ClampedArray(data), width, height);
  }

  const Y = new Float32Array(n);
  const Cb = new Float32Array(n);
  const Cr = new Float32Array(n);

  // Convert RGB → YCbCr (Rec. 601)
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    Y[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    Cb[i] = -0.168736 * r - 0.331264 * g + 0.5 * b;
    Cr[i] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }

  const temp = new Float32Array(n);
  let yWork = Y;
  let cbWork = Cb;
  let crWork = Cr;

  // 1. Color Noise Reduction (smooths chroma blotches without softening luma detail)
  if (params.colorNoiseReduction > 0) {
    const t = params.colorNoiseReduction / 100;
    const chromaR = Math.max(1, Math.round((1.5 + t * 5.0) * Math.max(0.55, scale)));
    const edgeSigma = 18 + (1 - t) * 14;
    const cbOut = new Float32Array(n);
    const crOut = new Float32Array(n);
    blurChromaGuided(Cb, Y, cbOut, temp, width, height, chromaR, edgeSigma);
    blurChromaGuided(Cr, Y, crOut, temp, width, height, chromaR, edgeSigma);
    const mix = Math.min(1, t * 1.15);
    const invMix = 1 - mix;
    for (let i = 0; i < n; i++) {
      cbWork[i] = Cb[i] * invMix + cbOut[i] * mix;
      crWork[i] = Cr[i] * invMix + crOut[i] * mix;
    }
  }

  // 2. Luminance Noise Reduction (O(N) self-guided filter: grain vanishes, sharp edges stay intact)
  if (params.noiseReduction > 0) {
    const t = params.noiseReduction / 100;
    const r = Math.max(1, Math.round((1 + t * 2.5) * Math.max(0.65, scale)));
    const meanY = new Float32Array(n);
    const sqY = new Float32Array(n);
    const meanSqY = new Float32Array(n);

    for (let i = 0; i < n; i++) sqY[i] = Y[i] * Y[i];
    boxBlurFloat(Y, meanY, temp, width, height, r);
    boxBlurFloat(sqY, meanSqY, temp, width, height, r);

    // Threshold grows quadratically with Noise Reduction slider
    const eps = 24 + t * t * 1650;
    const strength = Math.min(0.95, 0.2 + t * 0.75);
    const yOut = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const m = meanY[i];
      const variance = Math.max(0, meanSqY[i] - m * m);
      const edgeWeight = variance / (variance + eps);
      const filtered = m + edgeWeight * (Y[i] - m);
      yOut[i] = Y[i] * (1 - strength) + filtered * strength;
    }
    yWork = yOut;
  }

  // 3. Sharpening (luminance adaptive unsharp mask with noise coring & halo knee)
  if (params.sharpening > 0) {
    const s = params.sharpening / 100; // 0.0 to 1.5
    const rSharp = Math.max(1, Math.round(1.15 * Math.max(0.75, scale)));
    const blur1 = new Float32Array(n);
    const blur2 = new Float32Array(n);
    boxBlurFloat(yWork, blur1, temp, width, height, rSharp);
    boxBlurFloat(blur1, blur2, temp, width, height, rSharp);

    // Subtle noise coring increases automatically when Noise Reduction is active
    const coring = 0.8 + (params.noiseReduction / 100) * 3.8;
    const gain = s * 1.75;
    const haloKnee = 36;
    const yOut = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const rawDetail = yWork[i] - blur2[i];
      const absD = Math.abs(rawDetail);
      if (absD <= coring) {
        yOut[i] = yWork[i];
        continue;
      }
      const sign = rawDetail < 0 ? -1 : 1;
      const cored = (absD - coring);
      // Soft knee compresses harsh white/black halos on high-contrast edges
      const protectedDetail = sign * (cored / (1 + cored / haloKnee));
      // Slight shadow/highlight protection to keep tones clean like Adobe Camera Raw
      const lumaNorm = Math.max(0, Math.min(1, yWork[i] / 255));
      const toneMask = 0.55 + 0.45 * (4 * lumaNorm * (1 - lumaNorm));
      yOut[i] = yWork[i] + protectedDetail * gain * toneMask;
    }
    yWork = yOut;
  }

  // Convert YCbCr → RGB
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const y = yWork[i];
    const cb = cbWork[i];
    const cr = crWork[i];
    out[p] = clampByte(y + 1.402 * cr);
    out[p + 1] = clampByte(y - 0.344136 * cb - 0.714136 * cr);
    out[p + 2] = clampByte(y + 1.772 * cb);
    out[p + 3] = data[p + 3];
  }

  return new ImageData(out, width, height);
}
