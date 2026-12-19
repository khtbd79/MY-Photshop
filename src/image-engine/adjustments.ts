export type AdjustmentDialogKind =
  | 'brightnessContrast'
  | 'levels'
  | 'curves'
  | 'hueSaturation'
  | 'colorBalance'
  | 'blackWhite'
  | 'selectiveColor';

export type ToneChannel = 'rgb' | 'r' | 'g' | 'b';

export interface BrightnessContrastParams {
  brightness: number; // -150 to 150
  contrast: number; // -50 to 100
}

export interface LevelsParams {
  channel: ToneChannel;
  inBlack: number; // 0 to 253
  inGamma: number; // 0.1 to 9.99
  inWhite: number; // 2 to 255
  outBlack: number; // 0 to 255
  outWhite: number; // 0 to 255
}

export interface CurvePoint {
  x: number; // 0 to 255
  y: number; // 0 to 255
}

export interface CurvesParams {
  channel: ToneChannel;
  points: Record<ToneChannel, CurvePoint[]>;
}

export interface HueSatParams {
  hue: number; // -180 to 180
  saturation: number; // -100 to 100
  lightness: number; // -100 to 100
}

export type ToneRange = 'shadows' | 'midtones' | 'highlights';

export interface ColorBalanceParams {
  range: ToneRange;
  cyanRed: number; // -100 to 100
  magentaGreen: number; // -100 to 100
  yellowBlue: number; // -100 to 100
  preserveLuminosity: boolean;
}

export interface BlackWhiteParams {
  reds: number; // -200 to 300
  yellows: number;
  greens: number;
  cyans: number;
  blues: number;
  magentas: number;
  tintEnabled: boolean;
  tintColor: string;
  tintHue: number; // 0 to 360
  tintSaturation: number; // 0 to 100
}

export interface BlackWhitePreset {
  id: string;
  label: string;
  reds: number;
  yellows: number;
  greens: number;
  cyans: number;
  blues: number;
  magentas: number;
}

export const BLACK_WHITE_PRESETS: BlackWhitePreset[] = [
  { id: 'default', label: 'Default', reds: 40, yellows: 60, greens: 40, cyans: 60, blues: 20, magentas: 80 },
  { id: 'blue_filter', label: 'Blue Filter', reds: 0, yellows: 0, greens: 0, cyans: 110, blues: 110, magentas: 110 },
  { id: 'darker', label: 'Darker', reds: 30, yellows: 50, greens: 30, cyans: 50, blues: 10, magentas: 70 },
  { id: 'green_filter', label: 'Green Filter', reds: 0, yellows: 50, greens: 120, cyans: 50, blues: 0, magentas: 0 },
  { id: 'hc_blue', label: 'High Contrast Blue Filter', reds: -50, yellows: -50, greens: -50, cyans: 150, blues: 150, magentas: 150 },
  { id: 'hc_red', label: 'High Contrast Red Filter', reds: 120, yellows: 120, greens: -10, cyans: -50, blues: -50, magentas: 120 },
  { id: 'infrared', label: 'Infrared', reds: -40, yellows: 235, greens: 144, cyans: -68, blues: -3, magentas: -62 },
  { id: 'lighter', label: 'Lighter', reds: 50, yellows: 70, greens: 50, cyans: 70, blues: 30, magentas: 90 },
  { id: 'max_black', label: 'Maximum Black', reds: 0, yellows: 0, greens: 0, cyans: 0, blues: 0, magentas: 0 },
  { id: 'max_white', label: 'Maximum White', reds: 100, yellows: 100, greens: 100, cyans: 100, blues: 100, magentas: 100 },
  { id: 'neutral_density', label: 'Neutral Density', reds: 30, yellows: 89, greens: 59, cyans: 70, blues: 11, magentas: 41 },
  { id: 'red_filter', label: 'Red Filter', reds: 110, yellows: 110, greens: 0, cyans: 0, blues: 0, magentas: 110 },
  { id: 'yellow_filter', label: 'Yellow Filter', reds: 120, yellows: 120, greens: 50, cyans: -20, blues: -20, magentas: 30 },
];

