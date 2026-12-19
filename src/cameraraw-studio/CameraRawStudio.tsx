import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Eye,
  RotateCcw,
  Check,
  Download,
  ZoomIn,
  ZoomOut,
  Maximize2,
  SlidersHorizontal,
} from 'lucide-react';
import { loadFileToImageData } from '../image-engine/canvasRenderer';
import { createPreviewProxy } from '../image-engine/previewProxy';
import {
  DEFAULT_CAMERA_RAW,
  applyCameraRaw,
  type CameraRawParams,
} from '../image-engine/proFilters';

interface CameraRawStudioProps {
  sourceImage: ImageData | null;
  fileName: string;
  onApplyToEditor: (result: ImageData, label: string) => void;
  onExportCanvas: (canvas: HTMLCanvasElement, defaultName: string) => void;
  onNotify: (msg: string) => void;
}

const PREVIEW_MAX_DIM = 680;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 32;

function drawHistogram(canvas: HTMLCanvasElement | null, img: ImageData | null): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#1d1d1d';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical grid lines matching Adobe Camera Raw
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const gx = Math.round((w * i) / 4) + 0.5;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }

  if (!img) return;
  const data = img.data;
  const rBins = new Uint32Array(256);
  const gBins = new Uint32Array(256);
  const bBins = new Uint32Array(256);

  // Sample evenly for ultra-fast update
  const totalPixels = data.length / 4;
  const step = totalPixels > 80000 ? Math.floor(totalPixels / 80000) : 1;
  for (let i = 0; i < data.length; i += 4 * step) {
    rBins[data[i]]++;
    gBins[data[i + 1]]++;
    bBins[data[i + 2]]++;
  }

  let maxVal = 1;
  for (let i = 4; i < 252; i++) {
    if (rBins[i] > maxVal) maxVal = rBins[i];
    if (gBins[i] > maxVal) maxVal = gBins[i];
    if (bBins[i] > maxVal) maxVal = bBins[i];
  }

  const drawChannel = (bins: Uint32Array, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * w;
      const norm = Math.min(1, bins[i] / maxVal);
      const y = h - norm * (h - 6);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  };

  ctx.globalCompositeOperation = 'screen';
  drawChannel(rBins, 'rgba(235, 72, 72, 0.72)');
  drawChannel(gBins, 'rgba(68, 210, 108, 0.72)');
  drawChannel(bBins, 'rgba(72, 148, 250, 0.78)');
  ctx.globalCompositeOperation = 'source-over';
}

interface DetailSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
  onSlideStart: () => void;
  onSlideEnd: () => void;
}

const DetailSlider: React.FC<DetailSliderProps> = ({
  label,
  value,
  min,
  max,
  onChange,
  onSlideStart,
  onSlideEnd,
}) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="text-slate-700 dark:text-[#e0e0e0]">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (!Number.isNaN(v)) onChange(Math.max(min, Math.min(max, Math.round(v))));
        }}
        className="w-14 px-1.5 py-[1px] text-right tabular-nums rounded-[2px] bg-white dark:bg-[#242424] border border-slate-300 dark:border-[#4a4a4a] text-slate-900 dark:text-[#f0f0f0] text-[11px]"
      />
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={1}
      value={value}
      onPointerDown={onSlideStart}
      onPointerUp={onSlideEnd}
      onPointerCancel={onSlideEnd}
      onChange={(e) => onChange(Number(e.target.value))}
      className="studio-slider w-full block"
    />
  </div>
);

