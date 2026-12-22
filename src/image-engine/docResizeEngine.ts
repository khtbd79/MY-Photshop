/**
 * Fast, 100% Offline Document Edge Detection & Perspective Dewarp Engine ("CamScanner" style)
 * - Zero APIs, zero external dependencies, runs in milliseconds directly on ImageData.
 * - Multi-stage border-seeded flood-fill + largest-component convex hull + IRLS line-intersection
 *   recovers exact 4 corners even on rounded NID cards containing dense text & PDF417 barcodes!
 * - Exact 3x3 homography perspective warp with bilinear interpolation preserves full native sharpness.
 */

export interface NormPoint {
  x: number; // 0..1 normalized relative to image width
  y: number; // 0..1 normalized relative to image height
}

/** Ordered strictly [Top-Left, Top-Right, Bottom-Right, Bottom-Left] */
export type DocQuad = [NormPoint, NormPoint, NormPoint, NormPoint];

export type DocPresetId = 'auto' | 'nid' | 'passport' | 'a4' | 'legal' | 'square';
export type DocEnhanceMode = 'original' | 'magic' | 'bw' | 'grayscale';

export interface DocPresetOption {
  id: DocPresetId;
  label: string;
  desc: string;
  // Physical mm ratio (long / short); null = auto from detected quad edges
  ratio: number | null;
  widthMm?: number;
  heightMm?: number;
}

export const DOC_PRESETS: DocPresetOption[] = [
  { id: 'auto', label: 'Auto Ratio', desc: 'Keep natural card/page shape', ratio: null },
  { id: 'nid', label: 'NID / ID Card', desc: '85.6 × 54 mm (CR80)', ratio: 85.6 / 54, widthMm: 85.6, heightMm: 54 },
  { id: 'passport', label: 'Passport', desc: '125 × 88 mm', ratio: 125 / 88, widthMm: 125, heightMm: 88 },
  { id: 'a4', label: 'A4 Page', desc: '210 × 297 mm', ratio: 297 / 210, widthMm: 210, heightMm: 297 },
  { id: 'legal', label: 'Legal Page', desc: '216 × 356 mm', ratio: 356 / 216, widthMm: 216, heightMm: 356 },
  { id: 'square', label: 'Square 1:1', desc: 'Equal sides', ratio: 1 },
];

export function fullFrameQuad(margin = 0): DocQuad {
  const m = Math.max(0, Math.min(0.2, margin));
  return [
    { x: m, y: m },
    { x: 1 - m, y: m },
    { x: 1 - m, y: 1 - m },
    { x: m, y: 1 - m },
  ];
}

function dist(a: NormPoint, b: NormPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Order 4 arbitrary corner points strictly as [TL, TR, BR, BL]. */
export function orderQuadCorners(pts: NormPoint[]): DocQuad {
  if (pts.length !== 4) return fullFrameQuad(0.05);
  // Sort by y+x (smallest = TL, largest = BR) and y-x (smallest = TR, largest = BL)
  let tl = pts[0];
  let tr = pts[0];
  let br = pts[0];
  let bl = pts[0];
  let minSum = Infinity;
  let maxSum = -Infinity;
  let minDiff = Infinity;
  let maxDiff = -Infinity;

  for (const p of pts) {
    const s = p.x + p.y;
    const d = p.y - p.x;
    if (s < minSum) { minSum = s; tl = p; }
    if (s > maxSum) { maxSum = s; br = p; }
    if (d < minDiff) { minDiff = d; tr = p; }
    if (d > maxDiff) { maxDiff = d; bl = p; }
  }

  // Guard against duplicate assignment on extreme tilt: fall back to centroid-angle sort
  const uniq = new Set([tl, tr, br, bl]);
  if (uniq.size < 4) {
    const cx = pts.reduce((a, p) => a + p.x, 0) * 0.25;
    const cy = pts.reduce((a, p) => a + p.y, 0) * 0.25;
    const sorted = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
    // Start from the one closest to top-left
    let startIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < 4; i++) {
      const dd = sorted[i].x * sorted[i].x + sorted[i].y * sorted[i].y;
      if (dd < bestD) { bestD = dd; startIdx = i; }
    }
    return [
      sorted[startIdx],
      sorted[(startIdx + 1) % 4],
      sorted[(startIdx + 2) % 4],
      sorted[(startIdx + 3) % 4],
    ];
  }

  // Strict upright winding guard: guarantees TL is top-left, TR top-right, BR bottom-right, BL bottom-left
  const cx = (tl.x + tr.x + br.x + bl.x) * 0.25;
  const cy = (tl.y + tr.y + br.y + bl.y) * 0.25;
  const all = [tl, tr, br, bl].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );
  // Find the corner closest to top-left (smallest y, then x) — guarantees upright order!
  let start = 0;
  let best = Infinity;
  for (let i = 0; i < 4; i++) {
    const score = all[i].x + all[i].y;
    if (score < best) {
      best = score;
      start = i;
    }
  }
  const cand: DocQuad = [
    all[start],
    all[(start + 1) % 4],
    all[(start + 2) % 4],
    all[(start + 3) % 4],
  ];
  // In screen Y-down coords, clockwise order has (TR - TL) x (BL - TL) > 0
  const cross =
    (cand[1].x - cand[0].x) * (cand[3].y - cand[0].y) -
    (cand[1].y - cand[0].y) * (cand[3].x - cand[0].x);
  if (cross < 0) {
    return [cand[0], cand[3], cand[2], cand[1]];
  }
  return cand;
}

