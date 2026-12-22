export type StudioMode = 'editor' | 'passport' | 'highpass' | 'cameraraw' | 'ai' | 'upgrade';

export type ToolId =
  | 'move'
  | 'rectMarquee'
  | 'ellipseMarquee'
  | 'singleRowMarquee'
  | 'singleColMarquee'
  | 'crop'
  | 'resize'
  | 'rotate'
  | 'flipH'
  | 'flipV'
  | 'spotHealing'
  | 'healingBrush'
  | 'patch'
  | 'contentAwareMove'
  | 'redEye'
  | 'brush'
  | 'eraser'
  | 'dodge'
  | 'burn'
  | 'sponge'
  | 'colorPicker';

export type MarqueeMode = 'rectMarquee' | 'ellipseMarquee' | 'singleRowMarquee' | 'singleColMarquee';
export type MarqueeOp = 'new' | 'add' | 'subtract' | 'intersect';
export type MarqueeStyle = 'normal' | 'fixedRatio' | 'fixedSize';

export interface MarqueeSettings {
  operation: MarqueeOp;
  feather: number; // 0 to 100 px
  antiAlias: boolean;
  style: MarqueeStyle;
  width: number; // ratio W or fixed px W
  height: number; // ratio H or fixed px H
}

export const DEFAULT_MARQUEE_SETTINGS: MarqueeSettings = {
  operation: 'new',
  feather: 0,
  antiAlias: true,
  style: 'normal',
  width: 1,
  height: 1,
};

export type HealingMode = 'spotHealing' | 'healingBrush' | 'patch' | 'contentAwareMove' | 'redEye';
export type SpotHealingType = 'contentAware' | 'createTexture' | 'proximityMatch';
export type HealingBlendMode = 'normal' | 'replace' | 'darken' | 'lighten';
export type PatchToolMode = 'source' | 'destination';
export type ContentAwareMoveMode = 'move' | 'extend';

export interface HealingSettings {
  size: number; // 4 to 300
  hardness: number; // 0 to 100
  blendMode: HealingBlendMode;
  spotType: SpotHealingType;
  aligned: boolean;
  patchMode: PatchToolMode;
  moveMode: ContentAwareMoveMode;
  pupilSize: number; // 10 to 100
  darkenAmount: number; // 10 to 100
}

export const DEFAULT_HEALING_SETTINGS: HealingSettings = {
  size: 35,
  hardness: 45,
  blendMode: 'normal',
  spotType: 'contentAware',
  aligned: true,
  patchMode: 'source',
  moveMode: 'move',
  pupilSize: 50,
  darkenAmount: 50,
};

export type ToningMode = 'dodge' | 'burn' | 'sponge';
export type ToningRange = 'shadows' | 'midtones' | 'highlights';
export type SpongeMode = 'desaturate' | 'saturate';

export interface ToningSettings {
  size: number; // 4 to 300
  hardness: number; // 0 to 100
  range: ToningRange;
  exposure: number; // 1 to 100
  protectTones: boolean;
  spongeMode: SpongeMode;
  spongeFlow: number; // 1 to 100
  vibrance: boolean;
}

export const DEFAULT_TONING_SETTINGS: ToningSettings = {
  size: 50,
  hardness: 35,
  range: 'midtones',
  exposure: 40,
  protectTones: true,
  spongeMode: 'desaturate',
  spongeFlow: 50,
  vibrance: true,
};

export type ImageFormat = 'image/jpeg' | 'image/png' | 'application/pdf';

export type DimensionUnit = 'px' | 'mm' | 'cm' | 'in';

export interface GuideLine {
  id: string;
  axis: 'h' | 'v';
  position: number; // position in image pixels (can be negative or > width/height, just like Photoshop)
}

export interface ImageAdjustments {
  brightness: number; // -100 to 100
  contrast: number; // -100 to 100
  saturation: number; // -100 to 100
  hue: number; // -180 to 180
  exposure: number; // -100 to 100
  temperature: number; // -100 to 100
  sharpness: number; // 0 to 100
  blur: number; // 0 to 20
  noiseReduction: number; // 0 to 100
  grayscale: boolean;
  sepia: boolean;
  bwEnabled: boolean;
  bwThreshold: number; // 0 to 255
}

export const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  hue: 0,
  exposure: 0,
  temperature: 0,
  sharpness: 0,
  blur: 0,
  noiseReduction: 0,
  grayscale: false,
  sepia: false,
  bwEnabled: false,
  bwThreshold: 128,
};

export type ShapeKind = 'rect' | 'circle' | 'line';

export interface TextOverlay {
  id: string;
  kind: 'text';
  x: number;
  y: number;
  text: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
}

export interface ShapeOverlay {
  id: string;
  kind: 'shape';
  shape: ShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  fillColor: string;
  fillEnabled: boolean;
  strokeWidth: number;
}

export type CanvasOverlay = TextOverlay | ShapeOverlay;

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BrushSettings {
  size: number;
  hardness: number; // 0 to 100
  opacity: number; // 1 to 100
  color: string;
}

export interface TextToolSettings {
  text: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
}

export interface ShapeToolSettings {
  shape: ShapeKind;
  strokeColor: string;
  fillColor: string;
  fillEnabled: boolean;
  strokeWidth: number;
}

export interface HistorySnapshot {
  label: string;
  width: number;
  height: number;
  dpi: number;
  imageData: ImageData;
  adjustments: ImageAdjustments;
  overlays: CanvasOverlay[];
}

export interface PaperPreset {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
}

export interface PhotoPreset {
  id: string;
  name: string;
  category: 'passport' | 'nid' | 'visa' | 'custom';
  width: number;
  height: number;
  unit: DimensionUnit;
  dpi: number;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  defaultExportFormat: ImageFormat;
  defaultQuality: number; // 10 to 100
  defaultDpi: number;
  defaultPaperId: string;
  defaultPassportPresetId: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'dark',
  defaultExportFormat: 'image/jpeg',
  defaultQuality: 92,
  defaultDpi: 300,
  defaultPaperId: '4r',
  defaultPassportPresetId: 'passport-bd-40x50',
};

export interface ElectronAPI {
  isElectron: boolean;
  getPrinters: () => Promise<Array<{ name: string; displayName: string; isDefault: boolean; status: number }>>;
  printImage: (options: {
    dataUrl: string;
    printerName: string;
    copies: number;
    landscape: boolean;
    pageWidthMicrons: number;
    pageHeightMicrons: number;
    marginsMm: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  saveFileDialog: (options: {
    defaultPath: string;
    filters: Array<{ name: string; extensions: string[] }>;
    base64Data: string;
  }) => Promise<{ ok: boolean; filePath?: string; canceled?: boolean; error?: string }>;
  openFileDialog: () => Promise<{
    ok: boolean;
    filePath?: string;
    name?: string;
    mimeType?: string;
    base64Data?: string;
    canceled?: boolean;
    error?: string;
  }>;
  getAppVersion: () => Promise<string>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