export const CameraRawStudio: React.FC<CameraRawStudioProps> = ({
  sourceImage,
  fileName,
  onApplyToEditor,
  onExportCanvas,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const histogramCanvasRef = useRef<HTMLCanvasElement>(null);

  const proxyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullResTimerRef = useRef<number | null>(null);
  const isSlidingRef = useRef(false);

  const [photo, setPhoto] = useState<ImageData | null>(() => sourceImage);
  const [photoName, setPhotoName] = useState<string>(() => fileName || 'photo');
  const lastSourceRef = useRef<ImageData | null>(sourceImage);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [params, setParams] = useState<CameraRawParams>({ ...DEFAULT_CAMERA_RAW });
  const paramsRef = useRef(params);
  const [holdOriginal, setHoldOriginal] = useState(false);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
  }>({
    active: false,
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanY: 0,
  });

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  // Sync automatically if a different Editor image arrives
  useEffect(() => {
    if (sourceImage && sourceImage !== lastSourceRef.current) {
      lastSourceRef.current = sourceImage;
      setPhoto(sourceImage);
      setPhotoName(fileName || 'photo');
      setParams({ ...DEFAULT_CAMERA_RAW });
    }
  }, [sourceImage, fileName]);

  const previewSource = useMemo(() => {
    if (!photo) return null;
    return createPreviewProxy(photo, PREVIEW_MAX_DIM);
  }, [photo]);

  const previewScale = photo && previewSource && photo.width > 0
    ? previewSource.width / photo.width
    : 1;

  const fitView = useCallback((w: number, h: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const vw = Math.max(100, vp.clientWidth - 48);
    const vh = Math.max(100, vp.clientHeight - 48);
    const nextZoom = Math.max(MIN_ZOOM, Math.min(2, Math.min(vw / w, vh / h)));
    setZoom(Number(nextZoom.toFixed(4)));
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (photo) {
      const id = window.requestAnimationFrame(() => fitView(photo.width, photo.height));
      return () => window.cancelAnimationFrame(id);
    }
  }, [photo, fitView]);

  const putToCanvas = useCallback(
    (ref: React.MutableRefObject<HTMLCanvasElement | null>, img: ImageData) => {
      if (!ref.current) ref.current = document.createElement('canvas');
      const c = ref.current;
      if (c.width !== img.width || c.height !== img.height) {
        c.width = img.width;
        c.height = img.height;
      }
      const ctx = c.getContext('2d');
      ctx?.putImageData(img, 0, 0);
      return c;
    },
    []
  );

  const presentImage = useCallback((img: ImageData) => {
    const display = displayCanvasRef.current;
    if (!display) return;
    if (display.width !== img.width || display.height !== img.height) {
      display.width = img.width;
      display.height = img.height;
    }
    const ctx = display.getContext('2d');
    ctx?.putImageData(img, 0, 0);
    drawHistogram(histogramCanvasRef.current, img);
  }, []);

  const scheduleFullRes = useCallback(() => {
    if (fullResTimerRef.current !== null) {
      window.clearTimeout(fullResTimerRef.current);
      fullResTimerRef.current = null;
    }
    if (!photo || holdOriginal || isSlidingRef.current) return;
    fullResTimerRef.current = window.setTimeout(() => {
      fullResTimerRef.current = null;
      if (isSlidingRef.current || !photo) return;
      const p = paramsRef.current;
      const isNeutral =
        p.sharpening <= 0 && p.noiseReduction <= 0 && p.colorNoiseReduction <= 0;
      const finalImg = isNeutral ? photo : applyCameraRaw(photo, p, 1);
      putToCanvas(fullCanvasRef, finalImg);
      presentImage(finalImg);
    }, 80);
  }, [photo, holdOriginal, putToCanvas, presentImage]);

  // Smooth rAF preview rendering while sliders move
  useEffect(() => {
    if (!photo || !previewSource) {
      drawHistogram(histogramCanvasRef.current, null);
      return;
    }

    if (holdOriginal) {
      presentImage(photo);
      return;
    }

    const isNeutral =
      params.sharpening <= 0 &&
      params.noiseReduction <= 0 &&
      params.colorNoiseReduction <= 0;

    if (isNeutral) {
      presentImage(photo);
      return;
    }

    const rafId = window.requestAnimationFrame(() => {
      const previewOut = applyCameraRaw(previewSource, params, previewScale);
      putToCanvas(proxyCanvasRef, previewOut);
      presentImage(previewOut);
      if (!isSlidingRef.current) {
        scheduleFullRes();
      }
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [photo, previewSource, previewScale, params, holdOriginal, putToCanvas, presentImage, scheduleFullRes]);

  // Global release safety so full-res always catches up after drag ends anywhere
  useEffect(() => {
    const endSlide = () => {
      if (isSlidingRef.current) {
        isSlidingRef.current = false;
        scheduleFullRes();
      }
    };
    window.addEventListener('pointerup', endSlide, true);
    window.addEventListener('pointercancel', endSlide, true);
    return () => {
      window.removeEventListener('pointerup', endSlide, true);
      window.removeEventListener('pointercancel', endSlide, true);
      if (fullResTimerRef.current !== null) {
        window.clearTimeout(fullResTimerRef.current);
      }
    };
  }, [scheduleFullRes]);

  // Keyboard zoom shortcuts (Ctrl++, Ctrl+-, Ctrl+0)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!photo) return;
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'TEXTAREA' ||
          (target.tagName === 'INPUT' &&
            !['range', 'checkbox', 'radio', 'button'].includes(
              (target as HTMLInputElement).type
            )));
      if (isTextInput) return;

      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setZoom((z) => Math.min(MAX_ZOOM, Number((z * 1.25).toFixed(4))));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(MIN_ZOOM, Number((z * 0.8).toFixed(4))));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        fitView(photo.width, photo.height);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [photo, fitView]);

  const handleImportFile = async (file: File) => {
    try {
      const loaded = await loadFileToImageData(file);
      setPhoto(loaded.imageData);
      setPhotoName(loaded.name);
      setParams({ ...DEFAULT_CAMERA_RAW });
      onNotify(`Loaded ${loaded.name} in Camera Raw`);
    } catch {
      onNotify('Failed to open image file');
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!photo) return;
    e.preventDefault();
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((zoom * factor).toFixed(4))));
    if (nextZoom === zoom) return;

    // Cursor-centered zoom math
    const mx = e.clientX - (rect.left + rect.width / 2);
    const my = e.clientY - (rect.top + rect.height / 2);
    const ratio = nextZoom / zoom;
    setPan((prev) => ({
      x: mx - (mx - prev.x) * ratio,
      y: my - (my - prev.y) * ratio,
    }));
    setZoom(nextZoom);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!photo) return;
    dragRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.startPanX + (e.clientX - dragRef.current.startClientX),
      y: dragRef.current.startPanY + (e.clientY - dragRef.current.startClientY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const buildFullResResult = (): ImageData | null => {
    if (!photo) return null;
    const isNeutral =
      params.sharpening <= 0 &&
      params.noiseReduction <= 0 &&
      params.colorNoiseReduction <= 0;
    return isNeutral ? new ImageData(new Uint8ClampedArray(photo.data), photo.width, photo.height) : applyCameraRaw(photo, params, 1);
  };

  const handleApplyToEditor = () => {
    const result = buildFullResResult();
    if (!result) return;
    onApplyToEditor(result, 'Camera Raw');
  };

  const handleExportResult = () => {
    const result = buildFullResResult();
    if (!result) return;
    const out = document.createElement('canvas');
    out.width = result.width;
    out.height = result.height;
    const ctx = out.getContext('2d');
    ctx?.putImageData(result, 0, 0);
    const clean = photoName.replace(/\.[^.]+$/, '') || 'photo';
    onExportCanvas(out, `${clean}-cameraraw`);
  };

  const updateParam = <K extends keyof CameraRawParams>(key: K, val: CameraRawParams[K]) => {
    setParams((prev) => ({ ...prev, [key]: val }));
  };

  const displayW = photo ? Math.max(1, photo.width * zoom) : 0;
  const displayH = photo ? Math.max(1, photo.height * zoom) : 0;

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden bg-slate-200 dark:bg-[#1e1e1e]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportFile(f);
          e.target.value = '';
        }}
      />

      {/* Left Camera Raw Detail Panel */}
      <aside className="w-[272px] shrink-0 bg-slate-100 dark:bg-[#2b2b2b] border-r border-slate-300 dark:border-[#1c1c1c] flex flex-col select-none">
        {/* Header */}
        <div className="h-11 px-3 border-b border-slate-300 dark:border-[#1f1f1f] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-blue-500 shrink-0" />
            <h2 className="text-[13px] font-semibold truncate">Camera Raw</h2>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium shrink-0 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open
          </button>
        </div>

        {/* Histogram + Detail Sliders */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {/* Live RGB Histogram */}
          <div className="rounded-[2px] overflow-hidden border border-slate-300 dark:border-[#1a1a1a] bg-[#1d1d1d]">
            <canvas
              ref={histogramCanvasRef}
              width={246}
              height={76}
              className="block w-full h-[76px]"
            />
          </div>

          {/* Detail Section — strictly Sharpening, Noise Reduction, Color Noise Reduction */}
          <div className="space-y-3.5">
            <div className="pb-1 border-b border-slate-300 dark:border-[#3e3e3e] text-[12px] font-semibold text-slate-800 dark:text-[#ececec]">
              Detail
            </div>

            <DetailSlider
              label="Sharpening"
              value={params.sharpening}
              min={0}
              max={150}
              onChange={(v) => updateParam('sharpening', v)}
              onSlideStart={() => {
                isSlidingRef.current = true;
              }}
              onSlideEnd={() => {
                isSlidingRef.current = false;
                scheduleFullRes();
              }}
            />

            <DetailSlider
              label="Noise Reduction"
              value={params.noiseReduction}
              min={0}
              max={100}
              onChange={(v) => updateParam('noiseReduction', v)}
              onSlideStart={() => {
                isSlidingRef.current = true;
              }}
              onSlideEnd={() => {
                isSlidingRef.current = false;
                scheduleFullRes();
              }}
            />

            <DetailSlider
              label="Color Noise Reduction"
              value={params.colorNoiseReduction}
              min={0}
              max={100}
              onChange={(v) => updateParam('colorNoiseReduction', v)}
              onSlideStart={() => {
                isSlidingRef.current = true;
              }}
              onSlideEnd={() => {
                isSlidingRef.current = false;
                scheduleFullRes();
              }}
            />

            <p className="text-[10px] leading-relaxed text-slate-500 dark:text-[#9f9f9f]">
              For a more accurate preview, zoom the preview size to 100% or larger when adjusting the controls in this panel.
            </p>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="p-3 border-t border-slate-300 dark:border-[#1f1f1f] space-y-2 shrink-0">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!photo}
              onPointerDown={() => setHoldOriginal(true)}
              onPointerUp={() => setHoldOriginal(false)}
              onPointerLeave={() => setHoldOriginal(false)}
              onPointerCancel={() => setHoldOriginal(false)}
              className="flex items-center justify-center gap-1 py-1.5 rounded-[2px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] hover:bg-slate-200 dark:hover:bg-[#424242] text-[11px] font-medium disabled:opacity-40 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              Compare
            </button>
            <button
              type="button"
              disabled={!photo}
              onClick={() => setParams({ ...DEFAULT_CAMERA_RAW })}
              className="flex items-center justify-center gap-1 py-1.5 rounded-[2px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] hover:bg-slate-200 dark:hover:bg-[#424242] text-[11px] font-medium disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
          <button
            type="button"
            disabled={!photo}
            onClick={handleApplyToEditor}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded-[3px] bg-blue-600 hover:bg-blue-500 text-white text-[12px] font-medium disabled:opacity-40 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Apply to Editor
          </button>
          <button
            type="button"
            disabled={!photo}
            onClick={handleExportResult}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-[3px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] hover:bg-slate-200 dark:hover:bg-[#424242] text-[11px] font-medium disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Save Photo
          </button>
        </div>
      </aside>

      {/* Main Preview Canvas Viewport */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {photo && (
          <div className="h-8 px-3 bg-slate-200/80 dark:bg-[#262626] border-b border-slate-300 dark:border-[#1a1a1a] flex items-center justify-between text-[11px] shrink-0">
            <span className="truncate text-slate-600 dark:text-zinc-300">
              {photoName} · {photo.width} × {photo.height} px
              {holdOriginal ? ' · Showing Original' : ''}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z * 0.8).toFixed(4))))}
                className="p-1 rounded-[2px] hover:bg-slate-300 dark:hover:bg-[#3c3c3c] cursor-pointer"
                title="Zoom Out (Ctrl+-)"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="w-12 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z * 1.25).toFixed(4))))}
                className="p-1 rounded-[2px] hover:bg-slate-300 dark:hover:bg-[#3c3c3c] cursor-pointer"
                title="Zoom In (Ctrl++)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="px-1.5 py-0.5 rounded-[2px] hover:bg-slate-300 dark:hover:bg-[#3c3c3c] cursor-pointer tabular-nums"
                title="Actual Pixels (100%)"
              >
                100%
              </button>
              <button
                type="button"
                onClick={() => fitView(photo.width, photo.height)}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] hover:bg-slate-300 dark:hover:bg-[#3c3c3c] cursor-pointer"
                title="Fit to Screen (Ctrl+0)"
              >
                <Maximize2 className="w-3 h-3" />
                Fit
              </button>
            </div>
          </div>
        )}

        <main
          ref={viewportRef}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDraggingFile) setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            const f = e.dataTransfer.files?.[0];
            if (f && f.type.startsWith('image/')) handleImportFile(f);
          }}
          className={`relative flex-1 overflow-hidden bg-slate-200 dark:bg-[#191919] flex items-center justify-center select-none touch-none ${
            photo ? 'cursor-grab active:cursor-grabbing' : ''
          } ${isDraggingFile ? 'ring-2 ring-inset ring-blue-500' : ''}`}
        >
          {!photo ? (
            <div className="max-w-md w-full px-6 py-10 text-center">
              <div className="w-12 h-12 mx-auto mb-3.5 rounded-lg bg-slate-300/80 dark:bg-zinc-800 flex items-center justify-center text-blue-500">
                <SlidersHorizontal className="w-6 h-6" />
              </div>
              <h3 className="text-[16px] font-semibold text-slate-900 dark:text-zinc-100">
                Camera Raw
              </h3>
              <p className="mt-1.5 text-[12px] text-slate-600 dark:text-zinc-400 leading-relaxed">
                Open a photo for crisp Sharpening, Noise Reduction, and Color Noise Reduction.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-[3px] text-[13px] font-medium bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                Open Photo
              </button>
            </div>
          ) : (
            <div
              className="absolute left-1/2 top-1/2 shrink-0 flex-none shadow-[0_12px_40px_rgba(0,0,0,0.55)]"
              style={{
                transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px)`,
                width: displayW,
                height: displayH,
              }}
            >
              <canvas
                ref={displayCanvasRef}
                className="block w-full h-full"
                style={{ imageRendering: zoom >= 3 ? 'pixelated' : 'auto' }}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
