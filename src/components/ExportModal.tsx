import React, { useEffect, useState } from 'react';
import { X, Download } from 'lucide-react';
import type { ImageFormat } from '../types';
import { exportCanvasToBlob, saveBlobToDisk } from '../image-engine/exportUtils';
import { formatBytes, getExtensionForMime } from '../image-engine/units';

interface ExportModalProps {
  canvas: HTMLCanvasElement;
  defaultFileName: string;
  defaultFormat: ImageFormat;
  defaultQuality: number;
  defaultDpi: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  canvas,
  defaultFileName,
  defaultFormat,
  defaultQuality,
  defaultDpi,
  onClose,
  onSaved,
}) => {
  const [fileName, setFileName] = useState(defaultFileName.replace(/\.[^.]+$/, '') || 'edited-photo');
  const [format, setFormat] = useState<ImageFormat>(defaultFormat);
  const [quality, setQuality] = useState(defaultQuality);
  const [dpi, setDpi] = useState(defaultDpi);
  const [estSize, setEstSize] = useState<string>('Calculating…');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    exportCanvasToBlob(canvas, format, quality, dpi)
      .then((blob) => {
        if (active) setEstSize(formatBytes(blob.size));
      })
      .catch(() => {
        if (active) setEstSize('—');
      });
    return () => {
      active = false;
    };
  }, [canvas, format, quality, dpi]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const blob = await exportCanvasToBlob(canvas, format, quality, dpi);
      const res = await saveBlobToDisk(blob, fileName, format);
      if (res.saved) {
        onSaved(`Saved ${fileName}.${getExtensionForMime(format)} (${formatBytes(blob.size)})`);
        onClose();
      }
    } catch {
      onSaved('Export failed. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#222428] border border-slate-300 dark:border-zinc-700 rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-zinc-700">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Save / Export Image</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          <div>
            <label className="block mb-1 text-slate-600 dark:text-zinc-300">File Name</label>
            <div className="flex">
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-l bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
              <span className="px-2.5 py-1.5 rounded-r bg-slate-200 dark:bg-zinc-800 border border-l-0 border-slate-300 dark:border-zinc-700 font-mono text-slate-700 dark:text-zinc-300">
                .{getExtensionForMime(format)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 text-slate-600 dark:text-zinc-300">Format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as ImageFormat)}
                className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              >
                <option value="image/jpeg">JPEG</option>
                <option value="image/png">PNG</option>
                <option value="application/pdf">PDF</option>
              </select>
            </div>
            <div>
              <label className="block mb-1 text-slate-600 dark:text-zinc-300">Embedded DPI</label>
              <input
                type="number"
                min={72}
                max={600}
                value={dpi}
                onChange={(e) => setDpi(Math.max(72, Math.min(600, Number(e.target.value) || 300)))}
                className="w-full px-2.5 py-1.5 rounded font-mono bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
            </div>
          </div>

          {(format === 'image/jpeg' || format === 'application/pdf') && (
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-zinc-300">Quality</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-zinc-100">{quality}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="studio-slider w-full block"
              />
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-zinc-700/80 text-[11px] text-slate-500 dark:text-zinc-400">
            <span className="font-mono tabular-nums">
              {canvas.width} × {canvas.height} px · {dpi} DPI
            </span>
            <span className="font-mono tabular-nums">Estimated size: {estSize}</span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-[#1c1e22]">
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded text-xs font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded text-xs font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {saving ? 'Exporting…' : 'Save File'}
          </button>
        </div>
      </div>
    </div>
  );
};
