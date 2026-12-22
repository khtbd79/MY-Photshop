import type {
  ContentAwareMoveMode,
  HealingBlendMode,
  HealingSettings,
  PatchToolMode,
  SpotHealingType,
} from '../types';

export interface Point2D {
  x: number;
  y: number;
}

export interface DirtyRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HealingMaskBuffer {
  width: number;
  height: number;
  /** Soft brush coverage 0..1 */
  mask: Float32Array;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  hasAny: boolean;
}

let cachedHealingMask: Float32Array | null = null;
let cachedHealingSize = 0;
let cachedHealingWidth = 0;
let cachedHealingDirty: { minX: number; minY: number; maxX: number; maxY: number } | null = null;

export function createHealingMaskBuffer(width: number, height: number): HealingMaskBuffer {
  const total = width * height;
  let mask: Float32Array;
  if (cachedHealingMask && cachedHealingSize === total && cachedHealingWidth === width) {
    mask = cachedHealingMask;
    if (cachedHealingDirty && cachedHealingDirty.maxX >= cachedHealingDirty.minX) {
      const { minX, minY, maxX, maxY } = cachedHealingDirty;
      const rowLen = maxX - minX + 1;
      for (let y = minY; y <= maxY; y++) {
        const start = y * width + minX;
        mask.fill(0, start, start + rowLen);
      }
    }
  } else {
    mask = new Float32Array(total);
    cachedHealingMask = mask;
    cachedHealingSize = total;
    cachedHealingWidth = width;
  }
  cachedHealingDirty = { minX: width, minY: height, maxX: -1, maxY: -1 };
  return {
    width,
    height,
    mask,
    minX: width,
    minY: height,
    maxX: -1,
    maxY: -1,
    hasAny: false,
  };
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function clampInt(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Stamps interpolated soft round dabs along (x1, y1) -> (x2, y2) into the healing mask buffer.
 */
export function stampHealingMaskSegment(
  buf: HealingMaskBuffer,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  size: number,
  hardnessPct: number
): DirtyRect | null {
  const radius = Math.max(2, size / 2);
  const hardness = Math.max(0, Math.min(1, hardnessPct / 100));
  const innerR = radius * hardness;
  const innerR2 = innerR * innerR;
  const invFalloff = 1 / Math.max(1e-4, radius - innerR);
  const r2 = radius * radius;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const step = Math.max(1.5, radius * 0.25);
  const steps = Math.max(1, Math.ceil(dist / step));

  const segMinX = Math.max(0, Math.floor(Math.min(x1, x2) - radius - 1));
  const segMaxX = Math.min(buf.width - 1, Math.ceil(Math.max(x1, x2) + radius + 1));
  const segMinY = Math.max(0, Math.floor(Math.min(y1, y2) - radius - 1));
  const segMaxY = Math.min(buf.height - 1, Math.ceil(Math.max(y1, y2) + radius + 1));
  if (segMinX > segMaxX || segMinY > segMaxY) return null;

  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 0 : s / steps;
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;
    const bx0 = Math.max(segMinX, Math.floor(cx - radius));
    const bx1 = Math.min(segMaxX, Math.ceil(cx + radius));
    const by0 = Math.max(segMinY, Math.floor(cy - radius));
    const by1 = Math.min(segMaxY, Math.ceil(cy + radius));

    for (let y = by0; y <= by1; y++) {
      const py = y - cy;
      const py2 = py * py;
      const rowOff = y * buf.width;
      for (let x = bx0; x <= bx1; x++) {
        const px = x - cx;
        const d2 = px * px + py2;
        if (d2 >= r2) continue;
        let w: number;
        if (d2 <= innerR2) {
          w = 1;
        } else {
          const u = (Math.sqrt(d2) - innerR) * invFalloff;
          const uc = u < 0 ? 0 : u > 1 ? 1 : u;
          w = 1 - uc * uc * (3 - 2 * uc);
        }
        const idx = rowOff + x;
        if (w > buf.mask[idx]) {
          buf.mask[idx] = w;
        }
      }
    }
  }

  buf.minX = Math.min(buf.minX, segMinX);
  buf.minY = Math.min(buf.minY, segMinY);
  buf.maxX = Math.max(buf.maxX, segMaxX);
  buf.maxY = Math.max(buf.maxY, segMaxY);
  buf.hasAny = true;
  if (cachedHealingDirty) {
    if (buf.minX < cachedHealingDirty.minX) cachedHealingDirty.minX = buf.minX;
    if (buf.minY < cachedHealingDirty.minY) cachedHealingDirty.minY = buf.minY;
    if (buf.maxX > cachedHealingDirty.maxX) cachedHealingDirty.maxX = buf.maxX;
    if (buf.maxY > cachedHealingDirty.maxY) cachedHealingDirty.maxY = buf.maxY;
  }

  return {
    x: segMinX,
    y: segMinY,
    w: segMaxX - segMinX + 1,
    h: segMaxY - segMinY + 1,
  };
}

/**
 * Applies Photoshop Healing Blend Mode between original pixel and healed pixel.
 */
function blendPixelChannel(dst: number, healed: number, mode: HealingBlendMode): number {
  if (mode === 'darken') return Math.min(dst, healed);
  if (mode === 'lighten') return Math.max(dst, healed);
  return healed;
}

/**
 * Fast SOR (Successive Over-Relaxation) harmonic boundary color-difference diffusion.
 * Given a tight ROI (rw x rh) where:
 *   hole[i] === 1 for interior pixels to heal/blend
 *   hole[i] === 0 for fixed exterior boundary pixels
 *   srcR/G/B holds the copied source texture RGB for interior pixels (and target RGB for exterior)
 *   dstData holds the original target image
 * Solves Δ such that Δ = (target - src) on boundary and ∇²Δ = 0 inside the hole.
 * Adding Δ to the source texture produces completely seamless Photoshop-grade lighting & color match!
 */
function solveHarmonicColorBlend(
  rw: number,
  rh: number,
  hole: Uint8Array,
  srcR: Float32Array,
  srcG: Float32Array,
  srcB: Float32Array,
  targetR: Float32Array,
  targetG: Float32Array,
  targetB: Float32Array,
  iterations = 75,
  omega = 1.62
): void {
  const n = rw * rh;
  const diffR = new Float32Array(n);
  const diffG = new Float32Array(n);
  const diffB = new Float32Array(n);

  // Collect active interior pixel indices for super-fast tight iteration
  const active: number[] = [];
  for (let y = 1; y < rh - 1; y++) {
    const row = y * rw;
    for (let x = 1; x < rw - 1; x++) {
      const idx = row + x;
      if (hole[idx] === 1) {
        active.push(idx);
      }
    }
  }
  if (active.length === 0) return;

  // Set Dirichlet boundary values on exterior pixels touching the hole
  for (let k = 0; k < active.length; k++) {
    const idx = active[k];
    const neighbors = [idx - 1, idx + 1, idx - rw, idx + rw];
    for (let j = 0; j < 4; j++) {
      const ni = neighbors[j];
      if (hole[ni] === 0) {
        diffR[ni] = targetR[ni] - srcR[ni];
        diffG[ni] = targetG[ni] - srcG[ni];
        diffB[ni] = targetB[ni] - srcB[ni];
      }
    }
  }

  // Initialize interior with average boundary residual for even faster convergence
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let bCnt = 0;
  for (let k = 0; k < active.length; k++) {
    const idx = active[k];
    const neighbors = [idx - 1, idx + 1, idx - rw, idx + rw];
    for (let j = 0; j < 4; j++) {
      const ni = neighbors[j];
      if (hole[ni] === 0) {
        sumR += diffR[ni];
        sumG += diffG[ni];
        sumB += diffB[ni];
        bCnt++;
      }
    }
  }
  if (bCnt > 0) {
    const mr = sumR / bCnt;
    const mg = sumG / bCnt;
    const mb = sumB / bCnt;
    for (let k = 0; k < active.length; k++) {
      const idx = active[k];
      diffR[idx] = mr;
      diffG[idx] = mg;
      diffB[idx] = mb;
    }
  }

  // SOR relaxation (clamped to prevent overshoot on large high-contrast regions)
  const wIter = Math.min(1.75, Math.max(1.0, omega));
  const iters = active.length > 25000 ? Math.min(55, iterations) : iterations;
  for (let it = 0; it < iters; it++) {
    for (let k = 0; k < active.length; k++) {
      const idx = active[k];
      const avgR = (diffR[idx - 1] + diffR[idx + 1] + diffR[idx - rw] + diffR[idx + rw]) * 0.25;
      const avgG = (diffG[idx - 1] + diffG[idx + 1] + diffG[idx - rw] + diffG[idx + rw]) * 0.25;
      const avgB = (diffB[idx - 1] + diffB[idx + 1] + diffB[idx - rw] + diffB[idx + rw]) * 0.25;
      diffR[idx] = diffR[idx] + (avgR - diffR[idx]) * wIter;
      diffG[idx] = diffG[idx] + (avgG - diffG[idx]) * wIter;
      diffB[idx] = diffB[idx] + (avgB - diffB[idx]) * wIter;
    }
  }

  for (let k = 0; k < active.length; k++) {
    const idx = active[k];
    srcR[idx] = clamp255(srcR[idx] + diffR[idx]);
    srcG[idx] = clamp255(srcG[idx] + diffG[idx]);
    srcB[idx] = clamp255(srcB[idx] + diffB[idx]);
  }
}

/**
 * Pure harmonic smooth fill (Laplace equation ∇²I = 0) using exterior boundary colors.
 * Produces an artifact-free lighting & color membrane across any arbitrary hole shape.
 */
function fillHarmonicBase(
  rw: number,
  rh: number,
  hole: Uint8Array,
  r: Float32Array,
  g: Float32Array,
  b: Float32Array,
  iterations = 65
): void {
  const active: number[] = [];
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let bCnt = 0;

  for (let y = 1; y < rh - 1; y++) {
    const row = y * rw;
    for (let x = 1; x < rw - 1; x++) {
      const idx = row + x;
      if (hole[idx] === 1) {
        active.push(idx);
        const ns = [idx - 1, idx + 1, idx - rw, idx + rw];
        for (let j = 0; j < 4; j++) {
          const ni = ns[j];
          if (hole[ni] === 0) {
            sumR += r[ni];
            sumG += g[ni];
            sumB += b[ni];
            bCnt++;
          }
        }
      }
    }
  }
  if (active.length === 0) return;

  if (bCnt > 0) {
    const mr = sumR / bCnt;
    const mg = sumG / bCnt;
    const mb = sumB / bCnt;
    for (let k = 0; k < active.length; k++) {
      const idx = active[k];
      r[idx] = mr;
      g[idx] = mg;
      b[idx] = mb;
    }
  }

  const omega = 1.62;
  const iters = active.length > 25000 ? Math.min(48, iterations) : iterations;
  for (let it = 0; it < iters; it++) {
    for (let k = 0; k < active.length; k++) {
      const idx = active[k];
      const ar = (r[idx - 1] + r[idx + 1] + r[idx - rw] + r[idx + rw]) * 0.25;
      const ag = (g[idx - 1] + g[idx + 1] + g[idx - rw] + g[idx + rw]) * 0.25;
      const ab = (b[idx - 1] + b[idx + 1] + b[idx - rw] + b[idx + rw]) * 0.25;
      r[idx] += (ar - r[idx]) * omega;
      g[idx] += (ag - g[idx]) * omega;
      b[idx] += (ab - b[idx]) * omega;
    }
  }
}

/**
 * Deterministic lightweight hash noise for organic skin/paper grain synthesis.
 */
function hashNoise(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295 - 0.5;
}

/**
 * Core ROI Spot Healing solver supporting Content-Aware, Proximity Match, and Create Texture.
 */
function solveHoleROI(
  base: ImageData,
  roiX: number,
  roiY: number,
  rw: number,
  rh: number,
  holeMask: Uint8Array,
  alphaMask: Float32Array,
  spotType: SpotHealingType,
  blendMode: HealingBlendMode
): ImageData {
  const out = new ImageData(new Uint8ClampedArray(base.data), base.width, base.height);
  const src = base.data;
  const dst = out.data;
  const w = base.width;

  const n = rw * rh;
  const targetR = new Float32Array(n);
  const targetG = new Float32Array(n);
  const targetB = new Float32Array(n);
  const fillR = new Float32Array(n);
  const fillG = new Float32Array(n);
  const fillB = new Float32Array(n);

  // Copy ROI RGB
  for (let y = 0; y < rh; y++) {
    const imgRow = (roiY + y) * w;
    const rRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const off = (imgRow + roiX + x) * 4;
      const ri = rRow + x;
      targetR[ri] = src[off];
      targetG[ri] = src[off + 1];
      targetB[ri] = src[off + 2];
      fillR[ri] = src[off];
      fillG[ri] = src[off + 1];
      fillB[ri] = src[off + 2];
    }
  }

  // Gather perimeter & hole bounding stats
  let hMinX = rw;
  let hMaxX = 0;
  let hMinY = rh;
  let hMaxY = 0;
  const holeBoundary: Array<{ x: number; y: number }> = [];
  const exteriorRing: Array<{ x: number; y: number }> = [];

  for (let y = 1; y < rh - 1; y++) {
    const rRow = y * rw;
    for (let x = 1; x < rw - 1; x++) {
      const ri = rRow + x;
      if (holeMask[ri] === 1) {
        if (x < hMinX) hMinX = x;
        if (x > hMaxX) hMaxX = x;
        if (y < hMinY) hMinY = y;
        if (y > hMaxY) hMaxY = y;
        if (
          holeMask[ri - 1] === 0 ||
          holeMask[ri + 1] === 0 ||
          holeMask[ri - rw] === 0 ||
          holeMask[ri + rw] === 0
        ) {
          holeBoundary.push({ x, y });
        }
      } else {
        // Near exterior ring pixel
        if (
          holeMask[ri - 1] === 1 ||
          holeMask[ri + 1] === 1 ||
          holeMask[ri - rw] === 1 ||
          holeMask[ri + rw] === 1
        ) {
          exteriorRing.push({ x, y });
        }
      }
    }
  }

  if (hMaxX < hMinX || hMaxY < hMinY) return out;

  const hW = hMaxX - hMinX + 1;
  const hH = hMaxY - hMinY + 1;
  const holeCx = (hMinX + hMaxX) * 0.5;
  const holeCy = (hMinY + hMaxY) * 0.5;

  if (spotType === 'createTexture') {
    // Estimate local high-frequency texture variance from clean exterior pixels
    fillHarmonicBase(rw, rh, holeMask, fillR, fillG, fillB, 70);

    let sumDiff2R = 0;
    let sumDiff2G = 0;
    let sumDiff2B = 0;
    let tCnt = 0;
    for (let y = 2; y < rh - 2; y++) {
      const rRow = y * rw;
      for (let x = 2; x < rw - 2; x++) {
        const ri = rRow + x;
        if (holeMask[ri] === 1) continue;
        if (holeMask[ri - 2] === 1 || holeMask[ri + 2] === 1 || holeMask[ri - rw * 2] === 1 || holeMask[ri + rw * 2] === 1) continue;
        const avgR = (targetR[ri - 1] + targetR[ri + 1] + targetR[ri - rw] + targetR[ri + rw]) * 0.25;
        const avgG = (targetG[ri - 1] + targetG[ri + 1] + targetG[ri - rw] + targetG[ri + rw]) * 0.25;
        const avgB = (targetB[ri - 1] + targetB[ri + 1] + targetB[ri - rw] + targetB[ri + rw]) * 0.25;
        const dr = targetR[ri] - avgR;
        const dg = targetG[ri] - avgG;
        const db = targetB[ri] - avgB;
        sumDiff2R += dr * dr;
        sumDiff2G += dg * dg;
        sumDiff2B += db * db;
        tCnt++;
      }
    }
    const sigmaR = tCnt > 12 ? Math.min(18, Math.sqrt(sumDiff2R / tCnt) * 1.45) : 2.5;
    const sigmaG = tCnt > 12 ? Math.min(18, Math.sqrt(sumDiff2G / tCnt) * 1.45) : 2.5;
    const sigmaB = tCnt > 12 ? Math.min(18, Math.sqrt(sumDiff2B / tCnt) * 1.45) : 2.5;

    for (let y = hMinY; y <= hMaxY; y++) {
      const rRow = y * rw;
      for (let x = hMinX; x <= hMaxX; x++) {
        const ri = rRow + x;
        if (holeMask[ri] !== 1) continue;
        const nL = hashNoise(x, y, 17) * 0.75 + hashNoise(x >> 1, y >> 1, 53) * 0.45;
        fillR[ri] = clamp255(fillR[ri] + nL * sigmaR * 1.8);
        fillG[ri] = clamp255(fillG[ri] + nL * sigmaG * 1.8);
        fillB[ri] = clamp255(fillB[ri] + nL * sigmaB * 1.8);
      }
    }
  } else if (spotType === 'proximityMatch') {
    // Search candidate shift vectors around the hole perimeter to copy the single best clean neighbor patch
    let bestDx = 0;
    let bestDy = 0;
    let bestScore = Infinity;

    // Sample perimeter check points (stride to keep ultra-fast)
    const ringStride = Math.max(1, Math.floor(exteriorRing.length / 40));
    const checkPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < exteriorRing.length; i += ringStride) {
      checkPts.push(exteriorRing[i]);
    }

    const distMin = Math.max(8, Math.min(hW, hH) * 0.65);
    const distMax = Math.max(distMin + 14, Math.max(hW, hH) * 1.35 + 16);
    const dirs = 16;

    for (let d = 0; d < dirs; d++) {
      const ang = (d / dirs) * Math.PI * 2;
      for (let step = 0; step < 3; step++) {
        const rad = distMin + ((distMax - distMin) * step) / 2;
        const dx = Math.round(Math.cos(ang) * rad);
        const dy = Math.round(Math.sin(ang) * rad);

        // Verify the shifted hole center stays inside ROI
        const scx = Math.round(holeCx + dx);
        const scy = Math.round(holeCy + dy);
        if (scx < 1 || scx >= rw - 1 || scy < 1 || scy >= rh - 1) continue;

        let ssd = 0;
        let valid = 0;
        let bad = false;

        for (let i = 0; i < checkPts.length; i++) {
          const px = checkPts[i].x;
          const py = checkPts[i].y;
          const sx = px + dx;
          const sy = py + dy;
          if (sx < 0 || sx >= rw || sy < 0 || sy >= rh) {
            bad = true;
            break;
          }
          const si = sy * rw + sx;
          if (holeMask[si] === 1) {
            bad = true;
            break;
          }
          const pi = py * rw + px;
          const dr = targetR[pi] - targetR[si];
          const dg = targetG[pi] - targetG[si];
          const db = targetB[pi] - targetB[si];
          ssd += dr * dr + dg * dg + db * db;
          valid++;
        }

        if (!bad && valid > 0) {
          const score = ssd / valid + rad * 0.15;
          if (score < bestScore) {
            bestScore = score;
            bestDx = dx;
            bestDy = dy;
          }
        }
      }
    }

    if (bestScore < Infinity) {
      for (let y = hMinY; y <= hMaxY; y++) {
        const rRow = y * rw;
        for (let x = hMinX; x <= hMaxX; x++) {
          const ri = rRow + x;
          if (holeMask[ri] !== 1) continue;
          const sx = clampInt(x + bestDx, 0, rw - 1);
          const sy = clampInt(y + bestDy, 0, rh - 1);
          const si = sy * rw + sx;
          fillR[ri] = targetR[si];
          fillG[ri] = targetG[si];
          fillB[ri] = targetB[si];
        }
      }
      // Harmonic boundary color-matching so copied patch melts invisibly into target illumination
      solveHarmonicColorBlend(rw, rh, holeMask, fillR, fillG, fillB, targetR, targetG, targetB, 72, 1.62);
    } else {
      fillHarmonicBase(rw, rh, holeMask, fillR, fillG, fillB, 70);
    }
  } else {
    // Content-Aware: Best-match exterior ring exemplar texture synthesis + SOR harmonic color blend!
    // Step 1: Collect clean exterior donor pixels inside the ROI margin (strictly outside hole)
    const known = new Uint8Array(n);
    for (let i = 0; i < n; i++) known[i] = holeMask[i] === 0 ? 1 : 0;

    const donors: Array<{ x: number; y: number }> = [];
    const donorPad = 2;
    const estExteriorArea = rw * rh - hW * hH;
    const donorStep = Math.max(1, Math.floor(Math.sqrt(Math.max(1, estExteriorArea) / 140)));

    for (let y = donorPad; y < rh - donorPad; y += donorStep) {
      const rRow = y * rw;
      for (let x = donorPad; x < rw - donorPad; x += donorStep) {
        const ri = rRow + x;
        if (holeMask[ri] === 1) continue;
        // Require clean immediate neighborhood around donor pixel
        if (
          holeMask[ri - 1] === 1 ||
          holeMask[ri + 1] === 1 ||
          holeMask[ri - rw] === 1 ||
          holeMask[ri + rw] === 1
        ) {
          continue;
        }
        donors.push({ x, y });
      }
    }

    // Step 2: Seed harmonic base so initial patch colors have seamless global lighting
    fillHarmonicBase(rw, rh, holeMask, fillR, fillG, fillB, 42);

    if (donors.length > 0 && holeBoundary.length > 0) {
      // Build inward BFS layers from the hole perimeter
      const layer = new Int32Array(n).fill(-1);
      const queue: number[] = [];
      for (let i = 0; i < holeBoundary.length; i++) {
        const idx = holeBoundary[i].y * rw + holeBoundary[i].x;
        if (layer[idx] === -1) {
          layer[idx] = 0;
          queue.push(idx);
        }
      }
      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        const cl = layer[cur];
        const ns = [cur - 1, cur + 1, cur - rw, cur + rw];
        for (let j = 0; j < 4; j++) {
          const ni = ns[j];
          if (ni >= 0 && ni < n && holeMask[ni] === 1 && layer[ni] === -1) {
            layer[ni] = cl + 1;
            queue.push(ni);
          }
        }
      }

      // Copy best-matching texture donor for each hole pixel from outer ring inward,
      // keeping track of assigned donor offset for spatial coherence (preserves lines, skin pores & grain!).
      const shiftX = new Int16Array(n);
      const shiftY = new Int16Array(n);
      const hasShift = new Uint8Array(n);
      const patchR = 2;

      for (let q = 0; q < queue.length; q++) {
        const idx = queue[q];
        const px = idx % rw;
        const py = (idx / rw) | 0;

        // Evaluate candidate donor offsets: neighbor shifts first (coherence!) + sampled ring donors
        let bestX = -1;
        let bestY = -1;
        let bestErr = Infinity;

        const candidates: Array<{ x: number; y: number }> = [];
        const adj = [idx - 1, idx + 1, idx - rw, idx + rw];
        for (let j = 0; j < 4; j++) {
          const ai = adj[j];
          if (ai >= 0 && ai < n && hasShift[ai] === 1) {
            const cx = px + shiftX[ai];
            const cy = py + shiftY[ai];
            if (cx >= patchR && cx < rw - patchR && cy >= patchR && cy < rh - patchR && holeMask[cy * rw + cx] === 0) {
              candidates.push({ x: cx, y: cy });
            }
          }
        }
        // Add up to 24 evenly strided donors for diversity
        const dStride = Math.max(1, Math.floor(donors.length / 24));
        for (let i = (q * 3) % dStride; i < donors.length; i += dStride) {
          candidates.push(donors[i]);
        }

        for (let c = 0; c < candidates.length; c++) {
          const cand = candidates[c];
          if (cand.x < patchR || cand.x >= rw - patchR || cand.y < patchR || cand.y >= rh - patchR) continue;
          let err = 0;
          let wSum = 0;
          for (let oy = -patchR; oy <= patchR; oy++) {
            const ny = py + oy;
            if (ny < 0 || ny >= rh) continue;
            const sy = cand.y + oy;
            const nRow = ny * rw;
            const sRow = sy * rw;
            for (let ox = -patchR; ox <= patchR; ox++) {
              if (ox === 0 && oy === 0) continue;
              const nx = px + ox;
              if (nx < 0 || nx >= rw) continue;
              const ni = nRow + nx;
              if (known[ni] === 0) continue;
              const si = sRow + (cand.x + ox);
              if (holeMask[si] === 1) continue;
              const dr = fillR[ni] - targetR[si];
              const dg = fillG[ni] - targetG[si];
              const db = fillB[ni] - targetB[si];
              err += dr * dr + dg * dg + db * db;
              wSum++;
            }
          }
          if (wSum > 0) {
            const normErr = err / wSum;
            if (normErr < bestErr) {
              bestErr = normErr;
              bestX = cand.x;
              bestY = cand.y;
            }
          }
        }

        if (bestX >= 0) {
          const si = bestY * rw + bestX;
          fillR[idx] = targetR[si];
          fillG[idx] = targetG[si];
          fillB[idx] = targetB[si];
          shiftX[idx] = bestX - px;
          shiftY[idx] = bestY - py;
          hasShift[idx] = 1;
          known[idx] = 1;
        }
      }

      // Final SOR Harmonic boundary color-matching melts the synthesized texture seamlessly!
      solveHarmonicColorBlend(rw, rh, holeMask, fillR, fillG, fillB, targetR, targetG, targetB, 68, 1.62);
    }
  }

  // Write healed pixels into output image with feathered alphaMask and blendMode
  for (let y = 0; y < rh; y++) {
    const imgRow = (roiY + y) * w;
    const rRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const ri = rRow + x;
      const a = alphaMask[ri];
      if (a <= 0.001) continue;
      const off = (imgRow + roiX + x) * 4;
      const hr = blendMode === 'replace' ? fillR[ri] : blendPixelChannel(src[off], fillR[ri], blendMode);
      const hg = blendMode === 'replace' ? fillG[ri] : blendPixelChannel(src[off + 1], fillG[ri], blendMode);
      const hb = blendMode === 'replace' ? fillB[ri] : blendPixelChannel(src[off + 2], fillB[ri], blendMode);
      dst[off] = clamp255(src[off] + (hr - src[off]) * a);
      dst[off + 1] = clamp255(src[off + 1] + (hg - src[off + 1]) * a);
      dst[off + 2] = clamp255(src[off + 2] + (hb - src[off + 2]) * a);
    }
  }

  return out;
}