function quadArea(q: DocQuad): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function isConvexQuad(q: DocQuad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

interface Pt {
  x: number;
  y: number;
}

/** Andrew's monotone chain convex hull: O(N log N), < 1ms. */
function convexHull(points: Pt[]): Pt[] {
  if (points.length <= 3) return points.slice();
  const pts = points.slice().sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const lower: Pt[] = [];
  for (const p of pts) {
    while (lower.length >= 2) {
      const o = lower[lower.length - 2];
      const a = lower[lower.length - 1];
      if ((a.x - o.x) * (p.y - o.y) - (a.y - o.y) * (p.x - o.x) <= 0) lower.pop();
      else break;
    }
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2) {
      const o = upper[upper.length - 2];
      const a = upper[upper.length - 1];
      if ((a.x - o.x) * (p.y - o.y) - (a.y - o.y) * (p.x - o.x) <= 0) upper.pop();
      else break;
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Perpendicular distance from point p to segment a-b. */
function pointToLineDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

/** Robust line ax + by + c = 0 (with a^2 + b^2 = 1) fitted by 2-pass trimmed total least squares. */
interface Line2D {
  a: number;
  b: number;
  c: number;
}

function fitLineTLS(pts: Pt[]): Line2D | null {
  if (pts.length < 2) return null;
  let active = pts;
  let line: Line2D | null = null;

  for (let iter = 0; iter < 3; iter++) {
    if (active.length < 2) break;
    let mx = 0;
    let my = 0;
    for (const p of active) { mx += p.x; my += p.y; }
    mx /= active.length;
    my /= active.length;

    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (const p of active) {
      const dx = p.x - mx;
      const dy = p.y - my;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }
    // Direction of largest variance (eigenvector of covariance matrix)
    const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    // Normal vector perpendicular to direction
    const a = -Math.sin(theta);
    const b = Math.cos(theta);
    const c = -(a * mx + b * my);
    line = { a, b, c };

    if (iter < 2 && active.length >= 10) {
      // Keep points within robust distance threshold (trims rounded corners & stray bumps!)
      const dists = active.map((p) => Math.abs(a * p.x + b * p.y + c)).sort((u, v) => u - v);
      const med = dists[Math.floor(dists.length * 0.5)];
      const cut = Math.max(1.6, med * 2.2);
      const filtered = active.filter((p) => Math.abs(a * p.x + b * p.y + c) <= cut);
      if (filtered.length >= Math.max(5, Math.floor(pts.length * 0.35))) {
        active = filtered;
      }
    }
  }
  return line;
}

function intersectLines(l1: Line2D, l2: Line2D): Pt | null {
  const det = l1.a * l2.b - l2.a * l1.b;
  if (Math.abs(det) < 1e-6) return null;
  return {
    x: (l1.b * l2.c - l2.b * l1.c) / det,
    y: (l2.a * l1.c - l1.a * l2.c) / det,
  };
}

/**
 * Find the maximum-area inscribed 4-gon inside a convex hull (fast greedy + local refinement).
 * Handles arbitrary rotations cleanly (even 30-45° tilted cards!).
 */
function bestQuadFromHull(hull: Pt[]): [Pt, Pt, Pt, Pt] | null {
  const m = hull.length;
  if (m < 4) return null;
  if (m === 4) return [hull[0], hull[1], hull[2], hull[3]];

  const triArea = (a: Pt, b: Pt, c: Pt) =>
    Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) * 0.5;
  const quadArea4 = (i0: number, i1: number, i2: number, i3: number) =>
    triArea(hull[i0], hull[i1], hull[i2]) + triArea(hull[i0], hull[i2], hull[i3]);

  // Subsample hull evenly if very dense so search stays < 1ms
  let pts = hull;
  if (m > 48) {
    pts = [];
    const step = m / 48;
    for (let i = 0; i < 48; i++) pts.push(hull[Math.floor(i * step)]);
  }
  const n = pts.length;

  // Start with farthest diameter pair (a, c), then pick farthest on each side
  let bestA = 0;
  let bestC = Math.floor(n / 2);
  let maxD2 = -1;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = pts[j].x - pts[i].x;
      const dy = pts[j].y - pts[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 > maxD2) { maxD2 = d2; bestA = i; bestC = j; }
    }
  }

  let i0 = bestA;
  let i2 = bestC;
  let i1 = (i0 + 1) % n;
  let i3 = (i2 + 1) % n;

  const findMaxBetween = (start: number, end: number, pA: Pt, pB: Pt): number => {
    let bestIdx = (start + 1) % n;
    let bestD = -1;
    let cur = (start + 1) % n;
    while (cur !== end) {
      const d = pointToLineDist(pts[cur], pA, pB);
      if (d > bestD) { bestD = d; bestIdx = cur; }
      cur = (cur + 1) % n;
    }
    return bestIdx;
  };

  // Alternating coordinate ascent maximizes quad area accurately in ~4 iterations
  i1 = findMaxBetween(i0, i2, pts[i0], pts[i2]);
  i3 = findMaxBetween(i2, i0, pts[i2], pts[i0]);
  for (let iter = 0; iter < 5; iter++) {
    const prev = `${i0},${i1},${i2},${i3}`;
    i0 = findMaxBetween(i3, i1, pts[i3], pts[i1]);
    i1 = findMaxBetween(i0, i2, pts[i0], pts[i2]);
    i2 = findMaxBetween(i1, i3, pts[i1], pts[i3]);
    i3 = findMaxBetween(i2, i0, pts[i2], pts[i0]);
    if (`${i0},${i1},${i2},${i3}` === prev) break;
  }

  // Fallback unused helper warning suppression
  void quadArea4;

  return [pts[i0], pts[i1], pts[i2], pts[i3]];
}

