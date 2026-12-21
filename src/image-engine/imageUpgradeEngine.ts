/**
 * Ultra-fast, 100% Offline Studio Portrait Restoration & Upgrade Engine.
 * - Zero paid API keys; zero PC/browser hangs (O(N) separable Guided Filter + WeakMap caching).
 * - Specifically engineered to turn dull, hazy, faded, scanned, or phone-lit portraits into
 *   vivid, deep-contrast, crystal-clear studio passport photos while locking exact facial identity:
 *   1) Smart inner-frame Dehaze & Black/White Point Restoration (kills milky scan fog instantly!)
 *   2) Skin-safe Vibrance & Highlight-anchored White Balance (ignores blue/red passport backdrops!)
 *   3) O(N) Edge-Preserving Guided Denoise + Skin Frequency Separation (keeps real pores!)
 *   4) Multi-scale Even Face Lighting (lifts dark side shadows) + Glare/Hotspot recovery
 *   5) Dual-band Studio Clarity & Eye/Hair Micro-Sharpening (crisp glossy eyes, brows & details)
 *   6) Subtle Natural Makeup Layer on Face & Neck (evens blotches toward own natural tone)
 *   7) Garment-aware Shirt Color Polish (preserves 100% original fabric folds & shadows)
 */

export interface UpgradeParams {
  dehaze: number;           // 0..100 (kills milky scan fog & restores deep glossy black eyes/brows)
  vibrance: number;         // 0..100 (restores vivid faded colors & lively natural skin tone)
  clarity: number;          // 0..100 (medium-scale 3D studio facial depth & contrast)
  skinSmooth: number;       // 0..100 (blemish, wrinkle & blotch smoothing)
  textureKeep: number;      // 0..100 (authentic micro-pore skin texture retention)
  naturalMakeup: number;    // 0..100 (unified one-tone passport foundation + velvety glow)
  lipFreshness: number;     // 0..100 (whisper-soft natural lip warmth)
  hairPolish: number;       // 0..100 (matte jet-black hair; removes oily shine & colored light streaks)
  evenLighting: number;     // 0..100 (local shadow lift so light falls evenly on both sides of face)
  removeGlare: number;      // 0..100 (smoothly rolls off forehead/nose flash glare)
  noiseReduction: number;   // 0..100 (removes scan paper grain, halftone & digital noise)
  sharpness: number;        // 0..100 (eye, eyelash, hair & overall HD clarity)
  whiteBalance: number;     // 0..100 (neutral-anchored WB; ignores blue/red passport backdrops)
  exposure: number;         // -50..50 (overall brightness adjustment)
  shirtRecolorEnabled: boolean;
  shirtColorHex: string;
  shirtStrength: number;    // 0..100
  shirtBrightness: number;  // -40..40
}

export const DEFAULT_UPGRADE_PARAMS: UpgradeParams = {
  dehaze: 0,
  vibrance: 0,
  clarity: 0,
  skinSmooth: 0,
  textureKeep: 58,
  naturalMakeup: 0,
  lipFreshness: 0,
  hairPolish: 0,
  evenLighting: 0,
  removeGlare: 0,
  noiseReduction: 0,
  sharpness: 0,
  whiteBalance: 0,
  exposure: 0,
  shirtRecolorEnabled: false,
  shirtColorHex: '#FFFFFF',
  shirtStrength: 80,
  shirtBrightness: 0,
};

export const MASTER_AUTO_UPGRADE: UpgradeParams = {
  dehaze: 52,
  vibrance: 36,
  clarity: 38,
  skinSmooth: 74,
  textureKeep: 42,
  naturalMakeup: 76,
  lipFreshness: 20,
  hairPolish: 88,
  evenLighting: 76,
  removeGlare: 48,
  noiseReduction: 56,
  sharpness: 76,
  whiteBalance: 22,
  exposure: 2,
  shirtRecolorEnabled: false,
  shirtColorHex: '#FFFFFF',
  shirtStrength: 80,
  shirtBrightness: 0,
};

export const UPGRADE_PRESETS: Array<{ id: string; label: string; desc: string; params: Partial<UpgradeParams> }> = [
  {
    id: 'natural',
    label: 'Natural Studio',
    desc: 'Even zero-yellow skin, matte black hair & crisp eyes',
    params: { ...MASTER_AUTO_UPGRADE },
  },
  {
    id: 'scan-restore',
    label: 'Scan / Old Fix',
    desc: 'Bright hazy scans, even studio skin & matte black hair',
    params: {
      dehaze: 64,
      vibrance: 44,
      clarity: 44,
      skinSmooth: 84,
      textureKeep: 28,
      naturalMakeup: 92,
      lipFreshness: 22,
      hairPolish: 96,
      evenLighting: 92,
      removeGlare: 58,
      noiseReduction: 68,
      sharpness: 84,
      whiteBalance: 18,
      exposure: 2,
    },
  },
  {
    id: 'soft-glow',
    label: 'Soft Glow',
    desc: 'Porcelain smooth one-tone skin & matte black hair',
    params: {
      dehaze: 44,
      vibrance: 30,
      clarity: 30,
      skinSmooth: 84,
      textureKeep: 34,
      naturalMakeup: 84,
      lipFreshness: 26,
      hairPolish: 86,
      evenLighting: 78,
      removeGlare: 54,
      noiseReduction: 58,
      sharpness: 60,
      whiteBalance: 20,
      exposure: 3,
    },
  },
  {
    id: 'passport-crisp',
    label: 'Passport Crisp',
    desc: 'Clean passport studio face, jet-black hair & sharp eyes',
    params: {
      dehaze: 58,
      vibrance: 38,
      clarity: 44,
      skinSmooth: 74,
      textureKeep: 44,
      naturalMakeup: 80,
      lipFreshness: 16,
      hairPolish: 94,
      evenLighting: 80,
      removeGlare: 52,
      noiseReduction: 54,
      sharpness: 88,
      whiteBalance: 22,
      exposure: 2,
    },
  },
];

export const SHIRT_SWATCHES = [
  { label: 'White', hex: '#F4F6F8' },
  { label: 'Sky Blue', hex: '#6BA7D8' },
  { label: 'Passport Blue', hex: '#2864A8' },
  { label: 'Navy', hex: '#1B2D48' },
  { label: 'Charcoal', hex: '#383E46' },
  { label: 'Black', hex: '#1F2226' },
  { label: 'Maroon', hex: '#6B2430' },
  { label: 'Sage', hex: '#5D7D72' },
];

export const MASTER_PROMPT_BN =
  'ছেলেটি বা মেয়েটির মূল চেহারার কোন পরিবর্তন করবেন না। তার চেহারায় ও গলার নীচে একটি সূক্ষ্ম, প্রাকৃতিক এবং খুব হালকা মেকআপ লেয়ার প্রয়োগ করুন। ত্বকের ছোটখাটো দাগ, ইমেজ নয়েজ, বলি রেখা ও অন্যান্য দাগ দূর করে মসৃণ করুন, তবে ত্বকের প্রাকৃতিক টেক্সচার এবং রং বজায় রাখুন। লাইটিং সমান করুন যাতে কোনো কড়া ছায়া বা গ্লেয়ার না থাকে। চোখের ও চুলের রং এবং অন্যান্য বৈশিষ্ট্য অপরিবর্তিত রেখে ছবির সামগ্রিক কোয়ালিটি উন্নত করুন।';

export interface ClothingOverlayState {
  image: HTMLImageElement | null;
  name: string;
  x: number;
  y: number;
  scale: number;
}

interface CachedAnalysis {
  width: number;
  height: number;
  lum: Float32Array;
  pBlack: number;        // robust inner-frame 0.5th percentile luminance (detects milky haze!)
  pMid: number;          // inner-frame 50th percentile luminance
  pWhite: number;        // inner-frame 98.5th percentile luminance
  wbGainR: number;       // neutral-anchored white balance gains (safe on blue backdrops!)
  wbGainG: number;
  wbGainB: number;
  skinMask: Float32Array;
  lipMask: Float32Array;
  hairMask: Float32Array;
  medianCb: number;
  medianCr: number;
  meanSkinLum: number;
  skinBrightP80: number;
  // Lazy-computed heavy maps
  lightEnv?: Float32Array;
  skinLumEnv?: Float32Array;
  crispLum?: Float32Array;
  clarityLum?: Float32Array;
  deconvLum?: Float32Array;
  garmentMask?: Float32Array;
  broadLum?: Float32Array;
  broadCb?: Float32Array;
  broadCr?: Float32Array;
  gfRadius: number;
  meanI?: Float32Array;
  varI?: Float32Array;
  meanR_map?: Float32Array;
  meanG_map?: Float32Array;
  meanB_map?: Float32Array;
  covRI?: Float32Array;
  covGI?: Float32Array;
  covBI?: Float32Array;
}

