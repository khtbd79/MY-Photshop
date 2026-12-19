import React, { useState } from 'react';
import { X, Lock, Unlock } from 'lucide-react';
import type { DimensionUnit } from '../types';
import { fromPixels, toPixels } from '../image-engine/units';

interface ResizeModalProps {
  currentWidth: number;
  currentHeight: number;
  currentDpi: number;
  onClose: () => void;
  onApply: (newWidthPx: number, newHeightPx: number, newDpi: number) => void;
}

export const ResizeModal: React.FC<ResizeModalProps> = ({
  currentWidth,
  currentHeight,
  currentDpi,
  onClose,
  onApply,
}) => {
  const aspect = currentWidth / Math.max(1, currentHeight);
  const [unit, setUnit] = useState<DimensionUnit>('px');
  const [dpi, setDpi] = useState(currentDpi);
  const [widthVal, setWidthVal] = useState(currentWidth);
  const [heightVal, setHeightVal] = useState(currentHeight);
  const [lockRatio, setLockRatio] = useState(true);

  const handleUnitChange = (nextUnit: DimensionUnit) => {
    const pxW = toPixels(widthVal, unit, dpi);
    const pxH = toPixels(heightVal, unit, dpi);
    setUnit(nextUnit);
    setWidthVal(fromPixels(pxW, nextUnit, dpi));
    setHeightVal(fromPixels(pxH, nextUnit, dpi));
  };

  const handleWidthChange = (val: number) => {
    setWidthVal(val);
    if (lockRatio && val > 0) {
      const pxW = toPixels(val, unit, dpi);
      const pxH = Math.max(1, Math.round(pxW / aspect));
      setHeightVal(fromPixels(pxH, unit, dpi));
    }
  };

  const handleHeightChange = (val: number) => {
    setHeightVal(val);
    if (lockRatio && val > 0) {
      const pxH = toPixels(val, unit, dpi);
      const pxW = Math.max(1, Math.round(pxH * aspect));
      setWidthVal(fromPixels(pxW, unit, dpi));
    }
  };

  const outPxW = Math.min(6000, toPixels(widthVal, unit, dpi));
  const outPxH = Math.min(6000, toPixels(heightVal, unit, dpi));

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white dark:bg-[#222428] border border-slate-300 dark:border-zinc-700 rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-zinc-700">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Resize Image</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-xs">
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">
            Current: {currentWidth} × {currentHeight} px ({currentDpi} DPI)
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block mb-1 text-slate-600 dark:text-zinc-300">Width</label>
              <input
                type="number"
                step="any"
                min={1}
                value={widthVal}
                onChange={(e) => handleWidthChange(Number(e.target.value) || 1)}
                className="w-full px-2.5 py-1.5 rounded font-mono bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
            </div>

            <button
              type="button"
              onClick={() => setLockRatio(!lockRatio)}
              title={lockRatio ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
              className={`p-2 rounded border cursor-pointer ${
                lockRatio
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border-slate-300 dark:border-zinc-700'
              }`}
            >
              {lockRatio ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>

            <div className="flex-1">
              <label className="block mb-1 text-slate-600 dark:text-zinc-300">Height</label>
              <input
                type="number"
                step="any"
                min={1}
                value={heightVal}
                onChange={(e) => handleHeightChange(Number(e.target.value) || 1)}
                className="w-full px-2.5 py-1.5 rounded font-mono bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block mb-1 text-slate-600 dark:text-zinc-300">Unit</label>
              <select
                value={unit}
                onChange={(e) => handleUnitChange(e.target.value as DimensionUnit)}
                className="w-full px-2 py-1.5 rounded bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              >
                <option value="px">Pixels (px)</option>
                <option value="mm">Millimeters (mm)</option>
                <option value="cm">Centimeters (cm)</option>
                <option value="in">Inches (in)</option>
              </select>
            </div>
            <div>
              <label className="block mb-1 text-slate-600 dark:text-zinc-300">Resolution (DPI)</label>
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

          <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-zinc-300">
            New size: {outPxW} × {outPxH} px @ {dpi} DPI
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
            onClick={() => onApply(outPxW, outPxH, dpi)}
            className="px-4 py-1.5 rounded text-xs font-medium bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
          >
            Apply Resize
          </button>
        </div>
      </div>
    </div>
  );
};
