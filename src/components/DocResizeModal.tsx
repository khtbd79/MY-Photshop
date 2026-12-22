import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ScanLine,
  Upload,
  Sparkles,
  Maximize2,
  RotateCcw,
  RotateCw,
  Download,
  Check,
  Eye,
  Move,
  Loader2,
} from 'lucide-react';
import type { ImageFormat } from '../types';
import { exportCanvasToBlob, saveBlobToDisk } from '../image-engine/exportUtils';
import { loadFileToImageData } from '../image-engine/canvasRenderer';
import { formatBytes } from '../image-engine/units';
import {
  DOC_PRESETS,
  computeWarpedSize,
  detectDocumentQuad,
  fullFrameQuad,
  orderQuadCorners,
  warpDocumentImage,
  type DocEnhanceMode,
  type DocPresetId,
  type DocQuad,
  type NormPoint,
} from '../image-engine/docResizeEngine';

interface DocResizeModalProps {
  initialImage: ImageData | null;
  initialFileName: string;
  initialDpi: number;
  onApplyToEditor: (result: ImageData, fileName: string) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}

type DragMode =
  | { type: 'corner'; index: number }
  | { type: 'edge'; index: number; startPt: NormPoint; startQuad: DocQuad }
  | { type: 'move'; startPt: NormPoint; startQuad: DocQuad }
  | null;

type ViewTab = 'adjust' | 'preview';

const ENHANCE_MODES: Array<{ id: DocEnhanceMode; label: string; desc: string }> = [
  { id: 'original', label: 'Original', desc: 'True photo color' },
  { id: 'magic', label: 'Magic Color', desc: 'Bright white paper' },
  { id: 'bw', label: 'Clean B&W', desc: 'Sharp photocopy' },
  { id: 'grayscale', label: 'Grayscale', desc: 'Balanced grey scan' },
];

function rotateImageData90(src: ImageData, clockwise: boolean): ImageData {
  const { width: w, height: h, data } = src;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sp = (y * w + x) * 4;
      const dx = clockwise ? h - 1 - y : y;
      const dy = clockwise ? x : w - 1 - x;
      const dp = (dy * h + dx) * 4;
      out[dp] = data[sp];
      out[dp + 1] = data[sp + 1];
      out[dp + 2] = data[sp + 2];
      out[dp + 3] = data[sp + 3];
    }
  }
  return new ImageData(out, h, w);
}

function rotateImageData180(src: ImageData): ImageData {
  const { width: w, height: h, data } = src;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sp = (y * w + x) * 4;
      const dp = ((h - 1 - y) * w + (w - 1 - x)) * 4;
      out[dp] = data[sp];
      out[dp + 1] = data[sp + 1];
      out[dp + 2] = data[sp + 2];
      out[dp + 3] = data[sp + 3];
    }
  }
  return new ImageData(out, w, h);
}

