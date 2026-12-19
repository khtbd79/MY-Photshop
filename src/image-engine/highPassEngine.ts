import { applyGaussianBlurFilter, applyHighPassFilter } from './proFilters';

export type HighPassPreset = 'smooth' | 'sharpen';

export type HighPassBlendMode =
  | 'vividLight'
  | 'linearLight'
  | 'overlay'
  | 'softLight'
  | 'hardLight';

export interface HighPassParams {
  preset: HighPassPreset;
  invert: boolean;
  blendMode: HighPassBlendMode;
  gaussianRadius: number; // 0 to 20 px
  highPassRadius: number; // 0.5 to 40 px
  opacity: number;        // 0 to 100 %
}

export const SMOOTH_PRESET_PARAMS: HighPassParams = {
  preset: 'smooth',
  invert: true,
  blendMode: 'vividLight',
  gaussianRadius: 3.5,
  highPassRadius: 16,
  opacity: 75,
};

export const SHARPEN_PRESET_PARAMS: HighPassParams = {
  preset: 'sharpen',
  invert: false,
  blendMode: 'overlay',
  gaussianRadius: 0,
  highPassRadius: 2.5,
  opacity: 85,
};

export const BLEND_MODE_OPTIONS: Array<{ id: HighPassBlendMode; label: string }> = [
  { id: 'vividLight', label: 'Vivid Light' },
  { id: 'linearLight', label: 'Linear Light' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'softLight', label: 'Soft Light' },
  { id: 'hardLight', label: 'Hard Light' },
];

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function blendChannel(base: number, top: number, mode: HighPassBlendMode): number {
  switch (mode) {
    case 'vividLight': {
      if (top <= 128) {
        const d = 2 * top;
        if (d <= 0) return 0;
        const v = 255 - ((255 - base) * 255) / d;
        return v < 0 ? 0 : v > 255 ? 255 : v;
      }
      const d = 2 * (255 - top);
      if (d <= 0) return 255;
      const v = (base * 255) / d;
      return v < 0 ? 0 : v > 255 ? 255 : v;
    }
    case 'linearLight': {
      const v = base + 2 * top - 255;
      return v < 0 ? 0 : v > 255 ? 255 : v;
    }
    case 'overlay': {
      const a = base / 255;
      const b = top / 255;
      return (a < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b)) * 255;
    }
    case 'softLight': {
      const a = base / 255;
      const b = top / 255;
      const v =
        b < 0.5
          ? a - (1 - 2 * b) * a * (1 - a)
          : a + (2 * b - 1) * ((a <= 0.25 ? ((16 * a - 12) * a + 4) * a : Math.sqrt(a)) - a);
      return v * 255;
    }
    case 'hardLight': {
      const a = base / 255;
      const b = top / 255;
      return (b < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b)) * 255;
    }
  }
}

function invertImageDataLocal(source: ImageData): ImageData {
  const { width, height, data } = source;
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = 255 - data[i];
    out[i + 1] = 255 - data[i + 1];
    out[i + 2] = 255 - data[i + 2];
    out[i + 3] = data[i + 3];
  }
  return new ImageData(out, width, height);
}

/**
 * Generates the processed High Pass layer itself (the gray mid-tone layer
 * seen in Photoshop after Ctrl+J → optional Ctrl+I → Gaussian Blur → High Pass).
 */
export function buildHighPassLayer(
  source: ImageData,
  params: HighPassParams,
  scale = 1
): ImageData {
  const gR = Math.max(0, params.gaussianRadius * scale);
  const hR = Math.max(0.4, params.highPassRadius * scale);

  if (params.invert) {
    // Classic Photoshop Inverted High Pass skin smoothing:
    // Duplicate → Invert (Ctrl+I) → High Pass (r_h) → Gaussian Blur (r_g)
    const inv = invertImageDataLocal(source);
    const hp = applyHighPassFilter(inv, hR);
    return gR >= 0.35 ? applyGaussianBlurFilter(hp, gR) : hp;
  }

  // Classic Photoshop Direct High Pass sharpening:
  // Duplicate → optional gentle Gaussian Blur (denoise) → High Pass (r_h)
  const base = gR >= 0.35 ? applyGaussianBlurFilter(source, gR) : source;
  return applyHighPassFilter(base, hR);
}

/**
 * Builds the final blended High Pass image (source blended with the High Pass
 * layer using the selected Photoshop blend mode and opacity).
 * Returns both the blended image and the raw gray High Pass layer if needed.
 */
export function applyHighPassWorkflow(
  source: ImageData,
  params: HighPassParams,
  scale = 1,
  returnGrayLayer = false
): ImageData {
  const hpLayer = buildHighPassLayer(source, params, scale);
  if (returnGrayLayer) {
    return hpLayer;
  }

  const { width, height, data: src } = source;
  const top = hpLayer.data;
  const out = new Uint8ClampedArray(src.length);
  const alpha = Math.max(0, Math.min(1, params.opacity / 100));
  const invAlpha = 1 - alpha;

  for (let i = 0; i < src.length; i += 4) {
    const br = blendChannel(src[i], top[i], params.blendMode);
    const bg = blendChannel(src[i + 1], top[i + 1], params.blendMode);
    const bb = blendChannel(src[i + 2], top[i + 2], params.blendMode);
    out[i] = clampByte(src[i] * invAlpha + br * alpha);
    out[i + 1] = clampByte(src[i + 1] * invAlpha + bg * alpha);
    out[i + 2] = clampByte(src[i + 2] * invAlpha + bb * alpha);
    out[i + 3] = src[i + 3];
  }

  return new ImageData(out, width, height);
}