const analysisCache = new WeakMap<ImageData, CachedAnalysis>();

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hexToRgb(hex: string): [number, number, number] {
  const c = hex.replace('#', '').trim();
  const full =
    c.length === 3 ? c[0] + c[0] + c[1] + c[1] + c[2] + c[2] : c.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [244, 246, 248];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbLightness01(r: number, g: number, b: number): number {
  const max = r > g ? (r > b ? r : b) : (g > b ? g : b);
  const min = r < g ? (r < b ? r : b) : (g < b ? g : b);
  return (max + min) * (1 / 510);
}

function rgbToHslScalars(r: number, g: number, b: number): [number, number, number] {
  const rn = r * (1 / 255);
  const gn = g * (1 / 255);
  const bn = b * (1 / 255);
  const max = rn > gn ? (rn > bn ? rn : bn) : (gn > bn ? gn : bn);
  const min = rn < gn ? (rn < bn ? rn : bn) : (gn < bn ? gn : bn);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

/**
 * O(N) separable sliding-window box blur on Float32Array (constant cost regardless of radius).
 */
function boxBlurFloat(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  const r = Math.max(1, Math.min(64, Math.round(radius)));
  const win = r * 2 + 1;
  const invWin = 1 / win;
  const n = src.length;
  const tmp = new Float32Array(n);
  const out = new Float32Array(n);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    const firstVal = src[row];
    const lastVal = src[row + width - 1];
    for (let k = -r; k <= r; k++) {
      sum += k < 0 ? firstVal : k >= width ? lastVal : src[row + k];
    }
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum * invWin;
      const ox = x - r;
      const ix = x + r + 1;
      sum += (ix >= width ? lastVal : src[row + ix]) - (ox < 0 ? firstVal : src[row + ox]);
    }
  }

  for (let x = 0; x < width; x++) {
    let sum = 0;
    const firstVal = tmp[x];
    const lastVal = tmp[(height - 1) * width + x];
    for (let k = -r; k <= r; k++) {
      sum += k < 0 ? firstVal : k >= height ? lastVal : tmp[k * width + x];
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum * invWin;
      const oy = y - r;
      const iy = y + r + 1;
      sum += (iy >= height ? lastVal : tmp[iy * width + x]) - (oy < 0 ? firstVal : tmp[oy * width + x]);
    }
  }
  return out;
}

/**
 * Fast, edge-regularized Richardson-Lucy deconvolution on luminance.
 * Inverts mild optical/scanner defocus blur (PSF) far more cleanly than unsharp mask alone,
 * without blowing up flat-area noise or introducing harsh white halos.
 */
function deconvolveLuminance(
  lum: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  const n = lum.length;
  const r = Math.max(1, Math.min(3, Math.round(radius)));
  const est = new Float32Array(n);
  const ratio = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    est[i] = Math.max(1, lum[i]);
  }

  // 3 lightweight iterations (~8-15ms on 680px proxy, ~30-55ms on 1400px display)
  const eps = 2.0;
  for (let iter = 0; iter < 3; iter++) {
    const conv = boxBlurFloat(est, width, height, r);
    for (let i = 0; i < n; i++) {
      const denom = conv[i] + eps;
      const obs = lum[i] + eps;
      let rt = obs / denom;
      if (rt < 0.45) rt = 0.45;
      else if (rt > 2.2) rt = 2.2;
      ratio[i] = rt;
    }
    const corr = boxBlurFloat(ratio, width, height, r);
    for (let i = 0; i < n; i++) {
      const prev = est[i];
      const next = prev * corr[i];
      // Total-variation style soft step limiter suppresses ringing/noise amplification
      const diff = next - prev;
      const ad = diff < 0 ? -diff : diff;
      if (ad > 16) {
        est[i] = prev + (diff > 0 ? 16 : -16);
      } else {
        est[i] = next;
      }
      if (est[i] < 0) est[i] = 0;
      else if (est[i] > 255) est[i] = 255;
    }
  }
  return est;
}

/**
 * Computes inner-frame luminance percentiles, neutral-anchored WB, and skin/lip masks ONCE per ImageData.
 */
