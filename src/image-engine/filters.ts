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
  const windowSize = r * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    let sr = 0, sg = 0, sb = 0, sa = 0;
    const rowOffset = y * width;
    for (let k = -r; k <= r; k++) {
      const cx = k < 0 ? 0 : k >= width ? width - 1 : k;
      const idx = (rowOffset + cx) * 4;
      sr += src[idx];
      sg += src[idx + 1];
      sb += src[idx + 2];
      sa += src[idx + 3];
    }
    for (let x = 0; x < width; x++) {
      const idx = (rowOffset + x) * 4;
      temp[idx] = sr / windowSize;
      temp[idx + 1] = sg / windowSize;
      temp[idx + 2] = sb / windowSize;
      temp[idx + 3] = sa / windowSize;

      const outX = x - r < 0 ? 0 : x - r;
      const inX = x + r + 1 >= width ? width - 1 : x + r + 1;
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
      const cy = k < 0 ? 0 : k >= height ? height - 1 : k;
      const idx = (cy * width + x) * 4;
      sr += temp[idx];
      sg += temp[idx + 1];
      sb += temp[idx + 2];
      sa += temp[idx + 3];
    }
    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      dst[idx] = sr / windowSize;
      dst[idx + 1] = sg / windowSize;
      dst[idx + 2] = sb / windowSize;
      dst[idx + 3] = sa / windowSize;

      const outY = y - r < 0 ? 0 : y - r;
      const inY = y + r + 1 >= height ? height - 1 : y + r + 1;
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
 * Edge-preserving bilateral-lite 3x3 noise reduction.
 */
function applyNoiseReduction(src: Uint8ClampedArray, width: number, height: number, strength: number): Uint8ClampedArray<ArrayBuffer> {
  const dst = new Uint8ClampedArray(src.length);
  const threshold = 10 + strength * 0.65;
  const blend = Math.min(1, strength / 100);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const cr = src[idx];
      const cg = src[idx + 1];
      const cb = src[idx + 2];
      const ca = src[idx + 3];

      let sumR = cr, sumG = cg, sumB = cb, count = 1;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const nIdx = (ny * width + nx) * 4;
          const diff =
            Math.abs(src[nIdx] - cr) +
            Math.abs(src[nIdx + 1] - cg) +
            Math.abs(src[nIdx + 2] - cb);
          if (diff <= threshold * 3) {
            sumR += src[nIdx];
            sumG += src[nIdx + 1];
            sumB += src[nIdx + 2];
            count++;
          }
        }
      }

      dst[idx] = clampByte(cr * (1 - blend) + (sumR / count) * blend);
      dst[idx + 1] = clampByte(cg * (1 - blend) + (sumG / count) * blend);
      dst[idx + 2] = clampByte(cb * (1 - blend) + (sumB / count) * blend);
      dst[idx + 3] = ca;
    }
  }

  return dst;
}

/**
 * Unsharp-mask sharpening using a 3x3 neighbor average.
 */
function applySharpness(src: Uint8ClampedArray, width: number, height: number, amount: number): Uint8ClampedArray<ArrayBuffer> {
  const dst = new Uint8ClampedArray(src.length);
  const k = (amount / 100) * 1.65;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (y === 0 || x === 0 || y === height - 1 || x === width - 1) {
        dst[idx] = src[idx];
        dst[idx + 1] = src[idx + 1];
        dst[idx + 2] = src[idx + 2];
        dst[idx + 3] = src[idx + 3];
        continue;
      }

      const up = ((y - 1) * width + x) * 4;
      const dn = ((y + 1) * width + x) * 4;
      const lf = (y * width + (x - 1)) * 4;
      const rt = (y * width + (x + 1)) * 4;

      for (let c = 0; c < 3; c++) {
        const center = src[idx + c];
        const avg = (src[up + c] + src[dn + c] + src[lf + c] + src[rt + c]) * 0.25;
        dst[idx + c] = clampByte(center + (center - avg) * k * 2.2);
      }
      dst[idx + 3] = src[idx + 3];
    }
  }

  return dst;
}

/**
 * Main non-destructive pixel pipeline. Returns a fresh ImageData copy.
 */
export function applyAdjustmentsToImageData(source: ImageData, adj: ImageAdjustments): ImageData {
  const { width, height } = source;
  if (areAdjustmentsNeutral(adj)) {
    return new ImageData(new Uint8ClampedArray(source.data), width, height);
  }

  let data = new Uint8ClampedArray(source.data);

  // Per-pixel color transforms
  const brightnessOffset = adj.brightness * 2.1;
  const exposureMult = Math.pow(2, adj.exposure / 65);
  const contrastVal = adj.contrast * 2.0;
  const contrastFactor = (259 * (contrastVal + 255)) / (255 * (259 - contrastVal));
  const satFactor = 1 + adj.saturation / 100;
  const tempShift = adj.temperature * 0.65;
  const hasHue = adj.hue !== 0;
  const hueMat = hasHue ? buildHueMatrix(adj.hue) : null;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    // Exposure
    if (adj.exposure !== 0) {
      r *= exposureMult;
      g *= exposureMult;
      b *= exposureMult;
    }

    // Brightness
    if (adj.brightness !== 0) {
      r += brightnessOffset;
      g += brightnessOffset;
      b += brightnessOffset;
    }

    // Contrast
    if (adj.contrast !== 0) {
      r = contrastFactor * (r - 128) + 128;
      g = contrastFactor * (g - 128) + 128;
      b = contrastFactor * (b - 128) + 128;
    }

    // Temperature
    if (adj.temperature !== 0) {
      r += tempShift;
      g += tempShift * 0.12;
      b -= tempShift;
    }

    // Saturation
    if (adj.saturation !== 0) {
      const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = gray + (r - gray) * satFactor;
      g = gray + (g - gray) * satFactor;
      b = gray + (b - gray) * satFactor;
    }

    // Hue rotation
    if (hueMat) {
      const nr = r * hueMat[0] + g * hueMat[1] + b * hueMat[2];
      const ng = r * hueMat[3] + g * hueMat[4] + b * hueMat[5];
      const nb = r * hueMat[6] + g * hueMat[7] + b * hueMat[8];
      r = nr;
      g = ng;
      b = nb;
    }

    // Grayscale
    if (adj.grayscale) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = g = b = lum;
    }

    // Sepia
    if (adj.sepia) {
      const sr = r * 0.393 + g * 0.769 + b * 0.189;
      const sg = r * 0.349 + g * 0.686 + b * 0.168;
      const sb = r * 0.272 + g * 0.534 + b * 0.131;
      r = sr;
      g = sg;
      b = sb;
    }

    // Black & White Threshold
    if (adj.bwEnabled) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const bw = lum >= adj.bwThreshold ? 255 : 0;
      r = g = b = bw;
    }

    data[i] = clampByte(r);
    data[i + 1] = clampByte(g);
    data[i + 2] = clampByte(b);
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
