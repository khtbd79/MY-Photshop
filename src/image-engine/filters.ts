import type { ImageAdjustments } from '../types';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Checks whether all adjustments are at neutral default values.
 */
export function areAdjustmentsNeutral(adj: ImageAdjustments): boolean {
  return (
    adj.brightness === 0 &&
    adj.contrast === 0 &&
    adj.saturation === 0 &&
    adj.hue === 0 &&
    adj.exposure === 0 &&
    adj.temperature === 0 &&
    adj.sharpness === 0 &&
    adj.blur === 0 &&
    adj.noiseReduction === 0 &&
    !adj.grayscale &&
    !adj.sepia &&
    !adj.bwEnabled
  );
}

/**
 * Apply RGB hue rotation matrix (3x3 orthonormal approximation).
 */
function buildHueMatrix(deg: number): number[] {
  const rad = (deg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  return [
    cosA + (1 - cosA) / 3,
    (1 - cosA) / 3 - Math.sqrt(1 / 3) * sinA,
    (1 - cosA) / 3 + Math.sqrt(1 / 3) * sinA,
    (1 - cosA) / 3 + Math.sqrt(1 / 3) * sinA,
    cosA + (1 - cosA) / 3,
    (1 - cosA) / 3 - Math.sqrt(1 / 3) * sinA,
    (1 - cosA) / 3 - Math.sqrt(1 / 3) * sinA,
    (1 - cosA) / 3 + Math.sqrt(1 / 3) * sinA,
    cosA + (1 - cosA) / 3,
  ];
}

/**
 * Fast separable horizontal/vertical box blur for smooth offline blur.
 */
function applyBoxBlur(src: Uint8ClampedArray, width: number, height: number, radius: number): Uint8ClampedArray<ArrayBuffer> {
  const r = Math.max(1, Math.min(20, Math.round(radius)));
  const temp = new Uint8ClampedArray(src.length);
  const dst = new Uint8ClampedArray(src.length);
  const invWindow = 1 / (r * 2 + 1);
  const maxX = width - 1;
  const maxY = height - 1;

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    let sr = 0, sg = 0, sb = 0, sa = 0;
    const rowOffset = y * width;
    for (let k = -r; k <= r; k++) {
      const cx = k < 0 ? 0 : k >= width ? maxX : k;
      const idx = (rowOffset + cx) * 4;
      sr += src[idx];
      sg += src[idx + 1];
      sb += src[idx + 2];
      sa += src[idx + 3];
    }
    for (let x = 0; x < width; x++) {
      const idx = (rowOffset + x) * 4;
      temp[idx] = sr * invWindow;
      temp[idx + 1] = sg * invWindow;
      temp[idx + 2] = sb * invWindow;
      temp[idx + 3] = sa * invWindow;

      const outX = x - r < 0 ? 0 : x - r;
      const inX = x + r + 1 >= width ? maxX : x + r + 1;
      const outIdx = (rowOffset + outX) * 4;
      const inIdx = (rowOffset + inX) * 4;
      sr += src[inIdx] - src[outIdx];
      sg += src[inIdx + 1] - src[outIdx + 1];
      sb += src[inIdx + 2] - src[outIdx + 2];
      sa += src[inIdx + 3] - src[outIdx + 3];
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x++) {
    let sr = 0, sg = 0, sb = 0, sa = 0;
    for (let k = -r; k <= r; k++) {
      const cy = k < 0 ? 0 : k >= height ? maxY : k;
      const idx = (cy * width + x) * 4;
      sr += temp[idx];
      sg += temp[idx + 1];
      sb += temp[idx + 2];
      sa += temp[idx + 3];
    }
    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      dst[idx] = sr * invWindow;
      dst[idx + 1] = sg * invWindow;
      dst[idx + 2] = sb * invWindow;
      dst[idx + 3] = sa * invWindow;

      const outY = y - r < 0 ? 0 : y - r;
      const inY = y + r + 1 >= height ? maxY : y + r + 1;
      const outIdx = (outY * width + x) * 4;
      const inIdx = (inY * width + x) * 4;
      sr += temp[inIdx] - temp[outIdx];
      sg += temp[inIdx + 1] - temp[outIdx + 1];
      sb += temp[inIdx + 2] - temp[outIdx + 2];
      sa += temp[inIdx + 3] - temp[outIdx + 3];
    }
  }

  return dst;
}

/**
 * Edge-preserving bilateral-lite 3x3 noise reduction (fast inline clamping).
 */
