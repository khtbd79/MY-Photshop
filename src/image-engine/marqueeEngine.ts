import type { CropRect, MarqueeOp } from '../types';

export interface SelectionMask {
  width: number;
  height: number;
  /** Per-pixel selection alpha 0..255 (supports feathering & anti-aliasing) */
  data: Uint8Array;
  /** Tight bounding box of pixels with alpha > 0, or null if empty */
  bounds: CropRect | null;
}

const edgeCache = new WeakMap<SelectionMask, Uint32Array>();

function clampInt(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function computeSelectionBounds(data: Uint8Array, width: number, height: number): CropRect | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (data[row + x] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

/** Fast separable box blur approximation of Photoshop's Gaussian Feather (2 passes). */
function featherMask(data: Uint8Array, width: number, height: number, radiusPx: number): Uint8Array {
  const r = Math.max(0, Math.round(radiusPx));
  if (r === 0) return data;

  const src = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) src[i] = data[i];
  const tmp = new Float32Array(data.length);
  const inv = 1 / (r * 2 + 1);

  for (let pass = 0; pass < 2; pass++) {
    // Horizontal pass
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        sum += src[row + clampInt(k, 0, width - 1)];
      }
      tmp[row] = sum * inv;
      for (let x = 1; x < width; x++) {
        sum += src[row + clampInt(x + r, 0, width - 1)] - src[row + clampInt(x - r - 1, 0, width - 1)];
        tmp[row + x] = sum * inv;
      }
    }
    // Vertical pass
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        sum += tmp[clampInt(k, 0, height - 1) * width + x];
      }
      src[x] = sum * inv;
      for (let y = 1; y < height; y++) {
        sum +=
          tmp[clampInt(y + r, 0, height - 1) * width + x] -
          tmp[clampInt(y - r - 1, 0, height - 1) * width + x];
        src[y * width + x] = sum * inv;
      }
    }
  }

  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const v = src[i];
    out[i] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
  }
  return out;
}

export function createRectSelectionMask(
  width: number,
  height: number,
  rect: CropRect,
  featherPx = 0
): SelectionMask {
  const raw = new Uint8Array(width * height);
  const x0 = clampInt(Math.round(rect.x), 0, width);
  const y0 = clampInt(Math.round(rect.y), 0, height);
  const x1 = clampInt(Math.round(rect.x + rect.width), 0, width);
  const y1 = clampInt(Math.round(rect.y + rect.height), 0, height);

  for (let y = y0; y < y1; y++) {
    raw.fill(255, y * width + x0, y * width + x1);
  }

  const data = featherPx > 0 ? featherMask(raw, width, height, featherPx) : raw;
  return { width, height, data, bounds: computeSelectionBounds(data, width, height) };
}

export function createEllipseSelectionMask(
  width: number,
  height: number,
  rect: CropRect,
  featherPx = 0,
  antiAlias = true
): SelectionMask {
  const raw = new Uint8Array(width * height);
  const rx = Math.max(0.5, rect.width * 0.5);
  const ry = Math.max(0.5, rect.height * 0.5);
  const cx = rect.x + rx;
  const cy = rect.y + ry;

  const x0 = clampInt(Math.floor(rect.x - 1), 0, width - 1);
  const y0 = clampInt(Math.floor(rect.y - 1), 0, height - 1);
  const x1 = clampInt(Math.ceil(rect.x + rect.width + 1), 0, width - 1);
  const y1 = clampInt(Math.ceil(rect.y + rect.height + 1), 0, height - 1);

  for (let y = y0; y <= y1; y++) {
    const ny = (y + 0.5 - cy) / ry;
    const ny2 = ny * ny;
    const row = y * width;
    for (let x = x0; x <= x1; x++) {
      const nx = (x + 0.5 - cx) / rx;
      const d = Math.sqrt(nx * nx + ny2);
      if (!antiAlias) {
        if (d <= 1) raw[row + x] = 255;
      } else {
        const edge = 1 / Math.max(1, Math.min(rx, ry));
        if (d <= 1 - edge) {
          raw[row + x] = 255;
        } else if (d < 1 + edge) {
          const cov = Math.max(0, Math.min(1, (1 + edge - d) / (edge * 2)));
          raw[row + x] = Math.round(cov * 255);
        }
      }
    }
  }

  const data = featherPx > 0 ? featherMask(raw, width, height, featherPx) : raw;
  return { width, height, data, bounds: computeSelectionBounds(data, width, height) };
}

