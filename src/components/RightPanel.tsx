import React from 'react';
import {
  RotateCcw,
  Check,
  Wand2,
  Trash2,
  Layers,
} from 'lucide-react';
import type {
  BrushSettings,
  CanvasOverlay,
  ContentAwareMoveMode,
  CropRect,
  HealingBlendMode,
  HealingMode,
  HealingSettings,
  ImageAdjustments,
  MarqueeMode,
  MarqueeOp,
  MarqueeSettings,
  MarqueeStyle,
  PatchToolMode,
  SpotHealingType,
  ToningMode,
  ToningRange,
  ToningSettings,
  ToolId,
} from '../types';
import {
  BurnIcon,
  ContentAwareMoveIcon,
  DodgeIcon,
  EllipseMarqueeIcon,
  HealingBrushIcon,
  PatchIcon,
  RectMarqueeIcon,
  RedEyeIcon,
  SingleColMarqueeIcon,
  SingleRowMarqueeIcon,
  SpongeIcon,
  SpotHealingIcon,
} from './LeftToolPanel';
import { areAdjustmentsNeutral } from '../image-engine/filters';
import { fromPixels, getShortFormatLabel } from '../image-engine/units';

interface RightPanelProps {
  hasImage: boolean;
  colorMode: 'rgb' | 'cmyk';
  width: number;
  height: number;
  dpi: number;
  mimeType: string;
  activeTool: ToolId;
  adjustments: ImageAdjustments;
  brushSettings: BrushSettings;
  toningSettings: ToningSettings;
  healingSettings: HealingSettings;
  marqueeSettings: MarqueeSettings;
  selectionBounds: CropRect | null;
  cropRect: CropRect | null;
  cropAspect: number | null;
  overlays: CanvasOverlay[];
  selectedOverlayId: string | null;
  sampledHex: string | null;
  onChangeAdjustment: <K extends keyof ImageAdjustments>(key: K, value: ImageAdjustments[K]) => void;
  onCommitAdjustments: () => void;
  onResetAdjustments: () => void;
  onResetToOriginal: () => void;
  onAutoBrightness: () => void;
  onAutoContrast: () => void;
  onAutoColor: () => void;
  onChangeBrush: (patch: Partial<BrushSettings>) => void;
  onChangeToning: (patch: Partial<ToningSettings>) => void;
  onChangeHealing: (patch: Partial<HealingSettings>) => void;
  onChangeMarquee: (patch: Partial<MarqueeSettings>) => void;
  onSelectAll: () => void;
  onInvertSelection: () => void;
  onDeselect: () => void;
  onCropToSelection: () => void;
  onOpenFill: () => void;
  onClearSelection: () => void;
  onSelectTool: (tool: ToolId) => void;
  onChangeCropAspect: (aspect: number | null) => void;
  onApplyCrop: () => void;
  onOpenResize: () => void;
  onUpdateOverlay: (id: string, patch: Partial<CanvasOverlay>, commitHistory?: boolean) => void;
  onDeleteOverlay: (id: string) => void;
  onFlattenOverlays: () => void;
  onSelectOverlay: (id: string | null) => void;
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  trackBg?: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = React.memo(({ label, value, min, max, step = 1, suffix = '', trackBg, onChange }) => (
  <div className="space-y-0.5">
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-slate-600 dark:text-zinc-300">{label}</span>
      <span className="tabular-nums text-slate-800 dark:text-zinc-200">
        {value > 0 && min < 0 ? `+${value}` : value}
        {suffix}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      style={trackBg ? ({ '--slider-track-bg': trackBg } as React.CSSProperties) : undefined}
      className="studio-slider w-full block"
    />
  </div>
));

export const RightPanel: React.FC<RightPanelProps> = React.memo(({
  hasImage,
  colorMode,
  width,
  height,
  dpi,
  mimeType,
  activeTool,
  adjustments,
  brushSettings,
  toningSettings,
  healingSettings,
  marqueeSettings,
  selectionBounds,
  cropRect,
  cropAspect,
  overlays,
  selectedOverlayId,
  sampledHex,
  onChangeAdjustment,
  onCommitAdjustments,
  onResetAdjustments,
  onResetToOriginal,
  onAutoBrightness,
  onAutoContrast,
  onAutoColor,
  onChangeBrush,
  onChangeToning,
  onChangeHealing,
  onChangeMarquee,
  onSelectAll,
  onInvertSelection,
  onDeselect,
  onCropToSelection,
  onOpenFill,
  onClearSelection,
  onSelectTool,
  onChangeCropAspect,
  onApplyCrop,
  onOpenResize,
  onUpdateOverlay,
  onDeleteOverlay,
  onFlattenOverlays,
  onSelectOverlay,
}) => {
  const isNeutral = areAdjustmentsNeutral(adjustments);
  const selectedOverlay = overlays.find((o) => o.id === selectedOverlayId) || null;

  const sectionClass = 'px-3.5 py-3 border-b border-slate-200 dark:border-[#242424] space-y-2.5';
  const headingClass = 'text-[12px] font-medium text-slate-800 dark:text-[#e6e6e6] tracking-[0.01em]';

  return (
    <aside className="w-[276px] bg-slate-50 dark:bg-[#323232] border-l border-slate-300 dark:border-[#1f1f1f] overflow-y-auto studio-scroll shrink-0 select-none">
      {/* Image Properties */}
      <section className={sectionClass}>
        <div className="flex items-center justify-between">
          <h2 className={headingClass}>Image Properties</h2>
          {hasImage && (
            <button
              onClick={onOpenResize}
              className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Resize
            </button>
          )}
        </div>
        {hasImage ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-zinc-400">Width</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{width} px</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-zinc-400">Height</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{height} px</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-zinc-400">Print Size</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">
                {fromPixels(width, 'mm', dpi)}×{fromPixels(height, 'mm', dpi)} mm
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-zinc-400">Resolution</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">
                {dpi} DPI · {getShortFormatLabel(mimeType)}
              </span>
            </div>
            <div className="flex justify-between col-span-2 pt-0.5">
              <span className="text-slate-500 dark:text-zinc-400">Color Mode</span>
              <span className="tabular-nums font-medium text-slate-800 dark:text-zinc-100">
                {colorMode === 'cmyk' ? 'CMYK Color (8-bit)' : 'RGB Color (8-bit)'}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
            Open an image or create a blank canvas to edit properties and adjustments.
          </p>
        )}
      </section>

      {/* Tool-Specific Settings */}
      {hasImage &&
        (activeTool === 'rectMarquee' ||
          activeTool === 'ellipseMarquee' ||
          activeTool === 'singleRowMarquee' ||
          activeTool === 'singleColMarquee') && (
          <section className={sectionClass}>
            <div className="flex items-center justify-between">
              <h2 className={headingClass}>
                {activeTool === 'rectMarquee'
                  ? 'Rectangular Marquee'
                  : activeTool === 'ellipseMarquee'
                  ? 'Elliptical Marquee'
                  : activeTool === 'singleRowMarquee'
                  ? 'Single Row Marquee'
                  : 'Single Column Marquee'}
              </h2>
              <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500">Shortcut: M</span>
            </div>

            {/* 4-Tool Marquee Sub-switcher */}
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'rectMarquee', title: 'Rectangular Marquee (M)', Icon: RectMarqueeIcon },
                  { id: 'ellipseMarquee', title: 'Elliptical Marquee (M)', Icon: EllipseMarqueeIcon },
                  { id: 'singleRowMarquee', title: 'Single Row Marquee', Icon: SingleRowMarqueeIcon },
                  { id: 'singleColMarquee', title: 'Single Column Marquee', Icon: SingleColMarqueeIcon },
                ] as Array<{ id: MarqueeMode; title: string; Icon: React.ComponentType<{ className?: string }> }>
              ).map(({ id, title, Icon }) => {
                const active = activeTool === id;
                return (
                  <button
                    key={id}
                    onClick={() => onSelectTool(id)}
                    title={title}
                    className={`py-1.5 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>

            {/* Selection Operation Mode (New / Add / Subtract / Intersect) */}
            <div className="space-y-1">
              <span className="text-[11px] text-slate-600 dark:text-zinc-300 block">Mode</span>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'new', title: 'New selection', icon: 'M3 3h10v10H3z' },
                    { id: 'add', title: 'Add to selection', icon: 'M3 3h8v8H3zM9 9h8v8H9z' },
                    { id: 'subtract', title: 'Subtract from selection', icon: 'M3 3h8v8H3z' },
                    { id: 'intersect', title: 'Intersect with selection', icon: 'M7 7h6v6H7z' },
                  ] as Array<{ id: MarqueeOp; title: string; icon: string }>
                ).map((op) => {
                  const active = marqueeSettings.operation === op.id;
                  return (
                    <button
                      key={op.id}
                      onClick={() => onChangeMarquee({ operation: op.id })}
                      title={op.title}
                      className={`py-1 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                      }`}
                    >
                      <svg viewBox="0 0 20 20" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                        {op.id === 'new' && <rect x="4" y="4" width="12" height="12" fill="currentColor" fillOpacity="0.28" />}
                        {op.id === 'add' && (
                          <>
                            <rect x="3" y="3" width="9" height="9" fill="currentColor" fillOpacity="0.35" />
                            <rect x="8" y="8" width="9" height="9" fill="currentColor" fillOpacity="0.35" />
                          </>
                        )}
                        {op.id === 'subtract' && (
                          <>
                            <rect x="3" y="3" width="9" height="9" fill="currentColor" fillOpacity="0.35" />
                            <rect x="8" y="8" width="9" height="9" strokeDasharray="2 1.8" />
                          </>
                        )}
                        {op.id === 'intersect' && (
                          <>
                            <rect x="3" y="3" width="9" height="9" opacity="0.55" />
                            <rect x="8" y="8" width="9" height="9" opacity="0.55" />
                            <rect x="8" y="8" width="4" height="4" fill="currentColor" />
                          </>
                        )}
                      </svg>
                    </button>
                  );
                })}
              </div>
            </div>

            <SliderRow
              label="Feather"
              value={marqueeSettings.feather}
              min={0}
              max={100}
              suffix=" px"
              onChange={(feather) => onChangeMarquee({ feather })}
            />

            {activeTool === 'ellipseMarquee' && (
              <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={marqueeSettings.antiAlias}
                  onChange={(e) => onChangeMarquee({ antiAlias: e.target.checked })}
                  className="accent-blue-600"
                />
                Anti-alias
              </label>
            )}

            {(activeTool === 'rectMarquee' || activeTool === 'ellipseMarquee') && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-600 dark:text-zinc-300">Style</span>
                  <select
                    value={marqueeSettings.style}
                    onChange={(e) => onChangeMarquee({ style: e.target.value as MarqueeStyle })}
                    className="px-2 py-1 rounded text-[11px] bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100 cursor-pointer focus:outline-none focus:border-blue-500"
                  >
                    <option value="normal">Normal</option>
                    <option value="fixedRatio">Fixed Ratio</option>
                    <option value="fixedSize">Fixed Size</option>
                  </select>
                </div>

                {marqueeSettings.style !== 'normal' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-zinc-300">
                      <span>W</span>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={marqueeSettings.width}
                        onChange={(e) => onChangeMarquee({ width: Math.max(1, Number(e.target.value) || 1) })}
                        className="w-full px-1.5 py-0.5 rounded text-[11px] font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-zinc-300">
                      <span>H</span>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={marqueeSettings.height}
                        onChange={(e) => onChangeMarquee({ height: Math.max(1, Number(e.target.value) || 1) })}
                        className="w-full px-1.5 py-0.5 rounded text-[11px] font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}

            <div className="pt-1 border-t border-slate-200 dark:border-zinc-800 space-y-1.5">
              {selectionBounds && (
                <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-zinc-300">
                  Selection: {selectionBounds.width} × {selectionBounds.height} px
                </div>
              )}
              <div className="grid grid-cols-3 gap-1">
                <button
                  onClick={onSelectAll}
                  className="py-1 px-1.5 rounded text-[11px] bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  All
                </button>
                <button
                  onClick={onInvertSelection}
                  disabled={!selectionBounds}
                  className="py-1 px-1.5 rounded text-[11px] bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
                >
                  Invert
                </button>
                <button
                  onClick={onDeselect}
                  disabled={!selectionBounds}
                  className="py-1 px-1.5 rounded text-[11px] bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
                >
                  Deselect
                </button>
                <button
                  onClick={onCropToSelection}
                  disabled={!selectionBounds}
                  className="py-1 px-1.5 rounded text-[11px] bg-blue-600 text-white border border-blue-600 hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
                >
                  Crop
                </button>
                <button
                  onClick={onOpenFill}
                  disabled={!selectionBounds}
                  className="py-1 px-1.5 rounded text-[11px] bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
                >
                  Fill
                </button>
                <button
                  onClick={onClearSelection}
                  disabled={!selectionBounds}
                  className="py-1 px-1.5 rounded text-[11px] bg-white dark:bg-zinc-800 text-red-600 dark:text-red-400 border border-slate-300 dark:border-zinc-700 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Drag to select. Hold Shift for square/circle, Alt from center. Ctrl+A All · Ctrl+D Deselect · Ctrl+Shift+I Invert · Delete to clear.
            </p>
          </section>
        )}

      {hasImage && (activeTool === 'brush' || activeTool === 'eraser') && (
        <section className={sectionClass}>
          <h2 className={headingClass}>{activeTool === 'brush' ? 'Brush Settings' : 'Eraser Settings'}</h2>
          <SliderRow
            label="Size"
            value={brushSettings.size}
            min={2}
            max={300}
            suffix=" px"
            onChange={(size) => onChangeBrush({ size })}
          />
          <SliderRow
            label="Opacity"
            value={brushSettings.opacity}
            min={5}
            max={100}
            suffix="%"
            onChange={(opacity) => onChangeBrush({ opacity })}
          />
          {activeTool === 'brush' && (
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-slate-600 dark:text-zinc-300">Color</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={brushSettings.color}
                  onChange={(e) => onChangeBrush({ color: e.target.value })}
                  className="w-7 h-6 rounded border border-slate-300 dark:border-zinc-700 cursor-pointer bg-transparent"
                />
                <span className="font-mono text-[11px] text-slate-700 dark:text-zinc-300">
                  {brushSettings.color.toUpperCase()}
                </span>
              </div>
            </div>
          )}
        </section>
      )}

      {hasImage && activeTool === 'crop' && (
        <section className={sectionClass}>
          <h2 className={headingClass}>Crop Aspect Ratio</h2>
          <div className="grid grid-cols-3 gap-1">
            {[
              { label: 'Free', ratio: null },
              { label: '1:1', ratio: 1 },
              { label: '40×50', ratio: 40 / 50 },
              { label: '5:7', ratio: 5 / 7 },
              { label: '4:3', ratio: 4 / 3 },
              { label: '16:9', ratio: 16 / 9 },
            ].map((p) => {
              const active = cropAspect === p.ratio;
              return (
                <button
                  key={p.label}
                  onClick={() => onChangeCropAspect(p.ratio)}
                  className={`py-1 px-1.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          {cropRect && (
            <div className="flex items-center justify-between pt-1">
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-zinc-400">
                {cropRect.width} × {cropRect.height} px
              </span>
              <button
                onClick={onApplyCrop}
                className="px-2.5 py-1 rounded text-[11px] font-medium bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
              >
                Apply
              </button>
            </div>
          )}
        </section>
      )}

      {/* Healing Tools Settings (Spot Healing, Healing Brush, Patch, Content-Aware Move, Red Eye) */}
      {hasImage &&
        (activeTool === 'spotHealing' ||
          activeTool === 'healingBrush' ||
          activeTool === 'patch' ||
          activeTool === 'contentAwareMove' ||
          activeTool === 'redEye') && (
          <section className={sectionClass}>
            <div className="flex items-center justify-between">
              <h2 className={headingClass}>
                {activeTool === 'spotHealing'
                  ? 'Spot Healing Brush'
                  : activeTool === 'healingBrush'
                  ? 'Healing Brush'
                  : activeTool === 'patch'
                  ? 'Patch Tool'
                  : activeTool === 'contentAwareMove'
                  ? 'Content-Aware Move'
                  : 'Red Eye Tool'}
              </h2>
              <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500">Shortcut: J</span>
            </div>

            {/* 5-Tool Sub-switcher */}
            <div className="grid grid-cols-5 gap-1">
              {(
                [
                  { id: 'spotHealing', title: 'Spot Healing Brush', Icon: SpotHealingIcon },
                  { id: 'healingBrush', title: 'Healing Brush (Alt+Click)', Icon: HealingBrushIcon },
                  { id: 'patch', title: 'Patch Tool', Icon: PatchIcon },
                  { id: 'contentAwareMove', title: 'Content-Aware Move', Icon: ContentAwareMoveIcon },
                  { id: 'redEye', title: 'Red Eye Tool', Icon: RedEyeIcon },
                ] as Array<{ id: HealingMode; title: string; Icon: React.ComponentType<{ className?: string }> }>
              ).map(({ id, title, Icon }) => {
                const active = activeTool === id;
                return (
                  <button
                    key={id}
                    onClick={() => onSelectTool(id)}
                    title={title}
                    className={`py-1.5 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>

            {(activeTool === 'spotHealing' || activeTool === 'healingBrush') && (
              <>
                <SliderRow
                  label="Brush Size"
                  value={healingSettings.size}
                  min={4}
                  max={300}
                  suffix=" px"
                  onChange={(size) => onChangeHealing({ size })}
                />
                <SliderRow
                  label="Hardness"
                  value={healingSettings.hardness}
                  min={0}
                  max={100}
                  suffix="%"
                  onChange={(hardness) => onChangeHealing({ hardness })}
                />
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-600 dark:text-zinc-300">Mode</span>
                  <select
                    value={healingSettings.blendMode}
                    onChange={(e) => onChangeHealing({ blendMode: e.target.value as HealingBlendMode })}
                    className="px-2 py-1 rounded text-[11px] bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100 cursor-pointer focus:outline-none focus:border-blue-500"
                  >
                    <option value="normal">Normal</option>
                    <option value="replace">Replace</option>
                    <option value="darken">Darken</option>
                    <option value="lighten">Lighten</option>
                  </select>
                </div>
              </>
            )}

            {activeTool === 'spotHealing' && (
              <div className="space-y-1">
                <span className="text-[11px] text-slate-600 dark:text-zinc-300 block">Type</span>
                <div className="grid grid-cols-1 gap-1">
                  {(
                    [
                      { id: 'contentAware', label: 'Content-Aware' },
                      { id: 'createTexture', label: 'Create Texture' },
                      { id: 'proximityMatch', label: 'Proximity Match' },
                    ] as Array<{ id: SpotHealingType; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => onChangeHealing({ spotType: opt.id })}
                      className={`py-1 px-2 rounded text-[11px] font-medium border text-left transition-colors cursor-pointer ${
                        healingSettings.spotType === opt.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeTool === 'healingBrush' && (
              <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-zinc-200 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={healingSettings.aligned}
                  onChange={(e) => onChangeHealing({ aligned: e.target.checked })}
                  className="accent-blue-600"
                />
                Aligned Sample Point
              </label>
            )}

            {activeTool === 'patch' && (
              <div className="space-y-1">
                <span className="text-[11px] text-slate-600 dark:text-zinc-300 block">Patch</span>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { id: 'source', label: 'Source' },
                      { id: 'destination', label: 'Destination' },
                    ] as Array<{ id: PatchToolMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => onChangeHealing({ patchMode: opt.id })}
                      className={`py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                        healingSettings.patchMode === opt.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeTool === 'contentAwareMove' && (
              <div className="space-y-1">
                <span className="text-[11px] text-slate-600 dark:text-zinc-300 block">Mode</span>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { id: 'move', label: 'Move' },
                      { id: 'extend', label: 'Extend' },
                    ] as Array<{ id: ContentAwareMoveMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => onChangeHealing({ moveMode: opt.id })}
                      className={`py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                        healingSettings.moveMode === opt.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeTool === 'redEye' && (
              <>
                <SliderRow
                  label="Pupil Size"
                  value={healingSettings.pupilSize}
                  min={10}
                  max={100}
                  suffix="%"
                  onChange={(pupilSize) => onChangeHealing({ pupilSize })}
                />
                <SliderRow
                  label="Darken Amount"
                  value={healingSettings.darkenAmount}
                  min={10}
                  max={100}
                  suffix="%"
                  onChange={(darkenAmount) => onChangeHealing({ darkenAmount })}
                />
              </>
            )}

            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              {activeTool === 'spotHealing'
                ? 'Paint over any spot, blemish, or scratch to remove seamlessly. Use [ ] or { } to resize.'
                : activeTool === 'healingBrush'
                ? 'Hold Alt + Click to sample clean texture, then brush over the target. Use [ ] or { } to resize.'
                : activeTool === 'patch'
                ? 'Draw a loop around an area, then drag it onto a clean region to blend seamlessly.'
                : activeTool === 'contentAwareMove'
                ? 'Draw a loop around an object, then drag it to move while auto-healing the original spot.'
                : 'Click or drag a box around a red eye to restore natural dark pupil.'}
            </p>
          </section>
        )}

      {hasImage && (activeTool === 'dodge' || activeTool === 'burn' || activeTool === 'sponge') && (
        <section className={sectionClass}>
          <div className="flex items-center justify-between">
            <h2 className={headingClass}>
              {activeTool === 'dodge' ? 'Dodge Tool' : activeTool === 'burn' ? 'Burn Tool' : 'Sponge Tool'}
            </h2>
            <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500">Shortcut: O</span>
          </div>

          {/* 3-Tool Sub-switcher */}
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'dodge', label: 'Dodge', Icon: DodgeIcon },
                { id: 'burn', label: 'Burn', Icon: BurnIcon },
                { id: 'sponge', label: 'Sponge', Icon: SpongeIcon },
              ] as Array<{ id: ToningMode; label: string; Icon: React.ComponentType<{ className?: string }> }>
            ).map(({ id, label, Icon }) => {
              const active = activeTool === id;
              return (
                <button
                  key={id}
                  onClick={() => onSelectTool(id)}
                  className={`py-1.5 px-1 rounded flex items-center justify-center gap-1 text-[11px] font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-zinc-800/80 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <SliderRow
            label="Brush Size"
            value={toningSettings.size}
            min={4}
            max={300}
            suffix=" px"
            onChange={(size) => onChangeToning({ size })}
          />
          <SliderRow
            label="Hardness"
            value={toningSettings.hardness}
            min={0}
            max={100}
            suffix="%"
            onChange={(hardness) => onChangeToning({ hardness })}
          />

          {activeTool === 'sponge' ? (
            <>
              <div className="space-y-1">
                <span className="text-[11px] text-slate-600 dark:text-zinc-300 block">Mode</span>
                <div className="grid grid-cols-2 gap-1">
                  {(['desaturate', 'saturate'] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => onChangeToning({ spongeMode: m })}
                      className={`py-1 rounded text-[11px] font-medium border capitalize cursor-pointer ${
                        toningSettings.spongeMode === m
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <SliderRow
                label="Flow"
                value={toningSettings.spongeFlow}
                min={1}
                max={100}
                suffix="%"
                onChange={(spongeFlow) => onChangeToning({ spongeFlow })}
              />
              <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-zinc-200 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={toningSettings.vibrance}
                  onChange={(e) => onChangeToning({ vibrance: e.target.checked })}
                  className="accent-blue-600"
                />
                Vibrance (Protect Skin &amp; Saturation)
              </label>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-600 dark:text-zinc-300">Range</span>
                <select
                  value={toningSettings.range}
                  onChange={(e) => onChangeToning({ range: e.target.value as ToningRange })}
                  className="px-2 py-1 rounded text-[11px] bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100 cursor-pointer focus:outline-none focus:border-blue-500"
                >
                  <option value="shadows">Shadows</option>
                  <option value="midtones">Midtones</option>
                  <option value="highlights">Highlights</option>
                </select>
              </div>
              <SliderRow
                label="Exposure"
                value={toningSettings.exposure}
                min={1}
                max={100}
                suffix="%"
                onChange={(exposure) => onChangeToning({ exposure })}
              />
              <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-zinc-200 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={toningSettings.protectTones}
                  onChange={(e) => onChangeToning({ protectTones: e.target.checked })}
                  className="accent-blue-600"
                />
                Protect Tones
              </label>
            </>
          )}

          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
            {activeTool === 'dodge'
              ? 'Brush to gently lighten selected tones. Press O to cycle tools.'
              : activeTool === 'burn'
              ? 'Brush to darken shadows, edges, or hair smoothly. Press O to cycle tools.'
              : 'Brush to boost or mute color saturation. Press O to cycle tools.'}
          </p>
        </section>
      )}

      {hasImage && activeTool === 'colorPicker' && (
        <section className={sectionClass}>
          <h2 className={headingClass}>Color Picker</h2>
          {sampledHex ? (
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded border border-slate-300 dark:border-zinc-600 shrink-0"
                style={{ backgroundColor: sampledHex }}
              />
              <div className="text-[11px] space-y-0.5">
                <div className="font-mono font-semibold text-slate-900 dark:text-zinc-100">{sampledHex}</div>
                <div className="text-slate-500 dark:text-zinc-400">Applied to Brush color</div>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Click any pixel on the image to sample its color.
            </p>
          )}
        </section>
      )}

      {/* Selected Overlay Editor */}
      {hasImage && selectedOverlay && (
        <section className={sectionClass}>
          <div className="flex items-center justify-between">
            <h2 className={headingClass}>
              Selected {selectedOverlay.kind === 'text' ? 'Text' : 'Shape'}
            </h2>
            <button
              onClick={() => onDeleteOverlay(selectedOverlay.id)}
              title="Delete selected item"
              className="text-red-500 hover:text-red-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          {selectedOverlay.kind === 'text' && (
            <div className="space-y-2">
              <input
                type="text"
                value={selectedOverlay.text}
                onChange={(e) => onUpdateOverlay(selectedOverlay.id, { text: e.target.value }, false)}
                className="w-full px-2 py-1 rounded text-xs bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
              />
              <div className="flex items-center justify-between gap-2">
                <input
                  type="number"
                  min={8}
                  max={240}
                  value={selectedOverlay.fontSize}
                  onChange={(e) =>
                    onUpdateOverlay(selectedOverlay.id, { fontSize: Math.max(8, Number(e.target.value) || 24) }, false)
                  }
                  className="w-20 px-2 py-1 rounded text-[11px] font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                />
                <input
                  type="color"
                  value={selectedOverlay.color}
                  onChange={(e) => onUpdateOverlay(selectedOverlay.id, { color: e.target.value }, false)}
                  className="w-8 h-6 rounded border border-slate-300 dark:border-zinc-700 bg-transparent cursor-pointer"
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Overlays List */}
      {hasImage && overlays.length > 0 && (
        <section className={sectionClass}>
          <div className="flex items-center justify-between">
            <h2 className={headingClass}>Text & Shapes ({overlays.length})</h2>
            <button
              onClick={onFlattenOverlays}
              className="flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <Layers className="w-3 h-3" />
              Flatten
            </button>
          </div>
          <div className="space-y-1 max-h-28 overflow-y-auto studio-scroll">
            {overlays.map((ov) => (
              <div
                key={ov.id}
                onClick={() => onSelectOverlay(ov.id)}
                className={`flex items-center justify-between px-2 py-1 rounded text-[11px] cursor-pointer ${
                  ov.id === selectedOverlayId
                    ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300 font-medium'
                    : 'hover:bg-slate-200/70 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300'
                }`}
              >
                <span className="truncate">
                  {ov.kind === 'text' ? `Text: ${ov.text}` : `Shape: ${ov.shape}`}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteOverlay(ov.id);
                  }}
                  className="text-slate-400 hover:text-red-500 ml-2 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Auto Enhancement */}
      <section className={sectionClass}>
        <h2 className={headingClass}>Auto Enhancement</h2>
        <div className="grid grid-cols-3 gap-1">
          <button
            disabled={!hasImage}
            onClick={onAutoBrightness}
            className="flex flex-col items-center gap-0.5 py-1.5 px-1 rounded text-[10px] font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-blue-500 disabled:opacity-35 cursor-pointer"
          >
            <Wand2 className="w-3 h-3" />
            Brightness
          </button>
          <button
            disabled={!hasImage}
            onClick={onAutoContrast}
            className="flex flex-col items-center gap-0.5 py-1.5 px-1 rounded text-[10px] font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-blue-500 disabled:opacity-35 cursor-pointer"
          >
            <Wand2 className="w-3 h-3" />
            Contrast
          </button>
          <button
            disabled={!hasImage}
            onClick={onAutoColor}
            className="flex flex-col items-center gap-0.5 py-1.5 px-1 rounded text-[10px] font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-blue-500 disabled:opacity-35 cursor-pointer"
          >
            <Wand2 className="w-3 h-3" />
            Color
          </button>
        </div>
      </section>

      {/* Non-Destructive Color & Tone Adjustments */}
      <section className={sectionClass}>
        <div className="flex items-center justify-between">
          <h2 className={headingClass}>Adjustments</h2>
          <div className="flex items-center gap-2">
            {!isNeutral && hasImage && (
              <>
                <button
                  onClick={onCommitAdjustments}
                  title="Bake adjustments into pixels"
                  className="flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                  Apply
                </button>
                <button
                  onClick={onResetAdjustments}
                  title="Reset adjustment sliders"
                  className="text-[11px] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Reset
                </button>
              </>
            )}
          </div>
        </div>

        <div className={`space-y-2.5 ${!hasImage ? 'opacity-40 pointer-events-none' : ''}`}>
          <SliderRow
            label="Brightness"
            value={adjustments.brightness}
            min={-100}
            max={100}
            onChange={(v) => onChangeAdjustment('brightness', v)}
          />
          <SliderRow
            label="Contrast"
            value={adjustments.contrast}
            min={-100}
            max={100}
            onChange={(v) => onChangeAdjustment('contrast', v)}
          />
          <SliderRow
            label="Exposure"
            value={adjustments.exposure}
            min={-100}
            max={100}
            onChange={(v) => onChangeAdjustment('exposure', v)}
          />
          <SliderRow
            label="Saturation"
            value={adjustments.saturation}
            min={-100}
            max={100}
            trackBg="linear-gradient(to right, #4f6666, #808080, #ff2a2a)"
            onChange={(v) => onChangeAdjustment('saturation', v)}
          />
          <SliderRow
            label="Temperature"
            value={adjustments.temperature}
            min={-100}
            max={100}
            trackBg="linear-gradient(to right, #2e7de9, #808080, #f59e0b)"
            onChange={(v) => onChangeAdjustment('temperature', v)}
          />
          <SliderRow
            label="Hue"
            value={adjustments.hue}
            min={-180}
            max={180}
            suffix="°"
            trackBg="linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)"
            onChange={(v) => onChangeAdjustment('hue', v)}
          />
          <SliderRow
            label="Sharpness"
            value={adjustments.sharpness}
            min={0}
            max={100}
            onChange={(v) => onChangeAdjustment('sharpness', v)}
          />
          <SliderRow
            label="Noise Reduction"
            value={adjustments.noiseReduction}
            min={0}
            max={100}
            onChange={(v) => onChangeAdjustment('noiseReduction', v)}
          />
          <SliderRow
            label="Blur"
            value={adjustments.blur}
            min={0}
            max={20}
            suffix=" px"
            onChange={(v) => onChangeAdjustment('blur', v)}
          />
        </div>
      </section>

      {/* Tone Filters */}
      <section className={sectionClass}>
        <h2 className={headingClass}>Color Filters</h2>
        <div className={`grid grid-cols-3 gap-1 ${!hasImage ? 'opacity-40 pointer-events-none' : ''}`}>
          <button
            onClick={() => onChangeAdjustment('grayscale', !adjustments.grayscale)}
            className={`py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
              adjustments.grayscale
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700'
            }`}
          >
            Grayscale
          </button>
          <button
            onClick={() => onChangeAdjustment('sepia', !adjustments.sepia)}
            className={`py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
              adjustments.sepia
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700'
            }`}
          >
            Sepia
          </button>
          <button
            onClick={() => onChangeAdjustment('bwEnabled', !adjustments.bwEnabled)}
            className={`py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
              adjustments.bwEnabled
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700'
            }`}
          >
            B & W
          </button>
        </div>

        {adjustments.bwEnabled && (
          <SliderRow
            label="B&W Threshold"
            value={adjustments.bwThreshold}
            min={10}
            max={245}
            onChange={(v) => onChangeAdjustment('bwThreshold', v)}
          />
        )}
      </section>

      {/* Restore Original */}
      {hasImage && (
        <section className="px-3.5 py-3">
          <button
            onClick={onResetToOriginal}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded text-xs font-medium bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Revert to Original Image
          </button>
        </section>
      )}
    </aside>
  );
});
