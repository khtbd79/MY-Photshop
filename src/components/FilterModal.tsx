import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  DEFAULT_CAMERA_RAW,
  applyBoxBlurFilter,
  applyCameraRaw,
  applyGaussianBlurFilter,
  applyHighPassFilter,
  applyMaximumFilter,
  applyMinimumFilter,
  applyOffsetFilter,
  applySurfaceBlurFilter,
  type CameraRawParams,
  type FilterDialogKind,
} from '../image-engine/proFilters';
import { createPreviewProxy } from '../image-engine/previewProxy';

interface FilterModalProps {
  kind: FilterDialogKind;
  sourceImage: ImageData;
  onPreview: (img: ImageData | null) => void;
  onApply: (img: ImageData, label: string) => void;
  onClose: () => void;
}

const DIALOG_TITLES: Record<FilterDialogKind, string> = {
  cameraRaw: 'Camera Raw Filter',
  gaussianBlur: 'Gaussian Blur',
  boxBlur: 'Box Blur',
  surfaceBlur: 'Surface Blur',
  highPass: 'High Pass',
  minimum: 'Minimum',
  maximum: 'Maximum',
  offset: 'Offset',
};

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  trackBg?: string;
  onChange: (next: number) => void;
}

const FilterSliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  trackBg,
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="text-slate-700 dark:text-[#dcdcdc]">{label}</span>
      <div className="flex items-center gap-1">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (!Number.isNaN(v)) onChange(Math.max(min, Math.min(max, v)));
          }}
          className="w-14 px-1.5 py-[1px] text-right tabular-nums rounded-[2px] bg-white dark:bg-[#2a2a2a] border border-slate-300 dark:border-[#4d4d4d] text-slate-900 dark:text-[#f0f0f0] text-[11px]"
        />
        {suffix && <span className="text-[10px] text-slate-500 dark:text-[#9c9c9c] w-4">{suffix}</span>}
      </div>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="studio-slider w-full block"
      style={trackBg ? ({ '--slider-track-bg': trackBg } as React.CSSProperties) : undefined}
    />
  </div>
);