/**
 * Refine initial 4 hull corners by fitting straight TLS lines to the middle 72% of each edge
 * from the real document boundary points, then intersecting adjacent lines.
 * This nails rounded corners on NID cards, bank cards & passports!
 */
function refineQuadWithEdgeLines(
  rough: [Pt, Pt, Pt, Pt],
  boundary: Pt[],
  w: number,
  h: number
): DocQuad | null {
  const ordered = orderQuadCorners(rough);
  const buckets: [Pt[], Pt[], Pt[], Pt[]] = [[], [], [], []];

  // Assign each boundary pixel to the nearest side (ignoring the corner cap 14% at each end)
  for (const p of boundary) {
    let bestSide = -1;
    let bestDist = Infinity;
    let bestT = 0;

    for (let s = 0; s < 4; s++) {
      const a = ordered[s];
      const b = ordered[(s + 1) % 4];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1) continue;
      const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
      if (t < -0.05 || t > 1.05) continue;
      const projX = a.x + t * dx;
      const projY = a.y + t * dy;
      const d = Math.hypot(p.x - projX, p.y - projY);
      if (d < bestDist) {
        bestDist = d;
        bestSide = s;
        bestT = t;
      }
    }

    // Trim 12% around each corner so rounded card corners don't pull edge lines inward
    const maxAllowedDist = Math.max(8, Math.min(w, h) * 0.085);
    if (bestSide >= 0 && bestDist <= maxAllowedDist && bestT >= 0.12 && bestT <= 0.88) {
      buckets[bestSide].push(p);
    }
  }

  const lines: Array<Line2D | null> = [null, null, null, null];
  for (let s = 0; s < 4; s++) {
    lines[s] = fitLineTLS(buckets[s]);
    if (!lines[s]) {
      // Fallback to straight segment between rough corners
      const a = ordered[s];
      const b = ordered[(s + 1) % 4];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const la = -dy / len;
      const lb = dx / len;
      lines[s] = { a: la, b: lb, c: -(la * a.x + lb * a.y) };
    }
  }

  const corners: NormPoint[] = [];
  for (let s = 0; s < 4; s++) {
    const prevLine = lines[(s + 3) % 4]!;
    const nextLine = lines[s]!;
    const pt = intersectLines(prevLine, nextLine);
    if (!pt) return null;
    // Allow tiny overhang clamped safely to [0, 1]
    const nx = Math.max(0, Math.min(1, pt.x / w));
    const ny = Math.max(0, Math.min(1, pt.y / h));
    corners.push({ x: nx, y: ny });
  }

  const finalQuad = orderQuadCorners(corners);
  if (!isConvexQuad(finalQuad)) return null;
  return finalQuad;
}

