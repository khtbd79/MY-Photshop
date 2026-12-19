import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, Crop, Download, Check, Printer } from 'lucide-react';
import type { DimensionUnit } from '../types';
import { PHOTO_PRESETS, toPixels } from '../image-engine/units';
import { cropImageData, imageDataToCanvas, loadFileToImageData } from '../image-engine/canvasRenderer';
import { detectSignatureBounds, processSignatureImage } from '../image-engine/signature';

interface SignatureStudioProps {
  sourceImage: ImageData | null;
  defaultDpi: number;
  onApplyToEditor: (result: ImageData, label: string) => void;
  onExportCanvas: (canvas: HTMLCanvasElement, defaultName: string) => void;
  onPrintSheet: (canvas: HTMLCanvasElement, paperWidthMm: number, paperHeightMm: number, landscape: boolean) => void;
  onNotify: (msg: string) => void;
}

export const SignatureStudio: React.FC<SignatureStudioProps> = ({
  sourceImage,
  defaultDpi,
  onApplyToEditor,
  onExportCanvas,
  onPrintSheet,
  onNotify,
}) => {
  const sigInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const [mode, setMode] = useState<'signature' | 'combo'>('signature');
  const [rawSig, setRawSig] = useState<ImageData | null>(null);
  const [comboPhoto, setComboPhoto] = useState<ImageData | null>(sourceImage);

  // Signature cleanup controls
  const [whiteBgThreshold, setWhiteBgThreshold] = useState(195);
  const [bwMode, setBwMode] = useState(true);
  const [inkThreshold, setInkThreshold] = useState(145);
  const [inkDarkness, setInkDarkness] = useState(55);
  const [despeckle, setDespeckle] = useState(true);
  const [autoCrop, setAutoCrop] = useState(true);
  const [cropPad, setCropPad] = useState(12);

  // Output target dimensions
  const [targetPresetId, setTargetPresetId] = useState('sig-300x80');
  const [targetW, setTargetW] = useState(300);
  const [targetH, setTargetH] = useState(80);
  const [unit, setUnit] = useState<DimensionUnit>('px');
  const [dpi, setDpi] = useState(defaultDpi || 300);

  const [comboTitle, setComboTitle] = useState('');

  useEffect(() => {
    if (sourceImage && !comboPhoto) {
      setComboPhoto(sourceImage);
    }
  }, [sourceImage, comboPhoto]);

  const handleLoadSig = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const loaded = await loadFileToImageData(file);
      setRawSig(loaded.imageData);
      onNotify(`Loaded signature: ${loaded.name}`);
    } catch {
      onNotify('Could not read signature image.');
    }
    e.target.value = '';
  };

  const handleLoadComboPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const loaded = await loadFileToImageData(file);
      setComboPhoto(loaded.imageData);
      onNotify(`Loaded portrait: ${loaded.name}`);
    } catch {
      onNotify('Could not read portrait image.');
    }
    e.target.value = '';
  };

  const handlePresetChange = (id: string) => {
    setTargetPresetId(id);
    const p = PHOTO_PRESETS.find((item) => item.id === id);
    if (p) {
      setTargetW(p.width);
      setTargetH(p.height);
      setUnit(p.unit);
      setDpi(p.dpi);
    }
  };

  const buildCleanedSignatureCanvas = (): HTMLCanvasElement | null => {
    if (!rawSig) return null;
    const processed = processSignatureImage(rawSig, {
      whiteBgThreshold,
      bwMode,
      inkThreshold,
      inkDarkness,
      despeckle,
    });
    const cropped = autoCrop ? cropImageData(processed, detectSignatureBounds(processed, cropPad)) : processed;

    const outW = toPixels(targetW, unit, dpi);
    const outH = toPixels(targetH, unit, dpi);

    // Fit cleanly inside exact target box on white canvas without stretching the signature!
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(20, Math.min(3000, outW));
    canvas.height = Math.max(20, Math.min(3000, outH));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const src = imageDataToCanvas(cropped);
    const scale = Math.min((canvas.width * 0.92) / src.width, (canvas.height * 0.88) / src.height);
    const dw = src.width * scale;
    const dh = src.height * scale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    return canvas;
  };

  const buildComboSheetCanvas = (): HTMLCanvasElement => {
    // 45x55mm passport + 45x16mm signature box on a clean white document-ready card (300 DPI)
    const pW = Math.round((45 / 25.4) * dpi);
    const pH = Math.round((55 / 25.4) * dpi);
    const sH = Math.round((16 / 25.4) * dpi);
    const pad = Math.round((6 / 25.4) * dpi);
    const labelH = comboTitle.trim() ? Math.round((8 / 25.4) * dpi) : 0;

    const canvas = document.createElement('canvas');
    canvas.width = pW + pad * 2;
    canvas.height = pH + sH + labelH + pad * 3;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Photo frame
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, pW, pH);
    if (comboPhoto) {
      const pCanvas = imageDataToCanvas(comboPhoto);
      const scale = Math.max(pW / pCanvas.width, pH / pCanvas.height);
      const dw = pCanvas.width * scale;
      const dh = pCanvas.height * scale;
      ctx.save();
      ctx.beginPath();
      ctx.rect(pad, pad, pW, pH);
      ctx.clip();
      ctx.drawImage(pCanvas, pad + (pW - dw) / 2, pad + (pH - dh) / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = `${Math.round(pW * 0.08)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Passport Photo', pad + pW / 2, pad + pH / 2);
    }

    // Optional caption
    let sigY = pad * 2 + pH;
    if (labelH > 0) {
      ctx.fillStyle = '#111827';
      ctx.font = `600 ${Math.round(pW * 0.075)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(comboTitle.trim(), canvas.width / 2, sigY + labelH * 0.55);
      sigY += labelH;
    }

    // Signature frame
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, sigY, pW, sH);
    const sigCanvas = buildCleanedSignatureCanvas();
    if (sigCanvas) {
      const sScale = Math.min((pW * 0.9) / sigCanvas.width, (sH * 0.85) / sigCanvas.height);
      const dw = sigCanvas.width * sScale;
      const dh = sigCanvas.height * sScale;
      ctx.drawImage(sigCanvas, pad + (pW - dw) / 2, sigY + (sH - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = `${Math.round(pW * 0.07)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Signature', pad + pW / 2, sigY + sH * 0.55);
    }

    return canvas;
  };

  useEffect(() => {
    const target = previewCanvasRef.current;
    if (!target) return;
    if (mode === 'signature') {
      const rendered = buildCleanedSignatureCanvas();
      if (!rendered) return;
      target.width = rendered.width;
      target.height = rendered.height;
      target.getContext('2d')!.drawImage(rendered, 0, 0);
    } else {
      const rendered = buildComboSheetCanvas();
      target.width = rendered.width;
      target.height = rendered.height;
      target.getContext('2d')!.drawImage(rendered, 0, 0);
    }
  });

  const handleUseCurrentAsSig = () => {
    if (!sourceImage) return;
    setRawSig(sourceImage);
    onNotify('Using active canvas image as signature.');
  };

  const outPxW = toPixels(targetW, unit, dpi);
  const outPxH = toPixels(targetH, unit, dpi);

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-slate-200 dark:bg-[#141518]">
      <input
        ref={sigInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/bmp"
        onChange={handleLoadSig}
        className="hidden"
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/bmp"
        onChange={handleLoadComboPhoto}
        className="hidden"
      />

      {/* Left Controls */}
      <aside className="w-[310px] bg-slate-50 dark:bg-[#1e2024] border-r border-slate-300 dark:border-zinc-800 overflow-y-auto studio-scroll p-4 space-y-4 shrink-0 text-xs">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Signature & Document Tools</h2>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-slate-200 dark:bg-zinc-900">
          <button
            onClick={() => setMode('signature')}
            className={`py-1.5 rounded text-[11px] font-medium cursor-pointer ${
              mode === 'signature'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
            }`}
          >
            Signature Cleanup
          </button>
          <button
            onClick={() => setMode('combo')}
            className={`py-1.5 rounded text-[11px] font-medium cursor-pointer ${
              mode === 'combo'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
            }`}
          >
            Photo + Signature
          </button>
        </div>

        {/* Inputs */}
        <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <div className="flex gap-2">
            <button
              onClick={() => sigInputRef.current?.click()}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded font-medium bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Open Signature
            </button>
            {sourceImage && (
              <button
                onClick={handleUseCurrentAsSig}
                className="px-2.5 py-1.5 rounded font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 cursor-pointer"
              >
                Use Editor
              </button>
            )}
          </div>

          {mode === 'combo' && (
            <div className="space-y-2 pt-1">
              <button
                onClick={() => photoInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                {comboPhoto ? 'Replace Passport Photo' : 'Import Passport Photo'}
              </button>
              <input
                type="text"
                value={comboTitle}
                onChange={(e) => setComboTitle(e.target.value)}
                placeholder="Optional name / label below photo"
                className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
            </div>
          )}
        </section>

        {/* Cleanup Controls */}
        <section className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
          <h3 className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">Ink & White Background</h3>

          <label className="flex items-center justify-between text-[11px] text-slate-700 dark:text-zinc-300 cursor-pointer">
            <span>Black & White Ink Mode</span>
            <input
              type="checkbox"
              checked={bwMode}
              onChange={(e) => setBwMode(e.target.checked)}
              className="accent-blue-600"
            />
          </label>

          {bwMode ? (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-600 dark:text-zinc-300">Ink Threshold</span>
                <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{inkThreshold}</span>
              </div>
              <input
                type="range"
                min={60}
                max={235}
                value={inkThreshold}
                onChange={(e) => setInkThreshold(Number(e.target.value))}
                className="studio-slider w-full block"
              />
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-600 dark:text-zinc-300">White Paper Cutoff</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{whiteBgThreshold}</span>
                </div>
                <input
                  type="range"
                  min={120}
                  max={250}
                  value={whiteBgThreshold}
                  onChange={(e) => setWhiteBgThreshold(Number(e.target.value))}
                  className="studio-slider w-full block"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-600 dark:text-zinc-300">Ink Darkness</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{inkDarkness}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={inkDarkness}
                  onChange={(e) => setInkDarkness(Number(e.target.value))}
                  className="studio-slider w-full block"
                />
              </div>
            </>
          )}

          <div className="flex items-center justify-between gap-4 pt-1 text-[11px]">
            <label className="flex items-center gap-1.5 text-slate-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoCrop}
                onChange={(e) => setAutoCrop(e.target.checked)}
                className="accent-blue-600"
              />
              <Crop className="w-3 h-3" />
              Auto-crop
            </label>
            <label className="flex items-center gap-1.5 text-slate-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={despeckle}
                onChange={(e) => setDespeckle(e.target.checked)}
                className="accent-blue-600"
              />
              Remove dust
            </label>
          </div>

          {autoCrop && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-600 dark:text-zinc-300">Crop Padding</span>
                <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{cropPad} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={48}
                value={cropPad}
                onChange={(e) => setCropPad(Number(e.target.value))}
                className="studio-slider w-full block"
              />
            </div>
          )}
        </section>

        {/* Output Dimensions */}
        {mode === 'signature' && (
          <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
            <h3 className="text-[11px] font-semibold text-slate-700 dark:text-zinc-200">Document Size Preset</h3>
            <select
              value={targetPresetId}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
            >
              {PHOTO_PRESETS.filter((p) => p.category === 'signature' || p.category === 'nid').map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                value={targetW}
                onChange={(e) => setTargetW(Math.max(1, Number(e.target.value) || 300))}
                className="px-2 py-1 rounded font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
              <input
                type="number"
                value={targetH}
                onChange={(e) => setTargetH(Math.max(1, Number(e.target.value) || 80))}
                className="px-2 py-1 rounded font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as DimensionUnit)}
                className="px-1.5 py-1 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              >
                <option value="px">px</option>
                <option value="mm">mm</option>
                <option value="cm">cm</option>
              </select>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 dark:text-zinc-400">DPI</span>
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
              Output: {outPxW} × {outPxH} px @ {dpi} DPI
            </div>
          </section>
        )}

        {/* Export Actions */}
        <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-zinc-800">
          {mode === 'signature' ? (
            <>
              <button
                disabled={!rawSig}
                onClick={() => {
                  const c = buildCleanedSignatureCanvas();
                  if (c) onExportCanvas(c, `signature-${outPxW}x${outPxH}`);
                }}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export Signature
              </button>
              <button
                disabled={!rawSig}
                onClick={() => {
                  const c = buildCleanedSignatureCanvas();
                  if (c) {
                    const img = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
                    onApplyToEditor(img, 'Signature Cleanup');
                  }
                }}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 disabled:opacity-40 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Send to Editor
              </button>
            </>
          ) : (
            <>
              <button
                disabled={!comboPhoto && !rawSig}
                onClick={() => onPrintSheet(buildComboSheetCanvas(), 57, 89, false)}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Combo Layout
              </button>
              <button
                disabled={!comboPhoto && !rawSig}
                onClick={() => onExportCanvas(buildComboSheetCanvas(), 'passport-signature-combo')}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export Combo Image
              </button>
            </>
          )}
        </section>
      </aside>

      {/* Main Preview */}
      <main className="flex-1 flex flex-col items-center justify-center p-6 overflow-auto">
        {mode === 'signature' && !rawSig ? (
          <div className="text-center max-w-sm">
            <h3 className="text-base font-semibold text-slate-800 dark:text-zinc-100">Import a signature scan or photo</h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-zinc-400">
              Automatically removes paper shadows, flattens the background to pure white, crops tight around ink strokes, and resizes for online forms or print.
            </p>
            <button
              onClick={() => sigInputRef.current?.click()}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              Open Signature Image
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="text-xs text-slate-600 dark:text-zinc-400">
              {mode === 'signature'
                ? `Document-ready preview (${outPxW} × ${outPxH} px @ ${dpi} DPI)`
                : 'Passport Photo + Signature layout (57 × 89 mm)'}
            </div>
            <div className="bg-white shadow-2xl border border-slate-300 dark:border-zinc-700 p-4 rounded">
              <canvas
                ref={previewCanvasRef}
                className="block max-w-[calc(100vw-420px)] max-h-[calc(100vh-180px)] w-auto h-auto border border-slate-200"
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
