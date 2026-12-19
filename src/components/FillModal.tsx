import React, { useState } from 'react';
import { X } from 'lucide-react';

export type FillContents = 'foreground' | 'background' | 'color' | 'black' | 'gray50' | 'white' | 'transparent';

export interface FillOptions {
  contents: FillContents;
  customColor: string;
  blendMode: GlobalCompositeOperation;
  opacity: number; // 1 to 100
  preserveTransparency: boolean;
}

interface FillModalProps {
  foregroundColor: string;
  hasSelection: boolean;
  onClose: () => void;
  onApply: (options: FillOptions) => void;
}

export const FillModal: React.FC<FillModalProps> = ({
  foregroundColor,
  hasSelection,
  onClose,
  onApply,
}) => {
  const [contents, setContents] = useState<FillContents>('foreground');
  const [customColor, setCustomColor] = useState<string>(foregroundColor || '#1D6FB8');
  const [blendMode, setBlendMode] = useState<GlobalCompositeOperation>('source-over');
  const [opacity, setOpacity] = useState<number>(100);
  const [preserveTransparency, setPreserveTransparency] = useState<boolean>(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApply({ contents, customColor, blendMode, opacity, preserveTransparency });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 select-none">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[360px] rounded-[2px] border border-slate-400 dark:border-[#1c1c1c] shadow-[0_14px_36px_rgba(0,0,0,0.5)] overflow-hidden bg-white dark:bg-[#323232] text-[#1e1e1e] dark:text-[#e6e6e6]"
      >
        {/* Title Bar */}
        <div className="h-8 px-3 bg-slate-100 dark:bg-[#f0f0f0] border-b border-slate-300 dark:border-[#c8c8c8] flex items-center justify-between text-[#1f1f1f]">
          <span className="text-[12px] font-normal">Fill</span>
          <button type="button" onClick={onClose} className="p-1 text-[#444] hover:text-black cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-[12px]">
          <div className="text-[11px] text-slate-600 dark:text-[#b8b8b8]">
            {hasSelection ? 'Fills the active selection area.' : 'Fills the entire canvas.'}
          </div>

          {/* Contents */}
          <fieldset className="border border-slate-300 dark:border-[#4c4c4c] rounded-[2px] p-3 space-y-2.5">
            <legend className="px-1 text-[11px] text-slate-700 dark:text-[#cfcfcf]">Contents</legend>
            <div className="flex items-center gap-2.5">
              <label className="w-16 text-right text-[11px] text-slate-600 dark:text-[#cfcfcf]">Use:</label>
              <select
                value={contents}
                onChange={(e) => setContents(e.target.value as FillContents)}
                className="flex-1 px-2 py-1 rounded-[2px] bg-white dark:bg-[#222] border border-slate-300 dark:border-[#555] text-slate-900 dark:text-white focus:outline-none focus:border-[#1473e6]"
              >
                <option value="foreground">Foreground Color ({foregroundColor.toUpperCase()})</option>
                <option value="background">Background Color (White)</option>
                <option value="color">Color...</option>
                <option value="black">Black</option>
                <option value="gray50">50% Gray</option>
                <option value="white">White</option>
                <option value="transparent">Clear (Transparent)</option>
              </select>
            </div>

            {contents === 'color' && (
              <div className="flex items-center gap-2.5 pl-[74px]">
                <input
                  type="color"
                  value={customColor}
                  onChange={(e) => setCustomColor(e.target.value.toUpperCase())}
                  className="w-9 h-7 rounded-[2px] border border-slate-400 dark:border-[#666] bg-transparent cursor-pointer"
                />
                <span className="text-[11px] tabular-nums">{customColor.toUpperCase()}</span>
              </div>
            )}
          </fieldset>

          {/* Blending */}
          <fieldset className="border border-slate-300 dark:border-[#4c4c4c] rounded-[2px] p-3 space-y-2.5">
            <legend className="px-1 text-[11px] text-slate-700 dark:text-[#cfcfcf]">Blending</legend>
            <div className="flex items-center gap-2.5">
              <label className="w-16 text-right text-[11px] text-slate-600 dark:text-[#cfcfcf]">Mode:</label>
              <select
                value={blendMode}
                disabled={contents === 'transparent'}
                onChange={(e) => setBlendMode(e.target.value as GlobalCompositeOperation)}
                className="flex-1 px-2 py-1 rounded-[2px] bg-white dark:bg-[#222] border border-slate-300 dark:border-[#555] text-slate-900 dark:text-white disabled:opacity-45"
              >
                <option value="source-over">Normal</option>
                <option value="multiply">Multiply</option>
                <option value="screen">Screen</option>
                <option value="overlay">Overlay</option>
                <option value="darken">Darken</option>
                <option value="lighten">Lighten</option>
              </select>
            </div>

            <div className="flex items-center gap-2.5">
              <label className="w-16 text-right text-[11px] text-slate-600 dark:text-[#cfcfcf]">Opacity:</label>
              <input
                type="range"
                min={1}
                max={100}
                value={opacity}
                disabled={contents === 'transparent'}
                onChange={(e) => setOpacity(Number(e.target.value))}
                className="studio-slider flex-1 disabled:opacity-45"
              />
              <span className="w-10 text-right text-[11px] tabular-nums">{opacity}%</span>
            </div>

            <label className="flex items-center gap-2 pl-[74px] text-[11px] text-slate-700 dark:text-[#d8d8d8] cursor-pointer">
              <input
                type="checkbox"
                checked={preserveTransparency}
                disabled={contents === 'transparent'}
                onChange={(e) => setPreserveTransparency(e.target.checked)}
                className="accent-[#1473e6]"
              />
              Preserve Transparency
            </label>
          </fieldset>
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