export const FilterModal: React.FC<FilterModalProps> = ({
  kind,
  sourceImage,
  onPreview,
  onApply,
  onClose,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const [pos, setPos] = useState(() => ({
    x: Math.max(16, window.innerWidth - 392 - 292),
    y: 92,
  }));
  const [previewEnabled, setPreviewEnabled] = useState(true);

  // Filter states
  const [camRaw, setCamRaw] = useState<CameraRawParams>({ ...DEFAULT_CAMERA_RAW });
  const [radius, setRadius] = useState(() => {
    if (kind === 'gaussianBlur') return 4.0;
    if (kind === 'boxBlur') return 5;
    if (kind === 'surfaceBlur') return 4;
    if (kind === 'highPass') return 3.0;
    return 2;
  });
  const [threshold, setThreshold] = useState(24);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);

  const previewSource = useMemo(
    () =>
      createPreviewProxy(
        sourceImage,
        kind === 'surfaceBlur' ? 480 : kind === 'cameraRaw' ? 680 : 760
      ),
    [sourceImage, kind]
  );
  const previewScale = sourceImage.width > 0 ? previewSource.width / sourceImage.width : 1;

  const runFilter = (img: ImageData, scale = 1): ImageData => {
    switch (kind) {
      case 'cameraRaw':
        return applyCameraRaw(img, camRaw, scale);
      case 'gaussianBlur':
        return applyGaussianBlurFilter(img, Math.max(0.1, radius * scale));
      case 'boxBlur':
        return applyBoxBlurFilter(img, Math.max(1, Math.round(radius * scale)));
      case 'surfaceBlur':
        return applySurfaceBlurFilter(img, Math.max(1, Math.round(radius * scale)), threshold);
      case 'highPass':
        return applyHighPassFilter(img, Math.max(0.5, radius * scale));
      case 'minimum':
        return applyMinimumFilter(img, Math.max(1, Math.round(radius * scale)));
      case 'maximum':
        return applyMaximumFilter(img, Math.max(1, Math.round(radius * scale)));
      case 'offset':
        return applyOffsetFilter(img, Math.round(offsetX * scale), Math.round(offsetY * scale));
    }
  };

  // Smooth non-blocking rAF live preview on downscaled proxy
  useEffect(() => {
    if (!previewEnabled) {
      onPreview(null);
      return;
    }
    const id = window.requestAnimationFrame(() => {
      onPreview(runFilter(previewSource, previewScale));
    });
    return () => window.cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, previewSource, previewScale, camRaw, radius, threshold, offsetX, offsetY, previewEnabled, onPreview]);

  useEffect(() => {
    return () => onPreview(null);
  }, [onPreview]);

  const handleTitlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = { active: true, startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleTitlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const w = modalRef.current?.offsetWidth || 380;
    const h = modalRef.current?.offsetHeight || 260;
    const nextX = Math.max(8, Math.min(window.innerWidth - w - 8, dragRef.current.origX + (e.clientX - dragRef.current.startX)));
    const nextY = Math.max(8, Math.min(window.innerHeight - h - 8, dragRef.current.origY + (e.clientY - dragRef.current.startY)));
    setPos({ x: nextX, y: nextY });
  };

  const handleTitlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleReset = () => {
    setCamRaw({ ...DEFAULT_CAMERA_RAW });
    setRadius(kind === 'gaussianBlur' ? 4.0 : kind === 'boxBlur' ? 5 : kind === 'surfaceBlur' ? 4 : kind === 'highPass' ? 3.0 : 2);
    setThreshold(24);
    setOffsetX(0);
    setOffsetY(0);
  };

  const updateRaw = <K extends keyof CameraRawParams>(key: K, val: CameraRawParams[K]) => {
    setCamRaw((prev) => ({ ...prev, [key]: val }));
  };

  const halfW = Math.max(100, Math.round(sourceImage.width / 2));
  const halfH = Math.max(100, Math.round(sourceImage.height / 2));

  return (
    <div
      ref={modalRef}
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-40 w-[392px] rounded-[3px] bg-slate-100 dark:bg-[#484848] border border-slate-400 dark:border-[#242424] shadow-[0_12px_36px_rgba(0,0,0,0.55)] text-slate-900 dark:text-[#ececec] select-none"
    >
      {/* Draggable Title Bar */}
      <div
        onPointerDown={handleTitlePointerDown}
        onPointerMove={handleTitlePointerMove}
        onPointerUp={handleTitlePointerUp}
        onPointerCancel={handleTitlePointerUp}
        className="h-8 px-3 flex items-center justify-between bg-slate-200 dark:bg-[#383838] border-b border-slate-300 dark:border-[#262626] cursor-move rounded-t-[3px]"
      >
        <span className="text-[12px] font-medium">{DIALOG_TITLES[kind]}</span>
        <button
          type="button"
          onClick={() => {
            onPreview(null);
            onClose();
          }}
          className="p-0.5 rounded-[2px] text-slate-500 dark:text-[#b8b8b8] hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Body: two-column Photoshop CC layout */}
      <div className="p-3.5 flex gap-3.5">
        <div className="flex-1 min-w-0 space-y-3">
          {kind === 'cameraRaw' && (
            <>
              <div className="text-[11px] font-medium text-slate-600 dark:text-[#cfcfcf]">
                Detail
              </div>
              <FilterSliderRow
                label="Sharpening"
                value={camRaw.sharpening}
                min={0}
                max={150}
                onChange={(v) => updateRaw('sharpening', v)}
              />
              <FilterSliderRow
                label="Noise Reduction"
                value={camRaw.noiseReduction}
                min={0}
                max={100}
                onChange={(v) => updateRaw('noiseReduction', v)}
              />
              <FilterSliderRow
                label="Color Noise Reduction"
                value={camRaw.colorNoiseReduction}
                min={0}
                max={100}
                onChange={(v) => updateRaw('colorNoiseReduction', v)}
              />
            </>
          )}

          {kind === 'gaussianBlur' && (
            <FilterSliderRow
              label="Radius"
              value={radius}
              min={0.1}
              max={40}
              step={0.1}
              suffix="px"
              onChange={(v) => setRadius(Number(v.toFixed(1)))}
            />
          )}

          {kind === 'boxBlur' && (
            <FilterSliderRow
              label="Radius"
              value={radius}
              min={1}
              max={30}
              step={1}
              suffix="px"
              onChange={setRadius}
            />
          )}

          {kind === 'surfaceBlur' && (
            <>
              <FilterSliderRow
                label="Radius"
                value={radius}
                min={1}
                max={8}
                step={1}
                suffix="px"
                onChange={setRadius}
              />
              <FilterSliderRow
                label="Threshold"
                value={threshold}
                min={2}
                max={128}
                step={1}
                suffix="lv"
                onChange={setThreshold}
              />
            </>
          )}

          {kind === 'highPass' && (
            <FilterSliderRow
              label="Radius"
              value={radius}
              min={0.5}
              max={20}
              step={0.5}
              suffix="px"
              onChange={(v) => setRadius(Number(v.toFixed(1)))}
            />
          )}

          {(kind === 'minimum' || kind === 'maximum') && (
            <FilterSliderRow
              label="Radius"
              value={radius}
              min={1}
              max={10}
              step={1}
              suffix="px"
              onChange={setRadius}
            />
          )}

          {kind === 'offset' && (
            <>
              <FilterSliderRow
                label="Horizontal"
                value={offsetX}
                min={-halfW}
                max={halfW}
                step={1}
                suffix="px"
                onChange={setOffsetX}
              />
              <FilterSliderRow
                label="Vertical"
                value={offsetY}
                min={-halfH}
                max={halfH}
                step={1}
                suffix="px"
                onChange={setOffsetY}
              />
              <p className="text-[10px] text-slate-500 dark:text-[#b0b0b0]">
                Undefined areas wrap around seamlessly.
              </p>
            </>
          )}
        </div>

        {/* Right Action Column */}
        <div className="w-[84px] shrink-0 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => {
              const finalImg = runFilter(sourceImage, 1);
              onPreview(null);
              onApply(finalImg, DIALOG_TITLES[kind]);
            }}
            className="w-full py-1 rounded-[2px] text-[12px] font-medium bg-[#3b82f6] text-white hover:bg-[#2563eb] border border-[#2563eb] cursor-pointer"
          >
            OK
          </button>
          <button
            type="button"
            onClick={() => {
              onPreview(null);
              onClose();
            }}
            className="w-full py-1 rounded-[2px] text-[12px] font-normal bg-white dark:bg-[#5c5c5c] border border-slate-300 dark:border-[#303030] hover:bg-slate-200 dark:hover:bg-[#6a6a6a] cursor-pointer"
          >
            Cancel
          </button>
          <label className="mt-1.5 flex items-center gap-1.5 text-[11px] cursor-pointer">
            <input
              type="checkbox"
              checked={previewEnabled}
              onChange={(e) => setPreviewEnabled(e.target.checked)}
              className="accent-blue-600"
            />
            Preview
          </label>
          <button
            type="button"
            onClick={handleReset}
            className="w-full py-1 mt-auto rounded-[2px] text-[11px] font-normal bg-slate-200 dark:bg-[#3f3f3f] border border-slate-300 dark:border-[#2c2c2c] hover:bg-slate-300 dark:hover:bg-[#525252] cursor-pointer"
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
};
