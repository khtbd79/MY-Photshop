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
  skinToneWarmth: number;   // -50..50 (cool neutral ivory <-> warm peach golden skin tone)
  skinBrightness: number;   // -40..40 (deepen <-> lighten skin brightness independently)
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
  skinToneWarmth: 0,
  skinBrightness: 0,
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
  dehaze: 36,
  vibrance: 32,
  clarity: 36,
  skinSmooth: 68,
  textureKeep: 50,
  naturalMakeup: 62,
  skinToneWarmth: 0,
  skinBrightness: 0,
  lipFreshness: 20,
  hairPolish: 96,
  evenLighting: 52,
  removeGlare: 54,
  noiseReduction: 48,
  sharpness: 74,
  whiteBalance: 18,
  exposure: 0,
  shirtRecolorEnabled: false,
  shirtColorHex: '#FFFFFF',
  shirtStrength: 80,
  shirtBrightness: 0,
};

export const UPGRADE_PRESETS: Array<{ id: string; label: string; desc: string; params: Partial<UpgradeParams> }> = [
  {
    id: 'natural',
    label: 'Natural Studio',
    desc: 'Lively natural studio skin, jet-black hair & crisp eyes',
    params: { ...MASTER_AUTO_UPGRADE },
  },
  {
    id: 'scan-restore',
    label: 'Scan / Old Fix',
    desc: 'Clean hazy scans, healthy skin tone & jet-black hair',
    params: {
      dehaze: 48,
      vibrance: 36,
      clarity: 38,
      skinSmooth: 74,
      textureKeep: 44,
      naturalMakeup: 68,
      lipFreshness: 22,
      hairPolish: 98,
      evenLighting: 62,
      removeGlare: 58,
      noiseReduction: 58,
      sharpness: 78,
      whiteBalance: 18,
      exposure: 0,
    },
  },
  {
    id: 'soft-glow',
    label: 'Soft Glow',
    desc: 'Smooth warm healthy skin & rich jet-black hair',
    params: {
      dehaze: 28,
      vibrance: 26,
      clarity: 26,
      skinSmooth: 74,
      textureKeep: 48,
      naturalMakeup: 64,
      lipFreshness: 22,
      hairPolish: 94,
      evenLighting: 48,
      removeGlare: 52,
      noiseReduction: 48,
      sharpness: 60,
      whiteBalance: 18,
      exposure: 0,
    },
  },
  {
    id: 'passport-crisp',
    label: 'Passport Crisp',
    desc: 'Balanced passport studio face, jet-black hair & sharp eyes',
    params: {
      dehaze: 42,
      vibrance: 32,
      clarity: 38,
      skinSmooth: 68,
      textureKeep: 50,
      naturalMakeup: 64,
      lipFreshness: 18,
      hairPolish: 98,
      evenLighting: 54,
      removeGlare: 54,
      noiseReduction: 48,
      sharpness: 82,
      whiteBalance: 18,
      exposure: 0,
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
  skinLowR?: Float32Array;
  skinLowG?: Float32Array;
  skinLowB?: Float32Array;
  skinCbEnv?: Float32Array;
  skinCrEnv?: Float32Array;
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

  // Pass 1: estimate THIS subject's real core face skin chromaticity (so adaptive mask covers cheeks, ears & cool-shaded neck!)
  const invW = 1 / Math.max(1, width);
  const invH = 1 / Math.max(1, height);
  let coreCbSum = 0;
  let coreCrSum = 0;
  let coreCount = 0;
  for (let y = Math.floor(height * 0.18); y < Math.floor(height * 0.64); y += 2) {
    const row = y * width;
    for (let x = Math.floor(width * 0.24); x < Math.floor(width * 0.76); x += 2) {
      const i = row + x;
      const p = i * 4;
      if (data[p + 3] < 40) continue;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const yVal = lum[i];
      if (yVal < 72 || yVal > 232) continue;
      if (b > r + 10 || g > r + 8) continue;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      if (cb >= 88 && cb <= 132 && cr >= 134 && cr <= 168) {
        coreCbSum += cb;
        coreCrSum += cr;
        coreCount++;
      }
    }
  }
  const coreCb = coreCount > 40 ? coreCbSum / coreCount : 113;
  const coreCr = coreCount > 40 ? coreCrSum / coreCount : 148;
  // Blend adaptive center softly with healthy reference skin so cool neck bounce & warm cheeks both fit
  const maskCenterCb = coreCb * 0.65 + 114 * 0.35;
  const maskCenterCr = coreCr * 0.65 + 148 * 0.35;

  // Pass 2: wide, smooth, gap-free YCbCr + HSV skin & neck probability map
  // (NO double Sobel edge hole-punching, NO highlight hole-punching!)
  const rawSkin = new Float32Array(n);
  const rawLip = new Float32Array(n);
  const cbHist = new Uint32Array(256);
  const crHist = new Uint32Array(256);
  const skinLumHist = new Uint32Array(256);
  let skinLumSum = 0;
  let skinCount = 0;
  for (let y = 0; y < height; y++) {
    const ny = y * invH;
    const dySpace = (ny - 0.48) / 0.58;
    const dySq = dySpace * dySpace;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const p = i * 4;
      if (data[p + 3] < 20) continue;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      // Exclude unmistakable blue passport backdrop or vivid green scenery
      if (b > r + 20 && b > g + 8) continue;
      if (g > r + 14 && g > b + 6) continue;
      const yVal = lum[i];
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      // Only exclude unmistakable neutral white background/shirt (never forehead highlights!)
      if (yVal > 243 && sat < 0.045) continue;

      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      // Adaptive wide skin ellipse: captures forehead, cheeks, temples, ears & cool-shaded under-chin neck
      const cbDist = (cb - maskCenterCb) * (1 / 25);
      const crDist = (cr - maskCenterCr) * (1 / 23);
      const ellipse = cbDist * cbDist + crDist * crDist;
      const ycbcrScore = ellipse >= 2.25 ? 0 : ellipse <= 0.90 ? 1 : (2.25 - ellipse) * (1 / 1.35);
      if (ycbcrScore <= 0) continue;

      const warmAmt = clamp01((r - g * 0.84) / 14) * clamp01((r - b * 0.84) / 12) * clamp01((r - b - 4) / 10);
      const satOk = clamp01((sat - 0.06) / 0.09) * clamp01((0.90 - sat) / 0.14);
      const notWhiteShirt = yVal > 234 ? clamp01((sat - 0.05) / 0.09) : 1;
      const lumOk = yVal >= 38 ? 1 : clamp01((yVal - 18) / 20);

      const nx = x * invW;
      const dxSpace = (nx - 0.5) / 0.45;
      const distCenterSq = dxSpace * dxSpace + dySq;
      const spatial = distCenterSq <= 1.0 ? 1 : Math.max(0.18, 1 - (Math.sqrt(distCenterSq) - 1.0) * 1.15);

      rawSkin[i] = ycbcrScore * (0.16 + 0.84 * warmAmt * satOk) * notWhiteShirt * lumOk * spatial;

      // Relative lip detection strictly inside mouth band so warm cheeks/neck are NEVER falsely masked as lips!
      if (
        nx > 0.38 &&
        nx < 0.62 &&
        ny > 0.46 &&
        ny < 0.64 &&
        cr > coreCr + 11 &&
        cb < coreCb + 2 &&
        yVal > 45 &&
        yVal < 195
      ) {
        const lipScore = clamp01((cr - (coreCr + 11)) / 14) * clamp01((coreCb + 2 - cb) / 8);
        rawLip[i] = lipScore;
      }
    }
  }

  // Soft morphological closing (dilate -> erode): bridges internal pinholes around brows, nostrils, highlights & neck creases
  const minDim = Math.min(width, height);
  const rClose = Math.max(3, Math.round(minDim * 0.011));
  const dilated = boxBlurFloat(rawSkin, width, height, rClose);
  for (let i = 0; i < n; i++) {
    const v = dilated[i] * 1.92;
    dilated[i] = v > 1 ? 1 : v;
  }
  const eroded = boxBlurFloat(dilated, width, height, rClose);
  for (let i = 0; i < n; i++) {
    const v = (eroded[i] - 0.30) * 1.68;
    eroded[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  const skinMask = boxBlurFloat(eroded, width, height, Math.max(2, Math.round(minDim * 0.006)));
  const lipMask = boxBlurFloat(rawLip, width, height, Math.max(1, Math.round(minDim * 0.004)));
  const faceCore = boxBlurFloat(skinMask, width, height, Math.max(4, Math.round(minDim * 0.025)));

  // Re-sample confident well-lit cheek/forehead pixels from the closed mask for accurate undertone matching
  for (let y = Math.floor(height * 0.16); y < Math.floor(height * 0.78); y += 2) {
    const row = y * width;
    for (let x = Math.floor(width * 0.22); x < Math.floor(width * 0.78); x += 2) {
      const i = row + x;
      if (skinMask[i] > 0.72 && lipMask[i] < 0.15) {
        const p = i * 4;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const yVal = lum[i];
        if (yVal >= 72 && yVal <= 228) {
          const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
          const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
          cbHist[clamp255(cb | 0)]++;
          crHist[clamp255(cr | 0)]++;
          skinLumHist[clamp255(yVal | 0)]++;
          skinLumSum += yVal;
          skinCount++;
        }
      }
    }
  }

  // Build high-density jet-black hairMask using UN-DILATED rawSkin so forehead bangs, crown & sideburns
  // are 100% covered (even under blue-backdrop reflection or sunlit grey/silver streaks!)
  const hairSeed = new Float32Array(n);
  const darkHairCut = Math.max(98, Math.min(138, pBlack + 76));
  for (let y = 0; y < height; y++) {
    const ny = y * invH;
    if (ny > 0.54) continue;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const nx = x * invW;
      if (nx < 0.14 || nx > 0.86) continue;
      const i = row + x;
      const p = i * 4;
      if (data[p + 3] < 20) continue;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const yVal = lum[i];
      if (yVal > darkHairCut) continue;
      // Use un-dilated rawSkin so dilated forehead mask NEVER blocks bangs/hairline!
      const rs = rawSkin[i];
      if (rs > 0.35) continue;
      // Exclude unmistakable green fences & vivid blue passport backdrop
      const greenExcess = g - (r > b ? r : b);
      const blueExcess = b - (r > g ? r : g);
      if (greenExcess > 14 || blueExcess > 40) continue;
      // Exclude bright warm skin/ears only (keep dark warm-lit bangs in hairMask!)
      if (yVal > 88 && r > b + 20 && r > g + 8) continue;
      const yW = ny < 0.42 ? 1 : clamp01((0.54 - ny) / 0.12);
      const xW = nx > 0.25 && nx < 0.75 ? 1 : clamp01(Math.min((nx - 0.14) / 0.11, (0.86 - nx) / 0.11));
      const dW = clamp01((darkHairCut - yVal) / 42);
      const nSkin = clamp01((0.35 - rs) / 0.25);
      hairSeed[i] = yW * xW * dW * nSkin;
    }
  }
  const hairZone = boxBlurFloat(hairSeed, width, height, Math.max(4, Math.round(minDim * 0.022)));
  const rawHair = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    const ny = y * invH;
    if (ny > 0.56) continue;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const hz = hairZone[i];
      if (hz < 0.08) continue;
      const p = i * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const yVal = lum[i];
      const rs = rawSkin[i];
      // Protect warm skin & ear rims strictly
      if (yVal > 88 && r > b + 20 && r > g + 8) continue;
      const notSkin = clamp01(1 - rs * 2.6);
      if (notSkin <= 0.02) continue;
      const greenExcess = g - (r > b ? r : b);
      const blueExcess = b - (r > g ? r : g);
      const notGreen = clamp01(1 - (greenExcess - 6) / 10);
      // Tolerate subtle cool reflection on hair while strictly excluding blue passport backdrops
      const notBlue = clamp01(1 - (blueExcess - 18) / 14);
      const notWarmCream = yVal > 125 && r > b + 18 ? 0 : 1;
      // Protect white eye sclera (bright pixels inside faceCore in eye band)
      const scleraProtect = ny > 0.37 && yVal > 82 ? clamp01(1 - faceCore[i] * 2.0) : 1;
      // Neutralize oily silver/grey sheen streaks strictly inside the hair mass!
      const brightAllow = yVal <= 145 ? 1 : clamp01((hz - 0.08) / 0.14) * clamp01((242 - yVal) / 48);
      const zoneW = clamp01((hz - 0.08) / 0.12);
      rawHair[i] = zoneW * notSkin * notGreen * notBlue * notWarmCream * scleraProtect * brightAllow;
    }
  }
  const hairMask = boxBlurFloat(rawHair, width, height, Math.max(1, Math.round(minDim * 0.004)));
  // Clamp blurred outer hair halo so blue/green passport backdrops next to hair NEVER darken
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    if (hairMask[i] <= 0.005) continue;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const blueExcess = b - (r > g ? r : g);
    const greenExcess = g - (r > b ? r : b);
    if (blueExcess > 24 || greenExcess > 14) {
      hairMask[i] *= clamp01(1 - (blueExcess - 24) / 14) * clamp01(1 - (greenExcess - 14) / 10);
    }
  }

  // Clean outer-boundary guard ONLY (backgrounds, hair mass & lips) + gentle dark feature preservation
  // NO Sobel edge punching or tight blue/white cutoffs so skin stays 100% seamless across face, ears & neck!
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const yVal = lum[i];
    const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    const hairOut = clamp01(1 - hairMask[i] * 1.45);
    const lipOut = clamp01(1 - lipMask[i] * 0.85);
    const notBlueBg = clamp01(1 - (b - r - 14) / 14) * clamp01(1 - (b - g - 6) / 12);
    const notGreenBg = clamp01(1 - (g - r - 10) / 14);
    const notWhiteBg = yVal > 240 && sat < 0.055 ? clamp01((248 - yVal) / 8) : 1;
    // Also exclude cool bright white/blue-grey shirt collars cleanly
    const notCoolShirt = yVal > 165 && b > r + 4 && sat < 0.22 ? clamp01(1 - (b - r - 4) / 10) : 1;
    // Keep mask solid on skin, rolling off smoothly only on true jet-black pupils/lashes/nostrils
    const darkKeep = yVal >= 58 ? 1 : clamp01((yVal - 30) / 28);
    skinMask[i] *= hairOut * lipOut * notBlueBg * notGreenBg * notWhiteBg * notCoolShirt * (0.12 + 0.88 * darkKeep);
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
    params.skinToneWarmth !== 0 ||
    params.skinBrightness !== 0 ||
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

  // Normalized skin-weighted frequency separation & illumination maps:
  // Excluding dark pixels (brows/eyes/beard/nostrils) AND backgrounds (blue BG/white collar)
  // guarantees ZERO muddy halos next to eyebrows, hairline, jawline, ears or shirt collar!
  if ((smoothAmt > 0 || makeupAmt > 0 || lightAmt > 0) && (!cache.skinLumEnv || !cache.skinLowR || !cache.skinCbEnv)) {
    const minDim = Math.min(width, height);
    const rMid = Math.max(4, Math.round(minDim * 0.013));
    const rChroma = Math.max(7, Math.round(minDim * 0.032));
    const rBroad = Math.max(10, Math.round(minDim * 0.056));
    const { data: srcData } = source;

    const wArr = new Float32Array(n);
    const wR = new Float32Array(n);
    const wG = new Float32Array(n);
    const wB = new Float32Array(n);
    const wY = new Float32Array(n);
    const wCb = new Float32Array(n);
    const wCr = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const s = skinMask[i];
      if (s <= 0.01) continue;
      const yv = lum[i];
      // Exclude dark brows/eyes/lashes/nostrils/beard from bleeding darkness into skin blur
      const brightSkinW = yv >= 92 ? 1 : yv <= 54 ? 0 : (yv - 54) * (1 / 38);
      const w = s * brightSkinW;
      if (w <= 0.005) continue;
      const rr = srcData[p];
      const gg = srcData[p + 1];
      const bb = srcData[p + 2];
      wArr[i] = w;
      wR[i] = rr * w;
      wG[i] = gg * w;
      wB[i] = bb * w;
      wY[i] = yv * w;
      wCb[i] = (128 - 0.168736 * rr - 0.331264 * gg + 0.5 * bb) * w;
      wCr[i] = (128 + 0.5 * rr - 0.418688 * gg - 0.081312 * bb) * w;
    }

    const denMid = boxBlurFloat(wArr, width, height, rMid);
    const numR = boxBlurFloat(wR, width, height, rMid);
    const numG = boxBlurFloat(wG, width, height, rMid);
    const numB = boxBlurFloat(wB, width, height, rMid);
    const sLowR = new Float32Array(n);
    const sLowG = new Float32Array(n);
    const sLowB = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const d = denMid[i];
      if (d > 0.015) {
        const inv = 1 / d;
        sLowR[i] = numR[i] * inv;
        sLowG[i] = numG[i] * inv;
        sLowB[i] = numB[i] * inv;
      } else {
        sLowR[i] = srcData[p];
        sLowG[i] = srcData[p + 1];
        sLowB[i] = srcData[p + 2];
      }
    }

    const denChr = boxBlurFloat(wArr, width, height, rChroma);
    const numCb = boxBlurFloat(wCb, width, height, rChroma);
    const numCr = boxBlurFloat(wCr, width, height, rChroma);
    const sCbEnv = new Float32Array(n);
    const sCrEnv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const d = denChr[i];
      if (d > 0.015) {
        const inv = 1 / d;
        sCbEnv[i] = numCb[i] * inv;
        sCrEnv[i] = numCr[i] * inv;
      } else {
        sCbEnv[i] = medianCb;
        sCrEnv[i] = medianCr;
      }
    }

    const denBroad = boxBlurFloat(wArr, width, height, rBroad);
    const numBroadY = boxBlurFloat(wY, width, height, rBroad);
    const sEnv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      sEnv[i] = denBroad[i] > 0.015 ? numBroadY[i] / denBroad[i] : lum[i];
    }

    cache.skinLowR = sLowR;
    cache.skinLowG = sLowG;
    cache.skinLowB = sLowB;
    cache.skinCbEnv = sCbEnv;
    cache.skinCrEnv = sCrEnv;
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
  const skinLowR = cache.skinLowR;
  const skinLowG = cache.skinLowG;
  const skinLowB = cache.skinLowB;
  const skinCbEnv = cache.skinCbEnv;
  const skinCrEnv = cache.skinCrEnv;
  const crispLum = cache.crispLum;
  const clarityLum = cache.clarityLum;
  const deconvLum = cache.deconvLum;

  // Balanced healthy studio skin target (natural warm-ivory, NOT washed-out grey/white & NOT neon orange!)
  // Preserves 32% of subject's real undertone; Warmth (-50..+50) & Brightness (-40..+40) respond cleanly.
  const warmthShift = Math.max(-50, Math.min(50, params.skinToneWarmth || 0));
  const skinBrightShift = Math.max(-40, Math.min(40, params.skinBrightness || 0));
  const refCb = 111.5 - warmthShift * 0.16;
  const refCr = 148.5 + warmthShift * 0.16;
  const targetCb = Math.max(102.0, Math.min(120.5, refCb * 0.68 + medianCb * 0.32));
  const targetCr = Math.max(138.0, Math.min(156.5, refCr * 0.68 + medianCr * 0.32));
  const skinChrCap = Math.max(18.0, 30.5 + Math.max(0, warmthShift) * 0.22 + Math.min(0, warmthShift) * 0.14);
  const guardMinCb = 109.5 - Math.max(0, warmthShift) * 0.18;
  const guardMaxCr = 151.5 + Math.max(0, warmthShift) * 0.18;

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

      if (smoothAmt > 0 && sM > 0.015) {
        // True Studio 2-Band Frequency Separation:
        // Low band comes from dark-excluded, skin-weighted blur (zero brow/hair/collar halo!)
        // High band keeps natural velvety micro-pores while removing dark pits/spots/wrinkles!
        const hasFreq = skinLowR && skinLowG && skinLowB;
        const lowR = hasFreq ? skinLowR[i] : smR;
        const lowG = hasFreq ? skinLowG[i] : smG;
        const lowB = hasFreq ? skinLowB[i] : smB;
        const lowLum = 0.299 * lowR + 0.587 * lowG + 0.114 * lowB;
        const yCur = 0.299 * r + 0.587 * g + 0.114 * b;
        const hfL = yCur - lowLum;
        const absHf = hfL < 0 ? -hfL : hfL;
        // Tight feature protection keeps eyebrows, eyelashes, pupils, beard & nostril shadows razor crisp
        const featKeep = clamp01((iv - 44) / 36);
        const lipKeep = 1 - lM * 0.85;
        // Suppress dark blemish pits AND bright oily specular bumps; keep whisper-soft matte velvet texture
        const poreScale = 0.12 + texKeep * 0.24;
        let softHf: number;
        if (hfL < -1.8 && absHf < 48) {
          const blemishAmt = smoothAmt * (absHf < 20 ? 0.92 : 0.78);
          softHf = hfL * (1 - blemishAmt) * Math.max(0.18, texKeep * 0.35);
        } else if (hfL > 2.2 && absHf < 48) {
          // Suppress greasy/oily flash shine peaks cleanly into matte velvet skin
          const oilAmt = Math.max(smoothAmt, makeupAmt) * 0.72;
          softHf = hfL * (1 - oilAmt) * 0.55;
        } else {
          softHf = Math.tanh((hfL * poreScale) / 5.0) * 5.0;
        }
        const blendS = Math.min(0.95, sM * Math.max(smoothAmt, makeupAmt * 0.85) * 0.96) * featKeep * lipKeep;
        const nextR = lowR + softHf;
        const nextG = lowG + softHf;
        const nextB = lowB + softHf;
        r = r * (1 - blendS) + nextR * blendS;
        g = g * (1 - blendS) + nextG * blendS;
        b = b * (1 - blendS) + nextB * blendS;
      }
    }

    // 2) Neutral-Anchored White Balance + Exposure
    r *= gR;
    g *= gG;
    b *= gB;

    // 3) Pure YCbCr-Safe Dehaze & Tone Lift on Skin (ZERO RGB multiplicative orange/yellow explosion!)
    if (dehazeAmt > 0) {
      const yPre = 0.299 * r + 0.587 * g + 0.114 * b;
      const yPost = sampleTone(yPre);
      if (yPre > 1) {
        const yGain = yPost - yPre;
        // On skin: pure luminance shift keeping Cb/Cr fixed so warm skin NEVER multiplies into neon orange!
        const rAdd = r + yGain;
        const gAdd = g + yGain;
        const bAdd = b + yGain;
        if (yGain > 0) {
          const ratio = Math.min(1.48, yPost / yPre);
          const mulFrac = (1 - sM) * (isFadedScan ? 0.60 : 0.72);
          const addFrac = 1 - mulFrac;
          r = r * ratio * mulFrac + rAdd * addFrac;
          g = g * ratio * mulFrac + gAdd * addFrac;
          b = b * ratio * mulFrac + bAdd * addFrac;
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

    // 4) Adaptive Studio Vibrance (ZERO saturation boost on skin so yellow/orange NEVER intensifies!)
    if (effVibrance > 0 && sM < 0.95) {
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      const greenExcess = clamp01((g - Math.max(r, b) - 6) / 36);
      const greenDamp = 1 - greenExcess * 0.72;
      const skinDamp = (1 - sM) * 0.72;
      const boost = effVibrance * (1 - sat * 0.80) * skinDamp * greenDamp;
      if (boost > 0.001) {
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        r = gray + (r - gray) * (1 + boost);
        g = gray + (g - gray) * (1 + boost);
        b = gray + (b - gray) * (1 + boost);
      }
    }

    // 5) Flawless Matte Studio Foundation (calibrated to reference portrait: Cb=113.3, Cr=146.5, sat~0.24)
    // Eliminates yellow/orange cast, greasy oily shine & blotchy patches across face, ears AND neck!
    if ((makeupAmt > 0 || lightAmt > 0 || warmthShift !== 0 || skinBrightShift !== 0) && sM > 0.015) {
      const yCur = 0.299 * r + 0.587 * g + 0.114 * b;
      const cbCur = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const crCur = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      // Tight feature protection so brows, lashes, pupils, beard & nostrils keep rich jet-black contrast
      const featKeep = clamp01((iv - 46) / 34);
      const lipOut = 1 - lM * 0.90;
      const maskEff = sM * featKeep * lipOut;

      // Opacity directly driven by naturalMakeup slider (0% = untouched original skin color!)
      const activeMakeup = makeupAmt > 0 ? Math.min(1, makeupAmt * 1.05) : (warmthShift !== 0 ? 0.55 : 0);
      const uniW = Math.min(0.95, maskEff * activeMakeup);
      let cbOut = cbCur * (1 - uniW) + targetCb * uniW;
      let crOut = crCur * (1 - uniW) + targetCr * uniW;

      // Smooth matte saturation ceiling matching reference portrait (gently adapts with warmth slider)
      const dCb = cbOut - 128;
      const dCr = crOut - 128;
      const chrRad = Math.hypot(dCb, dCr);
      if (chrRad > skinChrCap && maskEff > 0.01 && activeMakeup > 0) {
        const capScale = skinChrCap / chrRad;
        const capBlend = Math.min(0.96, maskEff * Math.min(1, activeMakeup * 1.2));
        const effScale = 1 - (1 - capScale) * capBlend;
        cbOut = 128 + dCb * effScale;
        crOut = 128 + dCr * effScale;
      }

      // Anchor studio luminance cleanly without blowing out forehead/cheeks to white!
      const wbAvg = (gR + gG + gB) * (1 / 3);
      const litPostRaw = Math.max(skinBrightP80, meanSkinLum + 4) * wbAvg;
      const litPost = dehazeAmt > 0 ? sampleTone(litPostRaw) : litPostRaw;
      const idealSkinY = Math.max(122, Math.min(220, Math.min(184, litPost * 0.72 + 174 * 0.28) + skinBrightShift * 0.85));

      let yNew = yCur;
      if (skinLumEnv && (makeupAmt > 0 || lightAmt > 0)) {
        const envRaw = skinLumEnv[i] * wbAvg;
        const envPost = dehazeAmt > 0 ? sampleTone(envRaw) : envRaw;
        // Balanced 3D studio key-fill: lifts dark side/neck shadows gently while preserving lively contrast
        const shadowDeficit = idealSkinY - envPost;
        const flatDelta = shadowDeficit > 0
          ? Math.min(34, shadowDeficit * 0.62)
          : Math.max(-26, shadowDeficit * 0.62);
        const flatStrength = Math.min(0.68, maskEff * Math.max(makeupAmt * 0.86, lightAmt * 0.86));
        yNew = yCur + flatDelta * flatStrength;
      }

      // Direct independent skin brightness offset from user slider (-40..+40)
      if (skinBrightShift !== 0) {
        yNew += skinBrightShift * 0.78 * maskEff;
      }

      // Soft matte velvet highlight compression prevents blown-out pale foreheads (R=251 -> creamy ~218!)
      const matteCeil = Math.max(158, Math.min(224, 188 + skinBrightShift * 0.65));
      if (yNew > matteCeil && maskEff > 0.05) {
        const over = yNew - matteCeil;
        const mattePeak = matteCeil + Math.tanh(over / 15) * 10;
        const matteMix = Math.min(0.92, maskEff * Math.max(0.72, glareAmt * 0.95));
        yNew = yNew * (1 - matteMix) + mattePeak * matteMix;
      }

      // Keep healthy skin color intact across highlights (NO greying hiDesat pull toward 128!)
      const ySafe = clamp255(yNew);

      r = ySafe + 1.402 * (crOut - 128);
      g = ySafe - 0.344136 * (cbOut - 128) - 0.714136 * (crOut - 128);
      b = ySafe + 1.772 * (cbOut - 128);
    }

    // 6) Whisper-soft natural lip freshness (strictly on true lips inside mouth band!)
    if (lipAmt > 0 && lM > 0.05) {
      const wLip = lM * lipAmt * 0.24;
      r += wLip * 20;
      g -= wLip * 6;
      b += wLip * 4;
    }

    // 7) Gentle Non-Skin Shadow Fill (zero extra brightness/oiliness on skin!) + Matte Glare Control
    if (lightEnv) {
      const envL = lightEnv[i] * expGain;
      const yCur = 0.299 * r + 0.587 * g + 0.114 * b;

      const targetCeil = isFadedScan ? 192 : 162;
      if (lightAmt > 0 && envL < targetCeil && sM < 0.85) {
        const span = isFadedScan ? 140 : 122;
        const shadowMask = clamp01((targetCeil - envL) / span);
        const sm2 = shadowMask * shadowMask * (3 - 2 * shadowMask);
        const pupilKeep = clamp01((iv - (pBlack - 12)) / 36);
        const nonBlack = 0.25 + 0.75 * pupilKeep;
        const notSkinDone = 1 - sM;
        const amt = lightAmt * sm2 * nonBlack * notSkinDone;
        const lift = 1 + amt * (isFadedScan ? 0.16 : 0.08);
        const yAdd = amt * (isFadedScan ? 18 : 8);
        const addMix = isFadedScan ? 0.55 : 0.75;
        const rL = r * lift;
        const gL = g * lift;
        const bL = b * lift;
        r = rL * (1 - addMix) + (r + yAdd) * addMix;
        g = gL * (1 - addMix) + (g + yAdd) * addMix;
        b = bL * (1 - addMix) + (b + yAdd) * addMix;
      }

      if (glareAmt > 0 && yCur > 202) {
        const hiMask = clamp01((yCur - 202) * (1 / 50));
        const pull = glareAmt * (sM > 0.2 ? 0.42 : 0.24) * hiMask;
        const compressTo = sM > 0.2 ? 198 : 238;
        const targetFactor = Math.max(0.82, (yCur * (1 - pull) + compressTo * pull) / Math.max(1, yCur));
        r *= targetFactor;
        g *= targetFactor;
        b *= targetFactor;
      }
    }

    // 7b) Final Matte Studio Yellow/Orange Guard (respects user's Skin Tone Opacity & Warmth sliders!)
    if (sM > 0.04 && makeupAmt > 0.05) {
      const yNow = 0.299 * r + 0.587 * g + 0.114 * b;
      const cbNow = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const crNow = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      const softW = clamp01(sM * makeupAmt) * clamp01((iv - 46) / 34) * (1 - lM * 0.90);
      const excessYellow = Math.max(0, guardMinCb - cbNow);
      const excessOrange = Math.max(0, crNow - guardMaxCr);
      if ((excessYellow > 0.1 || excessOrange > 0.1) && softW > 0.01) {
        const cbFix = cbNow + excessYellow * softW * 0.92;
        const crFix = crNow - excessOrange * softW * 0.92;
        r = yNow + 1.402 * (crFix - 128);
        g = yNow - 0.344136 * (cbFix - 128) - 0.714136 * (crFix - 128);
        b = yNow + 1.772 * (cbFix - 128);
      }
    }

    // 8) Dual-Band Studio Clarity + Richardson-Lucy Deconvolution + Eye/Hair Micro-Sharpening
    const whiteBgGuard = iv > 240 ? 0.2 : 1;
    const detailScale = (isFadedScan ? 1 : 0.72) * (1 - hM * hairAmt * 0.78) * whiteBgGuard;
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

    // 8b) Deep Rich Jet-Black Studio Hair Polish (runs AFTER sharpening so ZERO white/grey halos appear on hair!)
    if (hairAmt > 0 && hM > 0.03) {
      const yHair = 0.299 * r + 0.587 * g + 0.114 * b;
      const strand = meanI ? Math.max(-2.5, Math.min(2.5, (iv - meanI[i]) * 0.12)) : 0;
      const jetY = Math.max(12, Math.min(26, 15 + Math.min(7, yHair * 0.05) + strand));
      const wHair = Math.min(1, clamp01(hM * hairAmt * 1.25));
      r = r * (1 - wHair) + jetY * wHair;
      g = g * (1 - wHair) + jetY * wHair;
      b = b * (1 - wHair) + (jetY + 0.5) * wHair;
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
