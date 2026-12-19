import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Paintbrush,
  Eraser,
  Hand,
  Undo2,
  Redo2,
  Eye,
  RotateCcw,
  Check,
  Download,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Sparkles,
  Layers,
} from 'lucide-react';
import { imageDataToCanvas, loadFileToImageData } from '../image-engine/canvasRenderer';
import { createPreviewProxy } from '../image-engine/previewProxy';
import {
  applyHighPassWorkflow,
  BLEND_MODE_OPTIONS,
  SHARPEN_PRESET_PARAMS,
  SMOOTH_PRESET_PARAMS,
  type HighPassBlendMode,
  type HighPassParams,
  type HighPassPreset,
} from '../image-engine/highPassEngine';

interface HighPassStudioProps {
  sourceImage: ImageData | null;
  fileName: string;
  onApplyToEditor: (result: ImageData, label: string) => void;
  onExportCanvas: (canvas: HTMLCanvasElement, defaultName: string) => void;
  onNotify: (msg: string) => void;
}

type StudioBrushTool = 'reveal' | 'erase' | 'pan';

const PREVIEW_MAX_DIM = 480;
const MASK_MAX_DIM = 2048;
const MAX_MASK_HISTORY = 25;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 32;

export const HighPassStudio: React.FC<HighPassStudioProps> = ({
  sourceImage,
  fileName,
  onApplyToEditor,
  onExportCanvas,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);

  // Offscreen reusable canvases for razor-sharp full-res + fast 60fps proxy compositing
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const effectCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const proxyEffCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullEffCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullResTimerRef = useRef<number | null>(null);
  const isSlidingRef = useRef(false);

  // Undo/Redo stack for mask strokes
  const maskHistoryRef = useRef<ImageData[]>([]);
  const maskHistoryIdxRef = useRef(-1);
  const [canUndoMask, setCanUndoMask] = useState(false);
  const [canRedoMask, setCanRedoMask] = useState(false);

  // Photo state
  const [photo, setPhoto] = useState<ImageData | null>(() => sourceImage);
  const [photoName, setPhotoName] = useState<string>(() => fileName || 'photo');
  const lastSourceRef = useRef<ImageData | null>(sourceImage);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Workflow settings (starts in classic Photoshop Invert + Vivid Light mode)
  const [params, setParams] = useState<HighPassParams>({ ...SMOOTH_PRESET_PARAMS });
  const [showGrayLayer, setShowGrayLayer] = useState(false);
  const paramsRef = useRef(params);
  const showGrayRef = useRef(showGrayLayer);
  const [holdOriginal, setHoldOriginal] = useState(false);
  const [showMaskTint, setShowMaskTint] = useState(false);
  const [maskModeLabel, setMaskModeLabel] = useState<'all' | 'hidden' | 'custom'>('all');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Brush & view state
  const [activeTool, setActiveTool] = useState<StudioBrushTool>('erase');
  const [brushSize, setBrushSize] = useState(56);
  const [brushSoftness, setBrushSoftness] = useState(50); // %
  const [brushOpacity, setBrushOpacity] = useState(100);  // %
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [cursorInfo, setCursorInfo] = useState<{ x: number; y: number } | null>(null);

  const isSpaceRef = useRef(false);
  const dragRef = useRef<{
    mode: 'paint' | 'pan' | null;
    lastX: number;
    lastY: number;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    painted: boolean;
  }>({
    mode: null,
    lastX: 0,
    lastY: 0,
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanY: 0,
    painted: false,
  });

  // Sync automatically if user opens a new photo in Editor
  useEffect(() => {
    if (sourceImage && sourceImage !== lastSourceRef.current) {
      lastSourceRef.current = sourceImage;
      setPhoto(sourceImage);
      setPhotoName(fileName || 'photo');
    }
  }, [sourceImage, fileName]);

  // Build fast proxy image for smooth 60fps sliders & live canvas
  const previewProxy = useMemo(
    () => (photo ? createPreviewProxy(photo, PREVIEW_MAX_DIM) : null),
    [photo]
  );

  const previewScale = useMemo(() => {
    if (!photo || !previewProxy || photo.width === 0) return 1;
    return previewProxy.width / photo.width;
  }, [photo, previewProxy]);

  const syncHistoryFlags = useCallback(() => {
    setCanUndoMask(maskHistoryIdxRef.current > 0);
    setCanRedoMask(maskHistoryIdxRef.current < maskHistoryRef.current.length - 1);
  }, []);

  const pushMaskSnapshot = useCallback(() => {
    const mc = maskCanvasRef.current;
    if (!mc) return;
    const ctx = mc.getContext('2d')!;
    const snap = ctx.getImageData(0, 0, mc.width, mc.height);
    const sliced = maskHistoryRef.current.slice(0, maskHistoryIdxRef.current + 1);
    sliced.push(snap);
    if (sliced.length > MAX_MASK_HISTORY) {
      sliced.splice(0, sliced.length - MAX_MASK_HISTORY);
    }
    maskHistoryRef.current = sliced;
    maskHistoryIdxRef.current = sliced.length - 1;
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const fitView = useCallback((w: number, h: number) => {
    const vp = viewportRef.current;
    const vw = vp ? Math.max(240, vp.clientWidth - 48) : Math.max(300, window.innerWidth - 360);
    const vh = vp ? Math.max(200, vp.clientHeight - 48) : Math.max(240, window.innerHeight - 160);
    const z = Math.max(MIN_ZOOM, Math.min(2, Math.min(vw / w, vh / h)));
    setZoom(Number(z.toFixed(4)));
    setPan({ x: 0, y: 0 });
  }, []);

  // Re-initialize full-resolution original & crisp mask canvases whenever a new photo loads
  useEffect(() => {
    if (!photo) {
      originalCanvasRef.current = null;
      effectCanvasRef.current = null;
      maskCanvasRef.current = null;
      maskHistoryRef.current = [];
      maskHistoryIdxRef.current = -1;
      syncHistoryFlags();
      return;
    }

    // Keep ORIGINAL at 100% FULL RESOLUTION so erasing reveals razor-sharp pixels at any zoom
    originalCanvasRef.current = imageDataToCanvas(photo);

    // High-resolution mask canvas (up to 2048px for crisp eyelashes, brows & lips)
    const longest = Math.max(photo.width, photo.height);
    const mScale = longest > MASK_MAX_DIM ? MASK_MAX_DIM / longest : 1;
    const mw = Math.max(1, Math.round(photo.width * mScale));
    const mh = Math.max(1, Math.round(photo.height * mScale));
    const mc = document.createElement('canvas');
    mc.width = mw;
    mc.height = mh;
    const mctx = mc.getContext('2d')!;
    mctx.fillStyle = '#ffffff';
    mctx.fillRect(0, 0, mw, mh);
    maskCanvasRef.current = mc;
    maskHistoryRef.current = [mctx.getImageData(0, 0, mw, mh)];
    maskHistoryIdxRef.current = 0;
    syncHistoryFlags();
    setMaskModeLabel('all');
    setShowGrayLayer(false);
    setHoldOriginal(false);
    setActiveTool('erase');

    // Fit full-res photo cleanly to screen
    window.requestAnimationFrame(() => fitView(photo.width, photo.height));
  }, [photo, fitView, syncHistoryFlags]);

  // Composite display canvas via GPU Canvas 2D — zero pixel loops, razor sharp at any zoom!
  const opacityRef = useRef(params.opacity);
  opacityRef.current = params.opacity;
  paramsRef.current = params;
  showGrayRef.current = showGrayLayer;

  const renderDisplay = useCallback(() => {
    const dc = displayCanvasRef.current;
    const orig = originalCanvasRef.current;
    const eff = effectCanvasRef.current;
    const mask = maskCanvasRef.current;
    if (!dc || !orig) return;

    const w = orig.width;
    const h = orig.height;
    if (dc.width !== w) dc.width = w;
    if (dc.height !== h) dc.height = h;
    const ctx = dc.getContext('2d')!;
    const smoothingQuality: ImageSmoothingQuality = isSlidingRef.current ? 'low' : 'high';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = smoothingQuality;
    ctx.clearRect(0, 0, w, h);

    if (holdOriginal || !eff) {
      ctx.drawImage(orig, 0, 0, w, h);
      return;
    }

    if (showGrayLayer) {
      ctx.drawImage(eff, 0, 0, w, h);
      return;
    }

    // 1. Base FULL-RESOLUTION original sharp photo
    ctx.drawImage(orig, 0, 0, w, h);

    const strengthAlpha = Math.max(0, Math.min(1, opacityRef.current / 100));
    if (strengthAlpha <= 0) return;

    // 2. Mask the High Pass effect layer onto a scratch canvas + apply Strength via GPU globalAlpha
    if (mask) {
      if (!scratchCanvasRef.current) {
        scratchCanvasRef.current = document.createElement('canvas');
      }
      const sc = scratchCanvasRef.current;
      if (sc.width !== w) sc.width = w;
      if (sc.height !== h) sc.height = h;
      const sctx = sc.getContext('2d')!;
      sctx.globalCompositeOperation = 'source-over';
      sctx.globalAlpha = 1;
      sctx.clearRect(0, 0, w, h);
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = smoothingQuality;
      sctx.drawImage(eff, 0, 0, w, h);
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(mask, 0, 0, w, h);
      sctx.globalCompositeOperation = 'source-over';

      ctx.save();
      ctx.globalAlpha = strengthAlpha;
      ctx.drawImage(sc, 0, 0, w, h);
      ctx.restore();

      // 3. Optional Quick-Mask red overlay tint showing painted area
      if (showMaskTint) {
        if (!tintCanvasRef.current) {
          tintCanvasRef.current = document.createElement('canvas');
        }
        const tc = tintCanvasRef.current;
        if (tc.width !== w) tc.width = w;
        if (tc.height !== h) tc.height = h;
        const tctx = tc.getContext('2d')!;
        tctx.globalCompositeOperation = 'source-over';
        tctx.clearRect(0, 0, w, h);
        tctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
        tctx.fillRect(0, 0, w, h);
        tctx.globalCompositeOperation = 'destination-in';
        tctx.drawImage(mask, 0, 0, w, h);
        tctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(tc, 0, 0, w, h);
      }
    } else {
      ctx.save();
      ctx.globalAlpha = strengthAlpha;
      ctx.drawImage(eff, 0, 0, w, h);
      ctx.restore();
    }
  }, [holdOriginal, showGrayLayer, showMaskTint]);

  const scheduleFullResCommit = useCallback(() => {
    if (!photo) return;
    if (fullResTimerRef.current) {
      window.clearTimeout(fullResTimerRef.current);
      fullResTimerRef.current = null;
    }
    if (Math.max(photo.width, photo.height) <= PREVIEW_MAX_DIM) return;
    fullResTimerRef.current = window.setTimeout(() => {
      if (isSlidingRef.current) return;
      const fullProcessed = applyHighPassWorkflow(
        photo,
        { ...paramsRef.current, opacity: 100 },
        1,
        showGrayRef.current
      );
      if (!fullEffCanvasRef.current) {
        fullEffCanvasRef.current = document.createElement('canvas');
      }
      const fc = fullEffCanvasRef.current;
      if (fc.width !== fullProcessed.width) fc.width = fullProcessed.width;
      if (fc.height !== fullProcessed.height) fc.height = fullProcessed.height;
      fc.getContext('2d')!.putImageData(fullProcessed, 0, 0);
      effectCanvasRef.current = fc;
      renderDisplay();
    }, 140);
  }, [photo, renderDisplay]);

  // Flush crisp full-resolution render the moment the user releases any slider
  useEffect(() => {
    const onGlobalUp = () => {
      if (!isSlidingRef.current) return;
      isSlidingRef.current = false;
      scheduleFullResCommit();
    };
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalUp);
    return () => {
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalUp);
    };
  }, [scheduleFullResCommit]);

  // Fast 480px proxy recompute ONLY when blur/highPass/blend/invert/grayLayer changes (NOT opacity!)
  useEffect(() => {
    if (!photo || !previewProxy) return;
    if (fullResTimerRef.current) {
      window.clearTimeout(fullResTimerRef.current);
      fullResTimerRef.current = null;
    }

    const rafId = window.requestAnimationFrame(() => {
      const processedProxy = applyHighPassWorkflow(
        previewProxy,
        { ...params, opacity: 100 },
        previewScale,
        showGrayLayer
      );
      if (!proxyEffCanvasRef.current) {
        proxyEffCanvasRef.current = document.createElement('canvas');
      }
      const pc = proxyEffCanvasRef.current;
      if (pc.width !== processedProxy.width) pc.width = processedProxy.width;
      if (pc.height !== processedProxy.height) pc.height = processedProxy.height;
      pc.getContext('2d')!.putImageData(processedProxy, 0, 0);
      effectCanvasRef.current = pc;
      renderDisplay();

      // Only compute full-res after pointer is released (never stutter mid-drag!)
      if (!isSlidingRef.current) {
        scheduleFullResCommit();
      }
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      if (fullResTimerRef.current) {
        window.clearTimeout(fullResTimerRef.current);
        fullResTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    photo,
    previewProxy,
    previewScale,
    params.gaussianRadius,
    params.highPassRadius,
    params.blendMode,
    params.invert,
    showGrayLayer,
    renderDisplay,
    scheduleFullResCommit,
  ]);

  // Instant 0.1ms GPU redraw when dragging Strength (opacity) or toggling view flags
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => renderDisplay());
    return () => window.cancelAnimationFrame(rafId);
  }, [params.opacity, holdOriginal, showMaskTint, showGrayLayer, renderDisplay]);

  // Mask fill helpers (Ctrl + Add Layer Mask = Hide All / Black Mask)
  const fillMask = useCallback(
    (mode: 'all' | 'hidden') => {
      const mc = maskCanvasRef.current;
      if (!mc) return;
      const ctx = mc.getContext('2d')!;
      if (mode === 'all') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, mc.width, mc.height);
        setActiveTool('erase');
      } else {
        ctx.clearRect(0, 0, mc.width, mc.height);
        setActiveTool('reveal');
      }
      setMaskModeLabel(mode);
      pushMaskSnapshot();
      renderDisplay();
    },
    [pushMaskSnapshot, renderDisplay]
  );

  const handleUndoMask = useCallback(() => {
    if (maskHistoryIdxRef.current <= 0 || !maskCanvasRef.current) return;
    maskHistoryIdxRef.current -= 1;
    const snap = maskHistoryRef.current[maskHistoryIdxRef.current];
    maskCanvasRef.current.getContext('2d')!.putImageData(snap, 0, 0);
    setMaskModeLabel('custom');
    syncHistoryFlags();
    renderDisplay();
  }, [syncHistoryFlags, renderDisplay]);

  const handleRedoMask = useCallback(() => {
    if (maskHistoryIdxRef.current >= maskHistoryRef.current.length - 1 || !maskCanvasRef.current) return;
    maskHistoryIdxRef.current += 1;
    const snap = maskHistoryRef.current[maskHistoryIdxRef.current];
    maskCanvasRef.current.getContext('2d')!.putImageData(snap, 0, 0);
    setMaskModeLabel('custom');
    syncHistoryFlags();
    renderDisplay();
  }, [syncHistoryFlags, renderDisplay]);

  // Keyboard shortcuts specific to High Pass Photo brushing & unlimited zoom
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      const inputType = tag === 'INPUT' ? (el as HTMLInputElement).type : '';
      // Allow brush shortcuts [ / { / ] / } even right after dragging a range slider!
      const isTyping =
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (tag === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(inputType));
      if (isTyping) return;

      const isShrink = e.code === 'BracketLeft' || e.key === '[' || e.key === '{';
      const isGrow = e.code === 'BracketRight' || e.key === ']' || e.key === '}';

      if (isShrink) {
        e.preventDefault();
        e.stopPropagation();
        setBrushSize((s) => {
          const step = s <= 20 ? 2 : s <= 60 ? 5 : s <= 140 ? 10 : 20;
          return Math.max(4, s - step);
        });
      } else if (isGrow) {
        e.preventDefault();
        e.stopPropagation();
        setBrushSize((s) => {
          const step = s < 20 ? 2 : s < 60 ? 5 : s < 140 ? 10 : 20;
          return Math.min(400, s + step);
        });
      } else if (e.code === 'Space') {
        isSpaceRef.current = true;
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        handleUndoMask();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        e.stopPropagation();
        handleRedoMask();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        e.stopPropagation();
        setZoom((z) => Math.min(MAX_ZOOM, Number((z * 1.25).toFixed(4))));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        e.stopPropagation();
        setZoom((z) => Math.max(MIN_ZOOM, Number((z * 0.8).toFixed(4))));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0' && photo) {
        e.preventDefault();
        e.stopPropagation();
        fitView(photo.width, photo.height);
      } else if (e.key === '\\') {
        setShowMaskTint((v) => !v);
      } else if (e.key.toLowerCase() === 'b') {
        setActiveTool('reveal');
      } else if (e.key.toLowerCase() === 'e') {
        setActiveTool('erase');
      } else if (e.key.toLowerCase() === 'h') {
        setActiveTool('pan');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') isSpaceRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleUndoMask, handleRedoMask, fitView, photo]);

  // Paint soft radial brush dab onto crisp high-resolution mask canvas
  const stampMaskBrush = useCallback(
    (xNorm: number, yNorm: number, mode: 'reveal' | 'erase') => {
      const mc = maskCanvasRef.current;
      const orig = originalCanvasRef.current;
      if (!mc || !orig) return;

      const ctx = mc.getContext('2d')!;
      const mx = xNorm * mc.width;
      const my = yNorm * mc.height;
      // Convert screen brush radius precisely into mask canvas pixels at any zoom level
      const displayToMask = mc.width / Math.max(1, orig.width * zoom);
      const r = Math.max(1.5, (brushSize / 2) * displayToMask);
      const alpha = Math.max(0.05, Math.min(1, brushOpacity / 100));
      const hardStop = Math.max(0, Math.min(0.96, 1 - brushSoftness / 100));

      ctx.save();
      ctx.globalCompositeOperation = mode === 'reveal' ? 'source-over' : 'destination-out';
      const grad = ctx.createRadialGradient(mx, my, r * hardStop, mx, my, r);
      grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
    [brushSize, brushSoftness, brushOpacity, zoom]
  );

  const paintMaskSegment = useCallback(
    (x0: number, y0: number, x1: number, y1: number, mode: 'reveal' | 'erase') => {
      const mc = maskCanvasRef.current;
      const orig = originalCanvasRef.current;
      if (!mc || !orig) return;
      const distMaskPx = Math.hypot((x1 - x0) * mc.width, (y1 - y0) * mc.height);
      const displayToMask = mc.width / Math.max(1, orig.width * zoom);
      const rMask = Math.max(1.5, (brushSize / 2) * displayToMask);
      const stepMaskPx = Math.max(1, rMask * 0.22);
      const steps = Math.max(1, Math.ceil(distMaskPx / stepMaskPx));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        stampMaskBrush(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, mode);
      }
      renderDisplay();
    },
    [brushSize, zoom, stampMaskBrush, renderDisplay]
  );

  const getNormalizedCanvasPos = (clientX: number, clientY: number) => {
    const dc = displayCanvasRef.current;
    if (!dc) return { x: 0, y: 0 };
    const r = dc.getBoundingClientRect();
    return {
      x: (clientX - r.left) / Math.max(1, r.width),
      y: (clientY - r.top) / Math.max(1, r.height),
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!photo || e.button === 2) return;
    if (activeTool === 'pan' || isSpaceRef.current || e.button === 1) {
      e.preventDefault();
      dragRef.current = {
        mode: 'pan',
        lastX: 0,
        lastY: 0,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        painted: false,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0 || showGrayLayer || holdOriginal) return;
    const pos = getNormalizedCanvasPos(e.clientX, e.clientY);
    if (pos.x < -0.05 || pos.x > 1.05 || pos.y < -0.05 || pos.y > 1.05) return;

    dragRef.current = {
      mode: 'paint',
      lastX: pos.x,
      lastY: pos.y,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      painted: true,
    };
    stampMaskBrush(pos.x, pos.y, activeTool === 'reveal' ? 'reveal' : 'erase');
    renderDisplay();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (viewportRef.current) {
      const r = viewportRef.current.getBoundingClientRect();
      setCursorInfo({ x: e.clientX - r.left, y: e.clientY - r.top });
    }
    const d = dragRef.current;
    if (d.mode === 'pan') {
      setPan({
        x: d.startPanX + (e.clientX - d.startClientX),
        y: d.startPanY + (e.clientY - d.startClientY),
      });
      return;
    }
    if (d.mode === 'paint' && activeTool !== 'pan') {
      const pos = getNormalizedCanvasPos(e.clientX, e.clientY);
      paintMaskSegment(d.lastX, d.lastY, pos.x, pos.y, activeTool === 'reveal' ? 'reveal' : 'erase');
      d.lastX = pos.x;
      d.lastY = pos.y;
    }
  };

  const handlePointerUp = () => {
    if (dragRef.current.mode === 'paint' && dragRef.current.painted) {
      setMaskModeLabel('custom');
      pushMaskSnapshot();
    }
    dragRef.current.mode = null;
    dragRef.current.painted = false;
  };

  // Smooth unlimited zoom (5% to 3200%) anchored directly at cursor position
  const handleWheel = (e: React.WheelEvent) => {
    if (!photo || !viewportRef.current) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const vpRect = viewportRef.current.getBoundingClientRect();
    const cx = e.clientX - (vpRect.left + vpRect.width / 2);
    const cy = e.clientY - (vpRect.top + vpRect.height / 2);

    setZoom((prevZoom) => {
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((prevZoom * factor).toFixed(4))));
      const ratio = nextZoom / prevZoom;
      setPan((prevPan) => ({
        x: cx - (cx - prevPan.x) * ratio,
        y: cy - (cy - prevPan.y) * ratio,
      }));
      return nextZoom;
    });
  };

  const handleImportFile = async (file: File) => {
    try {
      const loaded = await loadFileToImageData(file);
      setPhoto(loaded.imageData);
      setPhotoName(loaded.name);
      onNotify(`Loaded ${loaded.name} in High Pass Photo`);
    } catch {
      onNotify('Could not decode selected image.');
    }
  };

  const handleSelectPreset = (preset: HighPassPreset) => {
    setParams(preset === 'smooth' ? { ...SMOOTH_PRESET_PARAMS } : { ...SHARPEN_PRESET_PARAMS });
  };

  // Build crisp 100% full-resolution composited output for Apply / Export
  const buildFullResCanvas = (): HTMLCanvasElement | null => {
    if (!photo) return null;
    const baseCanvas = imageDataToCanvas(photo);
    const fullEffect = applyHighPassWorkflow(photo, params, 1, false);
    const effCanvas = imageDataToCanvas(fullEffect);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = photo.width;
    outCanvas.height = photo.height;
    const octx = outCanvas.getContext('2d')!;
    octx.drawImage(baseCanvas, 0, 0);

    const mc = maskCanvasRef.current;
    if (mc) {
      const maskedCanvas = document.createElement('canvas');
      maskedCanvas.width = photo.width;
      maskedCanvas.height = photo.height;
      const mctx = maskedCanvas.getContext('2d')!;
      mctx.imageSmoothingEnabled = true;
      mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(effCanvas, 0, 0);
      mctx.globalCompositeOperation = 'destination-in';
      mctx.drawImage(mc, 0, 0, photo.width, photo.height);
      octx.drawImage(maskedCanvas, 0, 0);
    } else {
      octx.drawImage(effCanvas, 0, 0);
    }
    return outCanvas;
  };

  const handleApplyToEditor = () => {
    const out = buildFullResCanvas();
    if (!out) return;
    const finalImg = out.getContext('2d')!.getImageData(0, 0, out.width, out.height);
    onApplyToEditor(finalImg, params.preset === 'smooth' ? 'High Pass Smooth' : 'High Pass Sharpen');
  };

  const handleExportResult = () => {
    const out = buildFullResCanvas();
    if (!out) return;
    const clean = photoName.replace(/\.[^.]+$/, '');
    onExportCanvas(out, `${clean}-highpass`);
  };

  const updateParam = <K extends keyof HighPassParams>(key: K, val: HighPassParams[K]) => {
    setParams((p) => ({ ...p, [key]: val }));
  };

  const displayW = photo ? photo.width * zoom : 0;
  const displayH = photo ? photo.height * zoom : 0;

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-slate-100 dark:bg-[#1e1e1e] text-slate-900 dark:text-zinc-100">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/bmp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportFile(f);
          e.target.value = '';
        }}
      />

      {/* Left Control Sidebar — Clean & Simple */}
      <aside className="w-[264px] shrink-0 bg-slate-50 dark:bg-[#2a2a2a] border-r border-slate-300 dark:border-[#1a1a1a] flex flex-col overflow-hidden">
        <div className="px-3 py-2.5 border-b border-slate-200 dark:border-[#383838] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-4 h-4 text-blue-500 shrink-0" />
            <h2 className="text-[13px] font-semibold truncate">High Pass Photo</h2>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2.5 py-1 rounded-[2px] text-[11px] font-medium bg-blue-600 text-white hover:bg-blue-500 cursor-pointer shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open
          </button>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-4 text-[12px]">
          {/* Step 1: Smooth or Sharpen */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectPreset('smooth')}
              className={`py-2 px-2 rounded-[3px] border text-[12px] font-medium cursor-pointer transition-colors ${
                params.preset === 'smooth'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#484848] hover:bg-slate-100 dark:hover:bg-[#404040]'
              }`}
            >
              Smooth Skin
            </button>
            <button
              type="button"
              onClick={() => handleSelectPreset('sharpen')}
              className={`py-2 px-2 rounded-[3px] border text-[12px] font-medium cursor-pointer transition-colors ${
                params.preset === 'sharpen'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#484848] hover:bg-slate-100 dark:hover:bg-[#404040]'
              }`}
            >
              Sharpen
            </button>
          </div>

          {/* Step 2: 3 Simple Sliders */}
          <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-[#3b3b3b]">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-700 dark:text-zinc-200">Gaussian Blur</span>
                <span className="tabular-nums font-medium">{params.gaussianRadius.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={0.5}
                value={params.gaussianRadius}
                onPointerDown={() => {
                  isSlidingRef.current = true;
                }}
                onChange={(e) => updateParam('gaussianRadius', Number(e.target.value))}
                className="studio-slider w-full block"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-700 dark:text-zinc-200">High Pass</span>
                <span className="tabular-nums font-medium">{params.highPassRadius.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={40}
                step={0.5}
                value={params.highPassRadius}
                onPointerDown={() => {
                  isSlidingRef.current = true;
                }}
                onChange={(e) => updateParam('highPassRadius', Number(e.target.value))}
                className="studio-slider w-full block"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-700 dark:text-zinc-200">Strength</span>
                <span className="tabular-nums font-medium">{params.opacity}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={params.opacity}
                onChange={(e) => updateParam('opacity', Number(e.target.value))}
                className="studio-slider w-full block"
              />
            </div>
          </div>

          {/* Step 3: Simple Brush / Eraser */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-[#3b3b3b]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">Touch-Up Brush</span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={!canUndoMask}
                  onClick={handleUndoMask}
                  title="Undo (Ctrl+Z)"
                  className="p-1 rounded-[2px] hover:bg-slate-200 dark:hover:bg-[#3f3f3f] disabled:opacity-35 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canRedoMask}
                  onClick={handleRedoMask}
                  title="Redo (Ctrl+Y)"
                  className="p-1 rounded-[2px] hover:bg-slate-200 dark:hover:bg-[#3f3f3f] disabled:opacity-35 cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTool('reveal')}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-[3px] border text-[11px] font-medium cursor-pointer ${
                  activeTool === 'reveal'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#4a4a4a]'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5" />
                Brush
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('erase')}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-[3px] border text-[11px] font-medium cursor-pointer ${
                  activeTool === 'erase'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#4a4a4a]'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                Eraser
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-700 dark:text-zinc-200">Brush Size</span>
                <span className="tabular-nums font-medium">{brushSize} px</span>
              </div>
              <input
                type="range"
                min={4}
                max={400}
                step={2}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="studio-slider w-full block"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                disabled={!photo}
                onClick={() => fillMask('all')}
                className={`py-1 rounded-[2px] border text-[11px] cursor-pointer disabled:opacity-40 ${
                  maskModeLabel === 'all'
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-500/10'
                    : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#4a4a4a]'
                }`}
              >
                Whole Photo
              </button>
              <button
                type="button"
                disabled={!photo}
                onClick={() => fillMask('hidden')}
                className={`py-1 rounded-[2px] border text-[11px] cursor-pointer disabled:opacity-40 ${
                  maskModeLabel === 'hidden'
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-500/10'
                    : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#4a4a4a]'
                }`}
              >
                Brush Only
              </button>
            </div>
          </div>

          {/* Optional Advanced Controls (collapsed by default) */}
          <div className="pt-2 border-t border-slate-200 dark:border-[#3b3b3b]">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer py-0.5"
            >
              <span>More options</span>
              <span>{showAdvanced ? '▾' : '▸'}</span>
            </button>

            {showAdvanced && (
              <div className="mt-2.5 space-y-2.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-slate-600 dark:text-zinc-300 shrink-0">Blend</label>
                  <select
                    value={params.blendMode}
                    onChange={(e) => updateParam('blendMode', e.target.value as HighPassBlendMode)}
                    className="flex-1 min-w-0 px-1.5 py-1 rounded-[2px] bg-white dark:bg-[#232323] border border-slate-300 dark:border-[#4a4a4a] text-[11px]"
                  >
                    {BLEND_MODE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={params.invert}
                      onChange={(e) => updateParam('invert', e.target.checked)}
                      className="accent-blue-600"
                    />
                    <span>Invert (Ctrl+I)</span>
                  </label>
                  <button
                    type="button"
                    disabled={!photo}
                    onClick={() => setShowGrayLayer((v) => !v)}
                    className={`flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] border text-[10px] cursor-pointer disabled:opacity-40 ${
                      showGrayLayer
                        ? 'bg-zinc-700 text-white border-zinc-500'
                        : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#4a4a4a]'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    Gray Layer
                  </button>
                </div>

                <div className="space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span>Softness</span>
                    <span className="tabular-nums">{brushSoftness}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={brushSoftness}
                    onChange={(e) => setBrushSoftness(Number(e.target.value))}
                    className="studio-slider w-full block"
                  />
                </div>

                <div className="space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span>Brush Opacity</span>
                    <span className="tabular-nums">{brushOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    step={1}
                    value={brushOpacity}
                    onChange={(e) => setBrushOpacity(Number(e.target.value))}
                    className="studio-slider w-full block"
                  />
                </div>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMaskTint}
                    onChange={(e) => setShowMaskTint(e.target.checked)}
                    className="accent-red-500"
                  />
                  <span>Show Mask Tint</span>
                </label>

                <button
                  type="button"
                  onClick={() => setActiveTool(activeTool === 'pan' ? 'reveal' : 'pan')}
                  className={`w-full flex items-center justify-center gap-1 py-1 rounded-[2px] border text-[11px] cursor-pointer ${
                    activeTool === 'pan'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#4a4a4a]'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  Pan Tool (or hold Space)
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-3 border-t border-slate-200 dark:border-[#3b3b3b] space-y-1.5 shrink-0 bg-slate-100/70 dark:bg-[#252525]">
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
              onClick={() => {
                setParams(params.preset === 'smooth' ? { ...SMOOTH_PRESET_PARAMS } : { ...SHARPEN_PRESET_PARAMS });
                fillMask('all');
                setShowGrayLayer(false);
              }}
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
              {holdOriginal ? ' · Showing Original' : showGrayLayer ? ' · Gray High Pass Layer' : ''}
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
                onClick={() => photo && fitView(photo.width, photo.height)}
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
          onPointerLeave={() => {
            setCursorInfo(null);
            if (dragRef.current.mode === 'paint' && dragRef.current.painted) {
              setMaskModeLabel('custom');
              pushMaskSnapshot();
            }
            dragRef.current.mode = null;
          }}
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
            !photo
              ? ''
              : activeTool === 'pan' || isSpaceRef.current
              ? 'cursor-grab active:cursor-grabbing'
              : showGrayLayer || holdOriginal
              ? 'cursor-default'
              : 'cursor-none'
          } ${isDraggingFile ? 'ring-2 ring-inset ring-blue-500' : ''}`}
        >
          {!photo ? (
            <div className="max-w-md w-full px-6 py-10 text-center">
              <div className="w-12 h-12 mx-auto mb-3.5 rounded-lg bg-slate-300/80 dark:bg-zinc-800 flex items-center justify-center text-blue-500">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="text-[16px] font-semibold text-slate-900 dark:text-zinc-100">
                High Pass Photo Studio
              </h3>
              <p className="mt-1.5 text-[12px] text-slate-600 dark:text-zinc-400 leading-relaxed">
                Open a photo to smooth skin or sharpen details in one click.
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

          {/* Brush Cursor Ring — clearly visible on both dark hair and bright background */}
          {photo && cursorInfo && activeTool !== 'pan' && !isSpaceRef.current && !showGrayLayer && !holdOriginal && (
            <div
              className="pointer-events-none absolute rounded-full border border-white ring-1 ring-black/65"
              style={{
                left: cursorInfo.x,
                top: cursorInfo.y,
                width: Math.max(4, brushSize),
                height: Math.max(4, brushSize),
                transform: 'translate(-50%, -50%)',
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
};