/**
 * Downsample an ImageData to maxDim pixels for blazing-fast offline analysis (< 20ms).
 */
function downsampleImage(source: ImageData, maxDim = 320): { w: number; h: number; r: Uint8Array; g: Uint8Array; b: Uint8Array; gray: Float32Array } {
  const { width, height, data } = source;
  const scale = Math.min(1, maxDim / Math.max(1, Math.max(width, height)));
  const w = Math.max(16, Math.round(width * scale));
  const h = Math.max(16, Math.round(height * scale));
  const n = w * h;
  const r = new Uint8Array(n);
  const g = new Uint8Array(n);
  const b = new Uint8Array(n);
  const gray = new Float32Array(n);

  const sx = width / w;
  const sy = height / h;
  for (let y = 0; y < h; y++) {
    const srcY = Math.min(height - 1, Math.floor((y + 0.5) * sy));
    const rowOut = y * w;
    const rowIn = srcY * width * 4;
    for (let x = 0; x < w; x++) {
      const srcX = Math.min(width - 1, Math.floor((x + 0.5) * sx));
      const p = rowIn + srcX * 4;
      const a = data[p + 3] / 255;
      // Treat transparent background as dark neutral so alpha-trimmed canvases detect cleanly
      const rv = Math.round(data[p] * a);
      const gv = Math.round(data[p + 1] * a);
      const bv = Math.round(data[p + 2] * a);
      const idx = rowOut + x;
      r[idx] = rv;
      g[idx] = gv;
      b[idx] = bv;
      gray[idx] = 0.299 * rv + 0.587 * gv + 0.114 * bv;
    }
  }
  return { w, h, r, g, b, gray };
}

function medianOf(arr: number[]): number {
  if (arr.length === 0) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length * 0.5)];
}

/** Otsu threshold on 0..255 scalar array. */
function computeOtsu(vals: Float32Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < vals.length; i++) {
    const v = Math.max(0, Math.min(255, vals[i] | 0));
    hist[v]++;
  }
  const total = vals.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 40;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > maxVar) {
      maxVar = v;
      threshold = t;
    }
  }
  return threshold;
}

/** Find largest 4-connected foreground component & return its boundary pixels. */
function extractLargestComponentBoundary(fg: Uint8Array, w: number, h: number): { area: number; boundary: Pt[] } | null {
  const n = w * h;
  const labels = new Int32Array(n);
  const queue = new Int32Array(n);
  let bestLabel = 0;
  let bestArea = 0;
  let curLabel = 0;

  for (let i = 0; i < n; i++) {
    if (!fg[i] || labels[i]) continue;
    curLabel++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    labels[i] = curLabel;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0 && fg[idx - 1] && !labels[idx - 1]) { labels[idx - 1] = curLabel; queue[tail++] = idx - 1; }
      if (x < w - 1 && fg[idx + 1] && !labels[idx + 1]) { labels[idx + 1] = curLabel; queue[tail++] = idx + 1; }
      if (y > 0 && fg[idx - w] && !labels[idx - w]) { labels[idx - w] = curLabel; queue[tail++] = idx - w; }
      if (y < h - 1 && fg[idx + w] && !labels[idx + w]) { labels[idx + w] = curLabel; queue[tail++] = idx + w; }
    }

    if (tail > bestArea) {
      bestArea = tail;
      bestLabel = curLabel;
    }
  }

  if (bestLabel === 0 || bestArea < n * 0.06) return null;

  const boundary: Pt[] = [];
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      if (labels[idx] !== bestLabel) continue;
      const isBorder =
        x === 0 ||
        x === w - 1 ||
        y === 0 ||
        y === h - 1 ||
        labels[idx - 1] !== bestLabel ||
        labels[idx + 1] !== bestLabel ||
        labels[idx - w] !== bestLabel ||
        labels[idx + w] !== bestLabel;
      if (isBorder) boundary.push({ x, y });
    }
  }
  return { area: bestArea, boundary };
}

/**
 * Automatically detect the 4 corners of a document (NID card, passport, receipt, paper)
 * inside an ImageData in ~15-25ms — 100% offline.
 */
