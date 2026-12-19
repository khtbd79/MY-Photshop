import React, { useState } from 'react';
import { X, FileText } from 'lucide-react';
import type { DimensionUnit } from '../types';
import { toPixels } from '../image-engine/units';

interface NewDocModalProps {
  defaultDpi: number;
  onClose: () => void;
  onCreate: (widthPx: number, heightPx: number, dpi: number, bgHex: string, name: string) => void;
}

interface DocPreset {
  id: string;
  label: string;
  w: number;
  h: number;
  unit: DimensionUnit;
  dpi: number;
  subtitle: string;
  category: 'default' | 'photo' | 'print';
}

const DEFAULT_PRESETS: DocPreset[] = [
  {
    id: 'default-4x6',
    label: '4 × 6',
    w: 4,
    h: 6,
    unit: 'in',
    dpi: 300,
    subtitle: '4 × 6 in @ 300 ppi',
    category: 'default',
  },
  {
    id: 'default-8x11',
    label: '8 × 11',
    w: 8,
    h: 11,
    unit: 'in',
    dpi: 300,
    subtitle: '8 × 11 in @ 300 ppi',
    category: 'default',
  },
  {
    id: 'default-8x14',
    label: '8 × 14',
    w: 8,
    h: 14,
    unit: 'in',
    dpi: 300,
    subtitle: '8 × 14 in @ 300 ppi',
    category: 'default',
  },
];

const EXTRA_PRESETS: DocPreset[] = [
  { id: 'photo-passport', label: 'Passport', w: 45, h: 55, unit: 'mm', dpi: 300, subtitle: '45 × 55 mm @ 300 ppi', category: 'photo' },
  { id: 'photo-5x7', label: '5 × 7', w: 5, h: 7, unit: 'in', dpi: 300, subtitle: '5 × 7 in @ 300 ppi', category: 'photo' },
  { id: 'photo-sig', label: 'Signature', w: 300, h: 80, unit: 'px', dpi: 300, subtitle: '300 × 80 px @ 300 ppi', category: 'photo' },
  { id: 'print-a4', label: 'A4', w: 210, h: 297, unit: 'mm', dpi: 300, subtitle: '210 × 297 mm @ 300 ppi', category: 'print' },
  { id: 'print-letter', label: 'Letter', w: 8.5, h: 11, unit: 'in', dpi: 300, subtitle: '8.5 × 11 in @ 300 ppi', category: 'print' },
  { id: 'print-legal', label: 'Legal', w: 8.5, h: 14, unit: 'in', dpi: 300, subtitle: '8.5 × 14 in @ 300 ppi', category: 'print' },
];

const ALL_PRESETS = [...DEFAULT_PRESETS, ...EXTRA_PRESETS];