export function createSingleRowSelectionMask(width: number, height: number, y: number, featherPx = 0): SelectionMask {
  const rowY = clampInt(Math.round(y), 0, height - 1);
  return createRectSelectionMask(width, height, { x: 0, y: rowY, width, height: 1 }, featherPx);
}

export function createSingleColSelectionMask(width: number, height: number, x: number, featherPx = 0): SelectionMask {
  const colX = clampInt(Math.round(x), 0, width - 1);
  return createRectSelectionMask(width, height, { x: colX, y: 0, width: 1, height }, featherPx);
}

export function createFullSelectionMask(width: number, height: number): SelectionMask {
  const data = new Uint8Array(width * height);
  data.fill(255);
  return {
    width,
    height,
    data,
    bounds: { x: 0, y: 0, width, height },
  };
}

export function combineSelectionMasks(
  existing: SelectionMask | null,
  incoming: SelectionMask,
  op: MarqueeOp
): SelectionMask | null {
  if (!existing || op === 'new' || existing.width !== incoming.width || existing.height !== incoming.height) {
    return incoming.bounds ? incoming : null;
  }

  const n = incoming.width * incoming.height;
  const out = new Uint8Array(n);
  const a = existing.data;
  const b = incoming.data;

  if (op === 'add') {
    for (let i = 0; i < n; i++) out[i] = Math.max(a[i], b[i]);
  } else if (op === 'subtract') {
    for (let i = 0; i < n; i++) {
      const v = a[i] - b[i];
      out[i] = v > 0 ? v : 0;
    }
  } else {
    // intersect
    for (let i = 0; i < n; i++) out[i] = Math.min(a[i], b[i]);
  }

  const bounds = computeSelectionBounds(out, incoming.width, incoming.height);
  if (!bounds) return null;
  return { width: incoming.width, height: incoming.height, data: out, bounds };
}

export function invertSelectionMask(sel: SelectionMask): SelectionMask | null {
  const out = new Uint8Array(sel.data.length);
  for (let i = 0; i < sel.data.length; i++) out[i] = 255 - sel.data[i];
  const bounds = computeSelectionBounds(out, sel.width, sel.height);
  if (!bounds) return null;
  return { width: sel.width, height: sel.height, data: out, bounds };
}

export function translateSelectionMask(sel: SelectionMask, dx: number, dy: number): SelectionMask | null {
  const ix = Math.round(dx);
  const iy = Math.round(dy);
  if (ix === 0 && iy === 0) return sel;

  const { width, height, data } = sel;
  const out = new Uint8Array(width * height);
  const b = sel.bounds;
  if (!b) return null;

  const y0 = b.y;
  const y1 = b.y + b.height;
  const x0 = b.x;
  const x1 = b.x + b.width;

  for (let y = y0; y < y1; y++) {
    const ny = y + iy;
    if (ny < 0 || ny >= height) continue;
    const srcRow = y * width;
    const dstRow = ny * width;
    for (let x = x0; x < x1; x++) {
      const nx = x + ix;
      if (nx < 0 || nx >= width) continue;
      out[dstRow + nx] = data[srcRow + x];
    }
  }

  const bounds = computeSelectionBounds(out, width, height);
  if (!bounds) return null;
  return { width, height, data: out, bounds };
}

export function isPointInSelection(sel: SelectionMask | null, x: number, y: number): boolean {
  if (!sel || !sel.bounds) return false;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= sel.width || iy >= sel.height) return false;
  return sel.data[iy * sel.width + ix] >= 128;
}

