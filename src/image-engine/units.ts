import type { DimensionUnit, PaperPreset, PhotoPreset } from '../types';

export const PAPER_PRESETS: PaperPreset[] = [
  { id: '4r', name: '4×6 in / 4R (102 × 152 mm)', widthMm: 101.6, heightMm: 152.4 },
  { id: 'a4', name: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  { id: '5r', name: '5R (127 × 178 mm / 5×7 in)', widthMm: 127, heightMm: 177.8 },
  { id: 'letter', name: 'Letter (216 × 279 mm)', widthMm: 215.9, heightMm: 279.4 },
  { id: '6r', name: '6R (152 × 203 mm / 6×8 in)', widthMm: 152.4, heightMm: 203.2 },
  { id: 'custom', name: 'Custom Paper', widthMm: 210, heightMm: 297 },
];

export const PHOTO_PRESETS: PhotoPreset[] = [
  { id: 'passport-bd-40x50', name: 'Passport (40 × 50 mm)', category: 'passport', width: 40, height: 50, unit: 'mm', dpi: 300 },
  { id: 'passport-bd-45x55', name: 'Passport (45 × 55 mm)', category: 'passport', width: 45, height: 55, unit: 'mm', dpi: 300 },
  { id: 'passport-intl-35x45', name: 'International / UK / EU (35 × 45 mm)', category: 'passport', width: 35, height: 45, unit: 'mm', dpi: 300 },
  { id: 'passport-us-2x2', name: 'US Passport / Visa (2 × 2 in)', category: 'passport', width: 50.8, height: 50.8, unit: 'mm', dpi: 300 },
  { id: 'passport-stamp-20x25', name: 'Stamp Size (20 × 25 mm)', category: 'passport', width: 20, height: 25, unit: 'mm', dpi: 300 },
  { id: 'passport-online-300', name: 'Online Form Square (300 × 300 px)', category: 'passport', width: 300, height: 300, unit: 'px', dpi: 300 },
  { id: 'nid-35x45', name: 'NID Standard Photo (35 × 45 mm)', category: 'nid', width: 35, height: 45, unit: 'mm', dpi: 300 },
  { id: 'nid-300x300', name: 'NID Digital Photo (300 × 300 px)', category: 'nid', width: 300, height: 300, unit: 'px', dpi: 300 },
  { id: 'nid-card', name: 'NID Card Size (85.6 × 54 mm)', category: 'nid', width: 85.6, height: 54, unit: 'mm', dpi: 300 },
  { id: 'visa-india-51x51', name: 'India Visa (51 × 51 mm)', category: 'visa', width: 51, height: 51, unit: 'mm', dpi: 300 },
  { id: 'visa-schengen-35x45', name: 'Schengen Visa (35 × 45 mm)', category: 'visa', width: 35, height: 45, unit: 'mm', dpi: 300 },
  { id: 'sig-300x80', name: 'Online Signature (300 × 80 px)', category: 'signature', width: 300, height: 80, unit: 'px', dpi: 300 },
  { id: 'sig-40x15', name: 'Print Signature (40 × 15 mm)', category: 'signature', width: 40, height: 15, unit: 'mm', dpi: 300 },
  { id: 'sig-300x100', name: 'Bank / Form Signature (300 × 100 px)', category: 'signature', width: 300, height: 100, unit: 'px', dpi: 300 },
];

export const BG_SWATCH_PRESETS = [
  { id: 'white', label: 'White', hex: '#FFFFFF' },
  { id: 'passport-blue', label: 'Passport Blue', hex: '#1D6FB8' },
  { id: 'sky-blue', label: 'Sky Blue', hex: '#5AA9E6' },
  { id: 'studio-red', label: 'Studio Red', hex: '#C92A2A' },
  { id: 'light-gray', label: 'Light Gray', hex: '#E5E7EB' },
  { id: 'transparent', label: 'Transparent', hex: 'transparent' },
];

export function toPixels(value: number, unit: DimensionUnit, dpi: number): number {
  const safeDpi = Math.max(1, dpi || 300);
  switch (unit) {
    case 'px':
      return Math.max(1, Math.round(value));
    case 'in':
      return Math.max(1, Math.round(value * safeDpi));
    case 'mm':
      return Math.max(1, Math.round((value / 25.4) * safeDpi));
    case 'cm':
      return Math.max(1, Math.round((value / 2.54) * safeDpi));
  }
}

export function fromPixels(px: number, unit: DimensionUnit, dpi: number): number {
  const safeDpi = Math.max(1, dpi || 300);
  switch (unit) {
    case 'px':
      return Math.round(px);
    case 'in':
      return Number((px / safeDpi).toFixed(2));
    case 'mm':
      return Number(((px / safeDpi) * 25.4).toFixed(1));
    case 'cm':
      return Number(((px / safeDpi) * 2.54).toFixed(2));
  }
}

export function toMm(value: number, unit: DimensionUnit, dpi: number): number {
  const safeDpi = Math.max(1, dpi || 300);
  switch (unit) {
    case 'mm':
      return value;
    case 'cm':
      return value * 10;
    case 'in':
      return value * 25.4;
    case 'px':
      return (value / safeDpi) * 25.4;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getExtensionForMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'application/pdf':
      return 'pdf';
    default:
      return 'jpg';
  }
}

export function getShortFormatLabel(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return 'JPEG';
    case 'image/png':
      return 'PNG';
    case 'application/pdf':
      return 'PDF';
    default:
      return 'JPEG';
  }
}
