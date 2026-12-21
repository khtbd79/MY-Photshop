import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Sparkles,
  Move,
  Paintbrush,
  Eraser,
  Hand,
  Eye,
  RotateCcw,
  Check,
  Download,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Loader2,
  Undo2,
  Redo2,
  Crosshair,
  Image as ImageIcon,
} from 'lucide-react';
import { loadFileToImageData } from '../image-engine/canvasRenderer';
import { createPreviewProxy } from '../image-engine/previewProxy';
import {
  AI_MODEL_OPTIONS,
  DEFAULT_AI_REFINE,
  buildSubjectCutout,
  isAiModelWarm,
  preloadAiModel,
  runLocalAiCutout,
  type AiModelQuality,
  type AiProgressInfo,
  type AiRefineParams,
} from '../image-engine/aiBackgroundEngine';

interface AiBackgroundStudioProps {
  sourceImage: ImageData | null;
  fileName: string;
  onRegisterPhoto?: (img: ImageData, name: string, replaceActive?: boolean) => void;
  onApplyToEditor: (result: ImageData, label: string) => void;
  onSendToPassport: (result: ImageData) => void;
  onExportCanvas: (canvas: HTMLCanvasElement, defaultName: string) => void;
  onNotify: (msg: string) => void;
}

const BG_SWATCHES = [
  { id: 'white', label: 'White', hex: '#FFFFFF' },
  { id: 'passport', label: 'Passport Blue', hex: '#1E64B4' },
  { id: 'sky', label: 'Sky Blue', hex: '#4AA3E8' },
  { id: 'studio-red', label: 'Red', hex: '#C62828' },
  { id: 'light-gray', label: 'Light Gray', hex: '#E5E7EB' },
  { id: 'navy', label: 'Navy', hex: '#0F294A' },
  { id: 'black', label: 'Black', hex: '#111111' },
  { id: 'transparent', label: 'Transparent', hex: 'transparent' },
];

type StudioTool = 'move' | 'pan' | 'keep' | 'erase';

const PREVIEW_MAX_DIM = 680;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 32;
const MAX_MASK_HISTORY = 20;