function applyNoiseReduction(src: Uint8ClampedArray, width: number, height: number, strength: number): Uint8ClampedArray<ArrayBuffer> {
  const dst = new Uint8ClampedArray(src.length);
  const thr3 = (10 + strength * 0.65) * 3;
  const blend = strength >= 100 ? 1 : strength * 0.01;
  const invBlend = 1 - blend;
  const stride = width * 4;

  for (let y = 0; y < height; y++) {
    const rowOff = y * stride;
    const hasUp = y > 0;
    const hasDn = y < height - 1;
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x * 4;
      const cr = src[idx];
      const cg = src[idx + 1];
      const cb = src[idx + 2];
      const ca = src[idx + 3];

      let sumR = cr, sumG = cg, sumB = cb, count = 1;
      for (let dy = hasUp ? -1 : 0; dy <= (hasDn ? 1 : 0); dy++) {
        const nRow = (y + dy) * stride;
        const x0 = x > 0 ? x - 1 : 0;
        const x1 = x < width - 1 ? x + 1 : width - 1;
        for (let nx = x0; nx <= x1; nx++) {
          if (dy === 0 && nx === x) continue;
          const nIdx = nRow + nx * 4;
          const dr = src[nIdx] - cr;
          const dg = src[nIdx + 1] - cg;
          const db = src[nIdx + 2] - cb;
          const diff = (dr < 0 ? -dr : dr) + (dg < 0 ? -dg : dg) + (db < 0 ? -db : db);
          if (diff <= thr3) {
            sumR += src[nIdx];
            sumG += src[nIdx + 1];
            sumB += src[nIdx + 2];
            count++;
          }
        }
      }

      const invC = 1 / count;
      const nr = cr * invBlend + sumR * invC * blend;
      const ng = cg * invBlend + sumG * invC * blend;
      const nb = cb * invBlend + sumB * invC * blend;
      dst[idx] = nr <= 0 ? 0 : nr >= 255 ? 255 : (nr + 0.5) | 0;
      dst[idx + 1] = ng <= 0 ? 0 : ng >= 255 ? 255 : (ng + 0.5) | 0;
      dst[idx + 2] = nb <= 0 ? 0 : nb >= 255 ? 255 : (nb + 0.5) | 0;
      dst[idx + 3] = ca;
    }
  }

  return dst;
}

/**
 * Unsharp-mask sharpening using a 3x3 neighbor average (fast inline clamping).
 */
function applySharpness(src: Uint8ClampedArray, width: number, height: number, amount: number): Uint8ClampedArray<ArrayBuffer> {
  const dst = new Uint8ClampedArray(src.length);
  const k = (amount / 100) * 1.65 * 2.2;
  const stride = width * 4;

  // Copy top & bottom border rows fast
  dst.set(src.subarray(0, stride), 0);
  if (height > 1) {
    const lastRow = (height - 1) * stride;
    dst.set(src.subarray(lastRow, lastRow + stride), lastRow);
  }

  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * stride;
    // Left border pixel
    dst[rowOff] = src[rowOff];
    dst[rowOff + 1] = src[rowOff + 1];
    dst[rowOff + 2] = src[rowOff + 2];
    dst[rowOff + 3] = src[rowOff + 3];

    for (let x = 1; x < width - 1; x++) {
      const idx = rowOff + x * 4;
      const up = idx - stride;
      const dn = idx + stride;
      const lf = idx - 4;
      const rt = idx + 4;

      const cr = src[idx];
      const cg = src[idx + 1];
      const cb = src[idx + 2];
      const nr = cr + (cr - (src[up] + src[dn] + src[lf] + src[rt]) * 0.25) * k;
      const ng = cg + (cg - (src[up + 1] + src[dn + 1] + src[lf + 1] + src[rt + 1]) * 0.25) * k;
      const nb = cb + (cb - (src[up + 2] + src[dn + 2] + src[lf + 2] + src[rt + 2]) * 0.25) * k;
      dst[idx] = nr <= 0 ? 0 : nr >= 255 ? 255 : (nr + 0.5) | 0;
      dst[idx + 1] = ng <= 0 ? 0 : ng >= 255 ? 255 : (ng + 0.5) | 0;
      dst[idx + 2] = nb <= 0 ? 0 : nb >= 255 ? 255 : (nb + 0.5) | 0;
      dst[idx + 3] = src[idx + 3];
    }

    // Right border pixel
    const rIdx = rowOff + (width - 1) * 4;
    dst[rIdx] = src[rIdx];
    dst[rIdx + 1] = src[rIdx + 1];
    dst[rIdx + 2] = src[rIdx + 2];
    dst[rIdx + 3] = src[rIdx + 3];
  }

  return dst;
}

