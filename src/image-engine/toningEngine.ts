import type { ToningMode, ToningSettings } from '../types';

export interface ToningStrokeBuffer {
  base: ImageData;
  work: ImageData;
  /** Per-pixel accumulated brush mask (0..1) so a single continuous drag stays silky smooth */
  mask: Float32Array;
  width: number;
  height: number;
  /** Touched bounding box so resetting between strokes avoids zeroing the entire array */
  dirtyMinX: number;
  dirtyMinY: number;
  dirtyMaxX: number;
  dirtyMaxY: number;
}

let cachedToningMask: Float32Array | null = null;
let cachedToningMaskSize = 0;
let cachedToningLastWidth = 0;
let cachedToningDirty: { minX: number; minY: number; maxX: number; maxY: number } | null = null;
let cachedToningTouched: Uint8Array | null = null;

export function createToningStrokeBuffer(base: ImageData): ToningStrokeBuffer {
  const total = base.width * base.height;
  let mask: Float32Array;
  if (cachedToningMask && cachedToningMaskSize === total && cachedToningLastWidth === base.width) {
    mask = cachedToningMask;
    // Only clear the tiny painted region from the previous stroke (0.02ms vs 20ms!)
    if (cachedToningDirty && cachedToningDirty.maxX >= cachedToningDirty.minX) {
      const { minX, minY, maxX, maxY } = cachedToningDirty;
      const rowLen = maxX - minX + 1;
      for (let y = minY; y <= maxY; y++) {
        const start = y * base.width + minX;
        mask.fill(0, start, start + rowLen);
      }
    }
  } else {
    mask = new Float32Array(total);
    cachedToningMask = mask;
    cachedToningMaskSize = total;
    cachedToningLastWidth = base.width;
  }
  const work = new ImageData(new Uint8ClampedArray(base.data), base.width, base.height);
  const dirtyRef = { minX: base.width, minY: base.height, maxX: -1, maxY: -1 };
  cachedToningDirty = dirtyRef;
  return {
    base,
    work,
    mask,
    width: base.width,
    height: base.height,
    dirtyMinX: base.width,
    dirtyMinY: base.height,
    dirtyMaxX: -1,
    dirtyMaxY: -1,
  };
}

export interface DirtyRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Stamps interpolated soft radial dabs from (x1, y1) to (x2, y2) into the toning stroke buffer.
 * Uses two-pass zero-allocation stamping: first accumulates max brush weight across all dabs
 * in the segment, then runs the toning formula at most ONCE per updated pixel.
 */