export const AiBackgroundStudio: React.FC<AiBackgroundStudioProps> = ({
  sourceImage,
  fileName,
  onRegisterPhoto,
  onApplyToEditor,
  onSendToPassport,
  onExportCanvas,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);

  // Full-resolution editable AI alpha mask canvas
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  // Cached transparent RGBA foreground cutout canvas (decoupled from bg color & subject offset for 60 FPS move!)
  const cutoutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cutoutFullResRef = useRef(false);
  const fullResTimerRef = useRef<number | null>(null);
  const isSlidingRef = useRef(false);

  const maskHistoryRef = useRef<Uint8ClampedArray[]>([]);
  const maskHistoryIdxRef = useRef(-1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const [photo, setPhoto] = useState<ImageData | null>(() => sourceImage);
  const [photoName, setPhotoName] = useState<string>(() => fileName || 'photo');
  const lastSourceRef = useRef<ImageData | null>(sourceImage);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [hasCutout, setHasCutout] = useState(false);
  const [maskVersion, setMaskVersion] = useState(0);
  const [cutoutVersion, setCutoutVersion] = useState(0);
  const [bgHex, setBgHex] = useState('#1E64B4');
  const [subjectOffset, setSubjectOffset] = useState({ x: 0, y: 0 });
  const [modelQuality, setModelQuality] = useState<AiModelQuality>('rmbg-1.4');
  const [modelWarmState, setModelWarmState] = useState<'idle' | 'warming' | 'ready'>(() =>
    isAiModelWarm('rmbg-1.4') ? 'ready' : 'idle'
  );
  const [refine, setRefine] = useState<AiRefineParams>({ ...DEFAULT_AI_REFINE });
  const refineRef = useRef(refine);
  const [usedEngine, setUsedEngine] = useState<string | null>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<AiProgressInfo | null>(null);
  const [holdOriginal, setHoldOriginal] = useState(false);

  const [activeTool, setActiveTool] = useState<StudioTool>('move');
  const [brushSize, setBrushSize] = useState(44);
  const [cursorInfo, setCursorInfo] = useState<{ x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const isSpaceRef = useRef(false);

  const dragRef = useRef<{
    mode: 'move' | 'pan' | 'paint' | null;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    startObjX: number;
    startObjY: number;
    lastImgX: number;
    lastImgY: number;
    painted: boolean;
  }>({
    mode: null,
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanY: 0,
    startObjX: 0,
    startObjY: 0,
    lastImgX: 0,
    lastImgY: 0,
    painted: false,
  });

  useEffect(() => {
    refineRef.current = refine;
  }, [refine]);

  // Silently pre-warm the selected AI model in the background so shop clicks run with zero wait
  useEffect(() => {
    if (isAiModelWarm(modelQuality)) {
      setModelWarmState('ready');
      return;
    }
    const timer = window.setTimeout(() => {
      void preloadAiModel(modelQuality, (state) => setModelWarmState(state));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [modelQuality]);

  // Sync automatically when a new Editor image opens
  useEffect(() => {
    if (sourceImage && sourceImage !== lastSourceRef.current) {
      lastSourceRef.current = sourceImage;
      setPhoto(sourceImage);
      setPhotoName(fileName || 'photo');
      setHasCutout(false);
      setSubjectOffset({ x: 0, y: 0 });
      setUsedEngine(null);
      maskCanvasRef.current = null;
      cutoutCanvasRef.current = null;
      maskHistoryRef.current = [];
      maskHistoryIdxRef.current = -1;
      setCanUndo(false);
      setCanRedo(false);
    }
  }, [sourceImage, fileName]);

  const previewSource = useMemo(() => {
    if (!photo) return null;
    return createPreviewProxy(photo, PREVIEW_MAX_DIM);
  }, [photo]);

  const previewScale =
    photo && previewSource && photo.width > 0 ? previewSource.width / photo.width : 1;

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

  const readMaskAlpha = useCallback((w: number, h: number): Uint8ClampedArray | null => {
    const mc = maskCanvasRef.current;
    if (!mc) return null;
    if (w === mc.width && h === mc.height) {
      const ctx = mc.getContext('2d');
      if (!ctx) return null;
      const d = ctx.getImageData(0, 0, w, h).data;
      const alpha = new Uint8ClampedArray(w * h);
      for (let i = 0, p = 3; i < w * h; i++, p += 4) alpha[i] = d[p];
      return alpha;
    }
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d');
    if (!tctx) return null;
    tctx.drawImage(mc, 0, 0, w, h);
    const d = tctx.getImageData(0, 0, w, h).data;
    const alpha = new Uint8ClampedArray(w * h);
    for (let i = 0, p = 3; i < w * h; i++, p += 4) alpha[i] = d[p];
    return alpha;
  }, []);

  const writeMaskAlpha = useCallback((alpha: Uint8ClampedArray, w: number, h: number) => {
    if (!maskCanvasRef.current) maskCanvasRef.current = document.createElement('canvas');
    const mc = maskCanvasRef.current;
    mc.width = w;
    mc.height = h;
    const ctx = mc.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(w, h);
    for (let i = 0, p = 0; i < w * h; i++, p += 4) {
      img.data[p] = 255;
      img.data[p + 1] = 255;
      img.data[p + 2] = 255;
      img.data[p + 3] = alpha[i];
    }
    ctx.putImageData(img, 0, 0);
  }, []);

  const putCutoutToCache = useCallback((img: ImageData, isFullRes: boolean) => {
    if (!cutoutCanvasRef.current) cutoutCanvasRef.current = document.createElement('canvas');
    const c = cutoutCanvasRef.current;
    if (c.width !== img.width || c.height !== img.height) {
      c.width = img.width;
      c.height = img.height;
    }
    c.getContext('2d')?.putImageData(img, 0, 0);
    cutoutFullResRef.current = isFullRes;
    setCutoutVersion((v) => v + 1);
  }, []);

  const pushMaskSnapshot = useCallback((alpha: Uint8ClampedArray) => {
    const copy = new Uint8ClampedArray(alpha);
    const nextHist = maskHistoryRef.current.slice(0, maskHistoryIdxRef.current + 1);
    nextHist.push(copy);
    if (nextHist.length > MAX_MASK_HISTORY) nextHist.shift();
    maskHistoryRef.current = nextHist;
    maskHistoryIdxRef.current = nextHist.length - 1;
    setCanUndo(maskHistoryIdxRef.current > 0);
    setCanRedo(false);
  }, []);

  const handleUndoMask = useCallback(() => {
    if (!photo || maskHistoryIdxRef.current <= 0) return;
    maskHistoryIdxRef.current -= 1;
    const snap = maskHistoryRef.current[maskHistoryIdxRef.current];
    writeMaskAlpha(snap, photo.width, photo.height);
    setCanUndo(maskHistoryIdxRef.current > 0);
    setCanRedo(maskHistoryIdxRef.current < maskHistoryRef.current.length - 1);
    setMaskVersion((v) => v + 1);
  }, [photo, writeMaskAlpha]);

  const handleRedoMask = useCallback(() => {
    if (!photo || maskHistoryIdxRef.current >= maskHistoryRef.current.length - 1) return;
    maskHistoryIdxRef.current += 1;
    const snap = maskHistoryRef.current[maskHistoryIdxRef.current];
    writeMaskAlpha(snap, photo.width, photo.height);
    setCanUndo(maskHistoryIdxRef.current > 0);
    setCanRedo(maskHistoryIdxRef.current < maskHistoryRef.current.length - 1);
    setMaskVersion((v) => v + 1);
  }, [photo, writeMaskAlpha]);

  // Step 1: Build transparent subject cutout (ONLY runs when mask or refine sliders change!)
  const scheduleFullResCutout = useCallback(() => {
    if (fullResTimerRef.current !== null) {
      window.clearTimeout(fullResTimerRef.current);
      fullResTimerRef.current = null;
    }
    if (!photo || !hasCutout || isSlidingRef.current) return;
    fullResTimerRef.current = window.setTimeout(() => {
      fullResTimerRef.current = null;
      if (isSlidingRef.current || !photo) return;
      const fullAlpha = readMaskAlpha(photo.width, photo.height);
      if (!fullAlpha) return;
      const fullCutout = buildSubjectCutout(photo, fullAlpha, refineRef.current, 1);
      putCutoutToCache(fullCutout, true);
    }, 85);
  }, [photo, hasCutout, readMaskAlpha, putCutoutToCache]);

  useEffect(() => {
    if (!photo || !hasCutout || !previewSource) return;
    const rafId = window.requestAnimationFrame(() => {
      const pAlpha = readMaskAlpha(previewSource.width, previewSource.height);
      if (!pAlpha) return;
      const pCutout = buildSubjectCutout(previewSource, pAlpha, refine, previewScale);
      putCutoutToCache(pCutout, false);
      if (!isSlidingRef.current) {
        scheduleFullResCutout();
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [photo, hasCutout, previewSource, previewScale, maskVersion, refine, readMaskAlpha, putCutoutToCache, scheduleFullResCutout]);

  // Step 2: Instant 60 FPS GPU composite (runs whenever bgHex OR subjectOffset OR cutout changes!)
  useEffect(() => {
    const display = displayCanvasRef.current;
    if (!display || !photo) return;

    if (display.width !== photo.width || display.height !== photo.height) {
      display.width = photo.width;
      display.height = photo.height;
    }
    const ctx = display.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, photo.width, photo.height);

    if (holdOriginal || !hasCutout || !cutoutCanvasRef.current) {
      ctx.putImageData(photo, 0, 0);
      return;
    }

    if (bgHex !== 'transparent') {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, photo.width, photo.height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      cutoutCanvasRef.current,
      subjectOffset.x,
      subjectOffset.y,
      photo.width,
      photo.height
    );
  }, [photo, hasCutout, holdOriginal, bgHex, subjectOffset, cutoutVersion]);

  // Global slider release safety
  useEffect(() => {
    const onUp = () => {
      if (isSlidingRef.current) {
        isSlidingRef.current = false;
        scheduleFullResCutout();
      }
    };
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    return () => {
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      if (fullResTimerRef.current !== null) window.clearTimeout(fullResTimerRef.current);
    };
  }, [scheduleFullResCutout]);

  // Keyboard shortcuts: [ ] brush, Arrows nudge movable subject, Ctrl+Z/Y undo/redo, Ctrl++/Ctrl+-/Ctrl+0 zoom, Space pan
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isText =
        target &&
        (target.tagName === 'TEXTAREA' ||
          (target.tagName === 'INPUT' &&
            !['range', 'checkbox', 'radio', 'button'].includes((target as HTMLInputElement).type)));
      if (isText) return;

      if (e.code === 'Space') {
        isSpaceRef.current = true;
      } else if (e.key === '[' || e.key === '{') {
        e.preventDefault();
        setBrushSize((s) => Math.max(6, s - (e.shiftKey ? 16 : 6)));
      } else if (e.key === ']' || e.key === '}') {
        e.preventDefault();
        setBrushSize((s) => Math.min(260, s + (e.shiftKey ? 16 : 6)));
      } else if (hasCutout && activeTool === 'move' && !holdOriginal) {
        const step = e.shiftKey ? 10 : 1;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setSubjectOffset((o) => ({ ...o, x: o.x - step }));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setSubjectOffset((o) => ({ ...o, x: o.x + step }));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSubjectOffset((o) => ({ ...o, y: o.y - step }));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSubjectOffset((o) => ({ ...o, y: o.y + step }));
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndoMask();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        handleRedoMask();
      } else if (photo && (e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setZoom((z) => Math.min(MAX_ZOOM, Number((z * 1.25).toFixed(4))));
      } else if (photo && (e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(MIN_ZOOM, Number((z * 0.8).toFixed(4))));
      } else if (photo && (e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        fitView(photo.width, photo.height);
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
  }, [photo, hasCutout, activeTool, holdOriginal, fitView, handleUndoMask, handleRedoMask]);

  const handleRunAutoCutout = async (targetColor?: string) => {
    if (!photo || isProcessing) return;
    if (targetColor !== undefined) setBgHex(targetColor);
    setIsProcessing(true);
    setProgress({
      stage: 'loading',
      percent: isAiModelWarm(modelQuality) ? 45 : 5,
      label: isAiModelWarm(modelQuality) ? 'Removing background...' : 'Starting AI engine...',
    });

    try {
      const { alpha, usedEngine: engine } = await runLocalAiCutout(photo, modelQuality, (info) => {
        setProgress(info);
      });
      writeMaskAlpha(alpha, photo.width, photo.height);
      maskHistoryRef.current = [];
      maskHistoryIdxRef.current = -1;
      pushMaskSnapshot(alpha);
      setUsedEngine(engine);
      if (engine !== 'offline-fallback' && engine !== 'isnet') {
        setModelWarmState('ready');
      }
      setHasCutout(true);
      setSubjectOffset({ x: 0, y: 0 });
      setActiveTool('move');
      setMaskVersion((v) => v + 1);
      onNotify(
        engine === 'offline-fallback'
          ? 'Background removed (offline mode)'
          : `Background removed (${AI_MODEL_OPTIONS.find((m) => m.id === engine)?.label.split(' (')[0] || 'AI'})`
      );
    } catch {
      onNotify('Background removal failed. Please try again.');
    } finally {
      setIsProcessing(false);
      window.setTimeout(() => setProgress(null), 450);
    }
  };

  // One-click color button: sets color instantaneously if cutout exists, or auto-removes BG first!
  const handleSelectBgColor = (hex: string) => {
    setBgHex(hex);
    if (photo && !hasCutout && !isProcessing) {
      void handleRunAutoCutout(hex);
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const loaded = await loadFileToImageData(file);
      lastSourceRef.current = loaded.imageData;
      setPhoto(loaded.imageData);
      setPhotoName(loaded.name);
      setHasCutout(false);
      setSubjectOffset({ x: 0, y: 0 });
      setUsedEngine(null);
      maskCanvasRef.current = null;
      cutoutCanvasRef.current = null;
      maskHistoryRef.current = [];
      maskHistoryIdxRef.current = -1;
      setCanUndo(false);
      setCanRedo(false);
      onRegisterPhoto?.(loaded.imageData, loaded.name, false);
      onNotify(`Loaded ${loaded.name} in BG Remove`);
    } catch {
      onNotify('Failed to open image file');
    }
  };

  const clientToImageCoords = (clientX: number, clientY: number) => {
    if (!photo || !viewportRef.current) return null;
    const rect = viewportRef.current.getBoundingClientRect();
    const dw = photo.width * zoom;
    const dh = photo.height * zoom;
    const left = rect.left + rect.width / 2 + pan.x - dw / 2;
    const top = rect.top + rect.height / 2 + pan.y - dh / 2;
    // Account for current subject offset so Keep/Erase brush always paints the exact right pixel!
    return {
      x: ((clientX - left) / dw) * photo.width - subjectOffset.x,
      y: ((clientY - top) / dh) * photo.height - subjectOffset.y,
    };
  };

  const paintMaskSegment = (x0: number, y0: number, x1: number, y1: number, mode: 'keep' | 'erase') => {
    const mc = maskCanvasRef.current;
    if (!mc || !photo) return;
    const ctx = mc.getContext('2d');
    if (!ctx) return;

    const rImg = Math.max(2, (brushSize / Math.max(0.05, zoom)) / 2);
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(dist / Math.max(1, rImg * 0.28)));

    ctx.save();
    ctx.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over';
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      const grad = ctx.createRadialGradient(cx, cy, rImg * 0.35, cx, cy, rImg);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rImg, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    setMaskVersion((v) => v + 1);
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

    // Middle-click, Space+drag, no cutout yet, or Pan tool -> pan the viewport
    if (e.button === 1 || isSpaceRef.current || !hasCutout || activeTool === 'pan' || holdOriginal) {
      dragRef.current = {
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startObjX: subjectOffset.x,
        startObjY: subjectOffset.y,
        lastImgX: 0,
        lastImgY: 0,
        painted: false,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    // Move tool -> drag ONLY the separated foreground cutout freely above the background!
    if (activeTool === 'move') {
      dragRef.current = {
        mode: 'move',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startObjX: subjectOffset.x,
        startObjY: subjectOffset.y,
        lastImgX: 0,
        lastImgY: 0,
        painted: false,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    // Keep / Erase touch-up brush
    const pt = clientToImageCoords(e.clientX, e.clientY);
    if (!pt) return;
    dragRef.current = {
      mode: 'paint',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      startObjX: subjectOffset.x,
      startObjY: subjectOffset.y,
      lastImgX: pt.x,
      lastImgY: pt.y,
      painted: true,
    };
    paintMaskSegment(pt.x, pt.y, pt.x, pt.y, activeTool);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!photo || !viewportRef.current) return;
    const rect = viewportRef.current.getBoundingClientRect();
    setCursorInfo({ x: e.clientX - rect.left, y: e.clientY - rect.top });

    if (dragRef.current.mode === 'pan') {
      setPan({
        x: dragRef.current.startPanX + (e.clientX - dragRef.current.startClientX),
        y: dragRef.current.startPanY + (e.clientY - dragRef.current.startClientY),
      });
    } else if (dragRef.current.mode === 'move') {
      const dxImg = (e.clientX - dragRef.current.startClientX) / Math.max(0.05, zoom);
      const dyImg = (e.clientY - dragRef.current.startClientY) / Math.max(0.05, zoom);
      setSubjectOffset({
        x: Math.round(dragRef.current.startObjX + dxImg),
        y: Math.round(dragRef.current.startObjY + dyImg),
      });
    } else if (dragRef.current.mode === 'paint' && (activeTool === 'keep' || activeTool === 'erase')) {
      const pt = clientToImageCoords(e.clientX, e.clientY);
      if (!pt) return;
      paintMaskSegment(dragRef.current.lastImgX, dragRef.current.lastImgY, pt.x, pt.y, activeTool);
      dragRef.current.lastImgX = pt.x;
      dragRef.current.lastImgY = pt.y;
    }
  };

  const handlePointerUp = () => {
    if (dragRef.current.mode === 'paint' && dragRef.current.painted && photo) {
      const snap = readMaskAlpha(photo.width, photo.height);
      if (snap) pushMaskSnapshot(snap);
    }
    dragRef.current.mode = null;
    dragRef.current.painted = false;
  };

  /**
   * Builds the full-resolution final composite with exact movable subjectOffset baked in.
   */
  const buildFinalCanvas = (): HTMLCanvasElement | null => {
    if (!photo) return null;
    const out = document.createElement('canvas');
    out.width = photo.width;
    out.height = photo.height;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    if (!hasCutout) {
      ctx.putImageData(photo, 0, 0);
      return out;
    }

    if (bgHex !== 'transparent') {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, photo.width, photo.height);
    }

    // Ensure full-res cutout is fresh before exporting/applying
    let sourceCutout = cutoutCanvasRef.current;
    if (!sourceCutout || !cutoutFullResRef.current) {
      const fullAlpha = readMaskAlpha(photo.width, photo.height);
      if (fullAlpha) {
        const fullImg = buildSubjectCutout(photo, fullAlpha, refine, 1);
        putCutoutToCache(fullImg, true);
        sourceCutout = cutoutCanvasRef.current;
      }
    }

    if (sourceCutout) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sourceCutout, subjectOffset.x, subjectOffset.y, photo.width, photo.height);
    }
    return out;
  };

  const buildFinalImage = (): ImageData | null => {
    const out = buildFinalCanvas();
    if (!out) return null;
    return out.getContext('2d')?.getImageData(0, 0, out.width, out.height) || null;
  };

  const handleExport = () => {
    const out = buildFinalCanvas();
    if (!out) return;
    const clean = photoName.replace(/\.[^.]+$/, '') || 'photo';
    onExportCanvas(out, `${clean}-ai-bg`);
  };

  const displayW = photo ? Math.max(1, photo.width * zoom) : 0;
  const displayH = photo ? Math.max(1, photo.height * zoom) : 0;
  const isOffset = subjectOffset.x !== 0 || subjectOffset.y !== 0;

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

      {/* Left BG Remove Control Sidebar */}
      <aside className="w-[288px] shrink-0 bg-slate-100 dark:bg-[#2b2b2b] border-r border-slate-300 dark:border-[#1c1c1c] flex flex-col select-none">
        {/* Header */}
        <div className="h-11 px-3 border-b border-slate-300 dark:border-[#1f1f1f] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-4 h-4 text-blue-500 shrink-0" />
            <h2 className="text-[13px] font-semibold truncate">BG Remove</h2>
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

        {/* Controls */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {/* Primary Auto Remove Trigger */}
          <div className="space-y-2">
            <button
              type="button"
              disabled={!photo || isProcessing}
              onClick={() => handleRunAutoCutout()}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-[3px] bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[12px] font-medium cursor-pointer"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Removing Background...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  {hasCutout ? 'Re-Run Auto Remove BG' : 'Auto Remove Background'}
                </>
              )}
            </button>

            {progress && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-slate-300 dark:bg-[#1b1b1b] overflow-hidden">
                  <div
                    className="h-full bg-blue-500 transition-all duration-150"
                    style={{ width: `${Math.max(6, progress.percent)}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-600 dark:text-[#b4b4b4]">
                  {progress.label}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-[#b0b0b0]">
                <span>AI Model</span>
                <select
                  value={modelQuality}
                  disabled={isProcessing}
                  onChange={(e) => setModelQuality(e.target.value as AiModelQuality)}
                  className="max-w-[186px] px-1.5 py-0.5 rounded-[2px] bg-white dark:bg-[#222222] border border-slate-300 dark:border-[#4a4a4a] text-[10px] text-slate-900 dark:text-[#e8e8e8]"
                >
                  {AI_MODEL_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-[#9c9c9c]">
                <span className="truncate">
                  {AI_MODEL_OPTIONS.find((m) => m.id === modelQuality)?.shortDesc}
                </span>
                {modelWarmState === 'ready' && (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium shrink-0">
                    Ready
                  </span>
                )}
                {modelWarmState === 'warming' && (
                  <span className="text-blue-600 dark:text-blue-400 shrink-0">
                    Preloading...
                  </span>
                )}
              </div>
            </div>
            {usedEngine === 'offline-fallback' && (
              <p className="text-[10px] leading-snug text-amber-700 dark:text-amber-300 bg-amber-100/70 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 rounded-[2px] px-2 py-1">
                Offline fallback active. Use the Keep / Erase brush below to polish tricky areas.
              </p>
            )}
          </div>

          {/* Solid Background Color Picker — Instant 60fps swap once cutout exists */}
          <div className="space-y-2 pt-2 border-t border-slate-300 dark:border-[#3c3c3c]">
            <div className="text-[11px] font-semibold text-slate-800 dark:text-[#ececec]">
              Background Color
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {BG_SWATCHES.map((sw) => {
                const active = bgHex.toLowerCase() === sw.hex.toLowerCase();
                return (
                  <button
                    key={sw.id}
                    type="button"
                    disabled={isProcessing}
                    onClick={() => handleSelectBgColor(sw.hex)}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded-[2px] border text-[11px] text-left cursor-pointer disabled:opacity-50 ${
                      active
                        ? 'border-blue-500 bg-blue-600/15 text-blue-700 dark:text-blue-300 font-medium'
                        : 'border-slate-300 dark:border-[#454545] bg-white dark:bg-[#353535] text-slate-700 dark:text-[#dedede] hover:border-blue-400'
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-[2px] border border-slate-400 shrink-0 ${
                        sw.hex === 'transparent'
                          ? 'bg-[conic-gradient(#cbd5e1_25%,#fff_0_50%,#cbd5e1_0_75%,#fff_0)] bg-[length:8px_8px]'
                          : ''
                      }`}
                      style={sw.hex === 'transparent' ? undefined : { backgroundColor: sw.hex }}
                    />
                    <span className="truncate">{sw.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-600 dark:text-[#c8c8c8]">Custom color</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  disabled={isProcessing}
                  value={bgHex === 'transparent' ? '#1E64B4' : bgHex}
                  onChange={(e) => handleSelectBgColor(e.target.value.toUpperCase())}
                  className="w-7 h-6 rounded-[2px] border border-slate-300 dark:border-[#4a4a4a] bg-transparent cursor-pointer"
                />
                <span className="font-mono text-[10px] w-14 text-right tabular-nums text-slate-600 dark:text-[#bdbdbd]">
                  {bgHex === 'transparent' ? 'NONE' : bgHex.toUpperCase()}
                </span>
              </div>
            </div>
          </div>

          {/* Edge Refinement Sliders */}
          <div className={`space-y-3 pt-2 border-t border-slate-300 dark:border-[#3c3c3c] ${!hasCutout ? 'opacity-50 pointer-events-none' : ''}`}>
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-semibold text-slate-800 dark:text-[#ececec]">
                Refine Edges
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-[#dcdcdc] cursor-pointer py-0.5">
              <span>Keep Inside Solid (Logos & Text)</span>
              <input
                type="checkbox"
                checked={refine.protectInterior}
                onChange={(e) =>
                  setRefine((prev) => ({ ...prev, protectInterior: e.target.checked }))
                }
                className="accent-blue-600"
              />
            </label>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-700 dark:text-[#dcdcdc]">Edge Clean (Haze Cut)</span>
                <span className="tabular-nums text-slate-500 dark:text-[#a8a8a8]">{refine.matteClean}</span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                step={1}
                value={refine.matteClean}
                onPointerDown={() => { isSlidingRef.current = true; }}
                onPointerUp={() => { isSlidingRef.current = false; scheduleFullResCutout(); }}
                onChange={(e) => setRefine((prev) => ({ ...prev, matteClean: Number(e.target.value) }))}
                className="studio-slider w-full block"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-700 dark:text-[#dcdcdc]">Remove Color Halo</span>
                <span className="tabular-nums text-slate-500 dark:text-[#a8a8a8]">{refine.decontaminate}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={refine.decontaminate}
                onPointerDown={() => { isSlidingRef.current = true; }}
                onPointerUp={() => { isSlidingRef.current = false; scheduleFullResCutout(); }}
                onChange={(e) => setRefine((prev) => ({ ...prev, decontaminate: Number(e.target.value) }))}
                className="studio-slider w-full block"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-700 dark:text-[#dcdcdc]">Edge Trim / Grow</span>
                <span className="tabular-nums text-slate-500 dark:text-[#a8a8a8]">{refine.expand > 0 ? `+${refine.expand}` : refine.expand} px</span>
              </div>
              <input
                type="range"
                min={-4}
                max={4}
                step={1}
                value={refine.expand}
                onPointerDown={() => { isSlidingRef.current = true; }}
                onPointerUp={() => { isSlidingRef.current = false; scheduleFullResCutout(); }}
                onChange={(e) => setRefine((prev) => ({ ...prev, expand: Number(e.target.value) }))}
                className="studio-slider w-full block"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-700 dark:text-[#dcdcdc]">Edge Feather</span>
                <span className="tabular-nums text-slate-500 dark:text-[#a8a8a8]">{refine.feather.toFixed(1)} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={6}
                step={0.2}
                value={refine.feather}
                onPointerDown={() => { isSlidingRef.current = true; }}
                onPointerUp={() => { isSlidingRef.current = false; scheduleFullResCutout(); }}
                onChange={(e) => setRefine((prev) => ({ ...prev, feather: Number(e.target.value) }))}
                className="studio-slider w-full block"
              />
            </div>
          </div>

          {/* Separate Subject Move + Pan + Keep/Erase Touch-Up */}
          <div className={`space-y-2 pt-2 border-t border-slate-300 dark:border-[#3c3c3c] ${!hasCutout ? 'opacity-50 pointer-events-none' : ''}`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-800 dark:text-[#ececec]">
                Move & Touch-Up
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={handleUndoMask}
                  title="Undo (Ctrl+Z)"
                  className="p-1 rounded-[2px] hover:bg-slate-300 dark:hover:bg-[#444] disabled:opacity-30 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={handleRedoMask}
                  title="Redo (Ctrl+Y)"
                  className="p-1 rounded-[2px] hover:bg-slate-300 dark:hover:bg-[#444] disabled:opacity-30 cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => setActiveTool('move')}
                title="Move cut-out subject freely over background"
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-[2px] border text-[10px] cursor-pointer ${
                  activeTool === 'move'
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#4a4a4a] text-slate-700 dark:text-[#e0e0e0]'
                }`}
              >
                <Move className="w-3 h-3" />
                Move
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('pan')}
                title="Pan zoomed view (or hold Space)"
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-[2px] border text-[10px] cursor-pointer ${
                  activeTool === 'pan'
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#4a4a4a] text-slate-700 dark:text-[#e0e0e0]'
                }`}
              >
                <Hand className="w-3 h-3" />
                Pan
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('keep')}
                title="Restore subject pixels"
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-[2px] border text-[10px] cursor-pointer ${
                  activeTool === 'keep'
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#4a4a4a] text-slate-700 dark:text-[#e0e0e0]'
                }`}
              >
                <Paintbrush className="w-3 h-3" />
                Keep
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('erase')}
                title="Erase unwanted background spots"
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-[2px] border text-[10px] cursor-pointer ${
                  activeTool === 'erase'
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-[#353535] border-slate-300 dark:border-[#4a4a4a] text-slate-700 dark:text-[#e0e0e0]'
                }`}
              >
                <Eraser className="w-3 h-3" />
                Erase
              </button>
            </div>

            {(activeTool === 'keep' || activeTool === 'erase') && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-700 dark:text-[#dcdcdc]">Brush Size</span>
                  <span className="tabular-nums text-slate-500 dark:text-[#a8a8a8]">{brushSize} px</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={260}
                  step={2}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="studio-slider w-full block"
                />
              </div>
            )}

            {hasCutout && isOffset && (
              <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-[#b4b4b4]">
                <span className="tabular-nums">
                  Offset: {subjectOffset.x}, {subjectOffset.y} px
                </span>
                <button
                  type="button"
                  onClick={() => setSubjectOffset({ x: 0, y: 0 })}
                  className="flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  <Crosshair className="w-3 h-3" />
                  Center
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="p-3 border-t border-slate-300 dark:border-[#1f1f1f] space-y-2 shrink-0">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!photo || !hasCutout}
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
                setRefine({ ...DEFAULT_AI_REFINE });
                setSubjectOffset({ x: 0, y: 0 });
                if (photo && maskHistoryRef.current[0]) {
                  maskHistoryIdxRef.current = 0;
                  writeMaskAlpha(maskHistoryRef.current[0], photo.width, photo.height);
                  setCanUndo(false);
                  setCanRedo(maskHistoryRef.current.length > 1);
                  setMaskVersion((v) => v + 1);
                }
              }}
              className="flex items-center justify-center gap-1 py-1.5 rounded-[2px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] hover:bg-slate-200 dark:hover:bg-[#424242] text-[11px] font-medium disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
          <button
            type="button"
            disabled={!photo || !hasCutout}
            onClick={() => {
              const res = buildFinalImage();
              if (res) onApplyToEditor(res, 'AI Background');
            }}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded-[3px] bg-blue-600 hover:bg-blue-500 text-white text-[12px] font-medium disabled:opacity-40 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Apply to Editor
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!photo || !hasCutout}
              onClick={() => {
                const res = buildFinalImage();
                if (res) onSendToPassport(res);
              }}
              className="flex items-center justify-center gap-1 py-1.5 rounded-[3px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] hover:bg-slate-200 dark:hover:bg-[#424242] text-[11px] font-medium disabled:opacity-40 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Passport
            </button>
            <button
              type="button"
              disabled={!photo}
              onClick={handleExport}
              className="flex items-center justify-center gap-1 py-1.5 rounded-[3px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] hover:bg-slate-200 dark:hover:bg-[#424242] text-[11px] font-medium disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Save Photo
            </button>
          </div>
        </div>
      </aside>

      {/* Main Preview Canvas Viewport */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {photo && (
          <div className="h-8 px-3 bg-slate-200/80 dark:bg-[#262626] border-b border-slate-300 dark:border-[#1a1a1a] flex items-center justify-between text-[11px] shrink-0">
            <span className="truncate text-slate-600 dark:text-zinc-300">
              {photoName} · {photo.width} × {photo.height} px
              {holdOriginal
                ? ' · Showing Original'
                : hasCutout
                ? activeTool === 'move'
                  ? ' · Drag subject to move freely'
                  : ' · Background Removed'
                : ''}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {hasCutout && isOffset && (
                <button
                  type="button"
                  onClick={() => setSubjectOffset({ x: 0, y: 0 })}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] text-blue-600 dark:text-blue-400 hover:bg-slate-300 dark:hover:bg-[#3c3c3c] cursor-pointer"
                  title="Center subject"
                >
                  <Crosshair className="w-3 h-3" />
                  Center
                </button>
              )}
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
          onPointerLeave={() => {
            setCursorInfo(null);
            handlePointerUp();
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
              : !hasCutout || activeTool === 'pan' || isSpaceRef.current || holdOriginal
              ? 'cursor-grab active:cursor-grabbing'
              : activeTool === 'move'
              ? 'cursor-move'
              : 'cursor-none'
          } ${isDraggingFile ? 'ring-2 ring-inset ring-blue-500' : ''}`}
        >
          {!photo ? (
            <div className="max-w-md w-full px-6 py-10 text-center">
              <div className="w-12 h-12 mx-auto mb-3.5 rounded-lg bg-slate-300/80 dark:bg-zinc-800 flex items-center justify-center text-blue-500">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="text-[16px] font-semibold text-slate-900 dark:text-zinc-100">
                BG Remove — Auto Background Remover
              </h3>
              <p className="mt-1.5 text-[12px] text-slate-600 dark:text-zinc-400 leading-relaxed">
                Open any portrait or document photo, then click any color to remove the background cleanly. Drag the cut-out subject freely over the background.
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
              className="absolute left-1/2 top-1/2 shrink-0 flex-none shadow-[0_12px_40px_rgba(0,0,0,0.55)] bg-[conic-gradient(#cbd5e1_25%,#ffffff_0_50%,#cbd5e1_0_75%,#ffffff_0)] bg-[length:16px_16px]"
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

          {/* Brush Cursor Ring for Keep/Erase */}
          {photo && hasCutout && cursorInfo && (activeTool === 'keep' || activeTool === 'erase') && !isSpaceRef.current && !holdOriginal && (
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