export const NewDocModal: React.FC<NewDocModalProps> = ({ defaultDpi, onClose, onCreate }) => {
  const initial = DEFAULT_PRESETS[0];
  const [tab, setTab] = useState<'default' | 'photo' | 'print'>('default');
  const [selectedId, setSelectedId] = useState<string>(initial.id);
  const [name, setName] = useState('Untitled-1');
  const [width, setWidth] = useState<number>(initial.w);
  const [height, setHeight] = useState<number>(initial.h);
  const [unit, setUnit] = useState<DimensionUnit>(initial.unit);
  const [dpi, setDpi] = useState<number>(defaultDpi || initial.dpi);
  const [bgMode, setBgMode] = useState<string>('#FFFFFF');
  const [customColor, setCustomColor] = useState<string>('#FFFFFF');

  const activeBgHex = bgMode === 'custom' ? customColor : bgMode;
  const isLandscape = width > height;
  const pxW = toPixels(width, unit, dpi);
  const pxH = toPixels(height, unit, dpi);

  const visiblePresets = ALL_PRESETS.filter((p) => p.category === tab);

  const applyPreset = (p: DocPreset) => {
    setSelectedId(p.id);
    setWidth(p.w);
    setHeight(p.h);
    setUnit(p.unit);
    setDpi(p.dpi);
  };

  const setOrientation = (target: 'portrait' | 'landscape') => {
    if (target === 'portrait' && width > height) {
      setWidth(height);
      setHeight(width);
    } else if (target === 'landscape' && height > width) {
      setWidth(height);
      setHeight(width);
    }
  };

  const handleCreate = (overridePreset?: DocPreset) => {
    const w = overridePreset ? toPixels(overridePreset.w, overridePreset.unit, overridePreset.dpi) : pxW;
    const h = overridePreset ? toPixels(overridePreset.h, overridePreset.unit, overridePreset.dpi) : pxH;
    const resDpi = overridePreset ? overridePreset.dpi : dpi;
    onCreate(Math.min(6000, w), Math.min(6000, h), resDpi, activeBgHex, name.trim() || 'Untitled-1');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleCreate();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 select-none">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[780px] rounded-[2px] border border-slate-400 dark:border-[#1c1c1c] shadow-[0_18px_48px_rgba(0,0,0,0.55)] overflow-hidden bg-white dark:bg-[#2c2c2c]"
      >
        {/* Photoshop-style Light Title Bar */}
        <div className="h-8 px-3 bg-slate-100 dark:bg-[#f3f3f3] border-b border-slate-300 dark:border-[#c8c8c8] flex items-center justify-between text-[#1f1f1f]">
          <span className="text-[12px] font-normal">New Document</span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#444] hover:text-black cursor-pointer"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Category Tabs Bar */}
        <div className="h-10 px-5 bg-slate-200 dark:bg-[#323232] border-b border-slate-300 dark:border-[#242424] flex items-center gap-6 text-[12px]">
          {(
            [
              { id: 'default', label: 'Default' },
              { id: 'photo', label: 'Photo' },
              { id: 'print', label: 'Print' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-full px-1 border-b-2 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-[#1473e6] text-slate-900 dark:text-white font-medium'
                  : 'border-transparent text-slate-600 dark:text-[#bdbdbd] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Two-Column Photoshop New Document Body */}
        <div className="flex flex-col md:flex-row min-h-[360px]">
          {/* Left: Preset Cards Grid */}
          <div className="flex-1 bg-slate-50 dark:bg-[#2c2c2c] p-5 border-b md:border-b-0 md:border-r border-slate-300 dark:border-[#222]">
            <div className="text-[11px] font-medium text-slate-500 dark:text-[#b5b5b5] mb-3 tracking-wide">
              {tab === 'default'
                ? 'Default Pages (3)'
                : tab === 'photo'
                ? 'Photo Presets (3)'
                : 'Print Presets (3)'}
            </div>

            <div className="grid grid-cols-3 gap-3">
              {visiblePresets.map((p) => {
                const isSelected = selectedId === p.id;
                // Proportional mini page preview matching preset aspect ratio
                const ratio = p.w / Math.max(1, p.h);
                const iconW = ratio >= 1 ? 42 : Math.max(24, Math.round(42 * ratio));
                const iconH = ratio >= 1 ? Math.max(20, Math.round(42 / ratio)) : 46;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p)}
                    onDoubleClick={() => handleCreate(p)}
                    className={`h-[132px] px-2 py-3 rounded-[2px] flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer border ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-[#3a3a3a] border-[#1473e6] ring-1 ring-[#1473e6]'
                        : 'bg-white dark:bg-[#383838] border-slate-300 dark:border-[#454545] hover:bg-slate-100 dark:hover:bg-[#404040]'
                    }`}
                  >
                    <div
                      className="flex items-center justify-center border border-slate-400 dark:border-[#787878] bg-slate-100/70 dark:bg-[#2f2f2f] text-slate-500 dark:text-[#8f8f8f]"
                      style={{ width: iconW, height: iconH }}
                    >
                      <FileText className="w-4 h-4 opacity-75" />
                    </div>
                    <div className="text-center leading-tight">
                      <div className="text-[12px] font-medium text-slate-900 dark:text-[#f0f0f0]">{p.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-[#b8b8b8] mt-0.5 tabular-nums">
                        {p.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 text-[11px] text-slate-500 dark:text-[#9c9c9c]">
              Click a page to preview its dimensions on the right, or double-click to create immediately.
            </div>
          </div>

          {/* Right: Preset Details Panel */}
          <div className="w-full md:w-[270px] bg-slate-100 dark:bg-[#292929] p-4 flex flex-col justify-between gap-4 text-[12px]">
            <div className="space-y-3.5">
              <div className="text-[11px] font-medium text-slate-600 dark:text-[#c7c7c7] tracking-wide">
                Preset Details
              </div>

              <div>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full pb-1 bg-transparent border-b border-slate-400 dark:border-[#555] text-[13px] text-slate-900 dark:text-white focus:outline-none focus:border-[#1473e6]"
                />
              </div>

              <div className="grid grid-cols-[78px_1fr] gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-[#b8b8b8] mb-1">Width</label>
                  <input
                    type="number"
                    step="any"
                    min={0.1}
                    value={width}
                    onChange={(e) => {
                      setSelectedId('custom');
                      setWidth(Math.max(0.1, Number(e.target.value) || 1));
                    }}
                    className="w-full px-2 py-1 rounded-[2px] tabular-nums bg-white dark:bg-[#1e1e1e] border border-slate-300 dark:border-[#4c4c4c] text-slate-900 dark:text-white focus:outline-none focus:border-[#1473e6]"
                  />
                </div>
                <select
                  value={unit}
                  onChange={(e) => {
                    setSelectedId('custom');
                    setUnit(e.target.value as DimensionUnit);
                  }}
                  className="w-full px-2 py-1 rounded-[2px] bg-white dark:bg-[#1e1e1e] border border-slate-300 dark:border-[#4c4c4c] text-slate-900 dark:text-white focus:outline-none focus:border-[#1473e6]"
                >
                  <option value="in">Inches</option>
                  <option value="px">Pixels</option>
                  <option value="mm">Millimeters</option>
                  <option value="cm">Centimeters</option>
                </select>
              </div>

              <div className="grid grid-cols-[78px_1fr] gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-[#b8b8b8] mb-1">Height</label>
                  <input
                    type="number"
                    step="any"
                    min={0.1}
                    value={height}
                    onChange={(e) => {
                      setSelectedId('custom');
                      setHeight(Math.max(0.1, Number(e.target.value) || 1));
                    }}
                    className="w-full px-2 py-1 rounded-[2px] tabular-nums bg-white dark:bg-[#1e1e1e] border border-slate-300 dark:border-[#4c4c4c] text-slate-900 dark:text-white focus:outline-none focus:border-[#1473e6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-[#b8b8b8] mb-1">Orientation</label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setOrientation('portrait')}
                      title="Portrait"
                      className={`w-7 h-7 rounded-[2px] flex items-center justify-center border cursor-pointer ${
                        !isLandscape
                          ? 'bg-[#1473e6]/20 border-[#1473e6]'
                          : 'bg-white dark:bg-[#343434] border-slate-300 dark:border-[#555]'
                      }`}
                    >
                      <span className="w-2.5 h-3.5 border border-current text-slate-800 dark:text-white block" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrientation('landscape')}
                      title="Landscape"
                      className={`w-7 h-7 rounded-[2px] flex items-center justify-center border cursor-pointer ${
                        isLandscape
                          ? 'bg-[#1473e6]/20 border-[#1473e6]'
                          : 'bg-white dark:bg-[#343434] border-slate-300 dark:border-[#555]'
                      }`}
                    >
                      <span className="w-3.5 h-2.5 border border-current text-slate-800 dark:text-white block" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-[78px_1fr] gap-2.5 items-end">
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-[#b8b8b8] mb-1">Resolution</label>
                  <input
                    type="number"
                    min={72}
                    max={600}
                    value={dpi}
                    onChange={(e) => setDpi(Math.max(72, Math.min(600, Number(e.target.value) || 300)))}
                    className="w-full px-2 py-1 rounded-[2px] tabular-nums bg-white dark:bg-[#1e1e1e] border border-slate-300 dark:border-[#4c4c4c] text-slate-900 dark:text-white focus:outline-none focus:border-[#1473e6]"
                  />
                </div>
                <div className="px-2 py-1 rounded-[2px] bg-slate-200/70 dark:bg-[#222] border border-slate-300 dark:border-[#444] text-slate-700 dark:text-[#cfcfcf]">
                  Pixels/Inch
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-[#b8b8b8] mb-1">Background Contents</label>
                <div className="flex items-center gap-2">
                  <select
                    value={bgMode}
                    onChange={(e) => setBgMode(e.target.value)}
                    className="flex-1 px-2 py-1 rounded-[2px] bg-white dark:bg-[#1e1e1e] border border-slate-300 dark:border-[#4c4c4c] text-slate-900 dark:text-white focus:outline-none focus:border-[#1473e6]"
                  >
                    <option value="#FFFFFF">White</option>
                    <option value="#000000">Black</option>
                    <option value="#1D6FB8">Passport Blue</option>
                    <option value="#C92A2A">Studio Red</option>
                    <option value="transparent">Transparent</option>
                    <option value="custom">Custom</option>
                  </select>
                  <input
                    type="color"
                    disabled={bgMode === 'transparent'}
                    value={bgMode === 'transparent' ? '#FFFFFF' : activeBgHex}
                    onChange={(e) => {
                      setBgMode('custom');
                      setCustomColor(e.target.value.toUpperCase());
                    }}
                    className="w-7 h-7 rounded-[2px] border border-slate-400 dark:border-[#666] bg-transparent cursor-pointer disabled:opacity-40 shrink-0"
                  />
                </div>
              </div>

              <div className="text-[11px] tabular-nums text-slate-500 dark:text-[#a8a8a8] pt-1">
                Output: {pxW} × {pxH} px @ {dpi} ppi
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-300 dark:border-[#3b3b3b]">
              <button
                type="submit"
                className="px-5 py-1.5 rounded-full text-[12px] font-medium bg-[#1473e6] text-white hover:bg-[#0d66d0] cursor-pointer"
              >
                Create
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-1.5 rounded-full text-[12px] font-medium bg-transparent border border-slate-400 dark:border-[#787878] text-slate-800 dark:text-[#e5e5e5] hover:bg-slate-200 dark:hover:bg-[#3a3a3a] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
