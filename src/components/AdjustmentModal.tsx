import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, RotateCcw } from 'lucide-react';
import {
  applyBlackWhite,
  applyBrightnessContrast,
  applyColorBalance,
  applyCurves,
  applyHueSaturation,
  applyLevels,
  applySelectiveColor,
  BLACK_WHITE_PRESETS,
  buildCurveLut,
  computeAutoBlackWhite,
  computeHistogram,
  defaultCurvesParams,
  defaultSelectiveColorParams,
  hexToHueSat,
  hueSatToHex,
  type AdjustmentDialogKind,
  type BlackWhiteParams,
  type BrightnessContrastParams,
  type ColorBalanceParams,
  type CurvePoint,
  type CurvesParams,
  type HueSatParams,
  type LevelsParams,
  type SelectiveColorParams,
  type SelectiveColorTarget,
  type ToneChannel,
  type ToneRange,
} from '../image-engine/adjustments';
import { createPreviewProxy } from '../image-engine/previewProxy';

interface AdjustmentModalProps {
  kind: AdjustmentDialogKind;
  sourceImage: ImageData;
  onPreview: (result: ImageData | null) => void;
  onApply: (result: ImageData, label: string) => void;
  onClose: () => void;
}

const DIALOG_TITLES: Record<AdjustmentDialogKind, string> = {
  brightnessContrast: 'Brightness/Contrast',
  levels: 'Levels',
  curves: 'Curves',
  hueSaturation: 'Hue/Saturation',
  colorBalance: 'Color Balance',
  blackWhite: 'Black and White',
  selectiveColor: 'Selective Color',
};

const SELECTIVE_TARGETS: Array<{ id: SelectiveColorTarget; label: string }> = [
  { id: 'reds', label: 'Reds' },
  { id: 'yellows', label: 'Yellows' },
  { id: 'greens', label: 'Greens' },
  { id: 'cyans', label: 'Cyans' },
  { id: 'blues', label: 'Blues' },
  { id: 'magentas', label: 'Magentas' },
  { id: 'whites', label: 'Whites' },
  { id: 'neutrals', label: 'Neutrals' },
  { id: 'blacks', label: 'Blacks' },
];