/**
 * Tool 1: Spot Healing Brush — removes blemishes, spots, dust, and unwanted lines seamlessly.
 */
export function applySpotHealingStroke(
  base: ImageData,
  maskBuf: HealingMaskBuffer,
  settings: HealingSettings
): ImageData {
  if (!maskBuf.hasAny) return base;

  const pad = Math.max(18, Math.min(72, Math.round(settings.size * 1.15)));
  const roiX = clampInt(maskBuf.minX - pad, 0, base.width - 1);
  const roiY = clampInt(maskBuf.minY - pad, 0, base.height - 1);
  const roiX2 = clampInt(maskBuf.maxX + pad, 0, base.width - 1);
  const roiY2 = clampInt(maskBuf.maxY + pad, 0, base.height - 1);
  const rw = roiX2 - roiX + 1;
  const rh = roiY2 - roiY + 1;
  if (rw < 5 || rh < 5) return base;

  const holeMask = new Uint8Array(rw * rh);
  const alphaMask = new Float32Array(rw * rh);

  for (let y = 1; y < rh - 1; y++) {
    const imgRow = (roiY + y) * base.width;
    const rRow = y * rw;
    for (let x = 1; x < rw - 1; x++) {
      const m = maskBuf.mask[imgRow + roiX + x];
      if (m > 0.01) {
        const ri = rRow + x;
        alphaMask[ri] = Math.min(1, m);
        holeMask[ri] = m >= 0.08 ? 1 : 0;
      }
    }
  }

  return solveHoleROI(base, roiX, roiY, rw, rh, holeMask, alphaMask, settings.spotType, settings.blendMode);
}

