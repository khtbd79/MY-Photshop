import type { ToolId } from '../types';

export interface ToolMeta {
  id: ToolId;
  label: string;
  shortcut?: string;
  actionType: 'mode' | 'instant' | 'modal' | 'studio';
  description: string;
}

export const MARQUEE_TOOLS: ToolMeta[] = [
  { id: 'rectMarquee', label: 'Rectangular Marquee Tool', shortcut: 'M', actionType: 'mode', description: 'Drag to create a rectangular selection' },
  { id: 'ellipseMarquee', label: 'Elliptical Marquee Tool', shortcut: 'M', actionType: 'mode', description: 'Drag to create an elliptical selection' },
  { id: 'singleRowMarquee', label: 'Single Row Marquee Tool', actionType: 'mode', description: 'Click to select a 1-pixel horizontal row' },
  { id: 'singleColMarquee', label: 'Single Column Marquee Tool', actionType: 'mode', description: 'Click to select a 1-pixel vertical column' },
];

export const HEALING_TOOLS: ToolMeta[] = [
  { id: 'spotHealing', label: 'Spot Healing Brush Tool', shortcut: 'J', actionType: 'mode', description: 'Automatically remove blemishes, dust, and unwanted spots' },
  { id: 'healingBrush', label: 'Healing Brush Tool', shortcut: 'J', actionType: 'mode', description: 'Alt+Click to sample texture and blend seamlessly' },
  { id: 'patch', label: 'Patch Tool', shortcut: 'J', actionType: 'mode', description: 'Select an area and drag it onto a clean region to patch' },
  { id: 'contentAwareMove', label: 'Content-Aware Move Tool', shortcut: 'J', actionType: 'mode', description: 'Select an object and drag to move while healing the original spot' },
  { id: 'redEye', label: 'Red Eye Tool', shortcut: 'J', actionType: 'mode', description: 'Click or drag over a red eye to restore natural dark pupil' },
];

export const TONING_TOOLS: ToolMeta[] = [
  { id: 'dodge', label: 'Dodge Tool', shortcut: 'O', actionType: 'mode', description: 'Lighten areas in shadows, midtones, or highlights' },
  { id: 'burn', label: 'Burn Tool', shortcut: 'O', actionType: 'mode', description: 'Darken areas in shadows, midtones, or highlights' },
  { id: 'sponge', label: 'Sponge Tool', shortcut: 'O', actionType: 'mode', description: 'Saturate or desaturate image colors' },
];

export const LEFT_TOOLS: ToolMeta[] = [
  { id: 'move', label: 'Move', shortcut: 'V', actionType: 'mode', description: 'Pan canvas or drag overlays' },
  { id: 'rectMarquee', label: 'Marquee', shortcut: 'M', actionType: 'mode', description: 'Rectangular, Elliptical, Single Row & Column selection' },
  { id: 'crop', label: 'Crop', shortcut: 'C', actionType: 'mode', description: 'Drag handles to crop image area' },
  { id: 'resize', label: 'Resize', actionType: 'modal', description: 'Change pixel or print dimensions and DPI' },
  { id: 'rotate', label: 'Rotate', shortcut: 'R', actionType: 'instant', description: 'Rotate 90° clockwise' },
  { id: 'flipH', label: 'Flip H', actionType: 'instant', description: 'Flip image horizontally' },
  { id: 'flipV', label: 'Flip V', actionType: 'instant', description: 'Flip image vertically' },
  { id: 'spotHealing', label: 'Heal', shortcut: 'J', actionType: 'mode', description: 'Spot Healing, Healing Brush, Patch, Move & Red Eye tools' },
  { id: 'brush', label: 'Brush', shortcut: 'B', actionType: 'mode', description: 'Paint freehand strokes on the image' },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', actionType: 'mode', description: 'Erase pixels to transparent alpha' },
  { id: 'burn', label: 'Burn', shortcut: 'O', actionType: 'mode', description: 'Dodge, Burn, and Sponge toning tools' },
  { id: 'colorPicker', label: 'Picker', shortcut: 'I', actionType: 'mode', description: 'Sample pixel color from the image' },
];

export const ALL_TOOL_LABELS: Record<ToolId, string> = {
  move: 'Move',
  rectMarquee: 'Rectangular Marquee',
  ellipseMarquee: 'Elliptical Marquee',
  singleRowMarquee: 'Single Row Marquee',
  singleColMarquee: 'Single Column Marquee',
  crop: 'Crop',
  resize: 'Resize',
  rotate: 'Rotate',
  flipH: 'Flip H',
  flipV: 'Flip V',
  spotHealing: 'Spot Healing Brush',
  healingBrush: 'Healing Brush',
  patch: 'Patch Tool',
  contentAwareMove: 'Content-Aware Move',
  redEye: 'Red Eye Tool',
  brush: 'Brush',
  eraser: 'Eraser',
  dodge: 'Dodge Tool',
  burn: 'Burn Tool',
  sponge: 'Sponge Tool',
  colorPicker: 'Picker',
};

export const SYSTEM_FONTS: string[] = [
  'Source Sans 3',
  'Segoe UI',
  'Arial',
  'Calibri',
  'Georgia',
  'Times New Roman',
  'Verdana',
  'Trebuchet MS',
  'Tahoma',
  'Impact',
  'Consolas',
];
