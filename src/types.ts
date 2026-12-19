export type StudioMode = 'editor' | 'passport' | 'background' | 'signature';

export type ToolId =
  | 'move'
  | 'crop'
  | 'resize'
  | 'rotate'
  | 'flipH'
  | 'flipV'
  | 'brush'
  | 'eraser'
  | 'text'
  | 'shape'
  | 'colorPicker'
  | 'background';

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
  category: 'passport' | 'nid' | 'visa' | 'signature' | 'custom';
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