/**
 * Tool 2: Healing Brush (Alt+Click source sample) — transfers crisp source texture
 * while seamlessly adapting color & illumination to the destination via SOR harmonic blend.
 */
export function applyHealingBrushStroke(
  base: ImageData,
  maskBuf: HealingMaskBuffer,
  offsetDx: number,
  offsetDy: number,
  settings: HealingSettings
): ImageData {
  if (!maskBuf.hasAny) return base;

  const pad = 6;
  const roiX = clampInt(maskBuf.minX - pad, 0, base.width - 1);
  const roiY = clampInt(maskBuf.minY - pad, 0, base.height - 1);
  const roiX2 = clampInt(maskBuf.maxX + pad, 0, base.width - 1);
  const roiY2 = clampInt(maskBuf.maxY + pad, 0, base.height - 1);
  const rw = roiX2 - roiX + 1;
  const rh = roiY2 - roiY + 1;
  if (rw < 4 || rh < 4) return base;

  const n = rw * rh;
  const holeMask = new Uint8Array(n);
  const alphaMask = new Float32Array(n);
  const srcR = new Float32Array(n);
  const srcG = new Float32Array(n);
  const srcB = new Float32Array(n);
  const targetR = new Float32Array(n);
  const targetG = new Float32Array(n);
  const targetB = new Float32Array(n);

  const srcData = base.data;
  const w = base.width;
  const h = base.height;

  for (let y = 0; y < rh; y++) {
    const imgY = roiY + y;
    const rRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const imgX = roiX + x;
      const ri = rRow + x;
      const m = maskBuf.mask[imgY * w + imgX];
      const dstOff = (imgY * w + imgX) * 4;
      targetR[ri] = srcData[dstOff];
      targetG[ri] = srcData[dstOff + 1];
      targetB[ri] = srcData[dstOff + 2];

      const sx = clampInt(Math.round(imgX + offsetDx), 0, w - 1);
      const sy = clampInt(Math.round(imgY + offsetDy), 0, h - 1);
      const sOff = (sy * w + sx) * 4;
      srcR[ri] = srcData[sOff];
      srcG[ri] = srcData[sOff + 1];
      srcB[ri] = srcData[sOff + 2];

      if (m > 0.01 && x > 0 && x < rw - 1 && y > 0 && y < rh - 1) {
        alphaMask[ri] = Math.min(1, m);
        holeMask[ri] = 1;
      }
    }
  }

  // Replace mode skips harmonic illumination matching (like Photoshop Healing Brush "Replace")
  if (settings.blendMode !== 'replace') {
    solveHarmonicColorBlend(rw, rh, holeMask, srcR, srcG, srcB, targetR, targetG, targetB, 70, 1.62);
  }

  const out = new ImageData(new Uint8ClampedArray(base.data), w, h);
  const dst = out.data;

  for (let y = 0; y < rh; y++) {
    const imgRow = (roiY + y) * w;
    const rRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const ri = rRow + x;
      const a = alphaMask[ri];
      if (a <= 0.001) continue;
      const off = (imgRow + roiX + x) * 4;
      const hr = blendPixelChannel(srcData[off], srcR[ri], settings.blendMode);
      const hg = blendPixelChannel(srcData[off + 1], srcG[ri], settings.blendMode);
      const hb = blendPixelChannel(srcData[off + 2], srcB[ri], settings.blendMode);
      dst[off] = clamp255(srcData[off] + (hr - srcData[off]) * a);
      dst[off + 1] = clamp255(srcData[off + 1] + (hg - srcData[off + 1]) * a);
      dst[off + 2] = clamp255(srcData[off + 2] + (hb - srcData[off + 2]) * a);
    }
  }

  return out;
}

