import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, Printer, Download, Wand2, Scissors, Plus, Trash2, RotateCcw, Check, X } from 'lucide-react';
import type { DimensionUnit } from '../types';
import {
  BG_SWATCH_PRESETS,
  PAPER_PRESETS,
  toMm,
  toPixels,
} from '../image-engine/units';
import { cloneImageData, imageDataToCanvas, loadFileToImageData } from '../image-engine/canvasRenderer';
import { compositeOverColor, getBorderSeeds, removeBackgroundFloodFill } from '../image-engine/background';

const CUSTOM_PRESETS_KEY = 'my-photoshop-passport-presets-v1';

interface LayoutPreset {
  id: string;
  name: string;
  width: number;
  height: number;
  unit: DimensionUnit;
  dpi: number;
  copies: number;
  paperId: '4r' | 'a4' | 'custom';
  landscape: boolean;
  gapMm: number;
  builtIn?: boolean;
}

const DEFAULT_LAYOUT_PRESETS: LayoutPreset[] = [
  {
    id: 'layout-2-passport',
    name: '2 Photos — Passport (40 × 50 mm)',
    width: 40,
    height: 50,
    unit: 'mm',
    dpi: 300,
    copies: 2,
    paperId: '4r',
    landscape: false,
    gapMm: 8,
    builtIn: true,
  },
  {
    id: 'layout-4-passport',
    name: '4 Photos — Passport (40 × 50 mm)',
    width: 40,
    height: 50,
    unit: 'mm',
    dpi: 300,
    copies: 4,
    paperId: '4r',
    landscape: false,
    gapMm: 8,
    builtIn: true,
  },
  {
    id: 'layout-nid',
    name: 'NID Card (85.6 × 54 mm)',
    width: 85.6,
    height: 54,
    unit: 'mm',
    dpi: 300,
    copies: 2,
    paperId: '4r',
    landscape: false,
    gapMm: 8,
    builtIn: true,
  },
];

const SHEET_OPTIONS = PAPER_PRESETS.filter((p) => p.id === '4r' || p.id === 'a4' || p.id === 'custom');

interface SheetBox {
  id: string;
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
}

type BoxHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

function buildGridBoxes(
  sheetMmW: number,
  sheetMmH: number,
  photoMmW: number,
  photoMmH: number,
  copies: number,
  gapMm: number,
  marginMm: number
): SheetBox[] {
  const cols = Math.max(1, Math.floor((sheetMmW - marginMm * 2 + gapMm) / (photoMmW + gapMm)));
  const maxRows = Math.max(1, Math.floor((sheetMmH - marginMm * 2 + gapMm) / (photoMmH + gapMm)));
  const placeCount = Math.max(1, Math.min(copies, cols * maxRows));
  const rowsUsed = Math.max(1, Math.ceil(placeCount / cols));
  const colsUsed = Math.min(cols, placeCount);
  const totalGridW = colsUsed * photoMmW + (colsUsed - 1) * gapMm;
  const totalGridH = rowsUsed * photoMmH + (rowsUsed - 1) * gapMm;
  const startY = Math.max(0, (sheetMmH - totalGridH) / 2);

  const boxes: SheetBox[] = [];
  let placed = 0;
  for (let row = 0; row < rowsUsed && placed < placeCount; row++) {
    const itemsInRow = Math.min(cols, placeCount - placed);
    const rowWidth = itemsInRow * photoMmW + (itemsInRow - 1) * gapMm;
    const blockBaseX = Math.max(0, (sheetMmW - totalGridW) / 2);
    const startX = blockBaseX + (totalGridW - rowWidth) / 2;
    const yMm = startY + row * (photoMmH + gapMm);
    for (let col = 0; col < itemsInRow; col++) {
      boxes.push({
        id: `box-${placed + 1}`,
        xMm: Number((startX + col * (photoMmW + gapMm)).toFixed(2)),
        yMm: Number(yMm.toFixed(2)),
        wMm: Number(photoMmW.toFixed(2)),
        hMm: Number(photoMmH.toFixed(2)),
      });
      placed++;
    }
  }
  return boxes;
}

function loadLayoutPresets(): LayoutPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return DEFAULT_LAYOUT_PRESETS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_LAYOUT_PRESETS;
    const valid = parsed.filter(
      (p): p is LayoutPreset =>
        p &&
        typeof p.id === 'string' &&
        typeof p.name === 'string' &&
        typeof p.width === 'number' &&
        typeof p.height === 'number' &&
        ['mm', 'cm', 'px', 'in'].includes(p.unit)
    );
    if (valid.length === 0) return DEFAULT_LAYOUT_PRESETS;
    return valid.map((p) => {
      if (p.id === 'layout-2-passport' || p.id === 'layout-4-passport') {
        const updated = DEFAULT_LAYOUT_PRESETS.find((def) => def.id === p.id);
        return updated ? { ...updated } : p;
      }
      return p;
    });
  } catch {
    return DEFAULT_LAYOUT_PRESETS;
  }
}

interface PassportMakerProps {
  sourceImage: ImageData | null;
  defaultDpi: number;
  defaultPaperId: string;
  defaultPresetId: string;
  onExportCanvas: (canvas: HTMLCanvasElement, defaultName: string) => void;
  onPrintSheet: (canvas: HTMLCanvasElement, paperWidthMm: number, paperHeightMm: number, landscape: boolean) => void;
  onNotify: (msg: string) => void;
}