export const AdjustmentModal: React.FC<AdjustmentModalProps> = ({
  kind,
  sourceImage,
  onPreview,
  onApply,
  onClose,
}) => {
  const [previewEnabled, setPreviewEnabled] = useState(true);

  const [bc, setBc] = useState<BrightnessContrastParams>({ brightness: 0, contrast: 0 });
  const [levels, setLevels] = useState<LevelsParams>({
    channel: 'rgb',
    inBlack: 0,
    inGamma: 1.0,
    inWhite: 255,
    outBlack: 0,
    outWhite: 255,
  });
  const [curves, setCurves] = useState<CurvesParams>(defaultCurvesParams);
  const [hs, setHs] = useState<HueSatParams>({ hue: 0, saturation: 0, lightness: 0 });
  const [cb, setCb] = useState<ColorBalanceParams>({
    range: 'midtones',
    cyanRed: 0,
    magentaGreen: 0,
    yellowBlue: 0,
    preserveLuminosity: true,
  });
  const [bwPreset, setBwPreset] = useState<string>('default');
  const [bw, setBw] = useState<BlackWhiteParams>({
    reds: 40,
    yellows: 60,
    greens: 40,
    cyans: 60,
    blues: 20,
    magentas: 80,
    tintEnabled: false,
    tintColor: '#E1D3B3',
    tintHue: 42,
    tintSaturation: 20,
  });
  const [sc, setSc] = useState<SelectiveColorParams>(defaultSelectiveColorParams);

  const histCanvasRef = useRef<HTMLCanvasElement>(null);
  const curveCanvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    width: number;
    height: number;
  } | null>(null);
  const draggingPtIdxRef = useRef<number | null>(null);

  const dialogWidth = kind === 'blackWhite' ? 436 : 392;
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: Math.max(12, window.innerWidth - (kind === 'blackWhite' ? 436 : 392) - 24),
    y: 80,
  }));

  useEffect(() => {
    const clampToViewport = () => {
      const rect = panelRef.current?.getBoundingClientRect();
      const w = rect?.width ?? dialogWidth;
      const h = rect?.height ?? 320;
      setPos((prev) => ({
        x: Math.max(4, Math.min(Math.max(4, window.innerWidth - w - 4), prev.x)),
        y: Math.max(4, Math.min(Math.max(4, window.innerHeight - h - 4), prev.y)),
      }));
    };
    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, []);

  const handleTitlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = panelRef.current?.getBoundingClientRect();
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect ? rect.left : pos.x,
      origY: rect ? rect.top : pos.y,
      width: rect ? rect.width : 392,
      height: rect ? rect.height : 320,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleTitlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds) return;
    const dx = e.clientX - ds.startX;
    const dy = e.clientY - ds.startY;
    const maxX = Math.max(4, window.innerWidth - ds.width - 4);
    const maxY = Math.max(4, window.innerHeight - ds.height - 4);
    setPos({
      x: Math.max(4, Math.min(maxX, ds.origX + dx)),
      y: Math.max(4, Math.min(maxY, ds.origY + dy)),
    });
  };

  const handleTitlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const histChannel: ToneChannel = kind === 'levels' ? levels.channel : kind === 'curves' ? curves.channel : 'rgb';
  const previewSource = useMemo(() => createPreviewProxy(sourceImage, 840), [sourceImage]);
  const histogram = useMemo(() => computeHistogram(previewSource, histChannel), [previewSource, histChannel]);

  const computeResult = (img: ImageData): ImageData => {
    switch (kind) {
      case 'brightnessContrast':
        return applyBrightnessContrast(img, bc);
      case 'levels':
        return applyLevels(img, levels);
      case 'curves':
        return applyCurves(img, curves);
      case 'hueSaturation':
        return applyHueSaturation(img, hs);
      case 'colorBalance':
        return applyColorBalance(img, cb);
      case 'blackWhite':
        return applyBlackWhite(img, bw);
      case 'selectiveColor':
        return applySelectiveColor(img, sc);
    }
  };

  // Push live preview to main canvas using rAF + preview proxy for smooth 60fps dragging
  useEffect(() => {
    if (!previewEnabled) {
      onPreview(null);
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      onPreview(computeResult(previewSource));
    });
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bc, levels, curves, hs, cb, bw, sc, previewEnabled, previewSource]);

  // Clear preview on unmount
  useEffect(() => {
    return () => onPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draw histogram for Levels
  useEffect(() => {
    if (kind !== 'levels' || !histCanvasRef.current) return;
    const c = histCanvasRef.current;
    const ctx = c.getContext('2d')!;
    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1d1d1d';
    ctx.fillRect(0, 0, w, h);

    let max = 1;
    for (let i = 0; i < 256; i++) if (histogram[i] > max) max = histogram[i];

    ctx.fillStyle =
      levels.channel === 'r' ? '#ef4444' : levels.channel === 'g' ? '#22c55e' : levels.channel === 'b' ? '#3b82f6' : '#d4d4d4';
    for (let i = 0; i < 256; i++) {
      const barH = Math.round((histogram[i] / max) * (h - 6));
      ctx.fillRect((i / 255) * w, h - barH, Math.ceil(w / 255), barH);
    }
    // Input marker lines
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 1;
    const bx = (levels.inBlack / 255) * w;
    const wx = (levels.inWhite / 255) * w;
    ctx.beginPath();
    ctx.moveTo(bx, 0);
    ctx.lineTo(bx, h);
    ctx.moveTo(wx, 0);
    ctx.lineTo(wx, h);
    ctx.stroke();
  }, [kind, histogram, levels.channel, levels.inBlack, levels.inWhite]);

  // Draw interactive curve graph for Curves
  useEffect(() => {
    if (kind !== 'curves' || !curveCanvasRef.current) return;
    const c = curveCanvasRef.current;
    const ctx = c.getContext('2d')!;
    const s = c.width;
    ctx.clearRect(0, 0, s, s);
    ctx.fillStyle = '#1e1e1e';
    ctx.fillRect(0, 0, s, s);

    // Subtle background histogram
    let max = 1;
    for (let i = 0; i < 256; i++) if (histogram[i] > max) max = histogram[i];
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let i = 0; i < 256; i++) {
      const bh = (histogram[i] / max) * (s * 0.88);
      ctx.fillRect((i / 255) * s, s - bh, Math.ceil(s / 255), bh);
    }

    // 4x4 grid + diagonal guide
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    for (let k = 1; k < 4; k++) {
      const pos = (s / 4) * k;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, s);
      ctx.moveTo(0, pos);
      ctx.lineTo(s, pos);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.moveTo(0, s);
    ctx.lineTo(s, 0);
    ctx.stroke();

    // Curve path
    const pts = curves.points[curves.channel];
    const lut = buildCurveLut(pts);
    ctx.strokeStyle =
      curves.channel === 'r' ? '#ef4444' : curves.channel === 'g' ? '#22c55e' : curves.channel === 'b' ? '#3b82f6' : '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x < 256; x++) {
      const px = (x / 255) * s;
      const py = s - (lut[x] / 255) * s;
      if (x === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Control point dots
    for (const pt of pts) {
      const px = (pt.x / 255) * s;
      const py = s - (pt.y / 255) * s;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1473e6';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }, [kind, curves, histogram]);

  const handleReset = () => {
    if (kind === 'brightnessContrast') setBc({ brightness: 0, contrast: 0 });
    else if (kind === 'levels') setLevels({ channel: levels.channel, inBlack: 0, inGamma: 1, inWhite: 255, outBlack: 0, outWhite: 255 });
    else if (kind === 'curves') setCurves(defaultCurvesParams());
    else if (kind === 'hueSaturation') setHs({ hue: 0, saturation: 0, lightness: 0 });
    else if (kind === 'colorBalance') setCb({ range: cb.range, cyanRed: 0, magentaGreen: 0, yellowBlue: 0, preserveLuminosity: true });
    else if (kind === 'blackWhite') {
      setBwPreset('default');
      setBw({ reds: 40, yellows: 60, greens: 40, cyans: 60, blues: 20, magentas: 80, tintEnabled: false, tintColor: '#E1D3B3', tintHue: 42, tintSaturation: 20 });
    }
    else if (kind === 'selectiveColor') setSc(defaultSelectiveColorParams());
  };

  const handleAutoLevels = () => {
    let total = 0;
    for (let i = 0; i < 256; i++) total += histogram[i];
    if (total === 0) return;
    let cum = 0;
    let lo = 0;
    let hi = 255;
    for (let i = 0; i < 256; i++) {
      cum += histogram[i];
      if (cum >= total * 0.01) {
        lo = i;
        break;
      }
    }
    cum = 0;
    for (let i = 255; i >= 0; i--) {
      cum += histogram[i];
      if (cum >= total * 0.01) {
        hi = i;
        break;
      }
    }
    setLevels((prev) => ({ ...prev, inBlack: Math.min(250, lo), inWhite: Math.max(lo + 5, hi), inGamma: 1 }));
  };

  // Curves pointer handlers
  const curveEventToData = (e: React.PointerEvent | React.MouseEvent): CurvePoint => {
    const rect = curveCanvasRef.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(255, Math.round(((e.clientX - rect.left) / rect.width) * 255)));
    const y = Math.max(0, Math.min(255, Math.round(255 - ((e.clientY - rect.top) / rect.height) * 255)));
    return { x, y };
  };

  const handleCurveDown = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    const pt = curveEventToData(e);
    const list = curves.points[curves.channel];
    const hitIdx = list.findIndex((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 14);
    if (hitIdx >= 0) {
      draggingPtIdxRef.current = hitIdx;
    } else {
      const next = [...list, pt].sort((a, b) => a.x - b.x);
      const newIdx = next.findIndex((p) => p.x === pt.x && p.y === pt.y);
      setCurves((prev) => ({ ...prev, points: { ...prev.points, [prev.channel]: next } }));
      draggingPtIdxRef.current = newIdx;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleCurveMove = (e: React.PointerEvent) => {
    const idx = draggingPtIdxRef.current;
    if (idx === null) return;
    const pt = curveEventToData(e);
    setCurves((prev) => {
      const next = prev.points[prev.channel].map((item, i) => {
        if (i !== idx) return item;
        // Lock x endpoints at 0 and 255 so curve covers full range
        if (i === 0) return { x: 0, y: pt.y };
        if (i === prev.points[prev.channel].length - 1) return { x: 255, y: pt.y };
        return pt;
      });
      return { ...prev, points: { ...prev.points, [prev.channel]: next } };
    });
  };

  const handleCurveUp = () => {
    draggingPtIdxRef.current = null;
  };

  const handleCurveContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const pt = curveEventToData(e);
    const list = curves.points[curves.channel];
    const hitIdx = list.findIndex((p, i) => i > 0 && i < list.length - 1 && Math.hypot(p.x - pt.x, p.y - pt.y) < 14);
    if (hitIdx > 0) {
      const next = list.filter((_, i) => i !== hitIdx);
      setCurves((prev) => ({ ...prev, points: { ...prev.points, [prev.channel]: next } }));
    }
  };

  const sliderRow = (
    label: string,
    val: number,
    min: number,
    max: number,
    onChange: (n: number) => void,
    step = 1,
    suffix = '',
    trackBg?: string
  ) => (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between text-[12px]">
        <label className="text-slate-700 dark:text-[#e2e2e2]">{label}:</label>
        <div className="flex items-center gap-1">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={val}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              if (!Number.isNaN(parsed)) {
                onChange(Math.max(min, Math.min(max, parsed)));
              }
            }}
            className="w-[58px] px-1.5 py-[1px] text-right tabular-nums text-[12px] rounded-[2px] bg-white dark:bg-[#222222] border border-slate-300 dark:border-[#555555] text-slate-900 dark:text-[#f0f0f0] focus:outline-none focus:border-[#1473e6]"
          />
          {suffix && (
            <span className="w-3 text-[11px] text-slate-500 dark:text-[#b8b8b8]">{suffix}</span>
          )}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={val}
        onChange={(e) => onChange(Number(e.target.value))}
        style={trackBg ? ({ '--slider-track-bg': trackBg } as React.CSSProperties) : undefined}
        className="studio-slider w-full block"
      />
    </div>
  );

  const activeSc = sc.adjustments[sc.target];
  const patchSc = (patch: Partial<typeof activeSc>) => {
    setSc((prev) => ({
      ...prev,
      adjustments: {
        ...prev.adjustments,
        [prev.target]: { ...prev.adjustments[prev.target], ...patch },
      },
    }));
  };

  return (
    <div
      ref={panelRef}
      style={{ left: `${pos.x}px`, top: `${pos.y}px`, width: `${dialogWidth}px` }}
      className="fixed z-50 rounded-[2px] border border-slate-400 dark:border-[#1c1c1c] shadow-[0_14px_40px_rgba(0,0,0,0.52)] overflow-hidden bg-white dark:bg-[#323232] text-[#1e1e1e] dark:text-[#e6e6e6] select-none"
    >
      {/* Draggable Title Bar */}
      <div
        onPointerDown={handleTitlePointerDown}
        onPointerMove={handleTitlePointerMove}
        onPointerUp={handleTitlePointerUp}
        onPointerCancel={handleTitlePointerUp}
        title="Drag to move"
        className="h-8 px-3 bg-slate-100 dark:bg-[#f0f0f0] border-b border-slate-300 dark:border-[#c8c8c8] flex items-center justify-between text-[#1f1f1f] cursor-grab active:cursor-grabbing touch-none"
      >
        <span className="text-[12px] font-normal pointer-events-none">{DIALOG_TITLES[kind]}</span>
        <button
          type="button"
          onClick={() => {
            onPreview(null);
            onClose();
          }}
          className="p-1 text-[#444] hover:text-black cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

        {/* Body */}
        {kind === 'blackWhite' ? (
          <div className="p-4 flex gap-4 text-[12px]">
            {/* Left Column: Preset + 6 Channels + Tint */}
            <div className="flex-1 min-w-0 space-y-3">
              {/* Preset Row */}
              <div className="flex items-center gap-2.5 pb-1">
                <label className="text-[12px] text-slate-700 dark:text-[#e0e0e0] shrink-0">Preset:</label>
                <select
                  value={bwPreset}
                  onChange={(e) => {
                    const id = e.target.value;
                    setBwPreset(id);
                    const found = BLACK_WHITE_PRESETS.find((pr) => pr.id === id);
                    if (found) {
                      setBw((prev) => ({
                        ...prev,
                        reds: found.reds,
                        yellows: found.yellows,
                        greens: found.greens,
                        cyans: found.cyans,
                        blues: found.blues,
                        magentas: found.magentas,
                      }));
                    }
                  }}
                  className="flex-1 min-w-0 px-2 py-[3px] rounded-[2px] bg-white dark:bg-[#2a2a2a] border border-slate-400 dark:border-[#555555] text-slate-900 dark:text-[#f0f0f0] text-[12px] focus:outline-none focus:border-[#1473e6]"
                >
                  {BLACK_WHITE_PRESETS.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.label}
                    </option>
                  ))}
                  {bwPreset === 'custom' && <option value="custom">Custom</option>}
                </select>
              </div>

              {/* 6 Color Channel Sliders */}
              <div className="space-y-1.5">
                {(
                  [
                    { key: 'reds', label: 'Reds:', swatch: '#ff0000', grad: 'linear-gradient(to right, #000000, #ff0000, #ffffff)' },
                    { key: 'yellows', label: 'Yellows:', swatch: '#ffff00', grad: 'linear-gradient(to right, #000000, #ffff00, #ffffff)' },
                    { key: 'greens', label: 'Greens:', swatch: '#00ff00', grad: 'linear-gradient(to right, #000000, #00ff00, #ffffff)' },
                    { key: 'cyans', label: 'Cyans:', swatch: '#00ffff', grad: 'linear-gradient(to right, #000000, #00ffff, #ffffff)' },
                    { key: 'blues', label: 'Blues:', swatch: '#0000ff', grad: 'linear-gradient(to right, #000000, #0000ff, #ffffff)' },
                    { key: 'magentas', label: 'Magentas:', swatch: '#ff00ff', grad: 'linear-gradient(to right, #000000, #ff00ff, #ffffff)' },
                  ] as const
                ).map((ch) => (
                  <div key={ch.key} className="space-y-0">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-slate-700 dark:text-[#e2e2e2]">{ch.label}</span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-[1px] border border-black/30 dark:border-black/50 shrink-0"
                          style={{ backgroundColor: ch.swatch }}
                        />
                        <input
                          type="number"
                          min={-200}
                          max={300}
                          value={bw[ch.key]}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            if (!Number.isNaN(n)) {
                              setBwPreset('custom');
                              setBw((p) => ({ ...p, [ch.key]: Math.max(-200, Math.min(300, n)) }));
                            }
                          }}
                          className="w-[46px] px-1 py-[1px] text-right tabular-nums text-[12px] rounded-[2px] bg-white dark:bg-[#222222] border border-slate-300 dark:border-[#555555] text-slate-900 dark:text-[#f0f0f0] focus:outline-none focus:border-[#1473e6]"
                        />
                        <span className="text-[11px] text-slate-600 dark:text-[#cfcfcf] w-3">%</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-200}
                      max={300}
                      step={1}
                      value={bw[ch.key]}
                      onChange={(e) => {
                        setBwPreset('custom');
                        setBw((p) => ({ ...p, [ch.key]: Number(e.target.value) }));
                      }}
                      style={{ '--slider-track-bg': ch.grad } as React.CSSProperties}
                      className="studio-slider w-full block"
                    />
                  </div>
                ))}
              </div>

              {/* Tint Section */}
              <div className="pt-2 space-y-2 border-t border-slate-200 dark:border-[#444]">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-[12px] cursor-pointer text-slate-700 dark:text-[#e2e2e2]">
                    <input
                      type="checkbox"
                      checked={bw.tintEnabled}
                      onChange={(e) => setBw((p) => ({ ...p, tintEnabled: e.target.checked }))}
                      className="accent-[#1473e6]"
                    />
                    Tint
                  </label>
                  <label
                    className={`w-8 h-7 rounded-[2px] border border-slate-400 dark:border-[#666] overflow-hidden relative ${
                      bw.tintEnabled ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
                    }`}
                    style={{ backgroundColor: bw.tintEnabled ? bw.tintColor : 'transparent' }}
                    title="Choose Tint Color"
                  >
                    <input
                      type="color"
                      disabled={!bw.tintEnabled}
                      value={bw.tintColor}
                      onChange={(e) => {
                        const hex = e.target.value.toUpperCase();
                        const { hue, saturation } = hexToHueSat(hex);
                        setBw((p) => ({ ...p, tintColor: hex, tintHue: hue, tintSaturation: saturation }));
                      }}
                      className="opacity-0 w-full h-full cursor-pointer"
                    />
                  </label>
                </div>

                {/* Tint Hue */}
                <div className={bw.tintEnabled ? '' : 'opacity-50 pointer-events-none'}>
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-slate-700 dark:text-[#e2e2e2]">Hue</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        disabled={!bw.tintEnabled}
                        min={0}
                        max={360}
                        value={bw.tintEnabled ? bw.tintHue : ''}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (!Number.isNaN(n)) {
                            const h = Math.max(0, Math.min(360, n));
                            setBw((p) => ({ ...p, tintHue: h, tintColor: hueSatToHex(h, p.tintSaturation) }));
                          }
                        }}
                        className="w-[46px] px-1 py-[1px] text-right tabular-nums text-[12px] rounded-[2px] bg-white dark:bg-[#222222] border border-slate-300 dark:border-[#555555] text-slate-900 dark:text-[#f0f0f0] focus:outline-none focus:border-[#1473e6]"
                      />
                      <span className="text-[11px] text-slate-600 dark:text-[#cfcfcf] w-3">°</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    disabled={!bw.tintEnabled}
                    min={0}
                    max={360}
                    step={1}
                    value={bw.tintHue}
                    onChange={(e) => {
                      const h = Number(e.target.value);
                      setBw((p) => ({ ...p, tintHue: h, tintColor: hueSatToHex(h, p.tintSaturation) }));
                    }}
                    style={
                      {
                        '--slider-track-bg':
                          'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)',
                      } as React.CSSProperties
                    }
                    className="studio-slider w-full block"
                  />
                </div>

                {/* Tint Saturation */}
                <div className={bw.tintEnabled ? '' : 'opacity-50 pointer-events-none'}>
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-slate-700 dark:text-[#e2e2e2]">Saturation</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        disabled={!bw.tintEnabled}
                        min={0}
                        max={100}
                        value={bw.tintEnabled ? bw.tintSaturation : ''}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (!Number.isNaN(n)) {
                            const s = Math.max(0, Math.min(100, n));
                            setBw((p) => ({ ...p, tintSaturation: s, tintColor: hueSatToHex(p.tintHue, s) }));
                          }
                        }}
                        className="w-[46px] px-1 py-[1px] text-right tabular-nums text-[12px] rounded-[2px] bg-white dark:bg-[#222222] border border-slate-300 dark:border-[#555555] text-slate-900 dark:text-[#f0f0f0] focus:outline-none focus:border-[#1473e6]"
                      />
                      <span className="text-[11px] text-slate-600 dark:text-[#cfcfcf] w-3">%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    disabled={!bw.tintEnabled}
                    min={0}
                    max={100}
                    step={1}
                    value={bw.tintSaturation}
                    onChange={(e) => {
                      const s = Number(e.target.value);
                      setBw((p) => ({ ...p, tintSaturation: s, tintColor: hueSatToHex(p.tintHue, s) }));
                    }}
                    style={
                      {
                        '--slider-track-bg': `linear-gradient(to right, #e5e5e5, hsl(${bw.tintHue}, 100%, 50%))`,
                      } as React.CSSProperties
                    }
                    className="studio-slider w-full block"
                  />
                </div>
              </div>
            </div>

            {/* Right Column: Photoshop CC OK / Cancel / Auto / Preview */}
            <div className="w-[82px] shrink-0 flex flex-col gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  const finalImg = computeResult(sourceImage);
                  onPreview(null);
                  onApply(finalImg, DIALOG_TITLES[kind]);
                }}
                className="w-full py-1 rounded-full text-[12px] font-medium bg-transparent border border-slate-400 dark:border-[#d4d4d4] text-slate-900 dark:text-white hover:bg-[#1473e6] hover:border-[#1473e6] hover:text-white cursor-pointer"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => {
                  onPreview(null);
                  onClose();
                }}
                className="w-full py-1 rounded-full text-[12px] font-normal bg-transparent border border-slate-400 dark:border-[#787878] text-slate-800 dark:text-[#e5e5e5] hover:bg-slate-200 dark:hover:bg-[#3f3f3f] cursor-pointer"
              >
                Cancel
              </button>

              <div className="h-4" />

              <button
                type="button"
                onClick={() => {
                  const auto = computeAutoBlackWhite(sourceImage);
                  setBwPreset('custom');
                  setBw((prev) => ({ ...prev, ...auto }));
                }}
                className="w-full py-1 rounded-full text-[12px] font-normal bg-transparent border border-slate-400 dark:border-[#787878] text-slate-800 dark:text-[#e5e5e5] hover:bg-slate-200 dark:hover:bg-[#3f3f3f] cursor-pointer"
              >
                Auto
              </button>

              <label className="flex items-center gap-1.5 pt-1 text-[12px] cursor-pointer text-slate-700 dark:text-[#e2e2e2]">
                <input
                  type="checkbox"
                  checked={previewEnabled}
                  onChange={(e) => setPreviewEnabled(e.target.checked)}
                  className="accent-[#1473e6]"
                />
                Preview
              </label>

              <button
                type="button"
                onClick={() => {
                  setBwPreset('default');
                  setBw({
                    reds: 40,
                    yellows: 60,
                    greens: 40,
                    cyans: 60,
                    blues: 20,
                    magentas: 80,
                    tintEnabled: false,
                    tintColor: '#E1D3B3',
                    tintHue: 42,
                    tintSaturation: 20,
                  });
                }}
                className="mt-auto flex items-center justify-center gap-1 py-1 text-[11px] text-slate-600 dark:text-[#b8b8b8] hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
          </div>
        ) : (
        <>
        <div className="p-4 space-y-3.5 text-[12px]">
          {kind === 'brightnessContrast' && (
            <>
              {sliderRow('Brightness', bc.brightness, -150, 150, (brightness) => setBc((p) => ({ ...p, brightness })))}
              {sliderRow('Contrast', bc.contrast, -50, 100, (contrast) => setBc((p) => ({ ...p, contrast })))}
            </>
          )}

          {kind === 'levels' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] text-slate-600 dark:text-[#cfcfcf]">Channel:</label>
                <select
                  value={levels.channel}
                  onChange={(e) => setLevels((p) => ({ ...p, channel: e.target.value as ToneChannel }))}
                  className="flex-1 px-2 py-1 rounded-[2px] bg-white dark:bg-[#222] border border-slate-300 dark:border-[#555] text-slate-900 dark:text-white"
                >
                  <option value="rgb">RGB</option>
                  <option value="r">Red</option>
                  <option value="g">Green</option>
                  <option value="b">Blue</option>
                </select>
                <button
                  type="button"
                  onClick={handleAutoLevels}
                  className="px-2.5 py-1 rounded-[2px] text-[11px] bg-slate-200 dark:bg-[#444] hover:bg-slate-300 dark:hover:bg-[#555] cursor-pointer"
                >
                  Auto
                </button>
              </div>
              <canvas
                ref={histCanvasRef}
                width={360}
                height={108}
                className="w-full h-[108px] rounded-[2px] border border-slate-400 dark:border-[#555]"
              />
              {sliderRow('Shadow Input', levels.inBlack, 0, Math.max(0, levels.inWhite - 2), (inBlack) =>
                setLevels((p) => ({ ...p, inBlack }))
              )}
              {sliderRow('Midtone Gamma', Number(levels.inGamma.toFixed(2)), 0.2, 3.0, (inGamma) =>
                setLevels((p) => ({ ...p, inGamma })), 0.01
              )}
              {sliderRow('Highlight Input', levels.inWhite, Math.min(255, levels.inBlack + 2), 255, (inWhite) =>
                setLevels((p) => ({ ...p, inWhite }))
              )}
              <div className="pt-2 border-t border-slate-200 dark:border-[#444] space-y-2">
                {sliderRow('Output Black', levels.outBlack, 0, 255, (outBlack) =>
                  setLevels((p) => ({ ...p, outBlack }))
                )}
                {sliderRow('Output White', levels.outWhite, 0, 255, (outWhite) =>
                  setLevels((p) => ({ ...p, outWhite }))
                )}
              </div>
            </>
          )}

          {kind === 'curves' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] text-slate-600 dark:text-[#cfcfcf]">Channel:</label>
                <select
                  value={curves.channel}
                  onChange={(e) => setCurves((p) => ({ ...p, channel: e.target.value as ToneChannel }))}
                  className="flex-1 px-2 py-1 rounded-[2px] bg-white dark:bg-[#222] border border-slate-300 dark:border-[#555] text-slate-900 dark:text-white"
                >
                  <option value="rgb">RGB</option>
                  <option value="r">Red</option>
                  <option value="g">Green</option>
                  <option value="b">Blue</option>
                </select>
              </div>
              <canvas
                ref={curveCanvasRef}
                width={256}
                height={256}
                onPointerDown={handleCurveDown}
                onPointerMove={handleCurveMove}
                onPointerUp={handleCurveUp}
                onPointerLeave={handleCurveUp}
                onContextMenu={handleCurveContextMenu}
                className="w-[256px] h-[256px] mx-auto block rounded-[2px] border border-slate-400 dark:border-[#555] cursor-crosshair"
              />
              <div className="text-[11px] text-slate-500 dark:text-[#b5b5b5] text-center">
                Click to add points · Drag to shape · Right-click to remove
              </div>
            </>
          )}

          {kind === 'hueSaturation' && (
            <div className="space-y-3">
              {sliderRow(
                'Hue',
                hs.hue,
                -180,
                180,
                (hue) => setHs((p) => ({ ...p, hue })),
                1,
                '°',
                'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)'
              )}
              {sliderRow(
                'Saturation',
                hs.saturation,
                -100,
                100,
                (saturation) => setHs((p) => ({ ...p, saturation })),
                1,
                '',
                'linear-gradient(to right, #4f6666, #808080, #ff1e1e)'
              )}
              {sliderRow(
                'Lightness',
                hs.lightness,
                -100,
                100,
                (lightness) => setHs((p) => ({ ...p, lightness })),
                1,
                '',
                'linear-gradient(to right, #000000, #808080, #ffffff)'
              )}
            </div>
          )}

          {kind === 'colorBalance' && (
            <>
              <div className="flex items-center justify-between text-[11px] pb-1 border-b border-slate-200 dark:border-[#444]">
                {(['shadows', 'midtones', 'highlights'] as ToneRange[]).map((r) => (
                  <label key={r} className="flex items-center gap-1 capitalize cursor-pointer">
                    <input
                      type="radio"
                      name="cbRange"
                      checked={cb.range === r}
                      onChange={() => setCb((p) => ({ ...p, range: r }))}
                      className="accent-[#1473e6]"
                    />
                    {r}
                  </label>
                ))}
              </div>
              {sliderRow(
                'Cyan — Red',
                cb.cyanRed,
                -100,
                100,
                (cyanRed) => setCb((p) => ({ ...p, cyanRed })),
                1,
                '',
                'linear-gradient(to right, #00cbd9, #808080, #e62b2b)'
              )}
              {sliderRow(
                'Magenta — Green',
                cb.magentaGreen,
                -100,
                100,
                (magentaGreen) => setCb((p) => ({ ...p, magentaGreen })),
                1,
                '',
                'linear-gradient(to right, #d92bd9, #808080, #2bc82b)'
              )}
              {sliderRow(
                'Yellow — Blue',
                cb.yellowBlue,
                -100,
                100,
                (yellowBlue) => setCb((p) => ({ ...p, yellowBlue })),
                1,
                '',
                'linear-gradient(to right, #e5d220, #808080, #2660ea)'
              )}
              <label className="flex items-center gap-2 pt-1 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={cb.preserveLuminosity}
                  onChange={(e) => setCb((p) => ({ ...p, preserveLuminosity: e.target.checked }))}
                  className="accent-[#1473e6]"
                />
                Preserve Luminosity
              </label>
            </>
          )}

          {kind === 'selectiveColor' && (
            <>
              <div className="flex items-center gap-2">
                <label className="text-[11px] text-slate-600 dark:text-[#cfcfcf]">Colors:</label>
                <select
                  value={sc.target}
                  onChange={(e) => setSc((p) => ({ ...p, target: e.target.value as SelectiveColorTarget }))}
                  className="flex-1 px-2 py-1 rounded-[2px] bg-white dark:bg-[#222] border border-slate-300 dark:border-[#555] text-slate-900 dark:text-white"
                >
                  {SELECTIVE_TARGETS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              {sliderRow(
                'Cyan',
                activeSc.cyan,
                -100,
                100,
                (cyan) => patchSc({ cyan }),
                1,
                '%',
                'linear-gradient(to right, #e62b2b, #808080, #00cbd9)'
              )}
              {sliderRow(
                'Magenta',
                activeSc.magenta,
                -100,
                100,
                (magenta) => patchSc({ magenta }),
                1,
                '%',
                'linear-gradient(to right, #2bc82b, #808080, #d92bd9)'
              )}
              {sliderRow(
                'Yellow',
                activeSc.yellow,
                -100,
                100,
                (yellow) => patchSc({ yellow }),
                1,
                '%',
                'linear-gradient(to right, #2660ea, #808080, #e5d220)'
              )}
              {sliderRow(
                'Black',
                activeSc.black,
                -100,
                100,
                (black) => patchSc({ black }),
                1,
                '%',
                'linear-gradient(to right, #e8e8e8, #808080, #161616)'
              )}
              <div className="flex items-center gap-4 pt-1.5 border-t border-slate-200 dark:border-[#444] text-[11px]">
                <span className="text-slate-600 dark:text-[#cfcfcf]">Method:</span>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="scMethod"
                    checked={sc.method === 'relative'}
                    onChange={() => setSc((p) => ({ ...p, method: 'relative' }))}
                    className="accent-[#1473e6]"
                  />
                  Relative
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="scMethod"
                    checked={sc.method === 'absolute'}
                    onChange={() => setSc((p) => ({ ...p, method: 'absolute' }))}
                    className="accent-[#1473e6]"
                  />
                  Absolute
                </label>
              </div>
            </>
          )}

          {/* Live Preview & Reset Row */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-[#444] text-[11px]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={previewEnabled}
                onChange={(e) => setPreviewEnabled(e.target.checked)}
                className="accent-[#1473e6]"
              />
              Preview
            </label>
            <button
              type="button"
              onClick={handleReset}
              className="flex items-center gap-1 text-slate-600 dark:text-[#cfcfcf] hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="flex items-center justify-end gap-2 px-4 py-2.5 border-t border-slate-300 dark:border-[#242424] bg-slate-100 dark:bg-[#292929]">
          <button
            type="button"
            onClick={() => {
              const finalImg = computeResult(sourceImage);
              onPreview(null);
              onApply(finalImg, DIALOG_TITLES[kind]);
            }}
            className="px-5 py-1 rounded-full text-[12px] font-medium bg-[#1473e6] text-white hover:bg-[#0d66d0] cursor-pointer"
          >
            OK
          </button>
          <button
            type="button"
            onClick={() => {
              onPreview(null);
              onClose();
            }}
            className="px-5 py-1 rounded-full text-[12px] font-medium bg-transparent border border-slate-400 dark:border-[#787878] text-slate-800 dark:text-[#e5e5e5] hover:bg-slate-200 dark:hover:bg-[#3a3a3a] cursor-pointer"
          >
            Cancel
          </button>
        </div>
        </>
        )}
      </div>
  );
};