export function detectDocumentQuad(source: ImageData): { quad: DocQuad; confidence: number; elapsedMs: number } {
  const t0 = performance.now();
  const { w, h, r, g, b, gray } = downsampleImage(source, 320);
  const n = w * h;

  // 1) Sample border strip to characterize table/surface background color
  const br: number[] = [];
  const bg: number[] = [];
  const bb: number[] = [];
  const bGray: number[] = [];
  const pad = Math.max(2, Math.round(Math.min(w, h) * 0.03));
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (x < pad || x >= w - pad || y < pad || y >= h - pad) {
        const i = y * w + x;
        br.push(r[i]);
        bg.push(g[i]);
        bb.push(b[i]);
        bGray.push(gray[i]);
      }
    }
  }
  const bgR = medianOf(br);
  const bgG = medianOf(bg);
  const bgB = medianOf(bb);
  const bgL = medianOf(bGray);

  // Measure color distance from background for every pixel
  const distMap = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const dr = r[i] - bgR;
    const dg = g[i] - bgG;
    const db = b[i] - bgB;
    const dl = Math.abs(gray[i] - bgL);
    const colD = Math.sqrt((dr * dr + dg * dg + db * db) * 0.45);
    distMap[i] = Math.min(255, Math.max(dl, colD));
  }

  // Smooth distMap with simple 1-pass 3x3 average to eliminate grain & tiny edges
  const smoothDist = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      smoothDist[i] =
        (distMap[i - w - 1] + distMap[i - w] + distMap[i - w + 1] +
         distMap[i - 1] + distMap[i] + distMap[i + 1] +
         distMap[i + w - 1] + distMap[i + w] + distMap[i + w + 1]) * (1 / 9);
    }
  }

  // Try two complementary border-flood-fill thresholds (Otsu & gentler lower threshold)
  const otsuT = computeOtsu(smoothDist);
  const thresholds = [
    Math.max(20, Math.min(130, otsuT * 0.72)),
    Math.max(16, Math.min(110, otsuT * 0.52)),
    Math.max(26, Math.min(140, otsuT * 0.90)),
  ];

  let bestQuad: DocQuad | null = null;
  let bestScore = -1;

  for (const thr of thresholds) {
    // Border-seeded flood fill marks ONLY connected exterior background!
    // Interior barcodes, Bengali text, photos & dark stamps automatically become solid foreground!
    const isBg = new Uint8Array(n);
    const qArr = new Int32Array(n);
    let head = 0;
    let tail = 0;

    const trySeed = (x: number, y: number) => {
      const idx = y * w + x;
      if (isBg[idx]) return;
      if (smoothDist[idx] <= thr) {
        isBg[idx] = 1;
        qArr[tail++] = idx;
      }
    };
    for (let x = 0; x < w; x++) { trySeed(x, 0); trySeed(x, h - 1); }
    for (let y = 0; y < h; y++) { trySeed(0, y); trySeed(w - 1, y); }

    while (head < tail) {
      const idx = qArr[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0 && !isBg[idx - 1] && smoothDist[idx - 1] <= thr) { isBg[idx - 1] = 1; qArr[tail++] = idx - 1; }
      if (x < w - 1 && !isBg[idx + 1] && smoothDist[idx + 1] <= thr) { isBg[idx + 1] = 1; qArr[tail++] = idx + 1; }
      if (y > 0 && !isBg[idx - w] && smoothDist[idx - w] <= thr) { isBg[idx - w] = 1; qArr[tail++] = idx - w; }
      if (y < h - 1 && !isBg[idx + w] && smoothDist[idx + w] <= thr) { isBg[idx + w] = 1; qArr[tail++] = idx + w; }
    }

    const fg = new Uint8Array(n);
    let fgCount = 0;
    for (let i = 0; i < n; i++) {
      if (!isBg[i]) { fg[i] = 1; fgCount++; }
    }
    const fgRatio = fgCount / n;
    if (fgRatio < 0.08 || fgRatio > 0.96) continue;

    const comp = extractLargestComponentBoundary(fg, w, h);
    if (!comp || comp.boundary.length < 24) continue;

    const hull = convexHull(comp.boundary);
    const rough = bestQuadFromHull(hull);
    if (!rough) continue;

    const refined = refineQuadWithEdgeLines(rough, comp.boundary, w, h);
    if (!refined) continue;

    const qa = quadArea(refined);
    const compRatio = comp.area / n;
    if (qa < 0.08 || qa > 0.98) continue;

    // Score how tightly the fitted quad matches the real solid document area (rectangularity!)
    const rectangularity = Math.min(compRatio / qa, qa / compRatio);
    // Slight preference for mid-sized clear document quads (not 97% full-frame border fallback)
    const sizeBonus = qa < 0.92 ? 1.0 : 0.72;
    const score = rectangularity * sizeBonus;

    if (score > bestScore) {
      bestScore = score;
      bestQuad = refined;
    }
  }

  // Fallback: Sobel strong-edge outer convex quad if flood fill couldn't isolate the document
  if (!bestQuad || bestScore < 0.65) {
    const grad = new Float32Array(n);
    const hist = new Uint32Array(256);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        const gx =
          -gray[i - w - 1] + gray[i - w + 1] -
          2 * gray[i - 1] + 2 * gray[i + 1] -
          gray[i + w - 1] + gray[i + w + 1];
        const gy =
          -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1] +
          gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
        const mag = Math.min(255, Math.hypot(gx, gy) * 0.25);
        grad[i] = mag;
        hist[mag | 0]++;
      }
    }
    let acc = 0;
    let p92 = 40;
    const target = n * 0.92;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= target) { p92 = v; break; }
    }
    const edgeCut = Math.max(22, p92);
    const edgePts: Pt[] = [];
    for (let y = 2; y < h - 2; y++) {
      const row = y * w;
      for (let x = 2; x < w - 2; x++) {
        if (grad[row + x] >= edgeCut) edgePts.push({ x, y });
      }
    }
    if (edgePts.length >= 24) {
      const hull = convexHull(edgePts);
      const rough = bestQuadFromHull(hull);
      if (rough) {
        const refined = refineQuadWithEdgeLines(rough, edgePts, w, h);
        if (refined) {
          const qa = quadArea(refined);
          if (qa >= 0.12 && qa <= 0.95 && (!bestQuad || bestScore < 0.55)) {
            bestQuad = refined;
            bestScore = Math.max(bestScore, 0.62);
          }
        }
      }
    }
  }

  const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
  if (!bestQuad) {
    return { quad: fullFrameQuad(0.06), confidence: 0, elapsedMs };
  }
  return { quad: bestQuad, confidence: Math.max(0.1, Math.min(1, bestScore)), elapsedMs };
}