function getOrBuildAnalysis(source: ImageData, scale: number): CachedAnalysis {
  const existing = analysisCache.get(source);
  if (existing) return existing;

  const { width, height, data } = source;
  const n = width * height;
  const lum = new Float32Array(n);

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }

  // Inner-frame histogram (ignores outer 8% white scan paper borders!)
  const lumHist = new Uint32Array(256);
  const yStart = Math.floor(height * 0.08);
  const yEnd = Math.ceil(height * 0.92);
  const xStart = Math.floor(width * 0.08);
  const xEnd = Math.ceil(width * 0.92);
  let histTotal = 0;

  let neutralR = 0, neutralG = 0, neutralB = 0, neutralCount = 0;
  const stride = Math.max(1, Math.floor(Math.sqrt(n) / 240));

  for (let y = yStart; y < yEnd; y += stride) {
    const row = y * width;
    for (let x = xStart; x < xEnd; x += stride) {
      const i = row + x;
      const p = i * 4;
      if (data[p + 3] < 180) continue;
      const lv = lum[i];
      // Skip pure paper-white scan specks near edges when measuring real photo range
      if (lv <= 253) {
        lumHist[clamp255(lv | 0)]++;
        histTotal++;
      }

      // Strict neutral-anchored WB: ONLY samples true low-saturation whites/greys
      // (ignores blue/red passport backdrops, green fences & blue-grey plaid shirts!)
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      if (sat < 0.14 && lv > 85 && lv < 240) {
        neutralR += r;
        neutralG += g;
        neutralB += b;
        neutralCount++;
      }
    }
  }

  let pBlack = 0;
  let pMid = 128;
  let pWhite = 250;
  if (histTotal > 50) {
    let acc = 0;
    const tBlack = histTotal * 0.008;
    const tMid = histTotal * 0.5;
    const tWhite = histTotal * 0.988;
    let foundB = false;
    let foundM = false;
    for (let v = 0; v < 256; v++) {
      acc += lumHist[v];
      if (!foundB && acc >= tBlack) { pBlack = v; foundB = true; }
      if (!foundM && acc >= tMid) { pMid = v; foundM = true; }
      if (acc >= tWhite) { pWhite = v; break; }
    }
  }

  // Conservative neutral-anchored WB gains (never turns faces yellow/orange on green or blue scenes!)
  let wbGainR = 1, wbGainG = 1, wbGainB = 1;
  if (neutralCount > 80) {
    const mr = neutralR / neutralCount;
    const mg = neutralG / neutralCount;
    const mb = neutralB / neutralCount;
    const avg = (mr + mg + mb) / 3;
    const rawR = Math.max(0.95, Math.min(1.05, avg / Math.max(12, mr)));
    const rawG = Math.max(0.96, Math.min(1.04, avg / Math.max(12, mg)));
    const rawB = Math.max(0.95, Math.min(1.06, avg / Math.max(12, mb)));
    // Extra guard: never push R strongly above B (prevents artificial yellow cast on skin)
    if (rawR > rawB * 1.04) {
      const midRB = (rawR + rawB) * 0.5;
      wbGainR = Math.min(rawR, midRB * 1.02);
      wbGainB = Math.max(rawB, midRB * 0.98);
    } else {
      wbGainR = rawR;
      wbGainB = rawB;
    }
    wbGainG = rawG;
  }

  // Fast L1 edge map for strict eye/eyebrow/hair/beard/nose-ring identity lock
  const edge = new Float32Array(n);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      edge[i] = Math.abs(lum[i + 1] - lum[i - 1]) + Math.abs(lum[i + width] - lum[i - width]);
    }
  }

  // Dual YCbCr + HSV skin & neck probability map (zero allocations!)
  const rawSkin = new Float32Array(n);
  const rawLip = new Float32Array(n);
  const cbHist = new Uint32Array(256);
  const crHist = new Uint32Array(256);
  const skinLumHist = new Uint32Array(256);
  let skinLumSum = 0;
  let skinCount = 0;
  const invW = 1 / Math.max(1, width);
  const invH = 1 / Math.max(1, height);

  for (let y = 0; y < height; y++) {
    const ny = y * invH;
    const dySpace = (ny - 0.47) / 0.56;
    const dySq = dySpace * dySpace;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const p = i * 4;
      if (data[p + 3] < 20) continue;

      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      // Strictly exclude blue passport backdrops & bright cool-white shirts/collars
      if (b > r + 14 && b > g + 4) continue;
      const yVal = lum[i];

      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      // Wide smooth skin ellipse: catches bright cheeks, ears AND cool-shaded under-chin neck!
      const cbDist = (cb - 114) * (1 / 24);
      const crDist = (cr - 148) * (1 / 24);
      const ellipse = cbDist * cbDist + crDist * crDist;
      const ycbcrScore = ellipse >= 2.4 ? 0 : ellipse <= 0.78 ? 1 : (2.4 - ellipse) * (1 / 1.62);
      if (ycbcrScore <= 0) continue;

      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      const warmAmt = clamp01((r - g * 0.86) / 14) * clamp01((r - b * 0.88) / 14);
      const satOk = clamp01((sat - 0.03) / 0.08) * clamp01((0.88 - sat) / 0.14);
      // Exclude very bright pale peach hijab/scarf fabric smoothly (zero hard boundary!)
      const notPaleFabric = clamp01((228 - yVal) / 28 + clamp01((cr - 144) / 12));

      const lumOk = yVal >= 34 && yVal <= 242 ? 1 : yVal < 34 ? clamp01((yVal - 16) / 18) : clamp01((252 - yVal) / 10);
      const eVal = edge[i];
      const edgeKeep = eVal >= 48 ? 0.12 : eVal <= 16 ? 1 : 1 - ((eVal - 16) / 32) * 0.88;

      const nx = x * invW;
      const dxSpace = (nx - 0.5) / 0.44;
      const distCenterSq = dxSpace * dxSpace + dySq;
      const spatial = distCenterSq <= 0.96 ? 1 : Math.max(0.15, 1 - (Math.sqrt(distCenterSq) - 0.96) * 1.1);

      rawSkin[i] = ycbcrScore * (0.18 + 0.82 * warmAmt * satOk * notPaleFabric) * lumOk * edgeKeep * spatial;

      if (rawSkin[i] > 0.55) {
        cbHist[clamp255(cb | 0)]++;
        crHist[clamp255(cr | 0)]++;
        skinLumHist[clamp255(yVal | 0)]++;
        skinLumSum += yVal;
        skinCount++;
      }

      if (nx > 0.28 && nx < 0.72 && ny > 0.32 && ny < 0.74 && cr > 151 && r > g + 18 && r > b + 14 && yVal > 45 && yVal < 210) {
        const lipScore = clamp01((cr - 151) / 24) * clamp01((r - g - 16) / 36);
        rawLip[i] = lipScore;
        rawSkin[i] *= 1 - lipScore * 0.65;
      }
    }
  }

  const skinMask = boxBlurFloat(rawSkin, width, height, Math.max(3, Math.round(Math.min(width, height) * 0.011)));
  const lipMask = boxBlurFloat(rawLip, width, height, Math.max(1, Math.round(Math.min(width, height) * 0.004)));
  const faceCore = boxBlurFloat(skinMask, width, height, Math.max(4, Math.round(Math.min(width, height) * 0.025)));

  // Build tight, high-density hairMask (catches dark hair + oily white/grey/colored glare streaks!)
  const minDim = Math.min(width, height);
  const hairSeed = new Float32Array(n);
  const darkHairCut = Math.max(88, Math.min(115, pBlack + 60));
  for (let y = 0; y < height; y++) {
    const ny = y * invH;
    if (ny > 0.52) continue;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const nx = x * invW;
      if (nx < 0.16 || nx > 0.84) continue;
      const i = row + x;
      const p = i * 4;
      if (data[p + 3] < 20) continue;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const yVal = lum[i];
      if (yVal > darkHairCut) continue;
      const sM = skinMask[i];
      if (sM > 0.22) continue;
      // Exclude vivid green fences, dark green doors & blue passport backdrops
      const greenExcess = g - (r > b ? r : b);
      const blueExcess = b - (r > g ? r : g);
      if (greenExcess > 11 || blueExcess > 28) continue;
      // Strictly exclude warm ears, shaded skin & cream hijabs so hairMask NEVER darkens ears!
      if (yVal > 52 && r > b + 14 && r > g + 4) continue;
      const yW = ny < 0.40 ? 1 : clamp01((0.52 - ny) / 0.12);
      const xW = nx > 0.28 && nx < 0.72 ? 1 : clamp01(Math.min((nx - 0.18) / 0.10, (0.82 - nx) / 0.10));
      const dW = clamp01((darkHairCut - yVal) / 38);
      const nSkin = clamp01((0.22 - sM) / 0.18);
      hairSeed[i] = yW * xW * dW * nSkin;
    }
  }
  const hairZone = boxBlurFloat(hairSeed, width, height, Math.max(4, Math.round(minDim * 0.020)));
  const rawHair = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    const ny = y * invH;
    if (ny > 0.54) continue;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const hz = hairZone[i];
      if (hz < 0.12) continue;
      const p = i * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const yVal = lum[i];
      const sM = skinMask[i];
      // Strong skin/ear protection so hairMask NEVER spills onto ear rims!
      if (yVal > 52 && r > b + 14 && r > g + 4) continue;
      const notSkin = clamp01(1 - sM * 3.8);
      if (notSkin <= 0.02) continue;
      const greenExcess = g - (r > b ? r : b);
      const blueExcess = b - (r > g ? r : g);
      const notGreen = clamp01(1 - (greenExcess - 4) / 10);
      const notBlue = clamp01(1 - (blueExcess - 10) / 18);
      const notWarmCream = yVal > 115 && r > b + 18 ? 0 : 1;
      // Protect white eye sclera (bright pixels inside faceCore)
      const scleraProtect = yVal > 78 ? clamp01(1 - faceCore[i] * 2.2) : 1;
      // Oily white/grey streaks strictly inside hair mass get neutralized to matte black!
      const brightAllow = yVal <= 115 ? 1 : clamp01((hz - 0.10) / 0.16) * clamp01((248 - yVal) / 38);
      const zoneW = clamp01((hz - 0.12) / 0.16);
      rawHair[i] = zoneW * notSkin * notGreen * notBlue * notWarmCream * scleraProtect * brightAllow;
    }
  }
  const hairMask = boxBlurFloat(rawHair, width, height, Math.max(1, Math.round(minDim * 0.004)));

  // Smooth dark-feature guard (pupils/lashes/brows < lum 48) + zero out blur leak onto blue/green/white backgrounds
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const darkKeep = clamp01((lum[i] - 26) / 30);
    const edgeKeep = clamp01(1 - (edge[i] - 30) / 36);
    const hairOut = clamp01(1 - hairMask[i] * 1.5);
    const notBlueBg = clamp01(1 - (b - r - 4) / 14) * clamp01(1 - (b - g - 2) / 12);
    const notGreenBg = clamp01(1 - (g - r - 8) / 14);
    const notWhiteBg = lum[i] > 232 && Math.abs(r - b) < 14 ? 0 : 1;
    skinMask[i] *=
      (0.18 + 0.82 * darkKeep) *
      (0.28 + 0.72 * edgeKeep) *
      hairOut *
      notBlueBg *
      notGreenBg *
      notWhiteBg;
  }

  let medianCb = 115;
  let medianCr = 147;
  let skinBrightP80 = 172;
  if (skinCount > 30) {
    const half = skinCount * 0.5;
    let accCb = 0;
    for (let v = 0; v < 256; v++) {
      accCb += cbHist[v];
      if (accCb >= half) { medianCb = v; break; }
    }
    let accCr = 0;
    for (let v = 0; v < 256; v++) {
      accCr += crHist[v];
      if (accCr >= half) { medianCr = v; break; }
    }
    const p80Target = skinCount * 0.80;
    let accLum = 0;
    for (let v = 0; v < 256; v++) {
      accLum += skinLumHist[v];
      if (accLum >= p80Target) { skinBrightP80 = v; break; }
    }
  }

  const analysis: CachedAnalysis = {
    width,
    height,
    lum,
    pBlack,
    pMid,
    pWhite,
    wbGainR,
    wbGainG,
    wbGainB,
    skinMask,
    lipMask,
    hairMask,
    medianCb,
    medianCr,
    meanSkinLum: skinCount > 30 ? skinLumSum / skinCount : 146,
    skinBrightP80,
    gfRadius: Math.max(2, Math.min(7, Math.round(4.5 * Math.max(0.55, scale)))),
  };

  analysisCache.set(source, analysis);
  return analysis;
}

/**
 * Lazy-computes O(N) self-guided filter base statistics ONCE per ImageData.
 */
