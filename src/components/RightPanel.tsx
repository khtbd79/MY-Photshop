import React from 'react';
import {
  RotateCcw,
  Check,
  Wand2,
  Trash2,
  Layers,
  Bold,
  Italic,
} from 'lucide-react';
import type {
  BrushSettings,
  CanvasOverlay,
  CropRect,
  ImageAdjustments,
  ShapeToolSettings,
  TextToolSettings,
  ToolId,
} from '../types';
import { SYSTEM_FONTS } from '../tools/toolMeta';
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
  textSettings: TextToolSettings;
  shapeSettings: ShapeToolSettings;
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
  onChangeText: (patch: Partial<TextToolSettings>) => void;
  onChangeShape: (patch: Partial<ShapeToolSettings>) => void;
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

const SliderRow: React.FC<SliderRowProps> = ({ label, value, min, max, step = 1, suffix = '', trackBg, onChange }) => (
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
);

export const RightPanel: React.FC<RightPanelProps> = ({
  hasImage,
  colorMode,
  width,
  height,
  dpi,
  mimeType,
  activeTool,
  adjustments,
  brushSettings,
  textSettings,
  shapeSettings,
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
  onChangeText,
  onChangeShape,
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
      {hasImage && (activeTool === 'brush' || activeTool === 'eraser') && (
        <section className={sectionClass}>
          <h2 className={headingClass}>{activeTool === 'brush' ? 'Brush Settings' : 'Eraser Settings'}</h2>
          <SliderRow
            label="Size"
            value={brushSettings.size}
            min={2}
            max={160}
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
              { label: '35×45', ratio: 35 / 45 },
              { label: '45×55', ratio: 45 / 55 },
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

      {hasImage && activeTool === 'text' && (
        <section className={sectionClass}>
          <h2 className={headingClass}>Text Settings</h2>
          <input
            type="text"
            value={textSettings.text}
            onChange={(e) => onChangeText({ text: e.target.value })}
            placeholder="Text to place on click"
            className="w-full px-2.5 py-1.5 rounded text-xs bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-blue-500"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={textSettings.fontFamily}
              onChange={(e) => onChangeText({ fontFamily: e.target.value })}
              className="px-2 py-1 rounded text-[11px] bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
            >
              {SYSTEM_FONTS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={8}
              max={240}
              value={textSettings.fontSize}
              onChange={(e) => onChangeText({ fontSize: Math.max(8, Number(e.target.value) || 24) })}
              className="px-2 py-1 rounded text-[11px] font-mono bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                onClick={() => onChangeText({ bold: !textSettings.bold })}
                title="Bold"
                className={`p-1.5 rounded border cursor-pointer ${
                  textSettings.bold
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700'
                }`}
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onChangeText({ italic: !textSettings.italic })}
                title="Italic"
                className={`p-1.5 rounded border cursor-pointer ${
                  textSettings.italic
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700'
                }`}
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="color"
              value={textSettings.color}
              onChange={(e) => onChangeText({ color: e.target.value })}
              className="w-9 h-7 rounded border border-slate-300 dark:border-zinc-700 cursor-pointer bg-transparent"
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
            Click anywhere on the canvas to add text. Use Move tool to reposition.
          </p>
        </section>
      )}

      {hasImage && activeTool === 'shape' && (
        <section className={sectionClass}>
          <h2 className={headingClass}>Shape Settings</h2>
          <div className="grid grid-cols-3 gap-1">
            {(['rect', 'circle', 'line'] as const).map((s) => (
              <button
                key={s}
                onClick={() => onChangeShape({ shape: s })}
                className={`py-1 rounded text-[11px] font-medium border capitalize cursor-pointer ${
                  shapeSettings.shape === s
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700'
                }`}
              >
                {s === 'rect' ? 'Rectangle' : s}
              </button>
            ))}
          </div>
          <SliderRow
            label="Outline Width"
            value={shapeSettings.strokeWidth}
            min={0}
            max={24}
            suffix=" px"
            onChange={(strokeWidth) => onChangeShape({ strokeWidth })}
          />
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-600 dark:text-zinc-300">Outline Color</span>
            <input
              type="color"
              value={shapeSettings.strokeColor}
              onChange={(e) => onChangeShape({ strokeColor: e.target.value })}
              className="w-8 h-6 rounded border border-slate-300 dark:border-zinc-700 cursor-pointer bg-transparent"
            />
          </div>
          {shapeSettings.shape !== 'line' && (
            <div className="flex items-center justify-between text-[11px]">
              <label className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shapeSettings.fillEnabled}
                  onChange={(e) => onChangeShape({ fillEnabled: e.target.checked })}
                  className="accent-blue-600"
                />
                Fill Shape
              </label>
              <input
                type="color"
                disabled={!shapeSettings.fillEnabled}
                value={shapeSettings.fillColor}
                onChange={(e) => onChangeShape({ fillColor: e.target.value })}
                className="w-8 h-6 rounded border border-slate-300 dark:border-zinc-700 cursor-pointer bg-transparent disabled:opacity-40"
              />
            </div>
          )}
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
};
