import type { ToolId } from '../types';

export interface ToolMeta {
  id: ToolId;
  label: string;
  shortcut?: string;
  actionType: 'mode' | 'instant' | 'modal' | 'studio';
  description: string;
}

export const LEFT_TOOLS: ToolMeta[] = [
  { id: 'move', label: 'Move', shortcut: 'V', actionType: 'mode', description: 'Pan canvas or drag text and shape overlays' },
  { id: 'crop', label: 'Crop', shortcut: 'C', actionType: 'mode', description: 'Drag handles to crop image area' },
  { id: 'resize', label: 'Resize', actionType: 'modal', description: 'Change pixel or print dimensions and DPI' },
  { id: 'rotate', label: 'Rotate', shortcut: 'R', actionType: 'instant', description: 'Rotate 90° clockwise' },
  { id: 'flipH', label: 'Flip H', actionType: 'instant', description: 'Flip image horizontally' },
  { id: 'flipV', label: 'Flip V', actionType: 'instant', description: 'Flip image vertically' },
  { id: 'brush', label: 'Brush', shortcut: 'B', actionType: 'mode', description: 'Paint freehand strokes on the image' },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', actionType: 'mode', description: 'Erase pixels to transparent alpha' },
  { id: 'text', label: 'Text', shortcut: 'T', actionType: 'mode', description: 'Click canvas to place editable text' },
  { id: 'shape', label: 'Shape', shortcut: 'U', actionType: 'mode', description: 'Drag to draw rectangle, circle, or line' },
  { id: 'colorPicker', label: 'Picker', shortcut: 'I', actionType: 'mode', description: 'Sample pixel color from the image' },
  { id: 'highpass', label: 'High Pass', actionType: 'studio', description: 'Open High Pass Photo retouch & sharpen studio' },
];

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