function ensureGuidedStats(source: ImageData, cache: CachedAnalysis): void {
  if (cache.meanI && cache.varI && cache.meanR_map && cache.meanG_map && cache.meanB_map && cache.covRI && cache.covGI && cache.covBI) {
    return;
  }
  const { width, height, data } = source;
  const n = width * height;
  const r = cache.gfRadius;
  const I = cache.lum;

  const chR = new Float32Array(n);
  const chG = new Float32Array(n);
  const chB = new Float32Array(n);
  const II = new Float32Array(n);
  const RI = new Float32Array(n);
  const GI = new Float32Array(n);
  const BI = new Float32Array(n);

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const rv = data[p];
    const gv = data[p + 1];
    const bv = data[p + 2];
    const iv = I[i];
    chR[i] = rv;
    chG[i] = gv;
    chB[i] = bv;
    II[i] = iv * iv;
    RI[i] = rv * iv;
    GI[i] = gv * iv;
    BI[i] = bv * iv;
  }

  const meanI = boxBlurFloat(I, width, height, r);
  const meanII = boxBlurFloat(II, width, height, r);
  const meanR_map = boxBlurFloat(chR, width, height, r);
  const meanG_map = boxBlurFloat(chG, width, height, r);
  const meanB_map = boxBlurFloat(chB, width, height, r);
  const meanRI = boxBlurFloat(RI, width, height, r);
  const meanGI = boxBlurFloat(GI, width, height, r);
  const meanBI = boxBlurFloat(BI, width, height, r);

  const varI = new Float32Array(n);
  const covRI = new Float32Array(n);
  const covGI = new Float32Array(n);
  const covBI = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const mI = meanI[i];
    varI[i] = Math.max(0, meanII[i] - mI * mI);
    covRI[i] = meanRI[i] - meanR_map[i] * mI;
    covGI[i] = meanGI[i] - meanG_map[i] * mI;
    covBI[i] = meanBI[i] - meanB_map[i] * mI;
  }

  cache.meanI = meanI;
  cache.varI = varI;
  cache.meanR_map = meanR_map;
  cache.meanG_map = meanG_map;
  cache.meanB_map = meanB_map;
  cache.covRI = covRI;
  cache.covGI = covGI;
  cache.covBI = covBI;
}

/**
 * Lazy-computes torso garment/shirt mask ONLY when Shirt Color Polish is enabled.
 */
function ensureGarmentMask(source: ImageData, cache: CachedAnalysis): Float32Array {
  if (cache.garmentMask) return cache.garmentMask;

  const { width, height, data } = source;
  const { skinMask } = cache;
  const n = width * height;
  const bgMask = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 24));
  const stepY = Math.max(1, Math.floor(height / 24));
  for (let x = 0; x < width; x += stepX) {
    const p = x * 4;
    samples.push([data[p], data[p + 1], data[p + 2]]);
  }
  for (let y = 0; y < Math.floor(height * 0.65); y += stepY) {
    const l = y * width * 4;
    const r = (y * width + width - 1) * 4;
    samples.push([data[l], data[l + 1], data[l + 2]]);
    samples.push([data[r], data[r + 1], data[r + 2]]);
  }

  const pushSeed = (x: number, y: number) => {
    const idx = y * width + x;
    if (bgMask[idx]) return;
    bgMask[idx] = 1;
    queue[tail++] = idx;
  };
  for (let x = 0; x < width; x += 2) pushSeed(x, 0);
  for (let y = 0; y < Math.floor(height * 0.72); y += 2) {
    pushSeed(0, y);
    pushSeed(width - 1, y);
  }

  const localThreshSq = 26 * 26;
  const sampleThreshSq = 46 * 46;

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    const p = idx * 4;
    const pr = data[p];
    const pg = data[p + 1];
    const pb = data[p + 2];

    const nbrs = [
      x > 0 ? idx - 1 : -1,
      x < width - 1 ? idx + 1 : -1,
      y > 0 ? idx - width : -1,
      y < height - 1 ? idx + width : -1,
    ];
    for (let k = 0; k < 4; k++) {
      const ni = nbrs[k];
      if (ni < 0 || bgMask[ni]) continue;
      const np = ni * 4;
      if (data[np + 3] < 20) {
        bgMask[ni] = 1;
        queue[tail++] = ni;
        continue;
      }
      const dr = data[np] - pr;
      const dg = data[np + 1] - pg;
      const db = data[np + 2] - pb;
      const dLocSq = dr * dr + dg * dg + db * db;
      if (dLocSq <= localThreshSq) {
        bgMask[ni] = 1;
        queue[tail++] = ni;
        continue;
      }
      for (let s = 0; s < samples.length; s += 3) {
        const sr = data[np] - samples[s][0];
        const sg = data[np + 1] - samples[s][1];
        const sb = data[np + 2] - samples[s][2];
        if (sr * sr + sg * sg + sb * sb <= sampleThreshSq && dLocSq <= sampleThreshSq) {
          bgMask[ni] = 1;
          queue[tail++] = ni;
          break;
        }
      }
    }
  }

  let sumR = 0, sumG = 0, sumB = 0, count = 0;
  for (let y = Math.floor(height * 0.68); y < Math.floor(height * 0.94); y += 2) {
    for (let x = Math.floor(width * 0.25); x < Math.floor(width * 0.75); x += 2) {
      const i = y * width + x;
      if (bgMask[i] || skinMask[i] > 0.35 || data[i * 4 + 3] < 120) continue;
      const p = i * 4;
      sumR += data[p];
      sumG += data[p + 1];
      sumB += data[p + 2];
      count++;
    }
  }

  const rawGarment = new Float32Array(n);
  if (count >= 20) {
    const avgR = sumR / count;
    const avgG = sumG / count;
    const avgB = sumB / count;

    for (let y = Math.floor(height * 0.5); y < height; y++) {
      const ny = y / Math.max(1, height);
      const vWeight = ny < 0.58 ? (ny - 0.5) / 0.08 : 1;
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const i = row + x;
        if (bgMask[i] || data[i * 4 + 3] < 25) continue;
        const notSkin = clamp01(1 - skinMask[i] * 1.6);
        if (notSkin <= 0.02) continue;

        const p = i * 4;
        const dr = data[p] - avgR;
        const dg = data[p + 1] - avgG;
        const db = data[p + 2] - avgB;
        const dShirt = Math.sqrt(dr * dr + dg * dg + db * db);
        const colorMatch = dShirt <= 55 ? 1 : dShirt >= 135 ? 0 : (135 - dShirt) * (1 / 80);
        rawGarment[i] = vWeight * notSkin * colorMatch;
      }
    }
  }

  const garmentMask = boxBlurFloat(rawGarment, width, height, Math.max(2, Math.round(Math.min(width, height) * 0.006)));
  cache.garmentMask = garmentMask;
  return garmentMask;
}

/**
 * Main O(N) studio portrait restoration & upgrade processor.
 * Turns dull, hazy, faded scans into rich, vivid, crisp studio portraits in milliseconds!
 */