export type SelectiveColorTarget =
  | 'reds'
  | 'yellows'
  | 'greens'
  | 'cyans'
  | 'blues'
  | 'magentas'
  | 'whites'
  | 'neutrals'
  | 'blacks';

export interface SelectiveColorValues {
  cyan: number; // -100 to 100
  magenta: number;
  yellow: number;
  black: number;
}

export interface SelectiveColorParams {
  target: SelectiveColorTarget;
  method: 'relative' | 'absolute';
  adjustments: Record<SelectiveColorTarget, SelectiveColorValues>;
}

function clamp(v: number, lo = 0, hi = 255): number {
  return v < lo ? lo : v > hi ? hi : Math.round(v);
}

export function defaultCurvesParams(): CurvesParams {
  return {
    channel: 'rgb',
    points: {
      rgb: [
        { x: 0, y: 0 },
        { x: 255, y: 255 },
      ],
      r: [
        { x: 0, y: 0 },
        { x: 255, y: 255 },
      ],
      g: [
        { x: 0, y: 0 },
        { x: 255, y: 255 },
      ],
      b: [
        { x: 0, y: 0 },
        { x: 255, y: 255 },
      ],
    },
  };
}

export function defaultSelectiveColorParams(): SelectiveColorParams {
  const zero = (): SelectiveColorValues => ({ cyan: 0, magenta: 0, yellow: 0, black: 0 });
  return {
    target: 'reds',
    method: 'relative',
    adjustments: {
      reds: zero(),
      yellows: zero(),
      greens: zero(),
      cyans: zero(),
      blues: zero(),
      magentas: zero(),
      whites: zero(),
      neutrals: zero(),
      blacks: zero(),
    },
  };
}

/** Compute 256-bin histogram for the requested channel */
export function computeHistogram(imageData: ImageData, channel: ToneChannel = 'rgb'): Uint32Array {
  const bins = new Uint32Array(256);
  const data = imageData.data;
  const step = Math.max(1, Math.floor(data.length / 4 / 40000));
  for (let i = 0; i < data.length; i += 4 * step) {
    if (data[i + 3] < 20) continue;
    let v = 0;
    if (channel === 'r') v = data[i];
    else if (channel === 'g') v = data[i + 1];
    else if (channel === 'b') v = data[i + 2];
    else v = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    bins[v < 0 ? 0 : v > 255 ? 255 : v]++;
  }
  return bins;
}

/** Build a smooth monotone cubic spline 256-entry LUT from curve points */
export function buildCurveLut(rawPoints: CurvePoint[]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  const pts = [...rawPoints].sort((a, b) => a.x - b.x);
  if (pts.length === 0) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }
  if (pts.length === 1) {
    lut.fill(clamp(pts[0].y));
    return lut;
  }

  // Deduplicate identical x coordinates
  const uniq: CurvePoint[] = [];
  for (const p of pts) {
    if (uniq.length === 0 || p.x > uniq[uniq.length - 1].x) {
      uniq.push({ x: p.x, y: p.y });
    } else {
      uniq[uniq.length - 1] = { x: p.x, y: p.y };
    }
  }
  if (uniq.length < 2) {
    lut.fill(clamp(uniq[0].y));
    return lut;
  }

  // Fritsch-Carlson monotone cubic interpolation
  const n = uniq.length;
  const dx = new Float64Array(n - 1);
  const dy = new Float64Array(n - 1);
  const m = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(0.0001, uniq[i + 1].x - uniq[i].x);
    dy[i] = uniq[i + 1].y - uniq[i].y;
    m[i] = dy[i] / dx[i];
  }
  const tangents = new Float64Array(n);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) * 0.5;
    }
  }
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const t = 3 / Math.sqrt(s);
        tangents[i] = t * a * m[i];
        tangents[i + 1] = t * b * m[i];
      }
    }
  }

  for (let x = 0; x < 256; x++) {
    if (x <= uniq[0].x) {
      lut[x] = clamp(uniq[0].y);
    } else if (x >= uniq[n - 1].x) {
      lut[x] = clamp(uniq[n - 1].y);
    } else {
      let i = 0;
      while (i < n - 2 && x > uniq[i + 1].x) i++;
      const h = dx[i];
      const t = (x - uniq[i].x) / h;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      const y = h00 * uniq[i].y + h10 * h * tangents[i] + h01 * uniq[i + 1].y + h11 * h * tangents[i + 1];
      lut[x] = clamp(y);
    }
  }
  return lut;
}