/**
 * Main non-destructive pixel pipeline. Returns a fresh ImageData copy.
 * Uses a precomputed 256-entry LUT for 1D tone transforms and fast inline clamping
 * so slider previews stay silky-smooth at 60fps.
 */
export function applyAdjustmentsToImageData(source: ImageData, adj: ImageAdjustments): ImageData {
  const { width, height } = source;
  const srcData = source.data;
  if (areAdjustmentsNeutral(adj)) {
    return new ImageData(new Uint8ClampedArray(srcData), width, height);
  }

  const len = srcData.length;
  let data: Uint8ClampedArray<ArrayBuffer> = new Uint8ClampedArray(len);

  const hasExp = adj.exposure !== 0;
  const hasBri = adj.brightness !== 0;
  const hasCon = adj.contrast !== 0;
  const hasTemp = adj.temperature !== 0;
  const hasSat = adj.saturation !== 0;
  const hasHue = adj.hue !== 0;
  const hasGray = adj.grayscale;
  const hasSepia = adj.sepia;
  const hasBw = adj.bwEnabled;

  // Build fast 256-entry LUT for combined exposure -> brightness -> contrast
  const hasLut = hasExp || hasBri || hasCon;
  const hasPostLut = hasTemp || hasSat || hasHue || hasGray || hasSepia || hasBw;

  if (hasLut) {
    const exposureMult = hasExp ? Math.pow(2, adj.exposure / 65) : 1;
    const brightnessOffset = adj.brightness * 2.1;
    const contrastVal = adj.contrast * 2.0;
    const contrastFactor = hasCon ? (259 * (contrastVal + 255)) / (255 * (259 - contrastVal)) : 1;

    if (!hasPostLut) {
      // Ultra-fast LUT-only path (zero float ops per pixel)
      const lut = new Uint8Array(256);
      for (let v = 0; v < 256; v++) {
        let c = v;
        if (hasExp) c *= exposureMult;
        if (hasBri) c += brightnessOffset;
        if (hasCon) c = contrastFactor * (c - 128) + 128;
        lut[v] = c <= 0 ? 0 : c >= 255 ? 255 : (c + 0.5) | 0;
      }
      for (let i = 0; i < len; i += 4) {
        data[i] = lut[srcData[i]];
        data[i + 1] = lut[srcData[i + 1]];
        data[i + 2] = lut[srcData[i + 2]];
        data[i + 3] = srcData[i + 3];
      }
    } else {
      const lutF = new Float32Array(256);
      for (let v = 0; v < 256; v++) {
        let c = v;
        if (hasExp) c *= exposureMult;
        if (hasBri) c += brightnessOffset;
        if (hasCon) c = contrastFactor * (c - 128) + 128;
        lutF[v] = c;
      }
      const satFactor = 1 + adj.saturation / 100;
      const tempShift = adj.temperature * 0.65;
      const tempG = tempShift * 0.12;
      const hueMat = hasHue ? buildHueMatrix(adj.hue) : null;
      const h0 = hueMat ? hueMat[0] : 0;
      const h1 = hueMat ? hueMat[1] : 0;
      const h2 = hueMat ? hueMat[2] : 0;
      const h3 = hueMat ? hueMat[3] : 0;
      const h4 = hueMat ? hueMat[4] : 0;
      const h5 = hueMat ? hueMat[5] : 0;
      const h6 = hueMat ? hueMat[6] : 0;
      const h7 = hueMat ? hueMat[7] : 0;
      const h8 = hueMat ? hueMat[8] : 0;
      const bwThr = adj.bwThreshold;

      for (let i = 0; i < len; i += 4) {
        let r = lutF[srcData[i]];
        let g = lutF[srcData[i + 1]];
        let b = lutF[srcData[i + 2]];

        if (hasTemp) {
          r += tempShift;
          g += tempG;
          b -= tempShift;
        }
        if (hasSat) {
          const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          r = gray + (r - gray) * satFactor;
          g = gray + (g - gray) * satFactor;
          b = gray + (b - gray) * satFactor;
        }
        if (hueMat) {
          const nr = r * h0 + g * h1 + b * h2;
          const ng = r * h3 + g * h4 + b * h5;
          const nb = r * h6 + g * h7 + b * h8;
          r = nr;
          g = ng;
          b = nb;
        }
        if (hasGray) {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          r = g = b = lum;
        }
        if (hasSepia) {
          const sr = r * 0.393 + g * 0.769 + b * 0.189;
          const sg = r * 0.349 + g * 0.686 + b * 0.168;
          const sb = r * 0.272 + g * 0.534 + b * 0.131;
          r = sr;
          g = sg;
          b = sb;
        }
        if (hasBw) {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          r = g = b = lum >= bwThr ? 255 : 0;
        }

        data[i] = r <= 0 ? 0 : r >= 255 ? 255 : (r + 0.5) | 0;
        data[i + 1] = g <= 0 ? 0 : g >= 255 ? 255 : (g + 0.5) | 0;
        data[i + 2] = b <= 0 ? 0 : b >= 255 ? 255 : (b + 0.5) | 0;
        data[i + 3] = srcData[i + 3];
      }
    }
  } else if (hasPostLut) {
    const satFactor = 1 + adj.saturation / 100;
    const tempShift = adj.temperature * 0.65;
    const tempG = tempShift * 0.12;
    const hueMat = hasHue ? buildHueMatrix(adj.hue) : null;
    const h0 = hueMat ? hueMat[0] : 0;
    const h1 = hueMat ? hueMat[1] : 0;
    const h2 = hueMat ? hueMat[2] : 0;
    const h3 = hueMat ? hueMat[3] : 0;
    const h4 = hueMat ? hueMat[4] : 0;
    const h5 = hueMat ? hueMat[5] : 0;
    const h6 = hueMat ? hueMat[6] : 0;
    const h7 = hueMat ? hueMat[7] : 0;
    const h8 = hueMat ? hueMat[8] : 0;
    const bwThr = adj.bwThreshold;

    for (let i = 0; i < len; i += 4) {
      let r = srcData[i];
      let g = srcData[i + 1];
      let b = srcData[i + 2];

      if (hasTemp) {
        r += tempShift;
        g += tempG;
        b -= tempShift;
      }
      if (hasSat) {
        const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = gray + (r - gray) * satFactor;
        g = gray + (g - gray) * satFactor;
        b = gray + (b - gray) * satFactor;
      }
      if (hueMat) {
        const nr = r * h0 + g * h1 + b * h2;
        const ng = r * h3 + g * h4 + b * h5;
        const nb = r * h6 + g * h7 + b * h8;
        r = nr;
        g = ng;
        b = nb;
      }
      if (hasGray) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = lum;
      }
      if (hasSepia) {
        const sr = r * 0.393 + g * 0.769 + b * 0.189;
        const sg = r * 0.349 + g * 0.686 + b * 0.168;
        const sb = r * 0.272 + g * 0.534 + b * 0.131;
        r = sr;
        g = sg;
        b = sb;
      }
      if (hasBw) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = lum >= bwThr ? 255 : 0;
      }

      data[i] = r <= 0 ? 0 : r >= 255 ? 255 : (r + 0.5) | 0;
      data[i + 1] = g <= 0 ? 0 : g >= 255 ? 255 : (g + 0.5) | 0;
      data[i + 2] = b <= 0 ? 0 : b >= 255 ? 255 : (b + 0.5) | 0;
      data[i + 3] = srcData[i + 3];
    }
  } else {
    data.set(srcData);
  }

  // Spatial filters
  if (adj.noiseReduction > 0) {
    data = applyNoiseReduction(data, width, height, adj.noiseReduction);
  }

  if (adj.blur > 0) {
    data = applyBoxBlur(data, width, height, adj.blur);
  }

  if (adj.sharpness > 0) {
    data = applySharpness(data, width, height, adj.sharpness);
  }

  return new ImageData(data, width, height);
}