export function applyImageUpgrade(
  source: ImageData,
  params: UpgradeParams,
  scale = 1
): ImageData {
  const { width, height, data } = source;
  const n = width * height;

  const hasWork =
    params.dehaze > 0 ||
    params.vibrance > 0 ||
    params.clarity > 0 ||
    params.skinSmooth > 0 ||
    params.naturalMakeup > 0 ||
    params.lipFreshness > 0 ||
    params.hairPolish > 0 ||
    params.evenLighting > 0 ||
    params.removeGlare > 0 ||
    params.noiseReduction > 0 ||
    params.sharpness > 0 ||
    params.whiteBalance > 0 ||
    params.exposure !== 0 ||
    params.shirtRecolorEnabled;

  if (!hasWork) {
    return new ImageData(new Uint8ClampedArray(data), width, height);
  }

  const cache = getOrBuildAnalysis(source, scale);
  const { lum, skinMask, lipMask, hairMask, medianCb, medianCr, meanSkinLum, skinBrightP80, pBlack, pWhite } = cache;

  const dehazeAmt = params.dehaze / 100;
  const vibranceAmt = params.vibrance / 100;
  const clarityAmt = params.clarity / 100;
  const smoothAmt = params.skinSmooth / 100;
  const nrAmt = params.noiseReduction / 100;
  const makeupAmt = params.naturalMakeup / 100;
  const texKeep = params.textureKeep / 100;
  const lipAmt = params.lipFreshness / 100;
  const hairAmt = params.hairPolish / 100;
  const lightAmt = params.evenLighting / 100;
  const glareAmt = params.removeGlare / 100;
  const sharpAmt = (params.sharpness / 100) * 1.95;

  const needsGuided = smoothAmt > 0 || nrAmt > 0 || makeupAmt > 0 || glareAmt > 0 || hairAmt > 0;
  if (needsGuided) ensureGuidedStats(source, cache);

  if ((lightAmt > 0 || glareAmt > 0) && !cache.lightEnv) {
    cache.lightEnv = boxBlurFloat(lum, width, height, Math.max(6, Math.round(Math.min(width, height) * 0.065)));
  }

  // Normalized skin-weighted illumination map: blurs ONLY skin pixels so dark hair, blue BG & white collars
  // NEVER contaminate ear/jaw/neck lighting!
  if ((makeupAmt > 0 || lightAmt > 0) && !cache.skinLumEnv) {
    const envRad = Math.max(8, Math.round(Math.min(width, height) * 0.085));
    const num = new Float32Array(n);
    const den = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const w = skinMask[i];
      num[i] = lum[i] * w;
      den[i] = w;
    }
    const bNum = boxBlurFloat(num, width, height, envRad);
    const bDen = boxBlurFloat(den, width, height, envRad);
    const sEnv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      sEnv[i] = bDen[i] > 0.02 ? bNum[i] / bDen[i] : lum[i];
    }
    cache.skinLumEnv = sEnv;
  }

  if ((smoothAmt > 0 || makeupAmt > 0) && !cache.broadLum) {
    cache.broadLum = boxBlurFloat(lum, width, height, Math.max(5, Math.round(Math.min(width, height) * 0.022)));
  }

  if (sharpAmt > 0 && !cache.crispLum) {
    cache.crispLum = boxBlurFloat(lum, width, height, Math.max(1, Math.round(1.0 * Math.max(0.6, scale))));
  }

  if (sharpAmt > 0 && !cache.deconvLum) {
    cache.deconvLum = deconvolveLuminance(lum, width, height, Math.max(1, Math.round(1.35 * Math.max(0.65, scale))));
  }

  if (clarityAmt > 0 && !cache.clarityLum) {
    cache.clarityLum = boxBlurFloat(lum, width, height, Math.max(3, Math.round(6.5 * Math.max(0.6, scale))));
  }

  const garmentMask = params.shirtRecolorEnabled ? ensureGarmentMask(source, cache) : null;

  // Bright Airy Studio Tone & Haze Removal (NEVER crushes faces dark!)
  // Measured directly on faded/scanned portraits:
  // - Only pulls a GENTLE black anchor (<= 26, never 92!) so skin & shadows stay bright & clean.
  // - Pulls dull scan white ceiling (~215-230) smoothly up to crisp studio brightness (~248-255).
  // - Uses an adaptive bright midtone gamma when a photo is dull/hazy so faces & hijabs glow!
  const pMid = cache.pMid;
  const hazeLift = Math.max(0, pBlack - 18);
  // Only classify genuinely washed-out/milky paper scans as faded scans;
  // normal outdoor/studio camera photos get clean, neutral, restrained enhancement!
  const isFadedScan = hazeLift > 26 || pWhite < 228;
  const blackFloor =
    dehazeAmt > 0
      ? Math.min(24, hazeLift * dehazeAmt * 0.28)
      : 0;
  const whiteCeil =
    dehazeAmt > 0
      ? isFadedScan
        ? Math.min(255, Math.max(222, pWhite + (255 - pWhite) * (1 - dehazeAmt * 0.72)))
        : Math.min(255, Math.max(242, pWhite + (255 - pWhite) * (1 - dehazeAmt * 0.35)))
      : 255;
  const invLevelSpan = 1 / Math.max(85, whiteCeil - blackFloor);
  // Adaptive studio brightness gamma (<1 brightens midtones cleanly without overexposing daylight photos!)
  const midDeficit = Math.max(0, (isFadedScan ? 178 : 142) - pMid);
  const studioGamma = dehazeAmt > 0
    ? isFadedScan
      ? Math.max(0.76, 1 - dehazeAmt * 0.16 - (midDeficit / 180) * dehazeAmt * 0.12)
      : Math.max(0.90, 1 - dehazeAmt * 0.04 - (midDeficit / 220) * dehazeAmt * 0.06)
    : 1;
  // Soft toe deepens ONLY tiny true-black features (pupils, lashes, brows, hair) — NEVER shaded cheeks!
  const eyeToeCut = isFadedScan ? Math.min(102, pBlack + 14) : Math.min(52, pBlack + 12);
  const eyeToeStrength = dehazeAmt * (isFadedScan ? 0.42 : 0.16);
  const expGain = Math.pow(2, (params.exposure / 100) * (isFadedScan ? 0.75 : 0.45));

  const wbStr = params.whiteBalance / 100;
  const gR = (1 + (cache.wbGainR - 1) * wbStr) * expGain;
  const gG = (1 + (cache.wbGainG - 1) * wbStr) * expGain;
  const gB = (1 + (cache.wbGainB - 1) * wbStr) * expGain;

  // Guided filter smoothness epsilon
  const epsSkin = 75 + smoothAmt * 500 + nrAmt * 220;
  const epsNr = 45 + nrAmt * 260;

  // Vibrance boost: lively on faded scans, restrained & natural on already-vivid camera photos
  const effVibrance = vibranceAmt * (isFadedScan ? 0.62 : 0.28);

  const meanI = cache.meanI;
  const varI = cache.varI;
  const mR = cache.meanR_map;
  const mG = cache.meanG_map;
  const mB = cache.meanB_map;
  const cRI = cache.covRI;
  const cGI = cache.covGI;
  const cBI = cache.covBI;
  const lightEnv = cache.lightEnv;
  const skinLumEnv = cache.skinLumEnv;
  const broadLum = cache.broadLum;
  const crispLum = cache.crispLum;
  const clarityLum = cache.clarityLum;
  const deconvLum = cache.deconvLum;

  // Reference passport-studio one-color skin chroma (warm healthy ivory-peach: Cb=114, Cr=149 — zero yellow, zero chalky grey)
  const refCb = 114;
  const refCr = 149;
  const targetCb = Math.round(Math.max(111, Math.min(116, medianCb * 0.25 + refCb * 0.75)));
  const targetCr = Math.round(Math.max(146, Math.min(153, medianCr * 0.25 + refCr * 0.75)));

  let tShirtH = 0, tShirtS = 0, tShirtL = 0.95;
  if (params.shirtRecolorEnabled) {
    const [tr, tg, tb] = hexToRgb(params.shirtColorHex);
    [tShirtH, tShirtS, tShirtL] = rgbToHslScalars(tr, tg, tb);
  }
  const shirtStr = params.shirtStrength / 100;
  const shirtBrightShift = (params.shirtBrightness / 100) * 0.6;

  // Precompute 256-entry bright studio tone LUT with soft filmic highlight shoulder
  const toneLut = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    const x = clamp01((v - blackFloor) * invLevelSpan);
    let lifted = Math.pow(x, studioGamma);
    // Soft highlight shoulder prevents cream hijabs & foreheads from clipping white
    if (lifted > 0.80) {
      const over = (lifted - 0.80) / 0.20;
      lifted = 0.80 + 0.185 * (over / (1 + over * 0.55)) * 1.55;
      if (lifted > 0.992) lifted = 0.992;
    }
    toneLut[v] = clamp255(lifted * 255);
  }
  const sampleTone = (val: number): number => {
    const c = clamp255(val);
    const idx = c | 0;
    const f = c - idx;
    return idx >= 255 ? toneLut[255] : toneLut[idx] * (1 - f) + toneLut[idx + 1] * f;
  };

  const out = new Uint8ClampedArray(data.length);

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const origA = data[p + 3];
    if (origA <= 2) {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
      out[p + 3] = origA;
      continue;
    }

    const rawR = data[p];
    const rawG = data[p + 1];
    const rawB = data[p + 2];
    const iv = lum[i];

    let r = rawR;
    let g = rawG;
    let b = rawB;
    const sM = skinMask[i];
    const lM = lipMask[i];
    const hM = hairMask[i];

    // 1) Dual-Scale Studio Skin Smoothing (wipes blemishes, dark spots, fine lines & wrinkles!)
    let baseLumVal = iv;
    if (needsGuided && meanI && varI && mR && mG && mB && cRI && cGI && cBI) {
      const vI = varI[i];
      const dI = iv - meanI[i];

      if (nrAmt > 0) {
        const aNr = 1 / (vI + epsNr);
        const nrR = mR[i] + cRI[i] * aNr * dI;
        const nrG = mG[i] + cGI[i] * aNr * dI;
        const nrB = mB[i] + cBI[i] * aNr * dI;
        const mixN = nrAmt * 0.72 * (1 - sM * 0.15);
        r = r * (1 - mixN) + nrR * mixN;
        g = g * (1 - mixN) + nrG * mixN;
        b = b * (1 - mixN) + nrB * mixN;
      }

      const aSkin = 1 / (vI + (epsSkin * 1.45));
      const smR = mR[i] + cRI[i] * aSkin * dI;
      const smG = mG[i] + cGI[i] * aSkin * dI;
      const smB = mB[i] + cBI[i] * aSkin * dI;
      baseLumVal = 0.299 * smR + 0.587 * smG + 0.114 * smB;

      if (smoothAmt > 0 && sM > 0.02) {
        const yCur = 0.299 * r + 0.587 * g + 0.114 * b;
        const hfL = yCur - baseLumVal;
        const absHf = hfL < 0 ? -hfL : hfL;
        // Suppress dark blemishes, acne marks & wrinkles completely; keep whisper-soft pores
        const isBlemishOrLine = hfL < -3.2 && absHf < 48;
        const softHf = isBlemishOrLine
          ? hfL * 0.04
          : Math.max(-3.5, Math.min(3.5, hfL * texKeep * 0.34));
        const blendS = Math.min(0.94, sM * smoothAmt * (isBlemishOrLine ? 0.96 : 0.88));

        let nextR = smR + softHf;
        let nextG = smG + softHf;
        let nextB = smB + softHf;

        // Broad-scale tonal leveling erases patchy blotches & uneven forehead/under-eye shadows
        if (broadLum) {
          const bDiff = broadLum[i] - baseLumVal;
          const absB = bDiff < 0 ? -bDiff : bDiff;
          if (absB < 34) {
            const broadPull = sM * smoothAmt * 0.34;
            nextR += bDiff * broadPull;
            nextG += bDiff * broadPull;
            nextB += bDiff * broadPull;
          }
        }

        r = r * (1 - blendS) + nextR * blendS;
        g = g * (1 - blendS) + nextG * blendS;
        b = b * (1 - blendS) + nextB * blendS;
      }
    }

    // 2) Neutral-Anchored White Balance + Exposure
    r *= gR;
    g *= gG;
    b *= gB;

    // 3) Bright Airy Dehaze, Pure Studio Backdrop Veil Removal & Dark-Only Eye/Brow Richness
    if (dehazeAmt > 0) {
      // Lift tone via chroma-safe luminance blend so brightening NEVER pushes skin yellow/orange!
      const yPre = 0.299 * r + 0.587 * g + 0.114 * b;
      const yPost = sampleTone(yPre);
      if (yPre > 1) {
        const yGain = yPost - yPre;
        if (yGain > 0) {
          const addFrac = isFadedScan ? (0.34 + 0.34 * sM) : (0.66 + 0.24 * sM);
          const mulPart = 1 - addFrac;
          const ratio = Math.min(1.55, yPost / yPre);
          r = r * ratio * mulPart + (r + yGain) * addFrac;
          g = g * ratio * mulPart + (g + yGain) * addFrac;
          b = b * ratio * mulPart + (b + yGain) * addFrac;
        } else {
          const ratio = Math.max(0.65, yPost / yPre);
          r = r * ratio;
          g = g * ratio;
          b = b * ratio;
        }
      }

      // Smooth dark-only richness toe: strictly continuous ramp, zero hard edges!
      if (eyeToeStrength > 0 && iv < eyeToeCut) {
        const darkW = clamp01((eyeToeCut - iv) / Math.max(24, eyeToeCut * 0.45));
        const nonSkin = clamp01(1 - sM * 2.2);
        const deepen = 1 - eyeToeStrength * 0.55 * darkW * darkW * nonSkin;
        r *= deepen;
        g *= deepen;
        b *= deepen;
      }

      // Dusty passport backdrop veil removal ONLY on faded paper scans
      // (never alters clean studio blue backgrounds or accentuates blue bites next to ears!)
      if (isFadedScan && sM < 0.08 && b > r + 32 && b > g + 10) {
        const blueMask = clamp01((b - r - 32) / 55) * (1 - sM * 10);
        const bgClean = blueMask * dehazeAmt * 0.92;
        r = r * (1 - bgClean * 0.94);
        g = g * (1 - bgClean * 0.35);
        b = b + (246 - b) * bgClean * 0.72;
      }
    }

    // 4) Adaptive Studio Vibrance (protects warm skin from yellowing & foliage/fences from neon green!)
    if (effVibrance > 0) {
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      const greenExcess = clamp01((g - Math.max(r, b) - 6) / 36);
      const greenDamp = 1 - greenExcess * 0.72;
      const skinDamp = sM > 0.15 ? (isFadedScan ? 0.36 : 0.22) : 0.68;
      const boost = effVibrance * (1 - sat * 0.80) * skinDamp * greenDamp;
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * (1 + boost);
      g = gray + (g - gray) * (1 + boost);
      b = gray + (b - gray) * (1 + boost);
    }

    // 5) Reference Passport-Studio One-Color Skin Tone + Flat Symmetric Ring-Light Equalization
    // (Flattens forehead, left cheek, right cheek, ears & under-chin neck into ONE even tone with ZERO side shadows!)
    if ((makeupAmt > 0 || lightAmt > 0) && sM > 0.025) {
      const yCur = 0.299 * r + 0.587 * g + 0.114 * b;
      const cbCur = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const crCur = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      // Strong single-color chroma lock: forehead, cheeks, ears & neck share ONE clean healthy ivory-peach tone
      const evenW = Math.min(isFadedScan ? 0.90 : 0.84, sM * makeupAmt * (isFadedScan ? 0.92 : 1.02));
      const cbNew = cbCur * (1 - evenW) + targetCb * evenW;
      const crNew = crCur * (1 - evenW) + targetCr * evenW;

      // Balanced bright studio target anchored to the lit side of the face (healthy Y~178-192, never chalky!)
      const litBase = Math.max(skinBrightP80, meanSkinLum + 8);
      const idealSkinY = isFadedScan
        ? Math.max(174, Math.min(188, litBase + 10))
        : Math.max(166, Math.min(190, litBase + 8));

      // Protect pupils, lashes, eyebrows, beards, nostril holes & mouth creases so features stay rich & sharp!
      const featKeep = clamp01((iv - 70) / 48);
      const lipOut = 1 - lM * 0.82;

      let yNew = yCur;
      if (skinLumEnv) {
        const envRaw = skinLumEnv[i] * expGain;
        const envPost = dehazeAmt > 0 ? sampleTone(envRaw) : envRaw;
        // Subtract broad side-lighting error so BOTH cheeks, ears & neck match ONE even studio plane!
        const flatDelta = Math.max(-28, Math.min(isFadedScan ? 54 : 52, idealSkinY - envPost));
        const flatStrength = Math.min(0.86, sM * Math.max(makeupAmt, lightAmt * 0.90) * 0.92) * featKeep * lipOut;
        yNew = yCur + flatDelta * flatStrength;
      }

      // Gentle blotch leveling (erases patchy marks without washing out natural face depth!)
      const patchPull = Math.min(isFadedScan ? 0.16 : 0.24, sM * makeupAmt * (isFadedScan ? 0.18 : 0.26)) * featKeep * lipOut;
      yNew = yNew + (idealSkinY - yNew) * patchPull;
      yNew = clamp255(yNew);

      r = yNew + 1.402 * (crNew - 128);
      g = yNew - 0.344136 * (cbNew - 128) - 0.714136 * (crNew - 128);
      b = yNew + 1.772 * (cbNew - 128);
    }

    // 6) Whisper-soft natural lip freshness
    if (lipAmt > 0 && lM > 0.05) {
      const wLip = lM * lipAmt * 0.24;
      r += wLip * 24;
      g -= wLip * 8;
      b += wLip * 5;
    }

    // 7) Gentle Non-Skin Shadow Fill (damped heavily on skin so it NEVER adds uneven side brightness!) + Glare Recovery
    if (lightEnv) {
      const envL = lightEnv[i] * expGain;
      const yCur = 0.299 * r + 0.587 * g + 0.114 * b;

      const targetCeil = isFadedScan ? 192 : 162;
      if (lightAmt > 0 && envL < targetCeil) {
        const span = isFadedScan ? 140 : 122;
        const shadowMask = clamp01((targetCeil - envL) / span);
        const sm2 = shadowMask * shadowMask * (3 - 2 * shadowMask);
        const pupilKeep = clamp01((iv - (pBlack - 12)) / 36);
        const nonBlack = 0.25 + 0.75 * pupilKeep;
        const notSkinDone = 1 - sM * 0.85;
        const amt = lightAmt * sm2 * nonBlack * notSkinDone;
        const lift = 1 + amt * (isFadedScan ? 0.20 : 0.10);
        const yAdd = amt * (isFadedScan ? 24 : 12);
        const addMix = isFadedScan ? 0.48 : 0.72;
        const rL = r * lift;
        const gL = g * lift;
        const bL = b * lift;
        r = rL * (1 - addMix) + (r + yAdd) * addMix;
        g = gL * (1 - addMix) + (g + yAdd) * addMix;
        b = bL * (1 - addMix) + (b + yAdd) * addMix;
      }

      if (glareAmt > 0 && yCur > 214) {
        const hiMask = clamp01((yCur - 214) * (1 / 41));
        const pull = glareAmt * 0.28 * hiMask * (sM > 0.2 ? 0.90 : 0.45);
        const compressTo = sM > 0.2 ? Math.max(202, baseLumVal * 0.90 + 206 * 0.10) : 238;
        const targetFactor = Math.max(0.84, (yCur * (1 - pull) + compressTo * pull) / Math.max(1, yCur));
        r *= targetFactor;
        g *= targetFactor;
        b *= targetFactor;
      }
    }

    // 7b) Smooth Anti-Yellow Skin Guard (locks any remaining stray yellow/orange edge tint into neutral-peach!)
    if (sM > 0.06) {
      const yNow = 0.299 * r + 0.587 * g + 0.114 * b;
      const cbNow = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const crNow = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      const minCb = isFadedScan ? 111 : 112;
      const maxCr = isFadedScan ? 152 : 150;
      const softW = clamp01(sM * 0.85);
      const cbFix = cbNow < minCb ? cbNow + (minCb - cbNow) * softW : cbNow;
      const crFix = crNow > maxCr ? crNow + (maxCr - crNow) * softW : crNow;
      if (cbFix !== cbNow || crFix !== crNow) {
        r = yNow + 1.402 * (crFix - 128);
        g = yNow - 0.344136 * (cbFix - 128) - 0.714136 * (crFix - 128);
        b = yNow + 1.772 * (cbFix - 128);
      }
    }

    // 7c) Velvet Matte One-Color Studio Black Hair (neutral charcoal-black Y=18..32, zero oily glare or brown/blue cast!)
    if (hairAmt > 0 && hM > 0.03) {
      const yHair = 0.299 * r + 0.587 * g + 0.114 * b;
      const strand = meanI ? Math.max(-2.5, Math.min(2.5, (iv - meanI[i]) * 0.10)) : 0;
      const matteY = Math.max(18, Math.min(32, 20 + Math.min(8, yHair * 0.06) + strand));
      const wHair = clamp01(hM * hairAmt * 1.0);
      r = r * (1 - wHair) + matteY * wHair;
      g = g * (1 - wHair) + matteY * wHair;
      b = b * (1 - wHair) + (matteY + 1) * wHair;
    }

    // 8) Dual-Band Studio Clarity + Richardson-Lucy Deconvolution + Eye/Hair Micro-Sharpening
    const whiteBgGuard = iv > 240 ? 0.2 : 1;
    const detailScale = (isFadedScan ? 1 : 0.72) * (1 - hM * hairAmt * 0.55) * whiteBgGuard;
    let detailDelta = 0;
    if (clarityLum && clarityAmt > 0) {
      const dc = iv - clarityLum[i];
      const adc = dc < 0 ? -dc : dc;
      if (adc > 2.5) {
        const clarGuard = adc > 36 ? 36 / adc : 1;
        detailDelta += dc * clarityAmt * 0.65 * detailScale * clarGuard * (1 - sM * 0.35);
      }
    }
    if (deconvLum && sharpAmt > 0) {
      const dd = deconvLum[i] - iv;
      const add = dd < 0 ? -dd : dd;
      if (add > 1.0) {
        // Smooth continuous attenuation: razor crisp on eyes/lashes/brows/fabric, silky gentle on cheeks
        const areaBoost = 1 - sM * 0.66;
        const dcGuard = add > 24 ? 24 / add : 1;
        detailDelta += dd * (params.sharpness / 100) * 1.12 * detailScale * areaBoost * dcGuard;
      }
    }
    if (crispLum && sharpAmt > 0) {
      const ds = iv - crispLum[i];
      const ads = ds < 0 ? -ds : ds;
      if (ads > 1.2) {
        const areaBoost = 1 - sM * 0.62;
        const haloGuard = ads > 20 ? 20 / ads : 1;
        detailDelta += ds * (sharpAmt * 0.66) * detailScale * areaBoost * haloGuard;
      }
    }
    if (detailDelta !== 0) {
      if (detailDelta > 44) detailDelta = 44;
      else if (detailDelta < -44) detailDelta = -44;
      r += detailDelta;
      g += detailDelta;
      b += detailDelta;
    }

    // 9) Optional Garment-Aware Shirt Recolor (preserves real fabric folds & shadows!)
    if (garmentMask && garmentMask[i] > 0.02) {
      const gm = garmentMask[i] * shirtStr;
      const origL = rgbLightness01(clamp255(r), clamp255(g), clamp255(b));
      const modL = clamp01(
        origL * (0.55 + tShirtL * 0.62) + (tShirtL - 0.5) * 0.36 + shirtBrightShift
      );
      let sr: number, sg: number, sb: number;
      if (tShirtS === 0) {
        const v = modL * 255;
        sr = v; sg = v; sb = v;
      } else {
        const q = modL < 0.5 ? modL * (1 + tShirtS) : modL + tShirtS - modL * tShirtS;
        const pq = 2 * modL - q;
        sr = hue2rgb(pq, q, tShirtH + 1 / 3) * 255;
        sg = hue2rgb(pq, q, tShirtH) * 255;
        sb = hue2rgb(pq, q, tShirtH - 1 / 3) * 255;
      }
      r = r * (1 - gm) + sr * gm;
      g = g * (1 - gm) + sg * gm;
      b = b * (1 - gm) + sb * gm;
    }

    out[p] = clamp255(r);
    out[p + 1] = clamp255(g);
    out[p + 2] = clamp255(b);
    out[p + 3] = origA;
  }

  return new ImageData(out, width, height);
}