export function applyBrightnessContrast(srcImg: ImageData, p: BrightnessContrastParams): ImageData {
  const src = srcImg.data;
  const dst = new Uint8ClampedArray(src.length);
  const bOff = p.brightness * 1.45;
  const cVal = p.contrast * 2.1;
  const cFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));
  for (let i = 0; i < src.length; i += 4) {
    dst[i] = clamp(cFactor * (src[i] + bOff - 128) + 128);
    dst[i + 1] = clamp(cFactor * (src[i + 1] + bOff - 128) + 128);
    dst[i + 2] = clamp(cFactor * (src[i + 2] + bOff - 128) + 128);
    dst[i + 3] = src[i + 3];
  }
  return new ImageData(dst, srcImg.width, srcImg.height);
}

export function applyLevels(srcImg: ImageData, p: LevelsParams): ImageData {
  const src = srcImg.data;
  const dst = new Uint8ClampedArray(src.length);
  const inRange = Math.max(1, p.inWhite - p.inBlack);
  const outRange = p.outWhite - p.outBlack;
  const invGamma = 1 / Math.max(0.1, p.inGamma);

  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    let n = (v - p.inBlack) / inRange;
    n = n < 0 ? 0 : n > 1 ? 1 : n;
    n = Math.pow(n, invGamma);
    lut[v] = clamp(p.outBlack + n * outRange);
  }

  for (let i = 0; i < src.length; i += 4) {
    dst[i] = p.channel === 'rgb' || p.channel === 'r' ? lut[src[i]] : src[i];
    dst[i + 1] = p.channel === 'rgb' || p.channel === 'g' ? lut[src[i + 1]] : src[i + 1];
    dst[i + 2] = p.channel === 'rgb' || p.channel === 'b' ? lut[src[i + 2]] : src[i + 2];
    dst[i + 3] = src[i + 3];
  }
  return new ImageData(dst, srcImg.width, srcImg.height);
}

export function applyCurves(srcImg: ImageData, p: CurvesParams): ImageData {
  const src = srcImg.data;
  const dst = new Uint8ClampedArray(src.length);
  const lutRgb = buildCurveLut(p.points.rgb);
  const lutR = buildCurveLut(p.points.r);
  const lutG = buildCurveLut(p.points.g);
  const lutB = buildCurveLut(p.points.b);
  for (let i = 0; i < src.length; i += 4) {
    dst[i] = lutRgb[lutR[src[i]]];
    dst[i + 1] = lutRgb[lutG[src[i + 1]]];
    dst[i + 2] = lutRgb[lutB[src[i + 2]]];
    dst[i + 3] = src[i + 3];
  }
  return new ImageData(dst, srcImg.width, srcImg.height);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) * 0.5;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hueToRgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = clamp(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clamp(hueToRgb(p, q, h + 1 / 3) * 255),
    clamp(hueToRgb(p, q, h) * 255),
    clamp(hueToRgb(p, q, h - 1 / 3) * 255),
  ];
}

export function applyHueSaturation(srcImg: ImageData, p: HueSatParams): ImageData {
  const src = srcImg.data;
  const dst = new Uint8ClampedArray(src.length);
  const hShift = p.hue / 360;
  const sMult = p.saturation >= 0 ? 1 + (p.saturation / 100) * 1.15 : 1 + p.saturation / 100;
  const lShift = p.lightness / 100;

  for (let i = 0; i < src.length; i += 4) {
    let [h, s, l] = rgbToHsl(src[i], src[i + 1], src[i + 2]);
    h = (h + hShift) % 1;
    if (h < 0) h += 1;
    s = Math.max(0, Math.min(1, s * sMult));
    if (lShift > 0) {
      l = l + (1 - l) * lShift;
    } else if (lShift < 0) {
      l = l * (1 + lShift);
    }
    const [r, g, b] = hslToRgb(h, s, l);
    dst[i] = r;
    dst[i + 1] = g;
    dst[i + 2] = b;
    dst[i + 3] = src[i + 3];
  }
  return new ImageData(dst, srcImg.width, srcImg.height);
}

