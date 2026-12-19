import React, { useEffect, useRef, useState } from 'react';
import {
  FolderOpen,
  Eraser,
  Paintbrush,
  Wand2,
  Pipette,
  RotateCcw,
  Check,
  Download,
} from 'lucide-react';
import {
  compositeOverColor,
  getBorderSeeds,
  removeBackgroundColorKey,
  removeBackgroundFloodFill,
  rgbToHex,
} from '../image-engine/background';
import { BG_SWATCH_PRESETS } from '../image-engine/units';
import { cloneImageData, imageDataToCanvas, loadFileToImageData } from '../image-engine/canvasRenderer';

interface BackgroundEditorProps {
  sourceImage: ImageData | null;
  fileName: string;
  onApplyToEditor: (result: ImageData, label: string) => void;
  onExportCanvas: (canvas: HTMLCanvasElement, defaultName: string) => void;
  onNotify: (msg: string) => void;
}

type BgTool = 'edgeClick' | 'keyPick' | 'erase' | 'restore';

export const BackgroundEditor: React.FC<BackgroundEditorProps> = ({
  sourceImage,
  fileName,
  onApplyToEditor,
  onExportCanvas,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paintingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);

  const [original, setOriginal] = useState<ImageData | null>(() => (sourceImage ? cloneImageData(sourceImage) : null));
  const [cutout, setCutout] = useState<ImageData | null>(() => (sourceImage ? cloneImageData(sourceImage) : null));
  const [localName, setLocalName] = useState(fileName || 'portrait.png');

  const [tool, setTool] = useState<BgTool>('edgeClick');
  const [bgHex, setBgHex] = useState('#1D6FB8');
  const [keyHex, setKeyHex] = useState('#FFFFFF');
  const [tolerance, setTolerance] = useState(28);
  const [feather, setFeather] = useState(22);
  const [defringe, setDefringe] = useState(1);
  const [brushSize, setBrushSize] = useState(32);
  const [showOriginal, setShowOriginal] = useState(false);

  // Sync if user opens Background Editor after editing main image
  useEffect(() => {
    if (sourceImage && !original) {
      setOriginal(cloneImageData(sourceImage));
      setCutout(cloneImageData(sourceImage));
      setLocalName(fileName);
    }
  }, [sourceImage, original, fileName]);

  // Draw live preview
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !original || !cutout) return;
    const toDraw = showOriginal ? original : compositeOverColor(cutout, bgHex);
    canvas.width = toDraw.width;
    canvas.height = toDraw.height;
    canvas.getContext('2d')!.putImageData(toDraw, 0, 0);
  }, [original, cutout, bgHex, showOriginal]);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const loaded = await loadFileToImageData(file);
      setOriginal(cloneImageData(loaded.imageData));
      setCutout(cloneImageData(loaded.imageData));
      setLocalName(loaded.name);
      onNotify(`Loaded ${loaded.name} in Background Editor`);
    } catch {
      onNotify('Could not read the selected image.');
    }
    e.target.value = '';
  };

  const runEdgeAutoRemove = () => {
    if (!cutout) return;
    const seeds = getBorderSeeds(cutout.width, cutout.height);
    const next = removeBackgroundFloodFill(cutout, seeds, tolerance, feather, defringe);
    setCutout(next);
    onNotify('Edge flood-fill removal applied.');
  };

  const runColorKeyRemove = (hexOverride?: string) => {
    if (!cutout) return;
    const next = removeBackgroundColorKey(cutout, hexOverride || keyHex, tolerance, feather, defringe);
    setCutout(next);
    onNotify(`Color key (${hexOverride || keyHex}) removal applied.`);
  };

  const handleReset = () => {
    if (!original) return;
    setCutout(cloneImageData(original));
    onNotify('Background edits reset to original.');
  };

  const getImgCoords = (e: React.PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const applyBrushStroke = (x1: number, y1: number, x2: number, y2: number, mode: 'erase' | 'restore') => {
    if (!cutout || !original) return;
    const radius = Math.max(2, brushSize / 2);
    const rSq = radius * radius;
    const next = new Uint8ClampedArray(cutout.data);
    const { width, height } = cutout;

    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / Math.max(1, radius * 0.35)));
    for (let s = 0; s <= steps; s++) {
      const cx = x1 + ((x2 - x1) * s) / steps;
      const cy = y1 + ((y2 - y1) * s) / steps;
      const minX = Math.max(0, Math.floor(cx - radius));
      const maxX = Math.min(width - 1, Math.ceil(cx + radius));
      const minY = Math.max(0, Math.floor(cy - radius));
      const maxY = Math.min(height - 1, Math.ceil(cy + radius));

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          const dy = y - cy;
          const dSq = dx * dx + dy * dy;
          if (dSq > rSq) continue;
          const idx = (y * width + x) * 4;
          const edgeRatio = Math.sqrt(dSq) / radius;
          const strength = edgeRatio > 0.72 ? 1 - (edgeRatio - 0.72) / 0.28 : 1;

          if (mode === 'erase') {
            next[idx + 3] = Math.round(next[idx + 3] * (1 - strength));
          } else {
            next[idx] = original.data[idx];
            next[idx + 1] = original.data[idx + 1];
            next[idx + 2] = original.data[idx + 2];
            next[idx + 3] = Math.min(255, Math.round(next[idx + 3] + (original.data[idx + 3] - next[idx + 3]) * Math.max(0.35, strength)));
          }
        }
      }
    }

    setCutout(new ImageData(next, width, height));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!cutout || !original || showOriginal) return;
    const { x, y } = getImgCoords(e);
    const ix = Math.max(0, Math.min(cutout.width - 1, Math.round(x)));
    const iy = Math.max(0, Math.min(cutout.height - 1, Math.round(y)));

    if (tool === 'edgeClick') {
      const next = removeBackgroundFloodFill(cutout, [{ x: ix, y: iy }], tolerance, feather, defringe);
      setCutout(next);
      return;
    }

    if (tool === 'keyPick') {
      const pIdx = (iy * original.width + ix) * 4;
      const hex = rgbToHex(original.data[pIdx], original.data[pIdx + 1], original.data[pIdx + 2]);
      setKeyHex(hex);
      runColorKeyRemove(hex);
      return;
    }

    if (tool === 'erase' || tool === 'restore') {
      paintingRef.current = true;
      lastPosRef.current = { x, y };
      applyBrushStroke(x, y, x, y, tool);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!paintingRef.current || !lastPosRef.current) return;
    if (tool !== 'erase' && tool !== 'restore') return;
    const { x, y } = getImgCoords(e);
    applyBrushStroke(lastPosRef.current.x, lastPosRef.current.y, x, y, tool);
    lastPosRef.current = { x, y };
  };

  const handlePointerUp = () => {
    paintingRef.current = false;
    lastPosRef.current = null;
  };

  const handleApply = () => {
    if (!cutout) return;
    const finalImg = compositeOverColor(cutout, bgHex);
    onApplyToEditor(finalImg, 'Background Edit');
  };

  const handleExport = () => {
    if (!cutout) return;
    const finalImg = compositeOverColor(cutout, bgHex);
    onExportCanvas(imageDataToCanvas(finalImg), `${localName.replace(/\.[^.]+$/, '')}-bg`);
  };

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-slate-200 dark:bg-[#141518]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/bmp"
        onChange={handleImport}
        className="hidden"
      />

      {/* Left Control Column */}
      <aside className="w-[300px] bg-slate-50 dark:bg-[#1e2024] border-r border-slate-300 dark:border-zinc-800 overflow-y-auto studio-scroll p-4 space-y-5 shrink-0 text-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Background Editor</h2>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-blue-500 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Import
          </button>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
          All removal runs locally using offline edge flood-fill, color keying, and manual erase/restore brushes. No cloud upload or external AI service is used.
        </p>

        {/* Replacement Background */}
        <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <h3 className="font-semibold text-[11px] text-slate-700 dark:text-zinc-200">Replacement Background</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {BG_SWATCH_PRESETS.map((sw) => (
              <button
                key={sw.id}
                onClick={() => setBgHex(sw.hex)}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded border text-[11px] cursor-pointer ${
                  bgHex === sw.hex
                    ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-medium'
                    : 'border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800/70 text-slate-700 dark:text-zinc-300'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded-xs border border-slate-400 shrink-0 ${
                    sw.hex === 'transparent' ? 'studio-checkerboard' : ''
                  }`}
                  style={sw.hex !== 'transparent' ? { backgroundColor: sw.hex } : undefined}
                />
                <span className="truncate">{sw.label.split(' ')[0]}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-slate-600 dark:text-zinc-300">Custom Color</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={bgHex === 'transparent' ? '#FFFFFF' : bgHex}
                onChange={(e) => setBgHex(e.target.value.toUpperCase())}
                className="w-8 h-6 rounded border border-slate-300 dark:border-zinc-700 bg-transparent cursor-pointer"
              />
              <span className="font-mono text-[11px] text-slate-700 dark:text-zinc-300">
                {bgHex === 'transparent' ? 'ALPHA' : bgHex}
              </span>
            </div>
          </div>
        </section>

        {/* Automatic Local Removal */}
        <section className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <h3 className="font-semibold text-[11px] text-slate-700 dark:text-zinc-200">Offline Removal Settings</h3>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600 dark:text-zinc-300">Color Tolerance</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{tolerance}</span>
            </div>
            <input
              type="range"
              min={5}
              max={95}
              value={tolerance}
              onChange={(e) => setTolerance(Number(e.target.value))}
              className="studio-slider w-full block"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600 dark:text-zinc-300">Edge Softness (Feather)</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{feather}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={feather}
              onChange={(e) => setFeather(Number(e.target.value))}
              className="studio-slider w-full block"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-600 dark:text-zinc-300">Edge Defringe</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{defringe} px</span>
            </div>
            <input
              type="range"
              min={0}
              max={3}
              value={defringe}
              onChange={(e) => setDefringe(Number(e.target.value))}
              className="studio-slider w-full block"
            />
          </div>

          <button
            disabled={!cutout}
            onClick={runEdgeAutoRemove}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Remove Outer Background
          </button>
        </section>

        {/* Manual Tools */}
        <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <h3 className="font-semibold text-[11px] text-slate-700 dark:text-zinc-200">Click & Manual Brush Tools</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'edgeClick', label: 'Flood Click', icon: Wand2 },
                { id: 'keyPick', label: 'Color Key', icon: Pipette },
                { id: 'erase', label: 'Erase Brush', icon: Eraser },
                { id: 'restore', label: 'Restore Brush', icon: Paintbrush },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTool(id)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-[11px] font-medium cursor-pointer ${
                  tool === id
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-300 dark:border-zinc-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          {(tool === 'erase' || tool === 'restore') && (
            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-600 dark:text-zinc-300">Brush Size</span>
                <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{brushSize} px</span>
              </div>
              <input
                type="range"
                min={6}
                max={140}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="studio-slider w-full block"
              />
            </div>
          )}

          {tool === 'keyPick' && (
            <div className="flex items-center justify-between pt-1">
              <span className="text-slate-600 dark:text-zinc-300">Sampled Key</span>
              <span className="flex items-center gap-1.5 font-mono text-[11px] text-slate-800 dark:text-zinc-100">
                <span className="w-3.5 h-3.5 rounded-xs border border-slate-400" style={{ backgroundColor: keyHex }} />
                {keyHex}
              </span>
            </div>
          )}
        </section>

        {/* Actions */}
        <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <div className="flex gap-2">
            <button
              disabled={!original}
              onPointerDown={() => setShowOriginal(true)}
              onPointerUp={() => setShowOriginal(false)}
              onPointerLeave={() => setShowOriginal(false)}
              className="flex-1 py-1.5 rounded font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 disabled:opacity-40 cursor-pointer"
            >
              Hold Original
            </button>
            <button
              disabled={!original}
              onClick={handleReset}
              className="flex items-center justify-center gap-1 px-3 py-1.5 rounded font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
          <button
            disabled={!cutout}
            onClick={handleApply}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded font-medium bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-40 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            Apply to Main Editor
          </button>
          <button
            disabled={!cutout}
            onClick={handleExport}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 hover:border-blue-500 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Result
          </button>
        </section>
      </aside>

      {/* Main Preview Area */}
      <main className="flex-1 flex flex-col items-center justify-center p-6 overflow-auto">
        {!cutout ? (
          <div className="text-center max-w-sm">
            <h3 className="text-base font-semibold text-slate-800 dark:text-zinc-100">No portrait loaded</h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-zinc-400">
              Import a photo or open one in the Editor first to remove and replace its background offline.
            </p>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              Import Photo
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 max-w-full max-h-full">
            <div className="text-xs text-slate-600 dark:text-zinc-400">
              {showOriginal
                ? 'Showing untouched original image'
                : tool === 'edgeClick'
                ? 'Click any background area to flood-erase connected pixels'
                : tool === 'keyPick'
                ? 'Click a color to remove all matching pixels across the image'
                : tool === 'erase'
                ? 'Drag to erase leftover background pixels'
                : 'Drag to restore pixels from the original photo'}
            </div>
            <div className="studio-checkerboard rounded shadow-xl overflow-hidden border border-slate-300 dark:border-zinc-700">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="block max-w-[calc(100vw-380px)] max-h-[calc(100vh-150px)] w-auto h-auto cursor-crosshair"
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