/**
 * Even-odd point-in-polygon hit test used for Patch Tool and Content-Aware Move Tool.
 */
export function isPointInPolygon(px: number, py: number, poly: Point2D[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function getPolygonBounds(poly: Point2D[], w: number, h: number): DirtyRect | null {
  if (poly.length < 3) return null;
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let i = 0; i < poly.length; i++) {
    if (poly[i].x < minX) minX = poly[i].x;
    if (poly[i].x > maxX) maxX = poly[i].x;
    if (poly[i].y < minY) minY = poly[i].y;
    if (poly[i].y > maxY) maxY = poly[i].y;
  }
  const x0 = clampInt(Math.floor(minX), 0, w - 1);
  const y0 = clampInt(Math.floor(minY), 0, h - 1);
  const x1 = clampInt(Math.ceil(maxX), 0, w - 1);
  const y1 = clampInt(Math.ceil(maxY), 0, h - 1);
  if (x1 - x0 < 3 || y1 - y0 < 3) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function rasterizePolygonMask(
  poly: Point2D[],
  roiX: number,
  roiY: number,
  rw: number,
  rh: number,
  feather = 2
): { holeMask: Uint8Array; alphaMask: Float32Array } {
  const n = rw * rh;
  const holeMask = new Uint8Array(n);
  for (let y = 1; y < rh - 1; y++) {
    const py = roiY + y + 0.5;
    const rRow = y * rw;
    for (let x = 1; x < rw - 1; x++) {
      if (isPointInPolygon(roiX + x + 0.5, py, poly)) {
        holeMask[rRow + x] = 1;
      }
    }
  }

  // Light feather along the interior boundary for silky transitions
  const alphaMask = new Float32Array(n);
  for (let y = 0; y < rh; y++) {
    const rRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const ri = rRow + x;
      if (holeMask[ri] === 0) continue;
      if (feather <= 0) {
        alphaMask[ri] = 1;
        continue;
      }
      let minDist = feather + 1;
      for (let oy = -feather; oy <= feather; oy++) {
        const ny = y + oy;
        for (let ox = -feather; ox <= feather; ox++) {
          const nx = x + ox;
          if (nx < 0 || nx >= rw || ny < 0 || ny >= rh || holeMask[ny * rw + nx] === 0) {
            const d = Math.hypot(ox, oy);
            if (d < minDist) minDist = d;
          }
        }
      }
      alphaMask[ri] = Math.min(1, minDist / (feather + 0.5));
    }
  }

  return { holeMask, alphaMask };
}

/**
 * Tool 3: Patch Tool — seamlessly patch a freehand lasso selection from another region.
 *   Source mode: replace selected area with texture from dragged destination.
 *   Destination mode: copy selected area onto dragged destination and blend.
 */
export function applyPatchTool(
  base: ImageData,
  polygon: Point2D[],
  dragDx: number,
  dragDy: number,
  mode: PatchToolMode
): ImageData {
  const w = base.width;
  const h = base.height;
  const targetPoly = mode === 'source' ? polygon : polygon.map((p) => ({ x: p.x + dragDx, y: p.y + dragDy }));
  const sampleDx = mode === 'source' ? dragDx : -dragDx;
  const sampleDy = mode === 'source' ? dragDy : -dragDy;

  const bounds = getPolygonBounds(targetPoly, w, h);
  if (!bounds) return base;

  const pad = 6;
  const roiX = clampInt(bounds.x - pad, 0, w - 1);
  const roiY = clampInt(bounds.y - pad, 0, h - 1);
  const roiX2 = clampInt(bounds.x + bounds.w + pad, 0, w - 1);
  const roiY2 = clampInt(bounds.y + bounds.h + pad, 0, h - 1);
  const rw = roiX2 - roiX + 1;
  const rh = roiY2 - roiY + 1;
  if (rw < 5 || rh < 5) return base;

  const { holeMask, alphaMask } = rasterizePolygonMask(targetPoly, roiX, roiY, rw, rh, 2);
  const n = rw * rh;
  const srcR = new Float32Array(n);
  const srcG = new Float32Array(n);
  const srcB = new Float32Array(n);
  const targetR = new Float32Array(n);
  const targetG = new Float32Array(n);
  const targetB = new Float32Array(n);
  const srcData = base.data;

  for (let y = 0; y < rh; y++) {
    const imgY = roiY + y;
    const rRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const imgX = roiX + x;
      const ri = rRow + x;
      const dstOff = (imgY * w + imgX) * 4;
      targetR[ri] = srcData[dstOff];
      targetG[ri] = srcData[dstOff + 1];
      targetB[ri] = srcData[dstOff + 2];

      const sx = clampInt(Math.round(imgX + sampleDx), 0, w - 1);
      const sy = clampInt(Math.round(imgY + sampleDy), 0, h - 1);
      const sOff = (sy * w + sx) * 4;
      srcR[ri] = srcData[sOff];
      srcG[ri] = srcData[sOff + 1];
      srcB[ri] = srcData[sOff + 2];
    }
  }

  solveHarmonicColorBlend(rw, rh, holeMask, srcR, srcG, srcB, targetR, targetG, targetB, 85, 1.65);

  const out = new ImageData(new Uint8ClampedArray(base.data), w, h);
  const dst = out.data;

  for (let y = 0; y < rh; y++) {
    const imgRow = (roiY + y) * w;
    const rRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const ri = rRow + x;
      const a = alphaMask[ri];
      if (a <= 0.001) continue;
      const off = (imgRow + roiX + x) * 4;
      dst[off] = clamp255(srcData[off] + (srcR[ri] - srcData[off]) * a);
      dst[off + 1] = clamp255(srcData[off + 1] + (srcG[ri] - srcData[off + 1]) * a);
      dst[off + 2] = clamp255(srcData[off + 2] + (srcB[ri] - srcData[off + 2]) * a);
    }
  }

  return out;
}