/**
 * Solve 8x8 linear system A*x = b via Gaussian elimination with partial pivoting.
 * Maps destination rectangle -> source quad (inverse homography for gap-free warping).
 */
function computeHomography(
  dstCorners: [Pt, Pt, Pt, Pt],
  srcCorners: [Pt, Pt, Pt, Pt]
): number[] | null {
  const A: number[][] = [];
  const rhs: number[] = [];

  for (let i = 0; i < 4; i++) {
    const x = dstCorners[i].x;
    const y = dstCorners[i].y;
    const u = srcCorners[i].x;
    const v = srcCorners[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    rhs.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    rhs.push(v);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxAbs = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(A[r][col]);
      if (val > maxAbs) { maxAbs = val; pivot = r; }
    }
    if (maxAbs < 1e-10) return null;
    if (pivot !== col) {
      [A[col], A[pivot]] = [A[pivot], A[col]];
      [rhs[col], rhs[pivot]] = [rhs[pivot], rhs[col]];
    }
    const diag = A[col][col];
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / diag;
      rhs[r] -= f * rhs[col];
      for (let c = col; c < n; c++) {
        A[r][c] -= f * A[col][c];
      }
    }
  }

  const h = new Array<number>(9);
  for (let r = n - 1; r >= 0; r--) {
    let sum = rhs[r];
    for (let c = r + 1; c < n; c++) sum -= A[r][c] * h[c];
    h[r] = sum / A[r][r];
  }
  h[8] = 1;
  return h;
}

/**
 * Compute natural exact-resolution output pixel dimensions from a normalized quad & preset.
 */