/** Clears pixels weighted by the selection alpha mask (supports feathering & ellipses). */
export function clearPixelsWithMask(base: ImageData, sel: SelectionMask): ImageData {
  const out = new ImageData(new Uint8ClampedArray(base.data), base.width, base.height);
  const dst = out.data;
  const mask = sel.data;
  const n = base.width * base.height;
  for (let i = 0; i < n; i++) {
    const m = mask[i];
    if (m === 0) continue;
    const off = i * 4 + 3;
    dst[off] = Math.round(dst[off] * (1 - m / 255));
  }
  return out;
}

/** Extracts pixels inside the selection bounds with feathered mask applied to alpha. */
export function extractSelectionImageData(fullImg: ImageData, sel: SelectionMask): ImageData | null {
  if (!sel.bounds) return null;
  const { x, y, width, height } = sel.bounds;
  const out = new ImageData(width, height);
  const src = fullImg.data;
  const dst = out.data;
  const mask = sel.data;
  const fw = fullImg.width;

  for (let row = 0; row < height; row++) {
    const srcRow = (y + row) * fw;
    const dstRow = row * width;
    for (let col = 0; col < width; col++) {
      const mi = srcRow + x + col;
      const m = mask[mi];
      if (m === 0) continue;
      const sOff = mi * 4;
      const dOff = (dstRow + col) * 4;
      dst[dOff] = src[sOff];
      dst[dOff + 1] = src[sOff + 1];
      dst[dOff + 2] = src[sOff + 2];
      dst[dOff + 3] = Math.round((src[sOff + 3] * m) / 255);
    }
  }
  return out;
}

/** Fills only the masked region using a temporary layer so blend mode, opacity, and feathering are exact. */
export function fillPixelsWithMask(
  base: ImageData,
  sel: SelectionMask,
  fillHex: string,
  opacityPct: number,
  preserveTransparency: boolean,
  blendMode: GlobalCompositeOperation
): ImageData {
  const { width, height } = base;
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const lctx = layer.getContext('2d')!;
  lctx.fillStyle = fillHex;
  lctx.fillRect(0, 0, width, height);

  // Multiply layer alpha by selection mask alpha
  const lImg = lctx.getImageData(0, 0, width, height);
  const lData = lImg.data;
  const mask = sel.data;
  const n = width * height;
  for (let i = 0; i < n; i++) {
    lData[i * 4 + 3] = mask[i];
  }
  lctx.putImageData(lImg, 0, 0);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const octx = outCanvas.getContext('2d')!;
  octx.putImageData(base, 0, 0);
  octx.save();
  octx.globalCompositeOperation = preserveTransparency ? 'source-atop' : blendMode;
  octx.globalAlpha = Math.max(0.01, Math.min(1, opacityPct / 100));
  octx.drawImage(layer, 0, 0);
  octx.restore();
  return octx.getImageData(0, 0, width, height);
}

/** Returns packed (y << 16 | x) boundary edge indices for instant marching-ants drawing. */
export function getSelectionEdgePixels(sel: SelectionMask): Uint32Array {
  const cached = edgeCache.get(sel);
  if (cached) return cached;

  const { width, height, data, bounds } = sel;
  if (!bounds) {
    const empty = new Uint32Array(0);
    edgeCache.set(sel, empty);
    return empty;
  }

  const edges: number[] = [];
  const x0 = bounds.x;
  const y0 = bounds.y;
  const x1 = bounds.x + bounds.width - 1;
  const y1 = bounds.y + bounds.height - 1;

  for (let y = y0; y <= y1; y++) {
    const row = y * width;
    for (let x = x0; x <= x1; x++) {
      if (data[row + x] < 128) continue;
      const isEdge =
        x === 0 ||
        y === 0 ||
        x === width - 1 ||
        y === height - 1 ||
        data[row + x - 1] < 128 ||
        data[row + x + 1] < 128 ||
        data[row - width + x] < 128 ||
        data[row + width + x] < 128;
      if (isEdge) {
        edges.push((y << 16) | (x & 0xffff));
      }
    }
  }

  const arr = new Uint32Array(edges);
  edgeCache.set(sel, arr);
  return arr;
}