/**
 * Tool 4: Content-Aware Move Tool — drags a selected object to a new location,
 * heals the vacated original hole in Move mode, and softly blends the object at destination.
 */
export function applyContentAwareMove(
  base: ImageData,
  polygon: Point2D[],
  dragDx: number,
  dragDy: number,
  mode: ContentAwareMoveMode
): ImageData {
  const w = base.width;
  const h = base.height;
  const srcBounds = getPolygonBounds(polygon, w, h);
  if (!srcBounds) return base;

  // Step 1: Capture original object pixels BEFORE modifying the canvas
  const snapshot = new Uint8ClampedArray(base.data);

  // Step 2: In 'move' mode, seamlessly content-aware fill the vacated original region
  let working: ImageData;
  if (mode === 'move') {
    const pad = Math.max(20, Math.min(72, Math.round(Math.max(srcBounds.w, srcBounds.h) * 0.55)));
    const roiX = clampInt(srcBounds.x - pad, 0, w - 1);
    const roiY = clampInt(srcBounds.y - pad, 0, h - 1);
    const roiX2 = clampInt(srcBounds.x + srcBounds.w + pad, 0, w - 1);
    const roiY2 = clampInt(srcBounds.y + srcBounds.h + pad, 0, h - 1);
    const rw = roiX2 - roiX + 1;
    const rh = roiY2 - roiY + 1;
    const { holeMask, alphaMask } = rasterizePolygonMask(polygon, roiX, roiY, rw, rh, 2);
    // Slightly dilate holeMask by 2px so no dark fringe remains around the moved object
    const dilated = new Uint8Array(holeMask);
    const dilatedAlpha = new Float32Array(alphaMask);
    for (let y = 2; y < rh - 2; y++) {
      const rRow = y * rw;
      for (let x = 2; x < rw - 2; x++) {
        const ri = rRow + x;
        if (holeMask[ri] === 1) continue;
        if (
          holeMask[ri - 1] === 1 || holeMask[ri + 1] === 1 ||
          holeMask[ri - rw] === 1 || holeMask[ri + rw] === 1 ||
          holeMask[ri - 2] === 1 || holeMask[ri + 2] === 1 ||
          holeMask[ri - rw * 2] === 1 || holeMask[ri + rw * 2] === 1
        ) {
          dilated[ri] = 1;
          dilatedAlpha[ri] = 0.88;
        }
      }
    }
    working = solveHoleROI(base, roiX, roiY, rw, rh, dilated, dilatedAlpha, 'contentAware', 'normal');
  } else {
    working = new ImageData(new Uint8ClampedArray(base.data), w, h);
  }

  // Step 3: Paste the moved object at destination and softly blend its rim into the background
  const dstPoly = polygon.map((p) => ({ x: p.x + dragDx, y: p.y + dragDy }));
  const dstBounds = getPolygonBounds(dstPoly, w, h);
  if (!dstBounds) return working;

  const pad = 6;
  const roiX = clampInt(dstBounds.x - pad, 0, w - 1);
  const roiY = clampInt(dstBounds.y - pad, 0, h - 1);
  const roiX2 = clampInt(dstBounds.x + dstBounds.w + pad, 0, w - 1);
  const roiY2 = clampInt(dstBounds.y + dstBounds.h + pad, 0, h - 1);
  const rw = roiX2 - roiX + 1;
  const rh = roiY2 - roiY + 1;
  if (rw < 5 || rh < 5) return working;

  const { holeMask, alphaMask } = rasterizePolygonMask(dstPoly, roiX, roiY, rw, rh, 3);
  const n = rw * rh;
  const srcR = new Float32Array(n);
  const srcG = new Float32Array(n);
  const srcB = new Float32Array(n);
  const targetR = new Float32Array(n);
  const targetG = new Float32Array(n);
  const targetB = new Float32Array(n);
  const wData = working.data;

  for (let y = 0; y < rh; y++) {
    const imgY = roiY + y;
    const rRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const imgX = roiX + x;
      const ri = rRow + x;
      const dstOff = (imgY * w + imgX) * 4;
      targetR[ri] = wData[dstOff];
      targetG[ri] = wData[dstOff + 1];
      targetB[ri] = wData[dstOff + 2];

      const sx = clampInt(Math.round(imgX - dragDx), 0, w - 1);
      const sy = clampInt(Math.round(imgY - dragDy), 0, h - 1);
      const sOff = (sy * w + sx) * 4;
      srcR[ri] = snapshot[sOff];
      srcG[ri] = snapshot[sOff + 1];
      srcB[ri] = snapshot[sOff + 2];
    }
  }

  // Blend slightly preserving original object identity while melting edge seam smoothly
  const rawR = new Float32Array(srcR);
  const rawG = new Float32Array(srcG);
  const rawB = new Float32Array(srcB);
  solveHarmonicColorBlend(rw, rh, holeMask, srcR, srcG, srcB, targetR, targetG, targetB, 60, 1.55);

  const adaptFactor = 0.55;
  for (let y = 0; y < rh; y++) {
    const imgRow = (roiY + y) * w;
    const rRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const ri = rRow + x;
      const a = alphaMask[ri];
      if (a <= 0.001) continue;
      const off = (imgRow + roiX + x) * 4;
      const pr = rawR[ri] + (srcR[ri] - rawR[ri]) * adaptFactor;
      const pg = rawG[ri] + (srcG[ri] - rawG[ri]) * adaptFactor;
      const pb = rawB[ri] + (srcB[ri] - rawB[ri]) * adaptFactor;
      wData[off] = clamp255(wData[off] + (pr - wData[off]) * a);
      wData[off + 1] = clamp255(wData[off + 1] + (pg - wData[off + 1]) * a);
      wData[off + 2] = clamp255(wData[off + 2] + (pb - wData[off + 2]) * a);
    }
  }

  return working;
}