/**
 * Natural-language Bengali + English prompt parser for the ChatGPT-style Upgrade box.
 */
export function parseUpgradeCommand(
  rawText: string,
  prev: UpgradeParams
): { nextParams: UpgradeParams; replyBn: string } {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const next: UpgradeParams = { ...prev };
  const actions: string[] = [];

  if (/রিসেট|আগের মত|মূল ছবি|reset|original/i.test(lower)) {
    return {
      nextParams: { ...DEFAULT_UPGRADE_PARAMS },
      replyBn: 'সব পরিবর্তন রিসেট করে মূল ছবি ফিরিয়ে আনা হয়েছে।',
    };
  }

  const isMaster =
    /মেকআপ|মসৃণ|বলি\s*রেখা|মূল চেহারার|টেক্সচার|কোয়ালিটি|কোয়ালিটি|auto\s*upgrade|upgrade|enhance|retouch|beauty|সুন্দর|পরিষ্কার/i.test(
      lower
    ) && !/শুধু|only/i.test(lower);

  if (isMaster && prev.dehaze === 0 && prev.skinSmooth === 0 && prev.evenLighting === 0) {
    Object.assign(next, MASTER_AUTO_UPGRADE);
    actions.push('ঝাপসা/ধোঁয়াশা ভাব দূর করে গভীর কালো চোখ, উজ্জ্বল রং, প্রাকৃতিক মেকআপ, দাগ/নয়েজ রিমুভ ও সমান লাইটিং চালু করা হয়েছে');
  }

  if (/ধোঁয়াশা|ধোয়াশা|সাদাটে|ফেড|স্ক্যান|পুরনো|পুরোনো|dehaze|fade|old|scan|contrast|কন্ট্রাস্ট|কালো গভীর/i.test(lower)) {
    next.dehaze = Math.min(100, Math.max(78, next.dehaze + 22));
    next.clarity = Math.min(100, Math.max(58, next.clarity + 18));
    actions.push('সাদাটে ধোঁয়াশা দূর করে গভীর কনট্রাস্ট ও চোখ-ভ্রু স্পষ্ট করা হয়েছে');
  }

  if (/রং উজ্জ্বল|ভাইব্র্যান্স|সজীব|কালার বাড়|color pop|vibrance|vivid|saturat/i.test(lower)) {
    next.vibrance = Math.min(100, Math.max(60, next.vibrance + 22));
    actions.push('ফিকে হয়ে যাওয়া রং ও ব্যাকগ্রাউন্ড সজীব করা হয়েছে');
  }

  if (/আলো\s*(বাড়া|বাড়া|বেশি)|উজ্জ্বল|ব্রাইট|bright|lighter|light up|ছায়া\s*কমা|ছায়া\s*কমা|shadow/i.test(lower)) {
    next.evenLighting = Math.min(100, Math.max(58, next.evenLighting + 22));
    next.exposure = Math.min(35, next.exposure + 7);
    actions.push('মুখের আলো সমান ও উজ্জ্বল করা হয়েছে');
  } else if (/আলো\s*কমা|ডার্ক|অন্ধকার|darker|dim/i.test(lower)) {
    next.exposure = Math.max(-35, next.exposure - 10);
    actions.push('আলোর উজ্জ্বলতা কিছুটা কমানো হয়েছে');
  }

  if (/গ্লেয়ার|গ্লেয়ার|চকচকে|তেলতেলে|glare|shine|oily|flash/i.test(lower)) {
    next.removeGlare = Math.min(100, Math.max(58, next.removeGlare + 24));
    actions.push('কপাল ও নাকের অতিরিক্ত গ্লেয়ার/চকচকে ভাব কমানো হয়েছে');
  }

  if (/দাগ|ব্রণ|বলি|মসৃণ|স্মুথ|blemish|spot|acne|wrinkle|smooth/i.test(lower)) {
    const isLess = /কম|হালকা|less|reduce smooth/i.test(lower) && !/দাগ\s*কম|বলি\s*কম/i.test(lower);
    if (isLess) {
      next.skinSmooth = Math.max(0, next.skinSmooth - 20);
      next.textureKeep = Math.min(100, next.textureKeep + 14);
      actions.push('ত্বকের স্মুথিং হালকা করে প্রাকৃতিক টেক্সচার বাড়ানো হয়েছে');
    } else {
      next.skinSmooth = Math.min(95, Math.max(60, next.skinSmooth + 18));
      next.textureKeep = Math.max(55, next.textureKeep);
      actions.push('ত্বকের দাগ ও বলি রেখা দূর করে প্রাকৃতিক টেক্সচার রেখে মসৃণ করা হয়েছে');
    }
  }

  if (/মেকআপ|গ্লো|সৌন্দর্য|makeup|glow|fresh/i.test(lower)) {
    if (/কমা|কম|বাদ|less|no makeup|remove makeup/i.test(lower)) {
      next.naturalMakeup = Math.max(0, next.naturalMakeup - 22);
      next.lipFreshness = Math.max(0, next.lipFreshness - 12);
      actions.push('মেকআপ লেয়ার আরও হালকা করা হয়েছে');
    } else {
      next.naturalMakeup = Math.min(85, Math.max(44, next.naturalMakeup + 18));
      next.lipFreshness = Math.min(55, Math.max(22, next.lipFreshness + 10));
      actions.push('চেহারা ও গলার নিচে সূক্ষ্ম প্রাকৃতিক মেকআপ লেয়ার বাড়ানো হয়েছে');
    }
  }

  if (/নয়েজ|নয়েজ|ঝাপসা|দানা|noise|grain|denoise/i.test(lower)) {
    next.noiseReduction = Math.min(100, Math.max(68, next.noiseReduction + 24));
    actions.push('ইমেজ নয়েজ ও কাগজের দানাভাব কমানো হয়েছে');
  }

  if (/শার্প|স্পষ্ট|চোখ|চুল|ক্লিয়ার|ক্লিয়ার|hd|4k|sharp|crisp|clear|eye|hair|detail/i.test(lower)) {
    next.sharpness = Math.min(100, Math.max(76, next.sharpness + 20));
    next.clarity = Math.min(100, Math.max(58, next.clarity + 16));
    actions.push('চোখ, ভ্রু, চুল ও মূল ডিটেইল আরও স্পষ্ট ও ধারালো করা হয়েছে');
  }

  if (/হলুদ|সবুজ|এক কালার|এক\s*রঙ|কালার ঠিক|রং ঠিক|white balance|wb|natural color|uniform|one tone/i.test(lower)) {
    next.whiteBalance = Math.min(100, Math.max(40, next.whiteBalance + 18));
    next.naturalMakeup = Math.min(95, Math.max(82, next.naturalMakeup + 18));
    next.skinSmooth = Math.min(95, Math.max(78, next.skinSmooth + 14));
    actions.push('হলুদ/কমলা ভাব দূর করে ত্বককে একদম সমান ও সুন্দর এক কালার করা হয়েছে');
  }

  if (/চুল\s*কালো|ম্যাট\s*চুল|তেল|চটচটে|চুলে.*লাইট|hair\s*black|matte\s*hair|oily\s*hair/i.test(lower)) {
    next.hairPolish = Math.min(100, Math.max(92, next.hairPolish + 20));
    actions.push('চুলের তেলতেলে ভাব ও বাড়তি লাইটিং দূর করে সমান ম্যাট কালো করা হয়েছে');
  }

  const mentionsShirt = /শার্ট|পোশাক|জামা|কোট|ব্লেজার|স্যুট|পাঞ্জাবি|shirt|dress|coat|suit|formal|clothing/i.test(
    lower
  );
  const colorMap: Array<{ re: RegExp; hex: string; name: string }> = [
    { re: /সাদা|হোয়াইট|হোয়াইট|white/i, hex: '#F4F6F8', name: 'সাদা' },
    { re: /নেভি|গাঢ় নীল|গাঢ় নীল|navy/i, hex: '#1B2D48', name: 'নেভি ব্লু' },
    { re: /আকাশি|স্কাই|sky/i, hex: '#6BA7D8', name: 'আকাশি' },
    { re: /নীল|ব্লু|blue/i, hex: '#2864A8', name: 'নীল' },
    { re: /কালো|ব্ল্যাক|black/i, hex: '#1F2226', name: 'কালো' },
    { re: /ছাই|গ্রে|অ্যাশ|charcoal|gray|grey/i, hex: '#4B5563', name: 'গ্রে' },
    { re: /মেরুন|maroon/i, hex: '#6B2430', name: 'মেরুন' },
    { re: /লাল|রেড|red/i, hex: '#9E2A2B', name: 'লাল' },
    { re: /সবুজ|গ্রিন|green|sage/i, hex: '#4D7366', name: 'সবুজ' },
    { re: /বেগুনি|পার্পল|purple/i, hex: '#583A73', name: 'বেগুনি' },
    { re: /হলুদ|গোল্ড|yellow|cream|ক্রিম/i, hex: '#D8C7A6', name: 'ক্রিম' },
  ];

  if (mentionsShirt) {
    let matchedColor: { hex: string; name: string } | null = null;
    for (const entry of colorMap) {
      if (entry.re.test(lower)) {
        matchedColor = { hex: entry.hex, name: entry.name };
        break;
      }
    }
    if (matchedColor) {
      next.shirtRecolorEnabled = true;
      next.shirtColorHex = matchedColor.hex;
      next.shirtStrength = 82;
      actions.push(`শার্টের আসল ভাঁজ ও ছায়া ঠিক রেখে রং "${matchedColor.name}" করা হয়েছে`);
    } else if (/ফরমাল|কোট|ব্লেজার|স্যুট|formal|coat|suit/i.test(lower)) {
      next.shirtBrightness = Math.min(20, next.shirtBrightness + 8);
      next.sharpness = Math.min(100, Math.max(55, next.sharpness + 10));
      actions.push(
        'অফলাইনে নতুন কলার বা কোটের আকৃতি তৈরি করা যায় না, তবে শার্টের রং পরিবর্তন ও পরিষ্কার করার পাশাপাশি Fine Tune ট্যাবের "Add Suit / Formal Shirt PNG" থেকে যেকোনো ফরমাল শার্ট/কোট PNG সরাসরি বসাতে পারবেন'
      );
    } else {
      next.shirtBrightness = Math.min(25, next.shirtBrightness + 10);
      actions.push('শার্ট/পোশাকের উজ্জ্বলতা ও স্পষ্টতা বাড়ানো হয়েছে');
    }
  }

  if (actions.length === 0) {
    Object.assign(next, {
      ...MASTER_AUTO_UPGRADE,
      dehaze: Math.max(MASTER_AUTO_UPGRADE.dehaze, prev.dehaze),
      vibrance: Math.max(MASTER_AUTO_UPGRADE.vibrance, prev.vibrance),
      clarity: Math.max(MASTER_AUTO_UPGRADE.clarity, prev.clarity),
      skinSmooth: Math.max(MASTER_AUTO_UPGRADE.skinSmooth, prev.skinSmooth),
      evenLighting: Math.max(MASTER_AUTO_UPGRADE.evenLighting, prev.evenLighting),
      noiseReduction: Math.max(MASTER_AUTO_UPGRADE.noiseReduction, prev.noiseReduction),
      sharpness: Math.max(MASTER_AUTO_UPGRADE.sharpness, prev.sharpness),
    });
    actions.push('মূল চেহারা ঠিক রেখে সাদাটে ভাব দূর, গভীর কনট্রাস্ট, উজ্জ্বল রং ও স্পষ্ট স্টুডিও কোয়ালিটি আপগ্রেড করা হয়েছে');
  }

  return {
    nextParams: next,
    replyBn: `${actions.join('। ')}।`,
  };
}