export function computeWarpedSize(
  srcW: number,
  srcH: number,
  quad: DocQuad,
  presetId: DocPresetId
): { width: number; height: number } {
  const [tl, tr, br, bl] = quad.map((p) => ({ x: p.x * srcW, y: p.y * srcH }));
  const topW = dist(tl, tr);
  const botW = dist(bl, br);
  const leftH = dist(tl, bl);
  const rightH = dist(tr, br);

  let outW = Math.max(16, Math.round(Math.max(topW, botW)));
  let outH = Math.max(16, Math.round(Math.max(leftH, rightH)));

  const preset = DOC_PRESETS.find((p) => p.id === presetId);
  if (preset && preset.ratio) {
    const isLandscape = outW >= outH;
    const targetAspect = isLandscape ? preset.ratio : 1 / preset.ratio;
    const curArea = outW * outH;
    // Keep roughly the same native pixel density without blowing up memory or losing detail
    outW = Math.max(16, Math.round(Math.sqrt(curArea * targetAspect)));
    outH = Math.max(16, Math.round(outW / targetAspect));
  }

  // Soft safety cap so massive photos never hang the browser tab
  const maxSide = 4096;
  if (outW > maxSide || outH > maxSide) {
    const s = maxSide / Math.max(outW, outH);
    outW = Math.round(outW * s);
    outH = Math.round(outH * s);
  }
  return { width: outW, height: outH };
}

/** Fast O(N) separable sliding-window box blur for uneven-lighting document background removal. */
function boxBlurGray(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const r = Math.max(2, Math.min(80, Math.round(radius)));
  const inv = 1 / (r * 2 + 1);
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    const first = src[row];
    const last = src[row + w - 1];
    for (let k = -r; k <= r; k++) sum += k < 0 ? first : k >= w ? last : src[row + k];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * inv;
      const ox = x - r;
      const ix = x + r + 1;
      sum += (ix >= w ? last : src[row + ix]) - (ox < 0 ? first : src[row + ox]);
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    const first = tmp[x];
    const last = tmp[(h - 1) * w + x];
    for (let k = -r; k <= r; k++) sum += k < 0 ? first : k >= h ? last : tmp[k * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum * inv;
      const oy = y - r;
      const iy = y + r + 1;
      sum += (iy >= h ? last : tmp[iy * w + x]) - (oy < 0 ? first : tmp[oy * w + x]);
    }
  }
  return out;
}

/**
 * Apply CamScanner-style offline document enhancement (Magic Color / Clean B&W / Grayscale)
 * plus optional brightness & contrast tweaks.
 */
function enhanceDocumentImage(
  img: ImageData,
  mode: DocEnhanceMode,
  brightness: number,
  contrast: number
): ImageData {
  if (mode === 'original' && brightness === 0 && contrast === 0) return img;

  const { width, height, data } = img;
  const n = width * height;
  const out = new Uint8ClampedArray(data.length);

  let bgMap: Float32Array | null = null;
  if (mode === 'magic' || mode === 'bw' || mode === 'grayscale') {
    const lum = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    }
    // Downscale illumination map estimate for blazing speed + smooth shadow removal
    const radius = Math.max(10, Math.round(Math.min(width, height) * 0.045));
    bgMap = boxBlurGray(lum, width, height, radius);
  }

  const cFactor = Math.pow((contrast + 100) / 100, 1.35);
  const bOffset = brightness * 1.6;

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    let rv = data[p];
    let gv = data[p + 1];
    let bv = data[p + 2];

    if (mode === 'magic' && bgMap) {
      // Illumination division turns dull grey paper crisp white while preserving stamps/photos/text!
      const bg = Math.max(48, bgMap[i]);
      const gain = Math.min(2.15, 242 / bg);
      rv = rv * gain;
      gv = gv * gain;
      bv = bv * gain;
      // Gentle S-curve contrast boost makes dark Bengali text & barcodes razor sharp
      rv = (rv - 148) * 1.24 + 160;
      gv = (gv - 148) * 1.24 + 160;
      bv = (bv - 148) * 1.24 + 160;
      // Snap near-white paper cleanly to crisp pure white
      const y = 0.299 * rv + 0.587 * gv + 0.114 * bv;
      if (y > 224) {
        const lift = Math.min(1, (y - 224) / 26);
        rv = rv + (255 - rv) * lift;
        gv = gv + (255 - gv) * lift;
        bv = bv + (255 - bv) * lift;
      }
    } else if (mode === 'bw' && bgMap) {
      const y = 0.299 * rv + 0.587 * gv + 0.114 * bv;
      const bg = Math.max(40, bgMap[i]);
      const ratio = y / bg;
      // Smooth anti-aliased threshold around 0.80 keeps thin Bengali strokes & barcodes clean
      const v = ratio >= 0.84 ? 255 : ratio <= 0.68 ? 0 : ((ratio - 0.68) / 0.16) * 255;
      rv = v;
      gv = v;
      bv = v;
    } else if (mode === 'grayscale' && bgMap) {
      const y = 0.299 * rv + 0.587 * gv + 0.114 * bv;
      const bg = Math.max(48, bgMap[i]);
      const norm = (y * (242 / bg) - 145) * 1.22 + 155;
      rv = norm;
      gv = norm;
      bv = norm;
    }

    if (brightness !== 0 || contrast !== 0) {
      rv = (rv - 128) * cFactor + 128 + bOffset;
      gv = (gv - 128) * cFactor + 128 + bOffset;
      bv = (bv - 128) * cFactor + 128 + bOffset;
    }

    out[p] = rv < 0 ? 0 : rv > 255 ? 255 : rv;
    out[p + 1] = gv < 0 ? 0 : gv > 255 ? 255 : gv;
    out[p + 2] = bv < 0 ? 0 : bv > 255 ? 255 : bv;
    out[p + 3] = 255;
  }

  return new ImageData(out, width, height);
}