function pointInQuad(pt: NormPoint, quad: DocQuad): boolean {
  let inside = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const xi = quad[i].x, yi = quad[i].y;
    const xj = quad[j].x, yj = quad[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function imageDataToCanvas(img: ImageData): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d')!;
  ctx.putImageData(img, 0, 0);
  return c;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function bilerpQuad(quad: DocQuad, u: number, v: number): NormPoint {
  const topX = quad[0].x + (quad[1].x - quad[0].x) * u;
  const topY = quad[0].y + (quad[1].y - quad[0].y) * u;
  const botX = quad[3].x + (quad[2].x - quad[3].x) * u;
  const botY = quad[3].y + (quad[2].y - quad[3].y) * u;
  return { x: topX + (botX - topX) * v, y: topY + (botY - topY) * v };
}

export const DocResizeModal: React.FC<DocResizeModalProps> = ({
  initialImage,
  initialFileName,
  initialDpi,
  onApplyToEditor,
  onClose,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const srcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [sourceImage, setSourceImage] = useState<ImageData | null>(initialImage);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string>('');
  const [fileName, setFileName] = useState<string>(initialFileName || 'document.png');
  const [quad, setQuad] = useState<DocQuad>(() => fullFrameQuad(0.06));
  const [detectInfo, setDetectInfo] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<ViewTab>('adjust');

  const [presetId, setPresetId] = useState<DocPresetId>('auto');
  const [enhanceMode, setEnhanceMode] = useState<DocEnhanceMode>('magic');
  const [brightness, setBrightness] = useState<number>(0);
  const [contrast, setContrast] = useState<number>(0);
  const [saveFormat, setSaveFormat] = useState<ImageFormat>('application/pdf');

  const [drag, setDrag] = useState<DragMode>(null);
  const [activeCorner, setActiveCorner] = useState<number | null>(null);
  const [draggingFile, setDraggingFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 680, h: 480 });

  // Measure available stage area dynamically
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const runAutoDetect = useCallback((img: ImageData) => {
    const det = detectDocumentQuad(img);
    setQuad(det.quad);
    if (det.confidence >= 0.45) {
      setDetectInfo(`Auto-detected (${det.elapsedMs} ms)`);
    } else {
      setDetectInfo(`Adjust corners manually (${det.elapsedMs} ms)`);
    }
  }, []);

  // Sync offscreen source canvas & auto-detect corners immediately on load
  useEffect(() => {
    if (!sourceImage) {
      srcCanvasRef.current = null;
      setSourcePreviewUrl('');
      return;
    }
    const c = imageDataToCanvas(sourceImage);
    srcCanvasRef.current = c;
    setSourcePreviewUrl(c.toDataURL('image/jpeg', 0.9));
    runAutoDetect(sourceImage);
  }, [sourceImage, runAutoDetect]);

  // Compute fitted display box inside stage (with generous margin so edge handles are easy to grab!)
  const displayBox = useMemo(() => {
    if (!sourceImage) return { x: 0, y: 0, w: 0, h: 0 };
    const pad = 28;
    const availW = Math.max(80, stageSize.w - pad * 2);
    const availH = Math.max(80, stageSize.h - pad * 2);
    const scale = Math.min(availW / sourceImage.width, availH / sourceImage.height);
    const w = Math.max(20, sourceImage.width * scale);
    const h = Math.max(20, sourceImage.height * scale);
    return {
      x: (stageSize.w - w) * 0.5,
      y: (stageSize.h - h) * 0.5,
      w,
      h,
    };
  }, [sourceImage, stageSize]);

  // Compute preview warped imageData when viewing Straight Preview tab
  const warpedPreview = useMemo(() => {
    if (!sourceImage || viewTab !== 'preview') return null;
    return warpDocumentImage(sourceImage, quad, presetId, enhanceMode, brightness, contrast, 1280);
  }, [sourceImage, viewTab, quad, presetId, enhanceMode, brightness, contrast]);

  useEffect(() => {
    if (!warpedPreview || !previewCanvasRef.current) return;
    const c = previewCanvasRef.current;
    c.width = warpedPreview.width;
    c.height = warpedPreview.height;
    const ctx = c.getContext('2d');
    if (ctx) ctx.putImageData(warpedPreview, 0, 0);
  }, [warpedPreview]);

  const outputSize = useMemo(() => {
    if (!sourceImage) return null;
    return computeWarpedSize(sourceImage.width, sourceImage.height, quad, presetId);
  }, [sourceImage, quad, presetId]);

  const loadFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|bmp|gif|avif)$/i.test(file.name)) {
        onNotify('Please choose a valid image file.');
        return;
      }
      setBusy(true);
      try {
        const loaded = await loadFileToImageData(file);
        setFileName(loaded.name || file.name);
        setViewTab('adjust');
        setSourceImage(loaded.imageData);
      } catch {
        onNotify('Could not open that image file.');
      } finally {
        setBusy(false);
      }
    },
    [onNotify]
  );

  const clientToNorm = useCallback(
    (clientX: number, clientY: number): NormPoint => {
      const stage = stageRef.current;
      if (!stage || displayBox.w <= 0 || displayBox.h <= 0) return { x: 0.5, y: 0.5 };
      const rect = stage.getBoundingClientRect();
      const lx = clientX - rect.left - displayBox.x;
      const ly = clientY - rect.top - displayBox.y;
      return {
        x: clamp01(lx / displayBox.w),
        y: clamp01(ly / displayBox.h),
      };
    },
    [displayBox]
  );

  const handlePointerDownStage = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!sourceImage) return;
    const pt = clientToNorm(e.clientX, e.clientY);
    if (pointInQuad(pt, quad)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({
        type: 'move',
        startPt: pt,
        startQuad: quad.map((p) => ({ ...p })) as DocQuad,
      });
    }
  };

  const handlePointerDownCorner = (e: React.PointerEvent, index: number) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDrag({ type: 'corner', index });
    setActiveCorner(index);
  };

  const handlePointerDownEdge = (e: React.PointerEvent, index: number) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDrag({
      type: 'edge',
      index,
      startPt: clientToNorm(e.clientX, e.clientY),
      startQuad: quad.map((p) => ({ ...p })) as DocQuad,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const pt = clientToNorm(e.clientX, e.clientY);
    if (drag.type === 'corner') {
      setQuad((prev) => {
        const next = prev.map((p) => ({ ...p })) as DocQuad;
        next[drag.index] = pt;
        return next;
      });
    } else if (drag.type === 'edge') {
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      const iA = drag.index;
      const iB = (drag.index + 1) % 4;
      setQuad(() => {
        const next = drag.startQuad.map((p) => ({ ...p })) as DocQuad;
        next[iA] = { x: clamp01(next[iA].x + dx), y: clamp01(next[iA].y + dy) };
        next[iB] = { x: clamp01(next[iB].x + dx), y: clamp01(next[iB].y + dy) };
        return next;
      });
    } else if (drag.type === 'move') {
      const rawDx = pt.x - drag.startPt.x;
      const rawDy = pt.y - drag.startPt.y;
      // Keep the entire quad strictly within [0, 1] when moving
      const minX = Math.min(...drag.startQuad.map((p) => p.x));
      const maxX = Math.max(...drag.startQuad.map((p) => p.x));
      const minY = Math.min(...drag.startQuad.map((p) => p.y));
      const maxY = Math.max(...drag.startQuad.map((p) => p.y));
      const dx = Math.max(-minX, Math.min(1 - maxX, rawDx));
      const dy = Math.max(-minY, Math.min(1 - maxY, rawDy));
      setQuad(
        drag.startQuad.map((p) => ({
          x: p.x + dx,
          y: p.y + dy,
        })) as DocQuad
      );
    }
  };

  const handlePointerUp = () => {
    if (drag?.type === 'corner') {
      setQuad((prev) => orderQuadCorners(prev));
    }
    setDrag(null);
    setActiveCorner(null);
  };

  const handleRotate = (clockwise: boolean) => {
    if (!sourceImage) return;
    setSourceImage(rotateImageData90(sourceImage, clockwise));
  };

  const handleRotate180 = () => {
    if (!sourceImage) return;
    setSourceImage(rotateImageData180(sourceImage));
  };

  const handleApplyToEditor = () => {
    if (!sourceImage) return;
    setBusy(true);
    // Use requestAnimationFrame so spinner renders immediately before warp on large photos
    requestAnimationFrame(() => {
      try {
        const cleanQuad = orderQuadCorners(quad);
        const result = warpDocumentImage(sourceImage, cleanQuad, presetId, enhanceMode, brightness, contrast);
        onApplyToEditor(result, fileName.replace(/\.[^.]+$/, '') + '-doc.png');
        onNotify(`Document straightened (${result.width} × ${result.height} px)`);
        onClose();
      } catch {
        onNotify('Failed to straighten document.');
      } finally {
        setBusy(false);
      }
    });
  };

  const handleSaveDirect = async () => {
    if (!sourceImage) return;
    setBusy(true);
    try {
      const cleanQuad = orderQuadCorners(quad);
      const result = warpDocumentImage(sourceImage, cleanQuad, presetId, enhanceMode, brightness, contrast);
      const c = imageDataToCanvas(result);
      const blob = await exportCanvasToBlob(c, saveFormat, 95, initialDpi || 300);
      const base = fileName.replace(/\.[^.]+$/, '') + '-scan';
      const res = await saveBlobToDisk(blob, base, saveFormat);
      if (res.saved) {
        onNotify(`Saved ${base} (${result.width} × ${result.height} px · ${formatBytes(blob.size)})`);
      }
    } catch {
      onNotify('Failed to export document.');
    } finally {
      setBusy(false);
    }
  };

  // Magnifier loupe drawing for pixel-perfect corner positioning
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (activeCorner === null || !loupeCanvasRef.current || !srcCanvasRef.current || !sourceImage) return;
    const lc = loupeCanvasRef.current;
    const ctx = lc.getContext('2d');
    if (!ctx) return;
    const pt = quad[activeCorner];
    const sz = 112;
    const zoomSpan = Math.max(40, Math.min(sourceImage.width, sourceImage.height) * 0.14);
    const sx = pt.x * sourceImage.width - zoomSpan * 0.5;
    const sy = pt.y * sourceImage.height - zoomSpan * 0.5;

    ctx.fillStyle = '#181a1f';
    ctx.fillRect(0, 0, sz, sz);
    ctx.drawImage(srcCanvasRef.current, sx, sy, zoomSpan, zoomSpan, 0, 0, sz, sz);

    // Crosshair
    ctx.strokeStyle = '#00a2ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sz * 0.5 - 14, sz * 0.5);
    ctx.lineTo(sz * 0.5 + 14, sz * 0.5);
    ctx.moveTo(sz * 0.5, sz * 0.5 - 14);
    ctx.lineTo(sz * 0.5, sz * 0.5 + 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sz * 0.5, sz * 0.5, 4, 0, Math.PI * 2);
    ctx.stroke();
  }, [activeCorner, quad, sourceImage]);

  // Convert normalized quad to SVG coordinates inside stage
  const svgCorners = useMemo(
    () =>
      quad.map((p) => ({
        x: displayBox.x + p.x * displayBox.w,
        y: displayBox.y + p.y * displayBox.h,
      })),
    [quad, displayBox]
  );

  const quadPathStr = svgCorners.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const outerOverlayPath = `M 0 0 H ${stageSize.w} V ${stageSize.h} H 0 Z M ${svgCorners[0].x} ${svgCorners[0].y} L ${svgCorners[1].x} ${svgCorners[1].y} L ${svgCorners[2].x} ${svgCorners[2].y} L ${svgCorners[3].x} ${svgCorners[3].y} Z`;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-2.5 sm:p-4">
      <div className="w-full max-w-6xl h-[90vh] flex flex-col bg-white dark:bg-[#202226] border border-slate-300 dark:border-zinc-700 rounded-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#26292e] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <ScanLine className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 leading-tight truncate">
                DOC RESIZE
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-tight truncate">
                Auto-straighten NID, Passport & Documents · Drag corners or move box · 100% offline
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {sourceImage && (
              <div className="flex items-center rounded border border-slate-300 dark:border-zinc-700 overflow-hidden bg-slate-50 dark:bg-zinc-900 text-[11px]">
                <button
                  onClick={() => setViewTab('adjust')}
                  className={`flex items-center gap-1 px-2.5 py-1 font-medium cursor-pointer ${
                    viewTab === 'adjust'
                      ? 'bg-[#0066ff] text-white'
                      : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Move className="w-3 h-3" />
                  Adjust Corners
                </button>
                <button
                  onClick={() => setViewTab('preview')}
                  className={`flex items-center gap-1 px-2.5 py-1 font-medium cursor-pointer ${
                    viewTab === 'preview'
                      ? 'bg-[#0066ff] text-white'
                      : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  Straight Preview
                </button>
              </div>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-700 cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Hidden file picker */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void loadFile(f);
            e.target.value = '';
          }}
          className="hidden"
        />

        {/* Main Workspace */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Interactive Canvas Stage */}
          <div
            ref={stageRef}
            onDragOver={(e) => {
              e.preventDefault();
              setDraggingFile(true);
            }}
            onDragLeave={() => setDraggingFile(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDraggingFile(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void loadFile(f);
            }}
            className={`relative flex-1 min-w-0 min-h-[260px] flex items-center justify-center overflow-hidden select-none touch-none ${
              draggingFile
                ? 'bg-blue-500/15 ring-2 ring-inset ring-blue-500'
                : 'bg-[#1a1c20]'
            }`}
          >
            {!sourceImage ? (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full max-w-md mx-4 border-2 border-dashed border-blue-400/60 hover:border-blue-500 rounded-xl bg-[#22252b] px-8 py-12 text-center cursor-pointer transition-colors"
              >
                <Upload className="w-10 h-10 mx-auto mb-3 text-blue-400" />
                <div className="text-sm font-semibold text-zinc-100">
                  Drop or choose a tilted document photo
                </div>
                <p className="text-xs text-zinc-400 mt-1">
                  NID Card, Passport, Receipt, or Paper — corners are detected automatically
                </p>
              </button>
            ) : viewTab === 'adjust' ? (
              <>
                {/* Source Document Photo */}
                {sourcePreviewUrl && (
                  <img
                    src={sourcePreviewUrl}
                    alt={fileName}
                    draggable={false}
                    style={{
                      position: 'absolute',
                      left: displayBox.x,
                      top: displayBox.y,
                      width: displayBox.w,
                      height: displayBox.h,
                    }}
                    className="pointer-events-none rounded-[2px] shadow-xl"
                  />
                )}

                {/* Interactive SVG Quad Overlay */}
                <svg
                  width={stageSize.w}
                  height={stageSize.h}
                  className="absolute inset-0"
                  onPointerDown={handlePointerDownStage}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                >
                  {/* Dark dimmed mask outside selected quad */}
                  <path d={outerOverlayPath} fill="rgba(0,0,0,0.52)" fillRule="evenodd" className="pointer-events-none" />

                  {/* Perspective 3x3 grid inside quad to verify straight lines */}
                  {[1 / 3, 2 / 3].map((t) => {
                    const h0 = bilerpQuad(quad, 0, t);
                    const h1 = bilerpQuad(quad, 1, t);
                    const v0 = bilerpQuad(quad, t, 0);
                    const v1 = bilerpQuad(quad, t, 1);
                    return (
                      <g key={t} className="pointer-events-none">
                        <line
                          x1={displayBox.x + h0.x * displayBox.w}
                          y1={displayBox.y + h0.y * displayBox.h}
                          x2={displayBox.x + h1.x * displayBox.w}
                          y2={displayBox.y + h1.y * displayBox.h}
                          stroke="rgba(255,255,255,0.45)"
                          strokeWidth="1"
                          strokeDasharray="4 4"
                        />
                        <line
                          x1={displayBox.x + v0.x * displayBox.w}
                          y1={displayBox.y + v0.y * displayBox.h}
                          x2={displayBox.x + v1.x * displayBox.w}
                          y2={displayBox.y + v1.y * displayBox.h}
                          stroke="rgba(255,255,255,0.45)"
                          strokeWidth="1"
                          strokeDasharray="4 4"
                        />
                      </g>
                    );
                  })}

                  {/* Main draggable interior polygon outline */}
                  <polygon
                    points={quadPathStr}
                    fill="rgba(0, 122, 255, 0.04)"
                    stroke="#1e90ff"
                    strokeWidth="2.5"
                    style={{ cursor: drag?.type === 'move' ? 'grabbing' : 'grab' }}
                  />

                  {/* 4 Edge Midpoint Handles (drag an entire side!) */}
                  {[0, 1, 2, 3].map((i) => {
                    const a = svgCorners[i];
                    const b = svgCorners[(i + 1) % 4];
                    const mx = (a.x + b.x) * 0.5;
                    const my = (a.y + b.y) * 0.5;
                    return (
                      <circle
                        key={`edge-${i}`}
                        cx={mx}
                        cy={my}
                        r={6.5}
                        fill="#ffffff"
                        stroke="#1e90ff"
                        strokeWidth={2}
                        style={{ cursor: 'move' }}
                        onPointerDown={(e) => handlePointerDownEdge(e, i)}
                      />
                    );
                  })}

                  {/* 4 Corner Handles (big hit target + crisp visual dot) */}
                  {svgCorners.map((c, i) => {
                    const isActive = activeCorner === i;
                    return (
                      <g
                        key={`corner-${i}`}
                        style={{ cursor: 'crosshair' }}
                        onPointerDown={(e) => handlePointerDownCorner(e, i)}
                      >
                        <circle cx={c.x} cy={c.y} r={18} fill="transparent" />
                        <circle
                          cx={c.x}
                          cy={c.y}
                          r={isActive ? 10 : 8.5}
                          fill="#ffffff"
                          stroke={isActive ? '#00d2ff' : '#0066ff'}
                          strokeWidth={3}
                        />
                        <circle cx={c.x} cy={c.y} r={2.5} fill="#0066ff" />
                      </g>
                    );
                  })}
                </svg>

                {/* Live 2.8x Magnifier Loupe when dragging any corner */}
                {activeCorner !== null && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 14,
                      left: svgCorners[activeCorner].x < stageSize.w * 0.5 ? undefined : 14,
                      right: svgCorners[activeCorner].x < stageSize.w * 0.5 ? 14 : undefined,
                    }}
                    className="pointer-events-none rounded-full overflow-hidden border-2 border-[#00a2ff] shadow-2xl bg-[#181a1f]"
                  >
                    <canvas ref={loupeCanvasRef} width={112} height={112} className="block" />
                  </div>
                )}

                {/* Subtle status chip at bottom center */}
                {detectInfo && (
                  <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded bg-black/70 text-[11px] text-zinc-200 pointer-events-none flex items-center gap-1.5 whitespace-nowrap">
                    <Sparkles className="w-3 h-3 text-blue-400" />
                    <span>{detectInfo}</span>
                  </div>
                )}
              </>
            ) : (
              /* Straightened Result Preview */
              <div className="p-5 w-full h-full flex items-center justify-center">
                <canvas
                  ref={previewCanvasRef}
                  className="max-w-full max-h-full object-contain rounded shadow-2xl bg-white border border-zinc-600"
                />
              </div>
            )}

            {busy && (
              <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                <div className="flex items-center gap-2 px-4 py-2 rounded bg-zinc-900 border border-zinc-700 text-xs text-white">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                  <span>Processing document…</span>
                </div>
              </div>
            )}
          </div>

          {/* Right Controls Sidebar */}
          <div className="w-full md:w-[272px] shrink-0 border-t md:border-t-0 md:border-l border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-[#222428] p-3.5 overflow-y-auto space-y-4 text-xs">
            {/* Quick Tools */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-zinc-200">Quick Actions</span>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  Open File
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => sourceImage && runAutoDetect(sourceImage)}
                  disabled={!sourceImage}
                  className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded border border-blue-500/40 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-medium hover:bg-blue-600/20 disabled:opacity-40 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Auto Detect
                </button>
                <button
                  onClick={() => setQuad(fullFrameQuad(0))}
                  disabled={!sourceImage}
                  className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Full Frame
                </button>
                <button
                  onClick={() => handleRotate(false)}
                  disabled={!sourceImage}
                  className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Rotate Left
                </button>
                <button
                  onClick={() => handleRotate(true)}
                  disabled={!sourceImage}
                  className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate Right
                </button>
                <button
                  onClick={handleRotate180}
                  disabled={!sourceImage}
                  className="col-span-2 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate 180° (Flip Upside-Down)
                </button>
              </div>
            </div>

            {/* Document Aspect Ratio Preset */}
            <div className="space-y-1.5">
              <span className="block font-semibold text-slate-700 dark:text-zinc-200">
                Document Size
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {DOC_PRESETS.map((p) => {
                  const active = presetId === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => setPresetId(p.id)}
                      className={`px-2 py-1.5 rounded border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0066ff] border-[#0066ff] text-white'
                          : 'bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:border-blue-500/60'
                      }`}
                    >
                      <div className="font-medium text-[11px] leading-tight">{p.label}</div>
                      <div
                        className={`text-[9.5px] leading-tight mt-0.5 truncate ${
                          active ? 'text-blue-100' : 'text-slate-500 dark:text-zinc-400'
                        }`}
                      >
                        {p.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scan Enhance Modes */}
            <div className="space-y-1.5">
              <span className="block font-semibold text-slate-700 dark:text-zinc-200">
                Scan Color Filter
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {ENHANCE_MODES.map((m) => {
                  const active = enhanceMode === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => {
                        setEnhanceMode(m.id);
                        if (sourceImage && viewTab === 'adjust') setViewTab('preview');
                      }}
                      className={`px-2 py-1.5 rounded border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600/15 border-blue-500 text-blue-700 dark:text-blue-300 font-medium'
                          : 'bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-blue-500/50'
                      }`}
                    >
                      <div className="text-[11px] leading-tight">{m.label}</div>
                      <div className="text-[9.5px] text-slate-500 dark:text-zinc-400 leading-tight mt-0.5">
                        {m.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Brightness / Contrast Fine Tune */}
            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-zinc-700/80">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-zinc-200">Fine Tune</span>
                {(brightness !== 0 || contrast !== 0) && (
                  <button
                    onClick={() => {
                      setBrightness(0);
                      setContrast(0);
                    }}
                    className="text-[10.5px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-600 dark:text-zinc-300">Brightness</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">
                    {brightness > 0 ? `+${brightness}` : brightness}
                  </span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="studio-slider w-full block"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-600 dark:text-zinc-300">Contrast</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">
                    {contrast > 0 ? `+${contrast}` : contrast}
                  </span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="studio-slider w-full block"
                />
              </div>
            </div>

            {/* Output Dimensions & Direct Save */}
            {outputSize && (
              <div className="p-2 rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900/70 flex items-center justify-between text-[11px]">
                <span className="text-slate-500 dark:text-zinc-400">Output</span>
                <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-zinc-100">
                  {outputSize.width} × {outputSize.height} px
                </span>
              </div>
            )}

            <div className="space-y-2 pt-1">
              <button
                onClick={handleApplyToEditor}
                disabled={!sourceImage || busy}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded font-semibold bg-[#0066ff] text-white hover:bg-[#0056d6] disabled:opacity-45 cursor-pointer shadow-sm"
              >
                <Check className="w-4 h-4" />
                Apply to Editor
              </button>

              <div className="flex gap-1.5">
                <select
                  value={saveFormat}
                  onChange={(e) => setSaveFormat(e.target.value as ImageFormat)}
                  className="px-2 py-1.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 text-[11px]"
                >
                  <option value="application/pdf">PDF</option>
                  <option value="image/jpeg">JPEG</option>
                  <option value="image/png">PNG</option>
                </select>
                <button
                  onClick={() => void handleSaveDirect()}
                  disabled={!sourceImage || busy}
                  className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 font-medium hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-45 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save File
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