/**
 * Computes automatic brightness adjustment delta based on mean luminance.
 */
export function computeAutoBrightness(imageData: ImageData): number {
  const data = imageData.data;
  const step = Math.max(1, Math.floor(data.length / 4 / 20000));
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4 * step) {
    if (data[i + 3] < 20) continue;
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    count++;
  }
  if (count === 0) return 0;
  const mean = sum / count;
  const target = 132; // balanced portrait luminance
  const delta = Math.max(-55, Math.min(55, Math.round((target - mean) / 2.1)));
  return delta;
}

/**
 * Computes automatic contrast stretch directly on ImageData pixels using 1st/99th percentile.
 */
export function applyAutoContrastStretch(imageData: ImageData): ImageData {
  const src = imageData.data;
  const hist = new Uint32Array(256);
  let total = 0;

  for (let i = 0; i < src.length; i += 4) {
    if (src[i + 3] < 20) continue;
    const lum = Math.min(255, Math.max(0, Math.round(0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2])));
    hist[lum]++;
    total++;
  }

  if (total === 0) {
    return new ImageData(new Uint8ClampedArray(src), imageData.width, imageData.height);
  }

  const lowCut = total * 0.01;
  const highCut = total * 0.99;
  let cumulative = 0;
  let low = 0;
  let high = 255;

  for (let v = 0; v < 256; v++) {
    cumulative += hist[v];
    if (cumulative >= lowCut) {
      low = v;
      break;
    }
  }

  cumulative = 0;
  for (let v = 255; v >= 0; v--) {
    cumulative += hist[v];
    if (cumulative >= total - highCut) {
      high = v;
      break;
    }
  }

  const range = Math.max(10, high - low);
  const dst = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    dst[i] = clampByte(((src[i] - low) * 255) / range);
    dst[i + 1] = clampByte(((src[i + 1] - low) * 255) / range);
    dst[i + 2] = clampByte(((src[i + 2] - low) * 255) / range);
    dst[i + 3] = src[i + 3];
  }

  return new ImageData(dst, imageData.width, imageData.height);
}