export function applyToningSegment(
  buffer: ToningStrokeBuffer,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  mode: ToningMode,
  settings: ToningSettings
): DirtyRect | null {
  const radius = Math.max(2, settings.size / 2);
  const hardness = Math.max(0, Math.min(1, settings.hardness / 100));
  const innerR = radius * hardness;
  const innerR2 = innerR * innerR;
  const falloffSpan = Math.max(1e-4, radius - innerR);
  const invFalloff = 1 / falloffSpan;
  const r2 = radius * radius;

  const { width, height, base, work, mask } = buffer;
  const srcData = base.data;
  const dstData = work.data;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const step = Math.max(1.5, radius * 0.25);
  const steps = Math.max(1, Math.ceil(dist / step));

  const minX = Math.max(0, Math.floor(Math.min(x1, x2) - radius - 1));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(x1, x2) + radius + 1));
  const minY = Math.max(0, Math.floor(Math.min(y1, y2) - radius - 1));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(y1, y2) + radius + 1));

  if (minX > maxX || minY > maxY) return null;

  // Hoist all toning parameters outside the pixel loop
  const isSponge = mode === 'sponge';
  const isDodge = mode === 'dodge';
  const isDesat = settings.spongeMode === 'desaturate';
  const vibrance = settings.vibrance;
  const flow = Math.max(0.01, Math.min(1, settings.spongeFlow / 100));
  const exposure = Math.max(0.01, Math.min(1, settings.exposure / 100));
  const protectTones = settings.protectTones;
  const range = settings.range;
  const isShadows = range === 'shadows';
  const isHighlights = range === 'highlights';

  // Pass 1: track which pixels in [minX..maxX, minY..maxY] actually increased their mask value
  const segW = maxX - minX + 1;
  const segH = maxY - minY + 1;
  const segLen = segW * segH;
  let touched: Uint8Array | null = null;
  if (segLen <= 65536) {
    if (!cachedToningTouched || cachedToningTouched.length < segLen) {
      cachedToningTouched = new Uint8Array(Math.max(segLen, 16384));
    }
    touched = cachedToningTouched;
    touched.fill(0, 0, segLen);
  }
  let anyTouched = false;

  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 0 : s / steps;
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;

    const bx0 = Math.max(minX, Math.floor(cx - radius));
    const bx1 = Math.min(maxX, Math.ceil(cx + radius));
    const by0 = Math.max(minY, Math.floor(cy - radius));
    const by1 = Math.min(maxY, Math.ceil(cy + radius));

    for (let y = by0; y <= by1; y++) {
      const py = y - cy;
      const py2 = py * py;
      const rowOff = y * width;
      const tRowOff = (y - minY) * segW;

      for (let x = bx0; x <= bx1; x++) {
        const px = x - cx;
        const d2 = px * px + py2;
        if (d2 >= r2) continue;

        let dabW: number;
        if (d2 <= innerR2) {
          dabW = 1;
        } else {
          const u = (Math.sqrt(d2) - innerR) * invFalloff;
          const uc = u < 0 ? 0 : u > 1 ? 1 : u;
          dabW = 1 - uc * uc * (3 - 2 * uc);
        }

        const idx = rowOff + x;
        if (dabW <= mask[idx]) continue;
        mask[idx] = dabW;
        anyTouched = true;
        if (touched) {
          touched[tRowOff + (x - minX)] = 1;
        } else {
          // For very large brushes, apply immediately
          const off = idx * 4;
          const a0 = srcData[off + 3];
          if (a0 === 0) continue;
          const rn = srcData[off] * (1 / 255);
          const gn = srcData[off + 1] * (1 / 255);
          const bn = srcData[off + 2] * (1 / 255);
          const lum = 0.299 * rn + 0.587 * gn + 0.114 * bn;
          let nr = rn;
          let ng = gn;
          let nb = bn;

          if (isSponge) {
            const str = dabW * flow * 1.35;
            const strength = str > 1 ? 1 : str;
            if (isDesat) {
              const f = 1 - strength;
              nr = lum + (rn - lum) * f;
              ng = lum + (gn - lum) * f;
              nb = lum + (bn - lum) * f;
            } else {
              const maxC = rn > gn ? (rn > bn ? rn : bn) : gn > bn ? gn : bn;
              const minC = rn < gn ? (rn < bn ? rn : bn) : gn < bn ? gn : bn;
              const sat = maxC > 0.0001 ? (maxC - minC) / maxC : 0;
              const vf = vibrance ? (1 - sat * 0.85 > 0.18 ? 1 - sat * 0.85 : 0.18) : 1;
              const boost = 1 + strength * vf * 1.2;
              nr = lum + (rn - lum) * boost;
              ng = lum + (gn - lum) * boost;
              nb = lum + (bn - lum) * boost;
            }
          } else {
            let rangeW: number;
            if (isShadows) {
              const rt = 1 - lum * 1.18;
              rangeW = rt > 0 ? rt * rt * 1.15 : 0;
            } else if (isHighlights) {
              const rt = (lum - 0.14) / 0.86;
              rangeW = rt > 0 ? rt * rt * 1.15 : 0;
            } else {
              const lc = lum < 0 ? 0 : lum > 1 ? 1 : lum;
              rangeW = Math.pow(Math.sin(Math.PI * lc), 1.15);
            }
            const effRaw = dabW * exposure * rangeW;
            const eff = effRaw > 1 ? 1 : effRaw;
            if (eff > 0.0005) {
              if (isDodge) {
                if (protectTones) {
                  const targetLum = 1 - (1 - lum) * Math.exp(-eff * 1.35);
                  const liftedLum = lum < 0.02 ? lum + eff * 0.08 : targetLum;
                  const ratio = lum > 0.004 ? liftedLum / lum : 1;
                  const dr = rn * ratio > 1 ? 1 : rn * ratio;
                  const dg = gn * ratio > 1 ? 1 : gn * ratio;
                  const db = bn * ratio > 1 ? 1 : bn * ratio;
                  const hiB = liftedLum > 0.82 ? ((liftedLum - 0.82) / 0.18) * eff * 0.35 : 0;
                  nr = dr + (liftedLum - dr) * hiB;
                  ng = dg + (liftedLum - dg) * hiB;
                  nb = db + (liftedLum - db) * hiB;
                } else {
                  const k = 1 - eff * 0.72 > 0.22 ? 1 - eff * 0.72 : 0.22;
                  nr = Math.pow(rn, k);
                  ng = Math.pow(gn, k);
                  nb = Math.pow(bn, k);
                }
              } else if (protectTones) {
                const targetLum = lum * Math.exp(-eff * 1.25);
                const ratio = lum > 0.004 ? targetLum / lum : 0;
                const rawR = rn * ratio;
                const rawG = gn * ratio;
                const rawB = bn * ratio;
                const desatTame = eff * 0.18 < 0.22 ? eff * 0.18 : 0.22;
                nr = rawR + (targetLum - rawR) * desatTame;
                ng = rawG + (targetLum - rawG) * desatTame;
                nb = rawB + (targetLum - rawB) * desatTame;
              } else {
                const gamma = 1 + eff * 1.9;
                nr = Math.pow(rn, gamma);
                ng = Math.pow(gn, gamma);
                nb = Math.pow(bn, gamma);
              }
            }
          }
          const r255 = nr * 255;
          const g255 = ng * 255;
          const b255 = nb * 255;
          dstData[off] = r255 <= 0 ? 0 : r255 >= 255 ? 255 : (r255 + 0.5) | 0;
          dstData[off + 1] = g255 <= 0 ? 0 : g255 >= 255 ? 255 : (g255 + 0.5) | 0;
          dstData[off + 2] = b255 <= 0 ? 0 : b255 >= 255 ? 255 : (b255 + 0.5) | 0;
          dstData[off + 3] = a0;
        }
      }
    }
  }

  if (!anyTouched) return null;

  // Pass 2: compute exact toned color ONCE per pixel touched in this segment
  if (touched) {
    for (let y = minY; y <= maxY; y++) {
      const rowOff = y * width;
      const tRowOff = (y - minY) * segW;
      for (let x = minX; x <= maxX; x++) {
        if (touched[tRowOff + (x - minX)] === 0) continue;
        const idx = rowOff + x;
        const off = idx * 4;
        const a0 = srcData[off + 3];
        if (a0 === 0) continue;
        const alpha = mask[idx];
        if (alpha <= 0.0005) continue;

        const rn = srcData[off] * (1 / 255);
        const gn = srcData[off + 1] * (1 / 255);
        const bn = srcData[off + 2] * (1 / 255);
        const lum = 0.299 * rn + 0.587 * gn + 0.114 * bn;
        let nr = rn;
        let ng = gn;
        let nb = bn;

        if (isSponge) {
          const str = alpha * flow * 1.35;
          const strength = str > 1 ? 1 : str;
          if (isDesat) {
            const f = 1 - strength;
            nr = lum + (rn - lum) * f;
            ng = lum + (gn - lum) * f;
            nb = lum + (bn - lum) * f;
          } else {
            const maxC = rn > gn ? (rn > bn ? rn : bn) : gn > bn ? gn : bn;
            const minC = rn < gn ? (rn < bn ? rn : bn) : gn < bn ? gn : bn;
            const sat = maxC > 0.0001 ? (maxC - minC) / maxC : 0;
            const vf = vibrance ? (1 - sat * 0.85 > 0.18 ? 1 - sat * 0.85 : 0.18) : 1;
            const boost = 1 + strength * vf * 1.2;
            nr = lum + (rn - lum) * boost;
            ng = lum + (gn - lum) * boost;
            nb = lum + (bn - lum) * boost;
          }
        } else {
          let rangeW: number;
          if (isShadows) {
            const rt = 1 - lum * 1.18;
            rangeW = rt > 0 ? rt * rt * 1.15 : 0;
          } else if (isHighlights) {
            const rt = (lum - 0.14) / 0.86;
            rangeW = rt > 0 ? rt * rt * 1.15 : 0;
          } else {
            const lc = lum < 0 ? 0 : lum > 1 ? 1 : lum;
            rangeW = Math.pow(Math.sin(Math.PI * lc), 1.15);
          }
          const effRaw = alpha * exposure * rangeW;
          const eff = effRaw > 1 ? 1 : effRaw;
          if (eff > 0.0005) {
            if (isDodge) {
              if (protectTones) {
                const targetLum = 1 - (1 - lum) * Math.exp(-eff * 1.35);
                const liftedLum = lum < 0.02 ? lum + eff * 0.08 : targetLum;
                const ratio = lum > 0.004 ? liftedLum / lum : 1;
                const dr = rn * ratio > 1 ? 1 : rn * ratio;
                const dg = gn * ratio > 1 ? 1 : gn * ratio;
                const db = bn * ratio > 1 ? 1 : bn * ratio;
                const hiB = liftedLum > 0.82 ? ((liftedLum - 0.82) / 0.18) * eff * 0.35 : 0;
                nr = dr + (liftedLum - dr) * hiB;
                ng = dg + (liftedLum - dg) * hiB;
                nb = db + (liftedLum - db) * hiB;
              } else {
                const k = 1 - eff * 0.72 > 0.22 ? 1 - eff * 0.72 : 0.22;
                nr = Math.pow(rn, k);
                ng = Math.pow(gn, k);
                nb = Math.pow(bn, k);
              }
            } else if (protectTones) {
              const targetLum = lum * Math.exp(-eff * 1.25);
              const ratio = lum > 0.004 ? targetLum / lum : 0;
              const rawR = rn * ratio;
              const rawG = gn * ratio;
              const rawB = bn * ratio;
              const desatTame = eff * 0.18 < 0.22 ? eff * 0.18 : 0.22;
              nr = rawR + (targetLum - rawR) * desatTame;
              ng = rawG + (targetLum - rawG) * desatTame;
              nb = rawB + (targetLum - rawB) * desatTame;
            } else {
              const gamma = 1 + eff * 1.9;
              nr = Math.pow(rn, gamma);
              ng = Math.pow(gn, gamma);
              nb = Math.pow(bn, gamma);
            }
          }
        }

        const r255 = nr * 255;
        const g255 = ng * 255;
        const b255 = nb * 255;
        dstData[off] = r255 <= 0 ? 0 : r255 >= 255 ? 255 : (r255 + 0.5) | 0;
        dstData[off + 1] = g255 <= 0 ? 0 : g255 >= 255 ? 255 : (g255 + 0.5) | 0;
        dstData[off + 2] = b255 <= 0 ? 0 : b255 >= 255 ? 255 : (b255 + 0.5) | 0;
        dstData[off + 3] = a0;
      }
    }
  }

  if (minX < buffer.dirtyMinX) buffer.dirtyMinX = minX;
  if (minY < buffer.dirtyMinY) buffer.dirtyMinY = minY;
  if (maxX > buffer.dirtyMaxX) buffer.dirtyMaxX = maxX;
  if (maxY > buffer.dirtyMaxY) buffer.dirtyMaxY = maxY;
  if (cachedToningDirty) {
    if (buffer.dirtyMinX < cachedToningDirty.minX) cachedToningDirty.minX = buffer.dirtyMinX;
    if (buffer.dirtyMinY < cachedToningDirty.minY) cachedToningDirty.minY = buffer.dirtyMinY;
    if (buffer.dirtyMaxX > cachedToningDirty.maxX) cachedToningDirty.maxX = buffer.dirtyMaxX;
    if (buffer.dirtyMaxY > cachedToningDirty.maxY) cachedToningDirty.maxY = buffer.dirtyMaxY;
  }

  return {
    x: minX,
    y: minY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
  };
}