/**
 * Tool 5: Red Eye Tool — detects high-red pupil pixels inside a click area or dragged box
 * and restores natural deep charcoal/black while strictly preserving bright specular catchlights.
 */
export function applyRedEyeFix(
  base: ImageData,
  region: { x: number; y: number; w: number; h: number },
  pupilSizePct: number,
  darkenAmountPct: number
): { result: ImageData; changed: boolean } {
  const w = base.width;
  const h = base.height;
  const x0 = clampInt(Math.floor(region.x), 0, w - 1);
  const y0 = clampInt(Math.floor(region.y), 0, h - 1);
  const x1 = clampInt(Math.ceil(region.x + region.w), 0, w - 1);
  const y1 = clampInt(Math.ceil(region.y + region.h), 0, h - 1);
  const rw = x1 - x0 + 1;
  const rh = y1 - y0 + 1;
  if (rw < 4 || rh < 4) return { result: base, changed: false };

  const out = new ImageData(new Uint8ClampedArray(base.data), w, h);
  const src = base.data;
  const dst = out.data;

  const sizeScale = Math.max(0.2, Math.min(1.5, pupilSizePct / 50));
  const darken = Math.max(0.1, Math.min(1, darkenAmountPct / 100));

  // First pass: detect strongly red pixels and find their weighted centroid
  let sumX = 0;
  let sumY = 0;
  let sumW = 0;
  for (let y = y0; y <= y1; y++) {
    const rowOff = y * w;
    for (let x = x0; x <= x1; x++) {
      const off = (rowOff + x) * 4;
      const r = src[off];
      const g = src[off + 1];
      const b = src[off + 2];
      const gbMax = Math.max(g, b);
      const gbAvg = (g + b) * 0.5;
      const redness = r - gbMax * 0.92;
      const ratio = r / Math.max(1, gbAvg);
      if (redness > 26 && ratio > 1.38 && r > 60) {
        const wt = redness * (ratio - 1);
        sumX += x * wt;
        sumY += y * wt;
        sumW += wt;
      }
    }
  }

  if (sumW <= 1) return { result: base, changed: false };

  const cx = sumX / sumW;
  const cy = sumY / sumW;
  const radX = Math.max(3, rw * 0.45 * Math.min(1.15, sizeScale));
  const radY = Math.max(3, rh * 0.45 * Math.min(1.15, sizeScale));

  let changed = false;
  for (let y = y0; y <= y1; y++) {
    const ny = (y - cy) / radY;
    const ny2 = ny * ny;
    if (ny2 > 1.25) continue;
    const rowOff = y * w;
    for (let x = x0; x <= x1; x++) {
      const nx = (x - cx) / radX;
      const d2 = nx * nx + ny2;
      if (d2 > 1.25) continue;

      const off = (rowOff + x) * 4;
      const r = src[off];
      const g = src[off + 1];
      const b = src[off + 2];

      // Strictly preserve crisp white specular eye catchlights
      if (g > 165 && b > 165 && r > 175) continue;

      const gbAvg = (g + b) * 0.5;
      const gbMax = Math.max(g, b);
      const ratio = r / Math.max(1, gbAvg);
      const redness = r - gbMax * 0.88;
      if (redness <= 14 || ratio <= 1.22) continue;

      const redWeight = Math.min(1, Math.max(0, (ratio - 1.22) / 0.85)) * Math.min(1, Math.max(0, (redness - 14) / 48));
      const radialFalloff = Math.min(1, Math.max(0, (1.25 - d2) / 0.55));
      const mask = redWeight * radialFalloff;
      if (mask <= 0.01) continue;

      // Natural dark charcoal neutral target guided by green/blue luminance
      const neutralBase = (g * 0.58 + b * 0.42) * (1 - darken * 0.78);
      const nr = Math.min(r, neutralBase * 1.02);
      const ng = Math.min(g, neutralBase * 0.99);
      const nb = Math.min(b, neutralBase * 1.01);

      dst[off] = clamp255(r + (nr - r) * mask);
      dst[off + 1] = clamp255(g + (ng - g) * mask);
      dst[off + 2] = clamp255(b + (nb - b) * mask);
      changed = true;
    }
  }

  return { result: out, changed };
}
