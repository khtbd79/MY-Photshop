import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, Printer, Download, Wand2, Scissors } from 'lucide-react';
import type { DimensionUnit } from '../types';
import {
  BG_SWATCH_PRESETS,
  PAPER_PRESETS,
  PHOTO_PRESETS,
  toMm,
  toPixels,
} from '../image-engine/units';
import { cloneImageData, imageDataToCanvas, loadFileToImageData } from '../image-engine/canvasRenderer';
import { compositeOverColor, getBorderSeeds, removeBackgroundFloodFill } from '../image-engine/background';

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
  defaultPaperId,
  defaultPresetId,
  onExportCanvas,
  onPrintSheet,
  onNotify,
}) => {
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

  const initialPreset = PHOTO_PRESETS.find((p) => p.id === defaultPresetId) || PHOTO_PRESETS[0];

  const [portrait, setPortrait] = useState<ImageData | null>(() => (sourceImage ? cloneImageData(sourceImage) : null));
  const [presetId, setPresetId] = useState(initialPreset.id);
  const [photoW, setPhotoW] = useState(initialPreset.width);
  const [photoH, setPhotoH] = useState(initialPreset.height);
  const [unit, setUnit] = useState<DimensionUnit>(initialPreset.unit);
  const [dpi, setDpi] = useState(defaultDpi || initialPreset.dpi);

  // Positioning inside single passport frame
  const [scale, setScale] = useState(1.0);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [showGuide, setShowGuide] = useState(true);

  // Background color
  const [bgHex, setBgHex] = useState('#FFFFFF');
  const [removeTol, setRemoveTol] = useState(28);

  // Sheet layout
  const [paperId, setPaperId] = useState(defaultPaperId || 'a4');
  const [customPaperW, setCustomPaperW] = useState(210);
  const [customPaperH, setCustomPaperH] = useState(297);
  const [landscape, setLandscape] = useState(false);
  const [copies, setCopies] = useState(8);
  const [gapMm, setGapMm] = useState(3);
  const [marginMm, setMarginMm] = useState(6);
  const [drawCutLines, setDrawCutLines] = useState(true);
  const [drawBorder, setDrawBorder] = useState(true);

  useEffect(() => {
    if (sourceImage && !portrait) {
      setPortrait(cloneImageData(sourceImage));
    }
  }, [sourceImage, portrait]);

  const photoPxW = toPixels(photoW, unit, dpi);
  const photoPxH = toPixels(photoH, unit, dpi);
  const photoMmW = toMm(photoW, unit, dpi);
  const photoMmH = toMm(photoH, unit, dpi);

  const selectedPaper = PAPER_PRESETS.find((p) => p.id === paperId) || PAPER_PRESETS[0];
  const basePaperW = paperId === 'custom' ? customPaperW : selectedPaper.widthMm;
  const basePaperH = paperId === 'custom' ? customPaperH : selectedPaper.heightMm;
  const sheetMmW = landscape ? basePaperH : basePaperW;
  const sheetMmH = landscape ? basePaperW : basePaperH;

  const handleSelectPreset = (id: string) => {
    setPresetId(id);
    const p = PHOTO_PRESETS.find((item) => item.id === id);
    if (p) {
      setPhotoW(p.width);
      setPhotoH(p.height);
      setUnit(p.unit);
      setDpi(p.dpi);
    }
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
    const itemPxW = Math.max(20, Math.round((photoMmW / 25.4) * targetDpi));
    const itemPxH = Math.max(20, Math.round((photoMmH / 25.4) * targetDpi));
    const gapPx = Math.round((gapMm / 25.4) * targetDpi);
    const marginPx = Math.round((marginMm / 25.4) * targetDpi);

    const canvas = document.createElement('canvas');
    canvas.width = sheetPxW;
    canvas.height = sheetPxH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, sheetPxW, sheetPxH);

    const single = renderSinglePassportCanvas(false);
    const cols = Math.max(1, Math.floor((sheetPxW - marginPx * 2 + gapPx) / (itemPxW + gapPx)));

    let placed = 0;
    for (let row = 0; placed < copies; row++) {
      const y = marginPx + row * (itemPxH + gapPx);
      if (y + itemPxH > sheetPxH - marginPx + 2 && row > 0) break;
      for (let col = 0; col < cols && placed < copies; col++) {
        const x = marginPx + col * (itemPxW + gapPx);
        ctx.drawImage(single, x, y, itemPxW, itemPxH);

        if (drawBorder) {
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = Math.max(1, targetDpi / 220);
          ctx.strokeRect(x, y, itemPxW, itemPxH);
        }

        if (drawCutLines) {
          const tick = Math.max(6, Math.round(targetDpi / 28));
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = Math.max(1, targetDpi / 300);
          // Corner crop marks
          ctx.beginPath();
          ctx.moveTo(x - tick, y);
          ctx.lineTo(x - 2, y);
          ctx.moveTo(x, y - tick);
          ctx.lineTo(x, y - 2);
          ctx.moveTo(x + itemPxW + 2, y);
          ctx.lineTo(x + itemPxW + tick, y);
          ctx.moveTo(x + itemPxW, y - tick);
          ctx.lineTo(x + itemPxW, y - 2);
          ctx.moveTo(x - tick, y + itemPxH);
          ctx.lineTo(x - 2, y + itemPxH);
          ctx.moveTo(x, y + itemPxH + 2);
          ctx.lineTo(x, y + itemPxH + tick);
          ctx.moveTo(x + itemPxW + 2, y + itemPxH);
          ctx.lineTo(x + itemPxW + tick, y + itemPxH);
          ctx.moveTo(x + itemPxW, y + itemPxH + 2);
          ctx.lineTo(x + itemPxW, y + itemPxH + tick);
          ctx.stroke();
        }
        placed++;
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

        {/* Dimensions */}
        <section className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <h3 className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">Photo Size & DPI</h3>
          <select
            value={presetId}
            onChange={(e) => handleSelectPreset(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
          >
            {PHOTO_PRESETS.filter((p) => p.category !== 'signature').map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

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
              onChange={(e) => setPaperId(e.target.value)}
              className="col-span-2 px-2.5 py-1.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
            >
              {PAPER_PRESETS.map((p) => (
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
              onClick={() => setLandscape(false)}
              className={`py-1 rounded border text-[11px] cursor-pointer ${
                !landscape
                  ? 'bg-blue-600 text-white border-blue-600 font-medium'
                  : 'bg-white dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
              }`}
            >
              Portrait
            </button>
            <button
              onClick={() => setLandscape(true)}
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
                onChange={(e) => setCopies(Math.max(1, Math.min(64, Number(e.target.value) || 1)))}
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
              onClick={() => setCopies(maxFit)}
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

        {/* Print Sheet Preview */}
        <div className="flex flex-col items-center gap-2.5 min-w-0">
          <div className="text-xs font-medium text-slate-700 dark:text-zinc-300">
            Sheet Preview · {sheetMmW} × {sheetMmH} mm · {Math.min(copies, maxFit)} of {copies} placed
          </div>
          <div className="bg-white shadow-2xl border border-slate-300 dark:border-zinc-700 rounded overflow-hidden">
            <canvas
              ref={sheetCanvasRef}
              className="block max-w-[calc(100vw-680px)] max-h-[calc(100vh-160px)] w-auto h-auto min-w-[260px]"
            />
          </div>
        </div>
      </main>
    </div>
  );
};