export function applyColorBalance(srcImg: ImageData, p: ColorBalanceParams): ImageData {
  const src = srcImg.data;
  const dst = new Uint8ClampedArray(src.length);
  const dr = p.cyanRed * 1.05;
  const dg = p.magentaGreen * 1.05;
  const db = p.yellowBlue * 1.05;

  for (let i = 0; i < src.length; i += 4) {
    const r = src[i];
    const g = src[i + 1];
    const b = src[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const t = lum / 255;

    let weight = 1;
    if (p.range === 'shadows') weight = Math.max(0, 1 - t * 1.8);
    else if (p.range === 'highlights') weight = Math.max(0, (t - 0.35) / 0.65);
    else weight = 1 - Math.abs(t - 0.5) * 1.6;
    weight = Math.max(0, Math.min(1, weight));

    let nr = r + dr * weight;
    let ng = g + dg * weight;
    let nb = b + db * weight;

    if (p.preserveLuminosity) {
      const newLum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
      const diff = lum - newLum;
      nr += diff;
      ng += diff;
      nb += diff;
    }

    dst[i] = clamp(nr);
    dst[i + 1] = clamp(ng);
    dst[i + 2] = clamp(nb);
    dst[i + 3] = src[i + 3];
  }
  return new ImageData(dst, srcImg.width, srcImg.height);
}

export function hexToHueSat(hex: string): { hue: number; saturation: number } {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  const [h, s] = rgbToHsl(r, g, b);
  return { hue: Math.round(h * 360) % 360, saturation: Math.round(s * 100) };
}

export function hueSatToHex(hue: number, saturation: number): string {
  const h = (((hue % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(1, saturation / 100));
  const [r, g, b] = hslToRgb(h, s, 0.5);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

export function computeAutoBlackWhite(srcImg: ImageData): Pick<BlackWhiteParams, 'reds' | 'yellows' | 'greens' | 'cyans' | 'blues' | 'magentas'> {
  const d = srcImg.data;
  const sums = [0, 0, 0, 0, 0, 0];
  const counts = [0, 0, 0, 0, 0, 0];
  const step = Math.max(1, Math.floor((d.length / 4) / 25000)) * 4;

  for (let i = 0; i < d.length; i += step) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const [h, s, l] = rgbToHsl(r, g, b);
    if (s < 0.08) continue;
    const deg = h * 360;
    const bin = Math.floor(((deg + 30) % 360) / 60);
    sums[bin] += l * s;
    counts[bin] += s;
  }

  const defaults = [40, 60, 40, 60, 20, 80];
  const vals = defaults.map((def, i) => {
    if (counts[i] < 10) return def;
    const avgL = sums[i] / counts[i];
    // Push brighter dominant hues gently higher and darker ones lower for crisp tonal separation
    const auto = Math.round(def + (avgL - 0.48) * 140);
    return Math.max(-200, Math.min(300, auto));
  });

  return {
    reds: vals[0],
    yellows: vals[1],
    greens: vals[2],
    cyans: vals[3],
    blues: vals[4],
    magentas: vals[5],
  };
}

export function applyBlackWhite(srcImg: ImageData, p: BlackWhiteParams): ImageData {
  const src = srcImg.data;
  const dst = new Uint8ClampedArray(src.length);

  const tintH = (((p.tintHue % 360) + 360) % 360) / 360;
  const tintS = Math.max(0, Math.min(1, p.tintSaturation / 100));

  for (let i = 0; i < src.length; i += 4) {
    const r = src[i] / 255;
    const g = src[i + 1] / 255;
    const b = src[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;

    let gray = min;
    if (delta > 0.0001) {
      const [h] = rgbToHsl(src[i], src[i + 1], src[i + 2]);
      const hDeg = h * 360;
      let coeff = 0.5;
      if (hDeg < 60) {
        const w = hDeg / 60;
        coeff = (p.reds * (1 - w) + p.yellows * w) / 100;
      } else if (hDeg < 120) {
        const w = (hDeg - 60) / 60;
        coeff = (p.yellows * (1 - w) + p.greens * w) / 100;
      } else if (hDeg < 180) {
        const w = (hDeg - 120) / 60;
        coeff = (p.greens * (1 - w) + p.cyans * w) / 100;
      } else if (hDeg < 240) {
        const w = (hDeg - 180) / 60;
        coeff = (p.cyans * (1 - w) + p.blues * w) / 100;
      } else if (hDeg < 300) {
        const w = (hDeg - 240) / 60;
        coeff = (p.blues * (1 - w) + p.magentas * w) / 100;
      } else {
        const w = (hDeg - 300) / 60;
        coeff = (p.magentas * (1 - w) + p.reds * w) / 100;
      }
      gray = min + delta * coeff;
    }

    const lum = Math.max(0, Math.min(1, gray));
    if (p.tintEnabled) {
      const [tr, tg, tb] = hslToRgb(tintH, tintS, lum);
      dst[i] = tr;
      dst[i + 1] = tg;
      dst[i + 2] = tb;
    } else {
      const gByte = clamp(lum * 255);
      dst[i] = gByte;
      dst[i + 1] = gByte;
      dst[i + 2] = gByte;
    }
    dst[i + 3] = src[i + 3];
  }
  return new ImageData(dst, srcImg.width, srcImg.height);
}

export function applySelectiveColor(srcImg: ImageData, p: SelectiveColorParams): ImageData {
  const src = srcImg.data;
  const dst = new Uint8ClampedArray(src.length);
  const targets = Object.keys(p.adjustments) as SelectiveColorTarget[];

  // Quick check if all adjustments are zero
  const anyActive = targets.some((t) => {
    const v = p.adjustments[t];
    return v.cyan !== 0 || v.magenta !== 0 || v.yellow !== 0 || v.black !== 0;
  });
  if (!anyActive) {
    return new ImageData(new Uint8ClampedArray(src), srcImg.width, srcImg.height);
  }

  for (let i = 0; i < src.length; i += 4) {
    const r = src[i] / 255;
    const g = src[i + 1] / 255;
    const b = src[i + 2] / 255;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const mid = r + g + b - max - min;
    const delta = max - min;

    let c = max === 0 ? 0 : 1 - r;
    let m = max === 0 ? 0 : 1 - g;
    let y = max === 0 ? 0 : 1 - b;
    let k = Math.min(c, m, y);

    const weights: Record<SelectiveColorTarget, number> = {
      reds: r === max ? max - mid : 0,
      yellows: b === min ? mid - min : 0,
      greens: g === max ? max - mid : 0,
      cyans: r === min ? mid - min : 0,
      blues: b === max ? max - mid : 0,
      magentas: g === min ? mid - min : 0,
      whites: max > 0.5 ? (min - 0.5) * 2 : 0,
      neutrals: max < 1 && min > 0 ? 1 - Math.abs(max + min - 1) - delta * 0.5 : 0,
      blacks: max < 0.5 ? (0.5 - max) * 2 : 0,
    };

    let dc = 0;
    let dm = 0;
    let dy = 0;
    let dk = 0;

    for (const t of targets) {
      const w = Math.max(0, Math.min(1, weights[t]));
      if (w <= 0.0001) continue;
      const adj = p.adjustments[t];
      if (adj.cyan === 0 && adj.magenta === 0 && adj.yellow === 0 && adj.black === 0) continue;

      if (p.method === 'relative') {
        dc += (adj.cyan / 100) * (1 - c) * w;
        dm += (adj.magenta / 100) * (1 - m) * w;
        dy += (adj.yellow / 100) * (1 - y) * w;
        dk += (adj.black / 100) * (1 - k) * w;
      } else {
        dc += (adj.cyan / 100) * w;
        dm += (adj.magenta / 100) * w;
        dy += (adj.yellow / 100) * w;
        dk += (adj.black / 100) * w;
      }
    }

    const nr = 1 - Math.max(0, Math.min(1, c + dc + dk));
    const ng = 1 - Math.max(0, Math.min(1, m + dm + dk));
    const nb = 1 - Math.max(0, Math.min(1, y + dy + dk));

    dst[i] = clamp(nr * 255);
    dst[i + 1] = clamp(ng * 255);
    dst[i + 2] = clamp(nb * 255);
    dst[i + 3] = src[i + 3];
  }

  return new ImageData(dst, srcImg.width, srcImg.height);
}