/**
 * Gray-world automatic color balance correction.
 */
export function applyAutoColorBalance(imageData: ImageData): ImageData {
  const src = imageData.data;
  let sr = 0, sg = 0, sb = 0, count = 0;
  const step = Math.max(1, Math.floor(src.length / 4 / 30000));

  for (let i = 0; i < src.length; i += 4 * step) {
    if (src[i + 3] < 20) continue;
    sr += src[i];
    sg += src[i + 1];
    sb += src[i + 2];
    count++;
  }

  if (count === 0) {
    return new ImageData(new Uint8ClampedArray(src), imageData.width, imageData.height);
  }

  const mr = Math.max(1, sr / count);
  const mg = Math.max(1, sg / count);
  const mb = Math.max(1, sb / count);
  const avg = (mr + mg + mb) / 3;

  // Blend 65% strength so warm/cool skin tones remain natural
  const gr = 1 + (avg / mr - 1) * 0.65;
  const gg = 1 + (avg / mg - 1) * 0.65;
  const gb = 1 + (avg / mb - 1) * 0.65;

  const dst = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    dst[i] = clampByte(src[i] * gr);
    dst[i + 1] = clampByte(src[i + 1] * gg);
    dst[i + 2] = clampByte(src[i + 2] * gb);
    dst[i + 3] = src[i + 3];
  }

  return new ImageData(dst, imageData.width, imageData.height);
}

/**
 * Invert RGB channels (Ctrl+I), preserving alpha.
 */
export function invertImageData(source: ImageData): ImageData {
  const src = source.data;
  const dst = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    dst[i] = 255 - src[i];
    dst[i + 1] = 255 - src[i + 1];
    dst[i + 2] = 255 - src[i + 2];
    dst[i + 3] = src[i + 3];
  }
  return new ImageData(dst, source.width, source.height);
}

/**
 * Convert image to Grayscale / Desaturate (Shift+Ctrl+U), preserving alpha.
 */
export function desaturateImageData(source: ImageData): ImageData {
  const src = source.data;
  const dst = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const lum = clampByte(0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]);
    dst[i] = lum;
    dst[i + 1] = lum;
    dst[i + 2] = lum;
    dst[i + 3] = src[i + 3];
  }
  return new ImageData(dst, source.width, source.height);
}

/**
 * Posterize RGB channels to a specified number of tone levels (default 4).
 */
export function posterizeImageData(source: ImageData, levels = 4): ImageData {
  const src = source.data;
  const dst = new Uint8ClampedArray(src.length);
  const lv = Math.max(2, Math.min(32, Math.round(levels)));
  const step = 255 / (lv - 1);
  for (let i = 0; i < src.length; i += 4) {
    dst[i] = clampByte(Math.round(Math.round(src[i] / step) * step));
    dst[i + 1] = clampByte(Math.round(Math.round(src[i + 1] / step) * step));
    dst[i + 2] = clampByte(Math.round(Math.round(src[i + 2] / step) * step));
    dst[i + 3] = src[i + 3];
  }
  return new ImageData(dst, source.width, source.height);
}

