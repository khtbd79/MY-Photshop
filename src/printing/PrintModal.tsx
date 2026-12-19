import React, { useEffect, useRef, useState } from 'react';
import { X, Printer } from 'lucide-react';
import { PAPER_PRESETS } from '../image-engine/units';

interface PrintModalProps {
  canvas: HTMLCanvasElement;
  imageDpi: number;
  defaultPaperId: string;
  initialPaperMm?: { widthMm: number; heightMm: number; landscape: boolean };
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type ScaleMode = 'fit' | 'actual' | 'fill' | 'custom';

export const PrintModal: React.FC<PrintModalProps> = ({
  canvas,
  imageDpi,
  defaultPaperId,
  initialPaperMm,
  onClose,
  onNotify,
}) => {
  const previewRef = useRef<HTMLCanvasElement>(null);
  const isElectron = Boolean(window.electronAPI?.isElectron);

  const [printers, setPrinters] = useState<Array<{ name: string; displayName: string; isDefault: boolean }>>([]);
  const [selectedPrinter, setSelectedPrinter] = useState('');

  const [paperId, setPaperId] = useState(initialPaperMm ? 'custom' : defaultPaperId || 'a4');
  const [customW, setCustomW] = useState(initialPaperMm?.widthMm || 210);
  const [customH, setCustomH] = useState(initialPaperMm?.heightMm || 297);
  const [landscape, setLandscape] = useState(initialPaperMm?.landscape || false);
  const [marginMm, setMarginMm] = useState(initialPaperMm ? 0 : 8);
  const [scaleMode, setScaleMode] = useState<ScaleMode>(initialPaperMm ? 'fit' : 'actual');
  const [customScale, setCustomScale] = useState(100);
  const [copies, setCopies] = useState(1);
  const [printDataUrl, setPrintDataUrl] = useState<string>('');
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (isElectron && window.electronAPI) {
      window.electronAPI
        .getPrinters()
        .then((list) => {
          setPrinters(list);
          const def = list.find((p) => p.isDefault) || list[0];
          if (def) setSelectedPrinter(def.name);
        })
        .catch(() => {
          setPrinters([]);
        });
    }
  }, [isElectron]);

  const selectedPaper = PAPER_PRESETS.find((p) => p.id === paperId) || PAPER_PRESETS[0];
  const baseW = paperId === 'custom' ? customW : selectedPaper.widthMm;
  const baseH = paperId === 'custom' ? customH : selectedPaper.heightMm;
  const pageMmW = landscape ? baseH : baseW;
  const pageMmH = landscape ? baseW : baseH;

  const renderComposedSheet = (targetDpi: number): HTMLCanvasElement => {
    const out = document.createElement('canvas');
    out.width = Math.max(200, Math.round((pageMmW / 25.4) * targetDpi));
    out.height = Math.max(200, Math.round((pageMmH / 25.4) * targetDpi));
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);

    const mPx = (marginMm / 25.4) * targetDpi;
    const availW = Math.max(10, out.width - mPx * 2);
    const availH = Math.max(10, out.height - mPx * 2);

    // Physical image size at source DPI converted to targetDpi
    const naturalRatio = targetDpi / Math.max(72, imageDpi);
    let drawW = canvas.width * naturalRatio;
    let drawH = canvas.height * naturalRatio;

    if (scaleMode === 'fit') {
      const f = Math.min(availW / canvas.width, availH / canvas.height);
      drawW = canvas.width * f;
      drawH = canvas.height * f;
    } else if (scaleMode === 'fill') {
      const f = Math.max(availW / canvas.width, availH / canvas.height);
      drawW = canvas.width * f;
      drawH = canvas.height * f;
    } else if (scaleMode === 'custom') {
      const f = (customScale / 100) * naturalRatio;
      drawW = canvas.width * f;
      drawH = canvas.height * f;
    }

    const dx = mPx + (availW - drawW) / 2;
    const dy = mPx + (availH - drawH) / 2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(mPx, mPx, availW, availH);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, dx, dy, drawW, drawH);
    ctx.restore();

    return out;
  };

  useEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;
    const sheet = renderComposedSheet(110);
    preview.width = sheet.width;
    preview.height = sheet.height;
    const ctx = preview.getContext('2d')!;
    ctx.drawImage(sheet, 0, 0);

    // Draw subtle margin guide on preview only
    if (marginMm > 0) {
      const mPx = (marginMm / 25.4) * 110;
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(mPx, mPx, sheet.width - mPx * 2, sheet.height - mPx * 2);
    }
  });

  const handlePrint = async () => {
    setPrinting(true);
    try {
      const highResSheet = renderComposedSheet(300);
      const dataUrl = highResSheet.toDataURL('image/png');

      if (isElectron && window.electronAPI && selectedPrinter) {
        const res = await window.electronAPI.printImage({
          dataUrl,
          printerName: selectedPrinter,
          copies,
          landscape,
          pageWidthMicrons: Math.round(pageMmW * 1000),
          pageHeightMicrons: Math.round(pageMmH * 1000),
          marginsMm: 0,
        });
        if (res.ok) {
          onNotify(`Sent ${copies} copy(ies) to ${selectedPrinter}`);
          onClose();
        } else {
          onNotify(res.error || 'Printer returned an error.');
        }
      } else {
        setPrintDataUrl(dataUrl);
        setTimeout(() => {
          window.print();
          onNotify('Opened system print dialog.');
        }, 120);
      }
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      {/* Hidden high-DPI sheet used by browser @media print */}
      <div id="print-sheet-output" className="hidden">
        {printDataUrl && <img src={printDataUrl} alt="Print sheet" />}
      </div>

      <div className="w-full max-w-4xl h-[min(680px,90vh)] bg-white dark:bg-[#222428] border border-slate-300 dark:border-zinc-700 rounded-lg shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-zinc-700 shrink-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Print Setup & Preview</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Print Options */}
          <div className="w-[290px] border-r border-slate-200 dark:border-zinc-700 p-4 space-y-4 overflow-y-auto studio-scroll text-xs shrink-0">
            <div>
              <label className="block mb-1 text-slate-600 dark:text-zinc-300 font-medium">Printer</label>
              {isElectron && printers.length > 0 ? (
                <select
                  value={selectedPrinter}
                  onChange={(e) => setSelectedPrinter(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                >
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.displayName || p.name}
                      {p.isDefault ? ' (Default)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="px-2.5 py-2 rounded bg-slate-100 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-[11px] text-slate-600 dark:text-zinc-400">
                  System Print Dialog (lists all installed Windows printers when printing or running the desktop EXE)
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-slate-600 dark:text-zinc-300 font-medium">Paper Size</label>
              <select
                value={paperId}
                onChange={(e) => setPaperId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              >
                {PAPER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {paperId === 'custom' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    value={customW}
                    onChange={(e) => setCustomW(Math.max(40, Number(e.target.value) || 210))}
                    className="px-2 py-1 rounded font-mono bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                  />
                  <input
                    type="number"
                    value={customH}
                    onChange={(e) => setCustomH(Math.max(40, Number(e.target.value) || 297))}
                    className="px-2 py-1 rounded font-mono bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-slate-600 dark:text-zinc-300 font-medium">Orientation</label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setLandscape(false)}
                  className={`py-1.5 rounded border text-[11px] font-medium cursor-pointer ${
                    !landscape
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
                  }`}
                >
                  Portrait
                </button>
                <button
                  onClick={() => setLandscape(true)}
                  className={`py-1.5 rounded border text-[11px] font-medium cursor-pointer ${
                    landscape
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
                  }`}
                >
                  Landscape
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block mb-1 text-slate-600 dark:text-zinc-300 font-medium">Margins (mm)</label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={marginMm}
                  onChange={(e) => setMarginMm(Math.max(0, Math.min(40, Number(e.target.value) || 0)))}
                  className="w-full px-2.5 py-1.5 rounded font-mono bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="block mb-1 text-slate-600 dark:text-zinc-300 font-medium">Copies</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={copies}
                  onChange={(e) => setCopies(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                  className="w-full px-2.5 py-1.5 rounded font-mono bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-slate-600 dark:text-zinc-300 font-medium">Scaling</label>
              <select
                value={scaleMode}
                onChange={(e) => setScaleMode(e.target.value as ScaleMode)}
                className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              >
                <option value="actual">Actual Size ({imageDpi} DPI)</option>
                <option value="fit">Fit to Page</option>
                <option value="fill">Fill Page</option>
                <option value="custom">Custom Percentage</option>
              </select>
              {scaleMode === 'custom' && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="range"
                    min={10}
                    max={300}
                    value={customScale}
                    onChange={(e) => setCustomScale(Number(e.target.value))}
                    className="studio-slider flex-1"
                  />
                  <span className="font-mono w-10 text-right">{customScale}%</span>
                </div>
              )}
            </div>

            <div className="text-[11px] text-slate-500 dark:text-zinc-400 pt-2 border-t border-slate-200 dark:border-zinc-700 font-mono tabular-nums">
              Sheet: {pageMmW} × {pageMmH} mm · Output: 300 DPI
            </div>
          </div>

          {/* Preview Stage */}
          <div className="flex-1 bg-slate-200 dark:bg-[#141518] flex flex-col items-center justify-center p-6 overflow-auto">
            <canvas
              ref={previewRef}
              className="bg-white shadow-2xl border border-slate-300 dark:border-zinc-700 max-w-full max-h-full w-auto h-auto"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-[#1c1e22] shrink-0">
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 rounded text-xs font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handlePrint}
            disabled={printing}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded text-xs font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {printing ? 'Preparing…' : 'Print High-Quality Sheet'}
          </button>
        </div>
      </div>
    </div>
  );
};