export const PassportMaker: React.FC<PassportMakerProps> = ({
  sourceImage,
  defaultDpi,
  defaultPaperId: _defaultPaperId,
  defaultPresetId: _defaultPresetId,
  onExportCanvas,
  onPrintSheet,
  onNotify,
}) => {
  void _defaultPaperId;
  void _defaultPresetId;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement>(null);
  const sheetCanvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origOx: number; origOy: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origOx: 0,
    origOy: 0,
  });

  const [presets, setPresets] = useState<LayoutPreset[]>(loadLayoutPresets);
  const initialPreset = presets[0] || DEFAULT_LAYOUT_PRESETS[0];

  const [portrait, setPortrait] = useState<ImageData | null>(() => (sourceImage ? cloneImageData(sourceImage) : null));
  const [presetId, setPresetId] = useState(initialPreset.id);
  const [photoW, setPhotoW] = useState(initialPreset.width);
  const [photoH, setPhotoH] = useState(initialPreset.height);
  const [unit, setUnit] = useState<DimensionUnit>(initialPreset.unit);
  const [dpi, setDpi] = useState(defaultDpi || initialPreset.dpi);

  // Add custom preset inline form state
  const [showAddPreset, setShowAddPreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');

  // Positioning inside single passport frame
  const [scale, setScale] = useState(1.0);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [showGuide, setShowGuide] = useState(true);

  // Background color
  const [bgHex, setBgHex] = useState('#FFFFFF');
  const [removeTol, setRemoveTol] = useState(28);

  // Sheet layout (defaults to 2 copies on 4×6 in / 4R Portrait with 8 mm cutting gap)
  const [paperId, setPaperId] = useState<string>(initialPreset.paperId || '4r');
  const [customPaperW, setCustomPaperW] = useState(210);
  const [customPaperH, setCustomPaperH] = useState(297);
  const [landscape, setLandscape] = useState(initialPreset.landscape || false);
  const [copies, setCopies] = useState(initialPreset.copies || 2);
  const [gapMm, setGapMm] = useState(initialPreset.gapMm || 8);
  const [marginMm, setMarginMm] = useState(5);
  const [drawCutLines, setDrawCutLines] = useState(true);
  const [drawBorder, setDrawBorder] = useState(true);

  // Individual draggable & resizable boxes on the print sheet
  const sheetFrameRef = useRef<HTMLDivElement>(null);
  const [sheetBoxes, setSheetBoxes] = useState<SheetBox[]>(() => {
    const p = SHEET_OPTIONS.find((s) => s.id === (initialPreset.paperId || '4r')) || SHEET_OPTIONS[0];
    const sw = initialPreset.landscape ? p.heightMm : p.widthMm;
    const sh = initialPreset.landscape ? p.widthMm : p.heightMm;
    return buildGridBoxes(
      sw,
      sh,
      toMm(initialPreset.width, initialPreset.unit, defaultDpi || initialPreset.dpi),
      toMm(initialPreset.height, initialPreset.unit, defaultDpi || initialPreset.dpi),
      initialPreset.copies || 2,
      initialPreset.gapMm || 8,
      5
    );
  });
  const [selectedBoxIds, setSelectedBoxIds] = useState<string[]>([]);
  const [hasCustomLayout, setHasCustomLayout] = useState(false);
  const [activeBoxDrag, setActiveBoxDrag] = useState<{
    ids: string[];
    handle: BoxHandle;
    snapX: number | null;
    snapY: number | null;
  } | null>(null);
  const boxDragRef = useRef<{
    anchorId: string;
    ids: string[];
    handle: BoxHandle;
    startClientX: number;
    startClientY: number;
    origBoxes: SheetBox[];
    groupBounds: { minX: number; minY: number; maxX: number; maxY: number };
    rectW: number;
    rectH: number;
    moved: boolean;
    toggleDeselectId: string | null;
    collapseToId: string | null;
  } | null>(null);
  const lastGridSigRef = useRef<string>('');

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets));
    } catch {
      // Ignore storage quota errors
    }
  }, [presets]);

  useEffect(() => {
    if (sourceImage && !portrait) {
      setPortrait(cloneImageData(sourceImage));
    }
  }, [sourceImage, portrait]);

  const photoPxW = toPixels(photoW, unit, dpi);
  const photoPxH = toPixels(photoH, unit, dpi);
  const photoMmW = toMm(photoW, unit, dpi);
  const photoMmH = toMm(photoH, unit, dpi);

  const selectedPaper = SHEET_OPTIONS.find((p) => p.id === paperId) || SHEET_OPTIONS[0];
  const basePaperW = paperId === 'custom' ? customPaperW : selectedPaper.widthMm;
  const basePaperH = paperId === 'custom' ? customPaperH : selectedPaper.heightMm;
  const sheetMmW = landscape ? basePaperH : basePaperW;
  const sheetMmH = landscape ? basePaperW : basePaperH;

  const gridSignature = `${sheetMmW}|${sheetMmH}|${photoMmW.toFixed(2)}|${photoMmH.toFixed(2)}|${copies}|${gapMm}|${marginMm}`;
  useEffect(() => {
    if (lastGridSigRef.current === '') {
      lastGridSigRef.current = gridSignature;
      return;
    }
    if (lastGridSigRef.current !== gridSignature) {
      lastGridSigRef.current = gridSignature;
      setSheetBoxes(buildGridBoxes(sheetMmW, sheetMmH, photoMmW, photoMmH, copies, gapMm, marginMm));
      setHasCustomLayout(false);
      setSelectedBoxIds([]);
    }
  }, [gridSignature, sheetMmW, sheetMmH, photoMmW, photoMmH, copies, gapMm, marginMm]);

  const handleResetLayout = () => {
    setSheetBoxes(buildGridBoxes(sheetMmW, sheetMmH, photoMmW, photoMmH, copies, gapMm, marginMm));
    setHasCustomLayout(false);
    setSelectedBoxIds([]);
  };

  const applyPreset = (p: LayoutPreset) => {
    setPresetId(p.id);
    setPhotoW(p.width);
    setPhotoH(p.height);
    setUnit(p.unit);
    setDpi(p.dpi);
    setCopies(p.copies);
    setPaperId(p.paperId === 'a4' || p.paperId === 'custom' ? p.paperId : '4r');
    setLandscape(Boolean(p.landscape));
    setGapMm(p.gapMm ?? 8);
    setHasCustomLayout(false);
    setSelectedBoxIds([]);
  };

  const handleSelectPreset = (id: string) => {
    const p = presets.find((item) => item.id === id);
    if (p) applyPreset(p);
  };

  const handleAddPreset = () => {
    const trimmed = newPresetName.trim() || `${photoW} × ${photoH} ${unit} (${copies})`;
    const created: LayoutPreset = {
      id: `custom-${Date.now()}`,
      name: trimmed,
      width: Math.max(1, Number(photoW) || 40),
      height: Math.max(1, Number(photoH) || 50),
      unit,
      dpi: Math.max(72, Math.min(600, Number(dpi) || 300)),
      copies: Math.max(1, Math.min(64, Number(copies) || 2)),
      paperId: paperId === 'a4' || paperId === 'custom' ? paperId : '4r',
      landscape,
      gapMm: Math.max(0, Number(gapMm) || 8),
      builtIn: false,
    };
    setPresets((prev) => [...prev, created]);
    setPresetId(created.id);
    setNewPresetName('');
    setShowAddPreset(false);
    onNotify(`Added layout "${trimmed}"`);
  };

  const handleRemoveSelectedPreset = () => {
    if (presets.length <= 1) return;
    const target = presets.find((p) => p.id === presetId);
    if (!target) return;
    const next = presets.filter((p) => p.id !== presetId);
    setPresets(next);
    applyPreset(next[0]);
    onNotify(`Removed layout "${target.name}"`);
  };

  const handleRestoreDefaultPresets = () => {
    setPresets((prev) => {
      const customOnly = prev.filter((p) => !p.builtIn);
      const merged = [...DEFAULT_LAYOUT_PRESETS, ...customOnly];
      return merged;
    });
    applyPreset(DEFAULT_LAYOUT_PRESETS[0]);
    onNotify('Restored default passport layouts');
  };

  const hasMissingBuiltIns = DEFAULT_LAYOUT_PRESETS.some((def) => !presets.some((p) => p.id === def.id));

  const handleCopiesChange = (value: number) => {
    const next = Math.max(1, Math.min(64, Number.isFinite(value) ? Math.round(value) : 1));
    setCopies(next);
    if (next === 2) {
      setPaperId('4r');
      setLandscape(false);
    }
    setHasCustomLayout(false);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const loaded = await loadFileToImageData(file);
      setPortrait(loaded.imageData);
      setScale(1);
      setOffsetX(0);
      setOffsetY(0);
      onNotify(`Imported ${loaded.name}`);
    } catch {
      onNotify('Failed to load portrait image.');
    }
    e.target.value = '';
  };

  const handleQuickBgRemove = () => {
    if (!portrait) return;
    const seeds = getBorderSeeds(portrait.width, portrait.height);
    const cleaned = removeBackgroundFloodFill(portrait, seeds, removeTol, 20, 1);
    setPortrait(cleaned);
    onNotify('Edge background cleared for passport replacement.');
  };

  const renderSinglePassportCanvas = (includeGuide = false): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = Math.max(20, Math.min(2400, photoPxW));
    c.height = Math.max(20, Math.min(2400, photoPxH));
    const ctx = c.getContext('2d')!;

    // Fill background
    ctx.fillStyle = bgHex === 'transparent' ? '#FFFFFF' : bgHex;
    ctx.fillRect(0, 0, c.width, c.height);

    if (portrait) {
      const composited = compositeOverColor(portrait, bgHex === 'transparent' ? '#FFFFFF' : bgHex);
      const srcCanvas = imageDataToCanvas(composited);
      const coverScale = Math.max(c.width / srcCanvas.width, c.height / srcCanvas.height) * scale;
      const dw = srcCanvas.width * coverScale;
      const dh = srcCanvas.height * coverScale;
      const dx = (c.width - dw) / 2 + offsetX * (c.width / 220);
      const dy = (c.height - dh) / 2 + offsetY * (c.height / 260);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(srcCanvas, dx, dy, dw, dh);
    }

    if (includeGuide) {
      ctx.save();
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.72)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = Math.max(1.5, c.width / 180);
      ctx.beginPath();
      ctx.ellipse(c.width / 2, c.height * 0.42, c.width * 0.28, c.height * 0.30, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c.width / 2, 0);
      ctx.lineTo(c.width / 2, c.height);
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.32)';
      ctx.stroke();
      ctx.restore();
    }

    return c;
  };

  const renderSheetCanvas = (targetDpi = dpi): HTMLCanvasElement => {
    const sheetPxW = Math.max(200, Math.round((sheetMmW / 25.4) * targetDpi));
    const sheetPxH = Math.max(200, Math.round((sheetMmH / 25.4) * targetDpi));
    const gapPx = Math.round((gapMm / 25.4) * targetDpi);

    const canvas = document.createElement('canvas');
    canvas.width = sheetPxW;
    canvas.height = sheetPxH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, sheetPxW, sheetPxH);

    const single = renderSinglePassportCanvas(false);
    // Keep crop marks cleanly inside half the gap so adjacent boxes stay crisp for scissors
    const tick = Math.max(4, Math.min(Math.round(targetDpi / 28), gapPx > 0 ? Math.floor(gapPx * 0.4) : Math.round(targetDpi / 35)));

    for (const box of sheetBoxes) {
      const x = Math.round((box.xMm / 25.4) * targetDpi);
      const y = Math.round((box.yMm / 25.4) * targetDpi);
      const bw = Math.max(10, Math.round((box.wMm / 25.4) * targetDpi));
      const bh = Math.max(10, Math.round((box.hMm / 25.4) * targetDpi));

      // Draw photo using proportional cover-crop inside each resized box
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, bw, bh);
      ctx.clip();
      const s = Math.max(bw / single.width, bh / single.height);
      const dw = single.width * s;
      const dh = single.height * s;
      ctx.drawImage(single, x + (bw - dw) / 2, y + (bh - dh) / 2, dw, dh);
      ctx.restore();

      if (drawBorder) {
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = Math.max(1, targetDpi / 220);
        ctx.strokeRect(x, y, bw, bh);
      }

      if (drawCutLines) {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = Math.max(1, targetDpi / 300);
        ctx.beginPath();
        ctx.moveTo(x - tick, y);
        ctx.lineTo(x - 2, y);
        ctx.moveTo(x, y - tick);
        ctx.lineTo(x, y - 2);
        ctx.moveTo(x + bw + 2, y);
        ctx.lineTo(x + bw + tick, y);
        ctx.moveTo(x + bw, y - tick);
        ctx.lineTo(x + bw, y - 2);
        ctx.moveTo(x - tick, y + bh);
        ctx.lineTo(x - 2, y + bh);
        ctx.moveTo(x, y + bh + 2);
        ctx.lineTo(x, y + bh + tick);
        ctx.moveTo(x + bw + 2, y + bh);
        ctx.lineTo(x + bw + tick, y + bh);
        ctx.moveTo(x + bw, y + bh + 2);
        ctx.lineTo(x + bw, y + bh + tick);
        ctx.stroke();
      }
    }

    return canvas;
  };

  // Update live preview canvases
  useEffect(() => {
    const c = cropCanvasRef.current;
    if (c) {
      const rendered = renderSinglePassportCanvas(showGuide && Boolean(portrait));
      c.width = rendered.width;
      c.height = rendered.height;
      c.getContext('2d')!.drawImage(rendered, 0, 0);
    }

    const s = sheetCanvasRef.current;
    if (s) {
      const previewDpi = Math.min(dpi, 120);
      const sheet = renderSheetCanvas(previewDpi);
      s.width = sheet.width;
      s.height = sheet.height;
      s.getContext('2d')!.drawImage(sheet, 0, 0);
    }
  });

  const handleCropPointerDown = (e: React.PointerEvent) => {
    if (!portrait) return;
    dragRef.current = { active: true, startX: e.clientX, startY: e.clientY, origOx: offsetX, origOy: offsetY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleCropPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    setOffsetX(Math.round(dragRef.current.origOx + (e.clientX - dragRef.current.startX)));
    setOffsetY(Math.round(dragRef.current.origOy + (e.clientY - dragRef.current.startY)));
  };

  const handleCropPointerUp = () => {
    dragRef.current.active = false;
  };

  const maxPerRow = Math.max(1, Math.floor((sheetMmW - marginMm * 2 + gapMm) / (photoMmW + gapMm)));
  const maxRows = Math.max(1, Math.floor((sheetMmH - marginMm * 2 + gapMm) / (photoMmH + gapMm)));
  const maxFit = maxPerRow * maxRows;

  // Keep refs in sync for smooth window pointer dragging & keyboard shortcuts
  const sheetBoxesRef = useRef<SheetBox[]>(sheetBoxes);
  sheetBoxesRef.current = sheetBoxes;
  const selectedIdsRef = useRef<string[]>(selectedBoxIds);
  selectedIdsRef.current = selectedBoxIds;

  // Keyboard shortcuts: Ctrl+A (select all), Escape (clear), Arrows (nudge selected boxes)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          (target.tagName === 'INPUT' &&
            !['checkbox', 'radio', 'button', 'range'].includes((target as HTMLInputElement).type)));
      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedBoxIds(sheetBoxesRef.current.map((b) => b.id));
        return;
      }
      if (e.key === 'Escape') {
        setSelectedBoxIds([]);
        return;
      }

      const sel = selectedIdsRef.current;
      if (sel.length === 0) return;

      let stepX = 0;
      let stepY = 0;
      const step = e.shiftKey ? 2 : 0.5;
      if (e.key === 'ArrowLeft') stepX = -step;
      else if (e.key === 'ArrowRight') stepX = step;
      else if (e.key === 'ArrowUp') stepY = -step;
      else if (e.key === 'ArrowDown') stepY = step;
      else return;

      e.preventDefault();
      const selSet = new Set(sel);
      const selected = sheetBoxesRef.current.filter((b) => selSet.has(b.id));
      if (selected.length === 0) return;

      const minX = Math.min(...selected.map((b) => b.xMm));
      const minY = Math.min(...selected.map((b) => b.yMm));
      const maxX = Math.max(...selected.map((b) => b.xMm + b.wMm));
      const maxY = Math.max(...selected.map((b) => b.yMm + b.hMm));

      const clampedDx = Math.max(-minX, Math.min(sheetMmW - maxX, stepX));
      const clampedDy = Math.max(-minY, Math.min(sheetMmH - maxY, stepY));
      if (clampedDx === 0 && clampedDy === 0) return;

      setSheetBoxes((curr) =>
        curr.map((b) =>
          selSet.has(b.id)
            ? {
                ...b,
                xMm: Number((b.xMm + clampedDx).toFixed(2)),
                yMm: Number((b.yMm + clampedDy).toFixed(2)),
              }
            : b
        )
      );
      setHasCustomLayout(true);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sheetMmW, sheetMmH]);

  // Single or Shift+Multi-Select box move + proportional 8-handle resize with temporary alignment guides
  const handleStartBoxDrag = (box: SheetBox, handle: BoxHandle, e: React.PointerEvent) => {
    if (e.button !== 0 || !sheetFrameRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = sheetFrameRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const currentSelected = selectedIdsRef.current;
    const isAlreadySelected = currentSelected.includes(box.id);
    let nextIds: string[];
    let toggleDeselectId: string | null = null;
    let collapseToId: string | null = null;

    if (e.shiftKey) {
      if (isAlreadySelected) {
        // Keep in selection during drag; if user just clicks without dragging, deselect it on pointerup
        nextIds = currentSelected;
        if (handle === 'move') toggleDeselectId = box.id;
      } else {
        nextIds = [...currentSelected, box.id];
      }
    } else if (isAlreadySelected && currentSelected.length > 1) {
      // Keep multi-selection intact so user can move or resize the selected group
      nextIds = currentSelected;
      if (handle === 'move') collapseToId = box.id;
    } else {
      nextIds = [box.id];
    }

    setSelectedBoxIds(nextIds);
    const idSet = new Set(nextIds);
    const origBoxes = sheetBoxesRef.current.filter((b) => idSet.has(b.id)).map((b) => ({ ...b }));
    const groupBounds = {
      minX: Math.min(...origBoxes.map((b) => b.xMm)),
      minY: Math.min(...origBoxes.map((b) => b.yMm)),
      maxX: Math.max(...origBoxes.map((b) => b.xMm + b.wMm)),
      maxY: Math.max(...origBoxes.map((b) => b.yMm + b.hMm)),
    };

    boxDragRef.current = {
      anchorId: box.id,
      ids: nextIds,
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origBoxes,
      groupBounds,
      rectW: rect.width,
      rectH: rect.height,
      moved: false,
      toggleDeselectId,
      collapseToId,
    };
    setActiveBoxDrag({ ids: nextIds, handle, snapX: null, snapY: null });

    const SNAP_TOL = 1.6;
    const MIN_SIZE = 10;

    const onMove = (ev: PointerEvent) => {
      const st = boxDragRef.current;
      if (!st) return;
      const dxPx = ev.clientX - st.startClientX;
      const dyPx = ev.clientY - st.startClientY;
      if (!st.moved && Math.hypot(dxPx, dyPx) < 2) return;
      st.moved = true;

      const dxMm = (dxPx / st.rectW) * sheetMmW;
      const dyMm = (dyPx / st.rectH) * sheetMmH;
      const gb = st.groupBounds;
      const gw = gb.maxX - gb.minX;
      const gh = gb.maxY - gb.minY;
      const idSetLocal = new Set(st.ids);

      let snapX: number | null = null;
      let snapY: number | null = null;

      // Candidate snap lines: page center + edges & centers of every UNSELECTED box
      const xTargets: number[] = [sheetMmW / 2];
      const yTargets: number[] = [sheetMmH / 2];
      for (const other of sheetBoxesRef.current) {
        if (idSetLocal.has(other.id)) continue;
        xTargets.push(other.xMm, other.xMm + other.wMm / 2, other.xMm + other.wMm);
        yTargets.push(other.yMm, other.yMm + other.hMm / 2, other.yMm + other.hMm);
      }

      if (st.handle === 'move') {
        let nextMinX = Math.max(0, Math.min(sheetMmW - gw, gb.minX + dxMm));
        let nextMinY = Math.max(0, Math.min(sheetMmH - gh, gb.minY + dyMm));

        for (const t of xTargets) {
          if (Math.abs(nextMinX - t) < SNAP_TOL) { nextMinX = t; snapX = t; break; }
          if (Math.abs(nextMinX + gw / 2 - t) < SNAP_TOL) { nextMinX = t - gw / 2; snapX = t; break; }
          if (Math.abs(nextMinX + gw - t) < SNAP_TOL) { nextMinX = t - gw; snapX = t; break; }
        }
        for (const t of yTargets) {
          if (Math.abs(nextMinY - t) < SNAP_TOL) { nextMinY = t; snapY = t; break; }
          if (Math.abs(nextMinY + gh / 2 - t) < SNAP_TOL) { nextMinY = t - gh / 2; snapY = t; break; }
          if (Math.abs(nextMinY + gh - t) < SNAP_TOL) { nextMinY = t - gh; snapY = t; break; }
        }
        nextMinX = Math.max(0, Math.min(sheetMmW - gw, nextMinX));
        nextMinY = Math.max(0, Math.min(sheetMmH - gh, nextMinY));

        const appliedDx = nextMinX - gb.minX;
        const appliedDy = nextMinY - gb.minY;
        const nextMap = new Map<string, SheetBox>();
        for (const ob of st.origBoxes) {
          nextMap.set(ob.id, {
            id: ob.id,
            xMm: Number((ob.xMm + appliedDx).toFixed(2)),
            yMm: Number((ob.yMm + appliedDy).toFixed(2)),
            wMm: ob.wMm,
            hMm: ob.hMm,
          });
        }
        setSheetBoxes((curr) => curr.map((b) => nextMap.get(b.id) || b));
      } else {
        const h = st.handle;
        let newMinX = gb.minX;
        let newMaxX = gb.maxX;
        let newMinY = gb.minY;
        let newMaxY = gb.maxY;

        // Compute minimum allowed group width/height so no individual box shrinks below MIN_SIZE
        const minOrigW = Math.min(...st.origBoxes.map((b) => b.wMm));
        const minOrigH = Math.min(...st.origBoxes.map((b) => b.hMm));
        const minGroupW = gw * (MIN_SIZE / Math.max(MIN_SIZE, minOrigW));
        const minGroupH = gh * (MIN_SIZE / Math.max(MIN_SIZE, minOrigH));

        if (h.includes('e')) {
          let right = Math.max(gb.minX + minGroupW, Math.min(sheetMmW, gb.maxX + dxMm));
          for (const t of xTargets) {
            if (Math.abs(right - t) < SNAP_TOL && t > gb.minX + minGroupW) { right = t; snapX = t; break; }
          }
          newMaxX = right;
        }
        if (h.includes('w')) {
          let left = Math.max(0, Math.min(gb.maxX - minGroupW, gb.minX + dxMm));
          for (const t of xTargets) {
            if (Math.abs(left - t) < SNAP_TOL && t < gb.maxX - minGroupW) { left = t; snapX = t; break; }
          }
          newMinX = left;
        }
        if (h.includes('s')) {
          let bottom = Math.max(gb.minY + minGroupH, Math.min(sheetMmH, gb.maxY + dyMm));
          for (const t of yTargets) {
            if (Math.abs(bottom - t) < SNAP_TOL && t > gb.minY + minGroupH) { bottom = t; snapY = t; break; }
          }
          newMaxY = bottom;
        }
        if (h.includes('n')) {
          let top = Math.max(0, Math.min(gb.maxY - minGroupH, gb.minY + dyMm));
          for (const t of yTargets) {
            if (Math.abs(top - t) < SNAP_TOL && t < gb.maxY - minGroupH) { top = t; snapY = t; break; }
          }
          newMinY = top;
        }

        const scaleX = gw > 0 ? (newMaxX - newMinX) / gw : 1;
        const scaleY = gh > 0 ? (newMaxY - newMinY) / gh : 1;
        const nextMap = new Map<string, SheetBox>();
        for (const ob of st.origBoxes) {
          nextMap.set(ob.id, {
            id: ob.id,
            xMm: Number((newMinX + (ob.xMm - gb.minX) * scaleX).toFixed(2)),
            yMm: Number((newMinY + (ob.yMm - gb.minY) * scaleY).toFixed(2)),
            wMm: Number(Math.max(MIN_SIZE, ob.wMm * scaleX).toFixed(2)),
            hMm: Number(Math.max(MIN_SIZE, ob.hMm * scaleY).toFixed(2)),
          });
        }
        setSheetBoxes((curr) => curr.map((b) => nextMap.get(b.id) || b));
      }

      setActiveBoxDrag({ ids: st.ids, handle: st.handle, snapX, snapY });
      setHasCustomLayout(true);
    };

    const onUp = () => {
      const st = boxDragRef.current;
      if (st && !st.moved) {
        if (st.toggleDeselectId) {
          setSelectedBoxIds((prev) => prev.filter((id) => id !== st.toggleDeselectId));
        } else if (st.collapseToId) {
          setSelectedBoxIds([st.collapseToId]);
        }
      }
      boxDragRef.current = null;
      setActiveBoxDrag(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const selectedBoxSet = new Set(selectedBoxIds);
  const selectedBoxes = sheetBoxes.filter((b) => selectedBoxSet.has(b.id));
  const groupBounds = selectedBoxes.length > 0
    ? {
        minX: Math.min(...selectedBoxes.map((b) => b.xMm)),
        minY: Math.min(...selectedBoxes.map((b) => b.yMm)),
        maxX: Math.max(...selectedBoxes.map((b) => b.xMm + b.wMm)),
        maxY: Math.max(...selectedBoxes.map((b) => b.yMm + b.hMm)),
      }
    : null;
  const activeDragBounds = activeBoxDrag
    ? (() => {
        const set = new Set(activeBoxDrag.ids);
        const list = sheetBoxes.filter((b) => set.has(b.id));
        if (list.length === 0) return null;
        return {
          count: list.length,
          minX: Math.min(...list.map((b) => b.xMm)),
          minY: Math.min(...list.map((b) => b.yMm)),
          maxX: Math.max(...list.map((b) => b.xMm + b.wMm)),
          maxY: Math.max(...list.map((b) => b.yMm + b.hMm)),
        };
      })()
    : null;

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-slate-200 dark:bg-[#141518]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/bmp"
        onChange={handleImport}
        className="hidden"
      />

      {/* Left Config Sidebar */}
      <aside className="w-[310px] bg-slate-50 dark:bg-[#1e2024] border-r border-slate-300 dark:border-zinc-800 overflow-y-auto studio-scroll p-4 space-y-4 shrink-0 text-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Passport Photo Maker</h2>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Import
          </button>
        </div>

        {/* Dimensions & Editable Layout Presets */}
        <section className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">Photo Size & Layout</h3>
            <div className="flex items-center gap-1">
              {hasMissingBuiltIns && (
                <button
                  type="button"
                  onClick={handleRestoreDefaultPresets}
                  title="Restore default 2 Photos, 4 Photos, and NID layouts"
                  className="flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] text-slate-600 dark:text-zinc-300 border border-slate-300 dark:border-zinc-700 hover:border-blue-500 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setNewPresetName(`${photoW} × ${photoH} ${unit} (${copies})`);
                  setShowAddPreset((v) => !v);
                }}
                title="Save current size as a new layout preset"
                className="flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
              >
                <Plus className="w-2.5 h-2.5" />
                Add
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={presetId}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={presets.length <= 1}
              onClick={handleRemoveSelectedPreset}
              title="Remove selected size from list"
              className="p-1.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:border-red-400 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {showAddPreset && (
            <div className="p-2 rounded bg-slate-100 dark:bg-zinc-900/90 border border-slate-300 dark:border-zinc-700 space-y-1.5">
              <div className="text-[10px] text-slate-600 dark:text-zinc-400">
                Save {photoW} × {photoH} {unit} · {copies} {copies === 1 ? 'copy' : 'copies'} · {selectedPaper.id === '4r' ? '4×6' : selectedPaper.id === 'a4' ? 'A4' : 'Custom'}
              </div>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddPreset();
                    if (e.key === 'Escape') setShowAddPreset(false);
                  }}
                  placeholder="Preset name (e.g. Stamp 20×25)"
                  className="flex-1 min-w-0 px-2 py-1 rounded text-[11px] bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-600 text-slate-900 dark:text-zinc-100"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleAddPreset}
                  title="Save size"
                  className="p-1 rounded bg-blue-600 text-white hover:bg-blue-500 cursor-pointer shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddPreset(false)}
                  title="Cancel"
                  className="p-1 rounded bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-600 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-0.5">Width</label>
              <input
                type="number"
                step="any"
                min={1}
                value={photoW}
                onChange={(e) => setPhotoW(Number(e.target.value) || 1)}
                className="w-full px-2 py-1 rounded font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-0.5">Height</label>
              <input
                type="number"
                step="any"
                min={1}
                value={photoH}
                onChange={(e) => setPhotoH(Number(e.target.value) || 1)}
                className="w-full px-2 py-1 rounded font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-0.5">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as DimensionUnit)}
                className="w-full px-1.5 py-1 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              >
                <option value="mm">mm</option>
                <option value="cm">cm</option>
                <option value="px">px</option>
                <option value="in">in</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-600 dark:text-zinc-300">Print DPI</span>
            <input
              type="number"
              min={72}
              max={600}
              value={dpi}
              onChange={(e) => setDpi(Math.max(72, Math.min(600, Number(e.target.value) || 300)))}
              className="w-20 px-2 py-1 rounded font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
            />
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">
            Single output: {photoPxW} × {photoPxH} px ({photoMmW.toFixed(1)} × {photoMmH.toFixed(1)} mm)
          </div>
        </section>

        {/* Background Replacement */}
        <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <h3 className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">Background Color</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {BG_SWATCH_PRESETS.filter((s) => s.hex !== 'transparent').map((sw) => (
              <button
                key={sw.id}
                onClick={() => setBgHex(sw.hex)}
                className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] cursor-pointer ${
                  bgHex === sw.hex
                    ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-medium'
                    : 'border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300'
                }`}
              >
                <span className="w-3 h-3 rounded-xs border border-slate-400 shrink-0" style={{ backgroundColor: sw.hex }} />
                <span className="truncate">{sw.label.split(' ')[0]}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between pt-0.5">
            <input
              type="color"
              value={bgHex}
              onChange={(e) => setBgHex(e.target.value.toUpperCase())}
              className="w-8 h-6 rounded border border-slate-300 dark:border-zinc-700 bg-transparent cursor-pointer"
            />
            <button
              disabled={!portrait}
              onClick={handleQuickBgRemove}
              className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-blue-500 disabled:opacity-40 cursor-pointer"
            >
              <Wand2 className="w-3 h-3" />
              Auto-Clear Edge BG
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-zinc-400">
            <span>BG Tolerance</span>
            <input
              type="range"
              min={10}
              max={80}
              value={removeTol}
              onChange={(e) => setRemoveTol(Number(e.target.value))}
              className="studio-slider flex-1"
            />
            <span className="font-mono w-5 text-right">{removeTol}</span>
          </div>
        </section>

        {/* Sheet Layout */}
        <section className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <h3 className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">Print Sheet Layout</h3>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={paperId}
              onChange={(e) => {
                setPaperId(e.target.value);
                setHasCustomLayout(false);
              }}
              className="col-span-2 px-2.5 py-1.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
            >
              {SHEET_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {paperId === 'custom' && (
              <>
                <input
                  type="number"
                  value={customPaperW}
                  onChange={(e) => setCustomPaperW(Math.max(40, Number(e.target.value) || 210))}
                  placeholder="W (mm)"
                  className="px-2 py-1 rounded font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                />
                <input
                  type="number"
                  value={customPaperH}
                  onChange={(e) => setCustomPaperH(Math.max(40, Number(e.target.value) || 297))}
                  placeholder="H (mm)"
                  className="px-2 py-1 rounded font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                />
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => {
                setLandscape(false);
                setHasCustomLayout(false);
              }}
              className={`py-1 rounded border text-[11px] cursor-pointer ${
                !landscape
                  ? 'bg-blue-600 text-white border-blue-600 font-medium'
                  : 'bg-white dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
              }`}
            >
              Portrait
            </button>
            <button
              onClick={() => {
                setLandscape(true);
                setHasCustomLayout(false);
              }}
              className={`py-1 rounded border text-[11px] cursor-pointer ${
                landscape
                  ? 'bg-blue-600 text-white border-blue-600 font-medium'
                  : 'bg-white dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
              }`}
            >
              Landscape
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-0.5">Copies</label>
              <input
                type="number"
                min={1}
                max={64}
                value={copies}
                onChange={(e) => handleCopiesChange(Number(e.target.value))}
                className="w-full px-2 py-1 rounded font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-0.5">Gap (mm)</label>
              <input
                type="number"
                min={0}
                max={20}
                value={gapMm}
                onChange={(e) => setGapMm(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2 py-1 rounded font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-500 dark:text-zinc-400 mb-0.5">Margin</label>
              <input
                type="number"
                min={0}
                max={30}
                value={marginMm}
                onChange={(e) => setMarginMm(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2 py-1 rounded font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
            <span>Max fitting on sheet: {maxFit}</span>
            <button
              onClick={() => handleCopiesChange(maxFit)}
              className="text-blue-600 dark:text-blue-400 font-medium hover:underline cursor-pointer"
            >
              Fill Sheet
            </button>
          </div>

          <div className="flex items-center gap-4 text-[11px]">
            <label className="flex items-center gap-1.5 text-slate-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={drawBorder}
                onChange={(e) => setDrawBorder(e.target.checked)}
                className="accent-blue-600"
              />
              Photo border
            </label>
            <label className="flex items-center gap-1.5 text-slate-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={drawCutLines}
                onChange={(e) => setDrawCutLines(e.target.checked)}
                className="accent-blue-600"
              />
              <Scissors className="w-3 h-3" />
              Cut marks
            </label>
          </div>
        </section>

        {/* Actions */}
        <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <button
            disabled={!portrait}
            onClick={() => onPrintSheet(renderSheetCanvas(dpi), sheetMmW, sheetMmH, landscape)}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Sheet ({copies} copies)
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              disabled={!portrait}
              onClick={() => onExportCanvas(renderSinglePassportCanvas(false), `passport-single-${photoPxW}x${photoPxH}`)}
              className="flex items-center justify-center gap-1 py-1.5 rounded font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 hover:border-blue-500 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              Single Photo
            </button>
            <button
              disabled={!portrait}
              onClick={() => onExportCanvas(renderSheetCanvas(dpi), `passport-sheet-${paperId}`)}
              className="flex items-center justify-center gap-1 py-1.5 rounded font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 hover:border-blue-500 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              Export Sheet
            </button>
          </div>
        </section>
      </aside>

      {/* Main Split Preview: Single Crop + Full Sheet */}
      <main className="flex-1 flex flex-col lg:flex-row gap-6 p-6 items-center justify-center overflow-auto">
        {/* Single Passport Framing */}
        <div className="flex flex-col items-center gap-2.5 shrink-0">
          <div className="text-xs font-medium text-slate-700 dark:text-zinc-300">
            Single Photo Framing (Drag to position)
          </div>
          <div className="bg-white shadow-xl border border-slate-300 dark:border-zinc-700 p-1 rounded">
            <canvas
              ref={cropCanvasRef}
              onPointerDown={handleCropPointerDown}
              onPointerMove={handleCropPointerMove}
              onPointerUp={handleCropPointerUp}
              onPointerLeave={handleCropPointerUp}
              className="block max-w-[230px] max-h-[290px] w-auto h-auto cursor-move"
            />
          </div>
          <div className="w-56 space-y-1.5 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="text-slate-600 dark:text-zinc-400 w-10">Zoom</span>
              <input
                type="range"
                min={0.6}
                max={3.0}
                step={0.02}
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                className="studio-slider flex-1"
              />
              <span className="font-mono tabular-nums text-slate-700 dark:text-zinc-300 w-10 text-right">
                {Math.round(scale * 100)}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showGuide}
                  onChange={(e) => setShowGuide(e.target.checked)}
                  className="accent-blue-600"
                />
                Head guide
              </label>
              <button
                onClick={() => {
                  setScale(1);
                  setOffsetX(0);
                  setOffsetY(0);
                }}
                className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Center
              </button>
            </div>
          </div>
        </div>

        {/* Print Sheet Preview (Move & resize single or Shift+multi-selected boxes with smart guide lines) */}
        <div className="flex flex-col items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-3 text-xs font-medium text-slate-700 dark:text-zinc-300">
            <span>
              Sheet Preview · {sheetMmW} × {sheetMmH} mm · {sheetBoxes.length} of {copies} placed
              {selectedBoxIds.length > 1 ? ` · ${selectedBoxIds.length} selected` : ''}
            </span>
            {hasCustomLayout && (
              <button
                type="button"
                onClick={handleResetLayout}
                className="text-[11px] font-normal text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Reset Layout
              </button>
            )}
          </div>
          <div
            ref={sheetFrameRef}
            onPointerDown={(e) => {
              if (!e.shiftKey) setSelectedBoxIds([]);
            }}
            className="relative bg-white shadow-2xl border border-slate-300 dark:border-zinc-700 rounded overflow-hidden select-none"
          >
            <canvas
              ref={sheetCanvasRef}
              className="block max-w-[calc(100vw-680px)] max-h-[calc(100vh-160px)] w-auto h-auto min-w-[260px]"
            />

            {/* Per-box interactive move & 8-handle resize layer */}
            <div className="absolute inset-0">
              {sheetBoxes.map((box) => {
                const isSelected = selectedBoxSet.has(box.id);
                const isDraggingThis = Boolean(activeBoxDrag?.ids.includes(box.id));
                return (
                  <div
                    key={box.id}
                    onPointerDown={(e) => handleStartBoxDrag(box, 'move', e)}
                    style={{
                      left: `${(box.xMm / sheetMmW) * 100}%`,
                      top: `${(box.yMm / sheetMmH) * 100}%`,
                      width: `${(box.wMm / sheetMmW) * 100}%`,
                      height: `${(box.hMm / sheetMmH) * 100}%`,
                    }}
                    title="Drag to move · Shift+click to multi-select · Drag handles to resize"
                    className={`absolute cursor-move touch-none group ${
                      isSelected || isDraggingThis
                        ? 'ring-1 ring-[#06b6d4]'
                        : 'hover:ring-1 hover:ring-[#2563eb]/60'
                    }`}
                  >
                    {/* 8 resize handles (shown cleanly when selected, hovered, or resizing) */}
                    {(
                      [
                        { h: 'nw', cls: '-top-1 -left-1 cursor-nwse-resize' },
                        { h: 'n', cls: '-top-1 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                        { h: 'ne', cls: '-top-1 -right-1 cursor-nesw-resize' },
                        { h: 'e', cls: 'top-1/2 -right-1 -translate-y-1/2 cursor-ew-resize' },
                        { h: 'se', cls: '-bottom-1 -right-1 cursor-nwse-resize' },
                        { h: 's', cls: '-bottom-1 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                        { h: 'sw', cls: '-bottom-1 -left-1 cursor-nesw-resize' },
                        { h: 'w', cls: 'top-1/2 -left-1 -translate-y-1/2 cursor-ew-resize' },
                      ] as const
                    ).map(({ h, cls }) => (
                      <div
                        key={h}
                        onPointerDown={(e) => handleStartBoxDrag(box, h, e)}
                        className={`absolute w-2.5 h-2.5 bg-white border border-[#2563eb] rounded-[1px] shadow-xs touch-none ${cls} ${
                          isSelected || isDraggingThis ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                );
              })}

              {/* Subtle dashed bounding box around multi-selected group */}
              {selectedBoxes.length > 1 && groupBounds && (
                <div
                  style={{
                    left: `${(groupBounds.minX / sheetMmW) * 100}%`,
                    top: `${(groupBounds.minY / sheetMmH) * 100}%`,
                    width: `${((groupBounds.maxX - groupBounds.minX) / sheetMmW) * 100}%`,
                    height: `${((groupBounds.maxY - groupBounds.minY) / sheetMmH) * 100}%`,
                  }}
                  className="pointer-events-none absolute border border-dashed border-[#06b6d4]"
                />
              )}
            </div>

            {/* Temporary imaginary alignment guides — visible ONLY while moving or resizing box(es) */}
            {activeDragBounds && (
              <div className="pointer-events-none absolute inset-0">
                {/* Page center guides */}
                <div className="absolute top-0 bottom-0 left-1/2 border-l border-dashed border-[#06b6d4]/40" />
                <div className="absolute left-0 right-0 top-1/2 border-t border-dashed border-[#06b6d4]/40" />

                {/* Active snapped guide lines (turns crisp solid cyan when aligned to center or another box) */}
                {activeBoxDrag?.snapX !== null && activeBoxDrag?.snapX !== undefined && (
                  <div
                    style={{ left: `${(activeBoxDrag.snapX / sheetMmW) * 100}%` }}
                    className="absolute top-0 bottom-0 w-px bg-[#06b6d4]"
                  />
                )}
                {activeBoxDrag?.snapY !== null && activeBoxDrag?.snapY !== undefined && (
                  <div
                    style={{ top: `${(activeBoxDrag.snapY / sheetMmH) * 100}%` }}
                    className="absolute left-0 right-0 h-px bg-[#06b6d4]"
                  />
                )}

                {/* Active group/box edge imaginary lines spanning the sheet */}
                <div
                  style={{ left: `${(activeDragBounds.minX / sheetMmW) * 100}%` }}
                  className="absolute top-0 bottom-0 border-l border-dashed border-[#2563eb]/65"
                />
                <div
                  style={{ left: `${(activeDragBounds.maxX / sheetMmW) * 100}%` }}
                  className="absolute top-0 bottom-0 border-l border-dashed border-[#2563eb]/65"
                />
                <div
                  style={{ top: `${(activeDragBounds.minY / sheetMmH) * 100}%` }}
                  className="absolute left-0 right-0 border-t border-dashed border-[#2563eb]/65"
                />
                <div
                  style={{ top: `${(activeDragBounds.maxY / sheetMmH) * 100}%` }}
                  className="absolute left-0 right-0 border-t border-dashed border-[#2563eb]/65"
                />

                {/* Temporary position & size readout badge */}
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-[2px] rounded-[2px] bg-[#1c1c1c]/90 border border-[#4a4a4a] text-[#f2f2f2] text-[10px] tabular-nums whitespace-nowrap shadow">
                  {activeDragBounds.count > 1 ? `${activeDragBounds.count} boxes · ` : ''}
                  X: {activeDragBounds.minX.toFixed(1)} · Y: {activeDragBounds.minY.toFixed(1)} · {(activeDragBounds.maxX - activeDragBounds.minX).toFixed(1)} × {(activeDragBounds.maxY - activeDragBounds.minY).toFixed(1)} mm
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
