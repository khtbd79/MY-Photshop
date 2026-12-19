import type { CropRect } from '../types';

export interface SignatureOptions {
  whiteBgThreshold: number; // 120 to 250 — pixels brighter than this snap to pure white
  bwMode: boolean; // convert ink to crisp black & white
  inkThreshold: number; // 60 to 230
  inkDarkness: number; // 0 to 100
  despeckle: boolean;
}

/**
 * Clean a scanned or photographed signature:
 * flattens uneven paper lighting to crisp pure white and sharpens ink strokes.
 */
export function processSignatureImage(source: ImageData, options: SignatureOptions): ImageData {
  const { width, height } = source;
  const dst = new Uint8ClampedArray(source.data);

  for (let i = 0; i < dst.length; i += 4) {
    const r = dst[i];
    const g = dst[i + 1];
    const b = dst[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (options.bwMode) {
      const isInk = lum < options.inkThreshold;
      const val = isInk ? 0 : 255;
      dst[i] = val;
      dst[i + 1] = val;
      dst[i + 2] = val;
      dst[i + 3] = 255;
    } else if (lum >= options.whiteBgThreshold) {
      dst[i] = 255;
      dst[i + 1] = 255;
      dst[i + 2] = 255;
      dst[i + 3] = 255;
    } else {
      // Darken ink smoothly while keeping original ink hue (e.g., blue pen)
      const factor = Math.max(0.15, 1 - (options.inkDarkness / 100) * 0.72);
      dst[i] = Math.round(r * factor);
      dst[i + 1] = Math.round(g * factor);
      dst[i + 2] = Math.round(b * factor);
      dst[i + 3] = 255;
    }
  }

  if (options.despeckle) {
    const cleaned = new Uint8ClampedArray(dst);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * 4;
        const lum = 0.299 * dst[idx] + 0.587 * dst[idx + 1] + 0.114 * dst[idx + 2];
        if (lum < 210) {
          let whiteNeighbors = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nIdx = ((y + dy) * width + (x + dx)) * 4;
              const nLum = 0.299 * dst[nIdx] + 0.587 * dst[nIdx + 1] + 0.114 * dst[nIdx + 2];
              if (nLum > 240) whiteNeighbors++;
            }
          }
          if (whiteNeighbors >= 7) {
            cleaned[idx] = 255;
            cleaned[idx + 1] = 255;
            cleaned[idx + 2] = 255;
          }
        }
      }
    }
    return new ImageData(cleaned, width, height);
  }

  return new ImageData(dst, width, height);
}

/**
 * Detect tight bounding box around non-white ink strokes with optional padding.
 */
export function detectSignatureBounds(source: ImageData, paddingPx = 12): CropRect {
  const { width, height, data } = source;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (data[i + 3] > 20 && lum < 235) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }

  if (!found) {
    return { x: 0, y: 0, width, height };
  }

  const x = Math.max(0, minX - paddingPx);
  const y = Math.max(0, minY - paddingPx);
  const w = Math.min(width - x, maxX - minX + paddingPx * 2 + 1);
  const h = Math.min(height - y, maxY - minY + paddingPx * 2 + 1);

  return { x, y, width: Math.max(10, w), height: Math.max(10, h) };
}
