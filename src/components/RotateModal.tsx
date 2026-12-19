import React, { useState } from 'react';
import { X } from 'lucide-react';

interface RotateModalProps {
  onClose: () => void;
  onApply: (angleDeg: number, bgHex: string) => void;
}

export const RotateModal: React.FC<RotateModalProps> = ({ onClose, onApply }) => {
  const [angle, setAngle] = useState<number>(15);
  const [direction, setDirection] = useState<'cw' | 'ccw'>('cw');
  const [bgHex, setBgHex] = useState<string>('transparent');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safeAngle = Math.max(-360, Math.min(360, angle || 0));
    onApply(direction === 'cw' ? safeAngle : -safeAngle, bgHex);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 select-none">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[320px] rounded-[2px] border border-slate-400 dark:border-[#1c1c1c] shadow-[0_14px_36px_rgba(0,0,0,0.5)] overflow-hidden bg-white dark:bg-[#323232] text-[#1e1e1e] dark:text-[#e6e6e6]"
      >
        <div className="h-8 px-3 bg-slate-100 dark:bg-[#f0f0f0] border-b border-slate-300 dark:border-[#c8c8c8] flex items-center justify-between text-[#1f1f1f]">
          <span className="text-[12px] font-normal">Rotate Canvas</span>
          <button type="button" onClick={onClose} className="p-1 text-[#444] hover:text-black cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-[12px]">
          <div className="flex items-center gap-2.5">
            <label className="w-16 text-right text-[11px] text-slate-600 dark:text-[#cfcfcf]">Angle:</label>
            <input
              type="number"
              step="any"
              min={-360}
              max={360}
              value={angle}
              onChange={(e) => setAngle(Number(e.target.value))}
              className="w-24 px-2 py-1 rounded-[2px] tabular-nums bg-white dark:bg-[#222] border border-slate-300 dark:border-[#555] text-slate-900 dark:text-white focus:outline-none focus:border-[#1473e6]"
            />
            <span className="text-[11px] text-slate-600 dark:text-[#cfcfcf]">° degrees</span>
          </div>

          <div className="flex items-center gap-4 pl-[74px] text-[11px]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="rotDir"
                checked={direction === 'cw'}
                onChange={() => setDirection('cw')}
                className="accent-[#1473e6]"
              />
              CW
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="rotDir"
                checked={direction === 'ccw'}
                onChange={() => setDirection('ccw')}
                className="accent-[#1473e6]"
              />
              CCW
            </label>
          </div>

          <div className="flex items-center gap-2.5">
            <label className="w-16 text-right text-[11px] text-slate-600 dark:text-[#cfcfcf]">Corners:</label>
            <select
              value={bgHex}
              onChange={(e) => setBgHex(e.target.value)}
              className="flex-1 px-2 py-1 rounded-[2px] bg-white dark:bg-[#222] border border-slate-300 dark:border-[#555] text-slate-900 dark:text-white"
            >
              <option value="transparent">Transparent</option>
              <option value="#FFFFFF">White</option>
              <option value="#000000">Black</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-300 dark:border-[#242424] bg-slate-100 dark:bg-[#292929]">
          <button
            type="submit"
            className="px-5 py-1 rounded-full text-[12px] font-medium bg-[#1473e6] text-white hover:bg-[#0d66d0] cursor-pointer"
          >
            OK
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1 rounded-full text-[12px] font-medium bg-transparent border border-slate-400 dark:border-[#787878] text-slate-800 dark:text-[#e5e5e5] hover:bg-slate-200 dark:hover:bg-[#3a3a3a] cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};