/**
 * Rectify (perspective-dewarp) a document ImageData using exact bilinear homography sampling.
 */
export function warpDocumentImage(
  source: ImageData,
  quad: DocQuad,
  presetId: DocPresetId,
  enhanceMode: DocEnhanceMode = 'original',
  brightness = 0,
  contrast = 0,
  maxOutputDim?: number
): ImageData {
  const sw = source.width;
  const sh = source.height;
  const sData = source.data;

  let { width: outW, height: outH } = computeWarpedSize(sw, sh, quad, presetId);
  if (maxOutputDim && (outW > maxOutputDim || outH > maxOutputDim)) {
    const s = maxOutputDim / Math.max(outW, outH);
    outW = Math.max(16, Math.round(outW * s));
    outH = Math.max(16, Math.round(outH * s));
  }

  const srcPts: [Pt, Pt, Pt, Pt] = [
    { x: quad[0].x * (sw - 1), y: quad[0].y * (sh - 1) },
    { x: quad[1].x * (sw - 1), y: quad[1].y * (sh - 1) },
    { x: quad[2].x * (sw - 1), y: quad[2].y * (sh - 1) },
    { x: quad[3].x * (sw - 1), y: quad[3].y * (sh - 1) },
  ];
  const dstPts: [Pt, Pt, Pt, Pt] = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  const H = computeHomography(dstPts, srcPts);
  if (!H) {
    return new ImageData(new Uint8ClampedArray(sData), sw, sh);
  }
  const h0 = H[0], h1 = H[1], h2 = H[2];
  const h3 = H[3], h4 = H[4], h5 = H[5];
  const h6 = H[6], h7 = H[7];

  const out = new Uint8ClampedArray(outW * outH * 4);
  const maxX = sw - 1;
  const maxY = sh - 1;

  for (let y = 0; y < outH; y++) {
    let rowU = h1 * y + h2;
    let rowV = h4 * y + h5;
    let rowW = h7 * y + 1;
    let pOut = y * outW * 4;

    for (let x = 0; x < outW; x++, pOut += 4) {
      const invW = 1 / rowW;
      const sx = rowU * invW;
      const sy = rowV * invW;
      rowU += h0;
      rowV += h3;
      rowW += h6;

      if (sx < 0 || sy < 0 || sx > maxX || sy > maxY) {
        out[pOut] = 255;
        out[pOut + 1] = 255;
        out[pOut + 2] = 255;
        out[pOut + 3] = 255;
        continue;
      }

      const x0 = sx | 0;
      const y0 = sy | 0;
      const x1 = x0 < maxX ? x0 + 1 : x0;
      const y1 = y0 < maxY ? y0 + 1 : y0;
      const fx = sx - x0;
      const fy = sy - y0;
      const ifx = 1 - fx;
      const ify = 1 - fy;

      const w00 = ifx * ify;
      const w10 = fx * ify;
      const w01 = ifx * fy;
      const w11 = fx * fy;

      const p00 = (y0 * sw + x0) * 4;
      const p10 = (y0 * sw + x1) * 4;
      const p01 = (y1 * sw + x0) * 4;
      const p11 = (y1 * sw + x1) * 4;

      out[pOut] = sData[p00] * w00 + sData[p10] * w10 + sData[p01] * w01 + sData[p11] * w11;
      out[pOut + 1] = sData[p00 + 1] * w00 + sData[p10 + 1] * w10 + sData[p01 + 1] * w01 + sData[p11 + 1] * w11;
      out[pOut + 2] = sData[p00 + 2] * w00 + sData[p10 + 2] * w10 + sData[p01 + 2] * w01 + sData[p11 + 2] * w11;
      out[pOut + 3] = 255;
    }
  }

  return enhanceDocumentImage(new ImageData(out, outW, outH), enhanceMode, brightness, contrast);
}