/**
 * Convert image to 1-bit Bitmap (pure black & white threshold).
 */
export function bitmapImageData(source: ImageData, threshold = 128): ImageData {
  const src = source.data;
  const dst = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const lum = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
    const v = lum >= threshold ? 255 : 0;
    dst[i] = v;
    dst[i + 1] = v;
    dst[i + 2] = v;
    dst[i + 3] = src[i + 3];
  }
  return new ImageData(dst, source.width, source.height);
}

/**
 * Convert an RGB color (0..255) to printable CMYK ink percentages (0..100).
 */
export function rgbToCmyk(r: number, g: number, b: number): { c: number; m: number; y: number; k: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);
  if (k >= 0.9999) {
    return { c: 0, m: 0, y: 0, k: 100 };
  }
  const c = (1 - rn - k) / (1 - k);
  const m = (1 - gn - k) / (1 - k);
  const y = (1 - bn - k) / (1 - k);
  return {
    c: Math.round(c * 100),
    m: Math.round(m * 100),
    y: Math.round(y * 100),
    k: Math.round(k * 100),
  };
}

/**
 * Convert CMYK ink percentages (0..100) back to screen RGB using a subtractive
 * CMYK print-gamut model inspired by coated offset presses (SWOP).
 */
export function cmykToRgb(cPct: number, mPct: number, yPct: number, kPct: number): { r: number; g: number; b: number } {
  const c = Math.max(0, Math.min(1, cPct / 100));
  const m = Math.max(0, Math.min(1, mPct / 100));
  const y = Math.max(0, Math.min(1, yPct / 100));
  const k = Math.max(0, Math.min(1, kPct / 100));

  // Subtractive ink primaries (coated press cannot reproduce pure electric RGB neon)
  const inkR = 1 - (c * 0.86 + m * 0.08 + y * 0.02 + k * 0.92);
  const inkG = 1 - (c * 0.22 + m * 0.82 + y * 0.08 + k * 0.92);
  const inkB = 1 - (c * 0.06 + m * 0.28 + y * 0.86 + k * 0.92);

  // Paper white ceiling & gentle dot-gain shadow curve
  const mapChannel = (v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    const lifted = 0.03 + clamped * 0.965; // realistic coated paper black point / white point
    return clampByte(lifted * 255);
  };

  return {
    r: mapChannel(inkR),
    g: mapChannel(inkG),
    b: mapChannel(inkB),
  };
}

/**
 * Convert an ImageData buffer through real CMYK ink separation and print-gamut proof.
 * Produces the characteristic Photoshop RGB -> CMYK gamut shift (muted neon blues/greens/magentas).
 */
export function applyCmykGamutProof(source: ImageData): ImageData {
  const src = source.data;
  const dst = new Uint8ClampedArray(src.length);

  for (let i = 0; i < src.length; i += 4) {
    const r = src[i];
    const g = src[i + 1];
    const b = src[i + 2];

    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const k = 1 - Math.max(rn, gn, bn);

    if (k >= 0.9999) {
      // Rich press black point (never pure digital 0,0,0)
      dst[i] = 10;
      dst[i + 1] = 10;
      dst[i + 2] = 10;
      dst[i + 3] = src[i + 3];
      continue;
    }

    const c = (1 - rn - k) / (1 - k);
    const m = (1 - gn - k) / (1 - k);
    const y = (1 - bn - k) / (1 - k);

    // Apply coated offset ink absorption & gamut compression
    const pR = Math.max(0, Math.min(1, 1 - (c * 0.87 + m * 0.07 + y * 0.02 + k * 0.91)));
    const pG = Math.max(0, Math.min(1, 1 - (c * 0.21 + m * 0.83 + y * 0.06 + k * 0.91)));
    const pB = Math.max(0, Math.min(1, 1 - (c * 0.05 + m * 0.26 + y * 0.87 + k * 0.91)));

    // Keep white background crisp white while softening saturated RGB primaries
    const isNearWhite = rn > 0.985 && gn > 0.985 && bn > 0.985;
    if (isNearWhite) {
      dst[i] = r;
      dst[i + 1] = g;
      dst[i + 2] = b;
    } else {
      dst[i] = clampByte((0.025 + pR * 0.97) * 255);
      dst[i + 1] = clampByte((0.025 + pG * 0.97) * 255);
      dst[i + 2] = clampByte((0.025 + pB * 0.97) * 255);
    }
    dst[i + 3] = src[i + 3];
  }

  return new ImageData(dst, source.width, source.height);
}
