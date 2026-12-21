import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Wand2,
  Send,
  SlidersHorizontal,
  MessageSquare,
  Eye,
  RotateCcw,
  Check,
  Download,
  Image as ImageIcon,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Columns2,
  ChevronDown,
  ChevronUp,
  Undo2,
  Shirt,
  X,
  Crosshair,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { loadFileToImageData } from '../image-engine/canvasRenderer';
import { createPreviewProxy } from '../image-engine/previewProxy';
import {
  DEFAULT_UPGRADE_PARAMS,
  MASTER_AUTO_UPGRADE,
  MASTER_PROMPT_BN,
  SHIRT_SWATCHES,
  UPGRADE_PRESETS,
  applyImageUpgrade,
  parseUpgradeCommand,
  type ClothingOverlayState,
  type UpgradeParams,
} from '../image-engine/imageUpgradeEngine';
import {
  buildFastHdUpscale,
  type SuperResProgress,
} from '../image-engine/aiSuperRes';

interface ImageUpgradeStudioProps {
  sourceImage: ImageData | null;
  fileName: string;
  onRegisterPhoto?: (img: ImageData, name: string, replaceActive?: boolean) => void;
  onApplyToEditor: (result: ImageData, label: string) => void;
  onSendToPassport: (result: ImageData) => void;
  onExportCanvas: (canvas: HTMLCanvasElement, defaultName: string) => void;
  onNotify: (msg: string) => void;
}

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const PREVIEW_MAX_DIM = 680;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 32;

const QUICK_PROMPTS = [
  'হলুদ ভাব কমাও',
  'চুল কালো করো',
  'আলো সমান করো',
  'দাগ ও বলি কমাও',
  'এক কালার ত্বক',
  'চোখ ও চুল শার্প',
  'শার্ট সাদা করুন',
  'শার্ট নেভি ব্লু করুন',
];

export const ImageUpgradeStudio: React.FC<ImageUpgradeStudioProps> = ({
  sourceImage,
  fileName,
  onRegisterPhoto,
  onApplyToEditor,
  onSendToPassport,
  onExportCanvas,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const overlayInputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const upgradedCanvasRef = useRef<HTMLCanvasElement>(null);
  const baseUpgradedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const fullResTimerRef = useRef<number | null>(null);
  const isSlidingRef = useRef(false);
  const lastSourceRef = useRef<ImageData | null>(sourceImage);

  const [photo, setPhoto] = useState<ImageData | null>(() => sourceImage);
  const [photoName, setPhotoName] = useState<string>(() => fileName || 'portrait');
  const [params, setParams] = useState<UpgradeParams>({ ...DEFAULT_UPGRADE_PARAMS });
  const paramsRef = useRef(params);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [history, setHistory] = useState<UpgradeParams[]>([]);
  const preAiPhotoRef = useRef<ImageData | null>(null);
  const [hasAiEnhanced, setHasAiEnhanced] = useState(false);
  const [isAiRestoring, setIsAiRestoring] = useState(false);
  const [aiProgress, setAiProgress] = useState<SuperResProgress | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      aiAbortRef.current?.abort();
    };
  }, []);

  const [sidebarTab, setSidebarTab] = useState<'chat' | 'sliders'>('chat');
  const [showMasterPrompt, setShowMasterPrompt] = useState(false);
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);

  // Optional transparent Shirt/Coat PNG overlay (offline shop workflow)
  const [clothing, setClothing] = useState<ClothingOverlayState>({
    image: null,
    name: '',
    x: 0,
    y: 0,
    scale: 0.95,
  });
  const clothingRef = useRef(clothing);

  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitPos, setSplitPos] = useState(0.5); // 0..1
  const [holdOriginal, setHoldOriginal] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const isSpaceRef = useRef(false);

  const dragRef = useRef<{
    mode: 'pan' | 'split' | 'clothing' | null;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    startObjX: number;
    startObjY: number;
  }>({
    mode: null,
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanY: 0,
    startObjX: 0,
    startObjY: 0,
  });

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  useEffect(() => {
    clothingRef.current = clothing;
  }, [clothing]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  // Sync automatically when a new Editor image opens
  useEffect(() => {
    if (sourceImage && sourceImage !== lastSourceRef.current) {
      lastSourceRef.current = sourceImage;
      preAiPhotoRef.current = null;
      setHasAiEnhanced(false);
      setPhoto(sourceImage);
      setPhotoName(fileName || 'portrait');
      setParams({ ...DEFAULT_UPGRADE_PARAMS });
      setActivePresetId(null);
      setHistory([]);
      setClothing({ image: null, name: '', x: 0, y: 0, scale: 0.95 });
    }
  }, [sourceImage, fileName]);

  const previewSource = useMemo(() => {
    if (!photo) return null;
    return createPreviewProxy(photo, PREVIEW_MAX_DIM);
  }, [photo]);

  // Crisp interactive viewport ceiling (<=1400px) so even 24MP DSLR files never freeze the shop PC;
  // Apply to Editor / Passport / Save Photo always render at 100% native full resolution.
  const displaySource = useMemo(() => {
    if (!photo) return null;
    return Math.max(photo.width, photo.height) <= 1400 ? photo : createPreviewProxy(photo, 1400);
  }, [photo]);

  const previewScale =
    photo && previewSource && photo.width > 0 ? previewSource.width / photo.width : 1;
  const displayScale =
    photo && displaySource && photo.width > 0 ? displaySource.width / photo.width : 1;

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

  // Keep original canvas synced for Split Compare (shows pre-AI raw original when AI HD Enhance ran)
  useEffect(() => {
    const c = originalCanvasRef.current;
    const refOrig = (hasAiEnhanced && preAiPhotoRef.current) ? preAiPhotoRef.current : photo;
    if (!c || !refOrig) return;
    if (c.width !== refOrig.width || c.height !== refOrig.height) {
      c.width = refOrig.width;
      c.height = refOrig.height;
    }
    c.getContext('2d')?.putImageData(refOrig, 0, 0);
  }, [photo, hasAiEnhanced]);

  // Pure GPU composite: copies cached upgraded photo + optional clothing PNG at 60 FPS
  const compositeDisplay = useCallback(() => {
    if (!photo) return;
    const c = upgradedCanvasRef.current;
    const base = baseUpgradedCanvasRef.current;
    if (!c || !base) return;
    if (c.width !== photo.width || c.height !== photo.height) {
      c.width = photo.width;
      c.height = photo.height;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(base, 0, 0, photo.width, photo.height);

    const ov = clothingRef.current;
    if (ov.image) {
      const drawW = photo.width * ov.scale;
      const aspect = ov.image.naturalHeight / Math.max(1, ov.image.naturalWidth);
      const drawH = drawW * aspect;
      const cx = photo.width / 2 + ov.x;
      const cy = photo.height / 2 + ov.y;
      ctx.drawImage(ov.image, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    }
  }, [photo]);

  const writeBaseResult = useCallback(
    (img: ImageData) => {
      if (!baseUpgradedCanvasRef.current) {
        baseUpgradedCanvasRef.current = document.createElement('canvas');
      }
      const base = baseUpgradedCanvasRef.current;
      if (base.width !== img.width || base.height !== img.height) {
        base.width = img.width;
        base.height = img.height;
      }
      base.getContext('2d')?.putImageData(img, 0, 0);
      compositeDisplay();
    },
    [compositeDisplay]
  );

  const scheduleFullResRender = useCallback(() => {
    if (fullResTimerRef.current !== null) {
      window.clearTimeout(fullResTimerRef.current);
      fullResTimerRef.current = null;
    }
    if (!photo || !displaySource || isSlidingRef.current) return;
    fullResTimerRef.current = window.setTimeout(() => {
      fullResTimerRef.current = null;
      if (!photo || !displaySource || isSlidingRef.current) return;
      const crispImg = applyImageUpgrade(displaySource, paramsRef.current, displayScale);
      writeBaseResult(crispImg);
    }, 85);
  }, [photo, displaySource, displayScale, writeBaseResult]);

  // Step 1: Fast proxy render whenever photo or upgrade params change (zero main-thread freeze!)
  useEffect(() => {
    if (!photo || !previewSource) return;
    const rafId = window.requestAnimationFrame(() => {
      const proxyImg = applyImageUpgrade(previewSource, params, previewScale);
      writeBaseResult(proxyImg);
      if (!isSlidingRef.current) {
        scheduleFullResRender();
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [photo, previewSource, previewScale, params, writeBaseResult, scheduleFullResRender]);

  // Step 2: 60 FPS GPU-only clothing overlay drag/scale (never re-runs skin retouch!)
  useEffect(() => {
    compositeDisplay();
  }, [clothing, compositeDisplay]);

  // Global slider release safety
  useEffect(() => {
    const onUp = () => {
      if (isSlidingRef.current) {
        isSlidingRef.current = false;
        scheduleFullResRender();
      }
    };
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    return () => {
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      if (fullResTimerRef.current !== null) window.clearTimeout(fullResTimerRef.current);
    };
  }, [scheduleFullResRender]);

  // Space pan + zoom shortcuts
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
  }, [photo, fitView]);

  const applyParamsWithHistory = useCallback((next: UpgradeParams, presetId: string | null = null) => {
    setHistory((h) => [...h.slice(-15), { ...paramsRef.current }]);
    setParams(next);
    setActivePresetId(presetId);
  }, []);

  const handleCancelAiHd = () => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
  };

  const handleAiHdEnhance = async () => {
    if (!photo || isAiRestoring) return;
    const sourceForAi = preAiPhotoRef.current || photo;
    const scanPreset = UPGRADE_PRESETS.find((p) => p.id === 'scan-restore');
    const restoredParams: UpgradeParams = {
      ...DEFAULT_UPGRADE_PARAMS,
      ...(scanPreset?.params || MASTER_AUTO_UPGRADE),
    };

    setIsAiRestoring(true);
    setAiProgress({ percent: 35, label: 'Enhancing brightness, color & HD sharpness...' });

    // Yield one frame so the button updates cleanly, then finish instantaneously (~200-400ms, ZERO hang!)
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => window.setTimeout(resolve, 16));
    });

    try {
      const hd2x = buildFastHdUpscale(sourceForAi);
      setAiProgress({ percent: 85, label: 'Applying studio clarity & deconvolution...' });
      if (!preAiPhotoRef.current) preAiPhotoRef.current = sourceForAi;
      lastSourceRef.current = hd2x;
      setPhoto(hd2x);
      setHasAiEnhanced(true);
      onRegisterPhoto?.(hd2x, photoName, true);
      applyParamsWithHistory(restoredParams, 'scan-restore');
      setSplitEnabled(true);
      setSplitPos(0.5);
      setAiProgress({ percent: 100, label: 'HD Enhance (2x) complete!' });
      onNotify('HD Enhance (2x) complete');
    } catch {
      applyParamsWithHistory(restoredParams, 'scan-restore');
      setSplitEnabled(true);
      setSplitPos(0.5);
      onNotify('Studio HD upgrade applied');
    } finally {
      setIsAiRestoring(false);
      window.setTimeout(() => setAiProgress(null), 400);
    }
  };

  const handleRevertAiHd = () => {
    if (!preAiPhotoRef.current) return;
    const orig = preAiPhotoRef.current;
    preAiPhotoRef.current = null;
    lastSourceRef.current = orig;
    setPhoto(orig);
    setHasAiEnhanced(false);
    onRegisterPhoto?.(orig, photoName, true);
    onNotify('Reverted to original photo resolution');
  };

  const handleSendPrompt = (overrideText?: string) => {
    const text = (overrideText ?? inputText).trim();
    if (!text) return;
    if (!photo) {
      onNotify('Open a photo first');
      return;
    }
    const { nextParams, replyBn } = parseUpgradeCommand(text, paramsRef.current);
    applyParamsWithHistory(nextParams, null);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text },
      { id: `a-${Date.now() + 1}`, role: 'assistant', text: replyBn },
    ]);
    if (overrideText === undefined) setInputText('');
    if (!splitEnabled) setSplitEnabled(true);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setParams(prev);
    setActivePresetId(null);
  };

  const handleReset = () => {
    if (preAiPhotoRef.current) {
      const orig = preAiPhotoRef.current;
      preAiPhotoRef.current = null;
      lastSourceRef.current = orig;
      setPhoto(orig);
      setHasAiEnhanced(false);
      onRegisterPhoto?.(orig, photoName, true);
    }
    setHistory((h) => [...h.slice(-15), { ...paramsRef.current }]);
    setParams({ ...DEFAULT_UPGRADE_PARAMS });
    setActivePresetId(null);
    setClothing({ image: null, name: '', x: 0, y: 0, scale: 0.95 });
    setSplitEnabled(false);
  };

  const handleImportFile = async (file: File) => {
    try {
      aiAbortRef.current?.abort();
      const loaded = await loadFileToImageData(file);
      preAiPhotoRef.current = null;
      setHasAiEnhanced(false);
      lastSourceRef.current = loaded.imageData;
      setPhoto(loaded.imageData);
      setPhotoName(loaded.name);
      setParams({ ...DEFAULT_UPGRADE_PARAMS });
      setActivePresetId(null);
      setHistory([]);
      setClothing({ image: null, name: '', x: 0, y: 0, scale: 0.95 });
      setSplitEnabled(false);
      onRegisterPhoto?.(loaded.imageData, loaded.name, false);
      onNotify(`Loaded ${loaded.name} in Image Upgrade`);
    } catch {
      onNotify('Failed to open image file');
    }
  };

  const handleImportClothingPng = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setClothing({
        image: img,
        name: file.name,
        x: 0,
        y: photo ? Math.round(photo.height * 0.28) : 80,
        scale: 0.95,
      });
      onNotify(`Added clothing overlay: ${file.name} (drag on photo to align)`);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      onNotify('Failed to load clothing PNG');
    };
    img.src = url;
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
    if (e.button === 1 || isSpaceRef.current || !clothing.image) {
      dragRef.current = {
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startObjX: clothing.x,
        startObjY: clothing.y,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    dragRef.current = {
      mode: 'clothing',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      startObjX: clothing.x,
      startObjY: clothing.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!photo || !dragRef.current.mode) return;
    if (dragRef.current.mode === 'pan') {
      setPan({
        x: dragRef.current.startPanX + (e.clientX - dragRef.current.startClientX),
        y: dragRef.current.startPanY + (e.clientY - dragRef.current.startClientY),
      });
    } else if (dragRef.current.mode === 'clothing') {
      const dx = (e.clientX - dragRef.current.startClientX) / Math.max(0.05, zoom);
      const dy = (e.clientY - dragRef.current.startClientY) / Math.max(0.05, zoom);
      setClothing((prev) => ({
        ...prev,
        x: Math.round(dragRef.current.startObjX + dx),
        y: Math.round(dragRef.current.startObjY + dy),
      }));
    } else if (dragRef.current.mode === 'split' && viewportRef.current) {
      const rect = viewportRef.current.getBoundingClientRect();
      const dw = photo.width * zoom;
      const left = rect.left + rect.width / 2 + pan.x - dw / 2;
      const nextPos = Math.max(0.02, Math.min(0.98, (e.clientX - left) / Math.max(1, dw)));
      setSplitPos(nextPos);
    }
  };

  const handlePointerUp = () => {
    dragRef.current.mode = null;
  };

  const buildFinalCanvas = (): HTMLCanvasElement | null => {
    if (!photo) return null;
    const out = document.createElement('canvas');
    out.width = photo.width;
    out.height = photo.height;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    const fullImg = applyImageUpgrade(photo, params, 1);
    ctx.putImageData(fullImg, 0, 0);
    if (clothing.image) {
      const drawW = photo.width * clothing.scale;
      const aspect = clothing.image.naturalHeight / Math.max(1, clothing.image.naturalWidth);
      const drawH = drawW * aspect;
      const cx = photo.width / 2 + clothing.x;
      const cy = photo.height / 2 + clothing.y;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(clothing.image, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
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
    const clean = photoName.replace(/\.[^.]+$/, '') || 'portrait';
    onExportCanvas(out, `${clean}-upgraded`);
  };

  const updateSlider = <K extends keyof UpgradeParams>(key: K, value: UpgradeParams[K]) => {
    setActivePresetId(null);
    setParams((prev) => ({ ...prev, [key]: value }));
  };

  const displayW = photo ? Math.max(1, photo.width * zoom) : 0;
  const displayH = photo ? Math.max(1, photo.height * zoom) : 0;

  const sliderRow = (
    label: string,
    key: keyof UpgradeParams,
    min: number,
    max: number,
    step = 1,
    suffix = ''
  ) => {
    const val = Number(params[key]);
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-700 dark:text-[#dcdcdc]">{label}</span>
          <span className="tabular-nums text-slate-500 dark:text-[#a8a8a8]">
            {val > 0 && min < 0 ? `+${val}` : val}
            {suffix}
          </span>
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={val}
          onPointerDown={() => { isSlidingRef.current = true; }}
          onPointerUp={() => { isSlidingRef.current = false; scheduleFullResRender(); }}
          onChange={(e) => updateSlider(key, Number(e.target.value) as UpgradeParams[typeof key])}
          className="studio-slider w-full block"
        />
      </div>
    );
  };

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
      <input
        ref={overlayInputRef}
        type="file"
        accept="image/png,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportClothingPng(f);
          e.target.value = '';
        }}
      />

      {/* Left Sidebar: ChatGPT-style Prompt + Fine Tune Controls */}
      <aside className="w-[320px] shrink-0 bg-slate-100 dark:bg-[#2b2b2b] border-r border-slate-300 dark:border-[#1c1c1c] flex flex-col select-none">
        {/* Header */}
        <div className="h-11 px-3 border-b border-slate-300 dark:border-[#1f1f1f] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Wand2 className="w-4 h-4 text-blue-500 shrink-0" />
            <h2 className="text-[13px] font-semibold truncate">Image Upgrade</h2>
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

        {/* One-Click HD Enhance (2x) + Preset Grid */}
        <div className="p-3 pb-2 border-b border-slate-300 dark:border-[#3c3c3c] space-y-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!photo || isAiRestoring}
              onClick={handleAiHdEnhance}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-[3px] bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[12px] font-medium cursor-pointer"
              title="Instant offline 2x HD upscale + bright studio lighting, haze fix & crisp sharpening"
            >
              {isAiRestoring ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Enhancing HD...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {hasAiEnhanced ? 'Re-Run HD Enhance (2x)' : 'HD Enhance (2x) — Instant'}
                </>
              )}
            </button>
            {isAiRestoring && (
              <button
                type="button"
                onClick={handleCancelAiHd}
                className="px-2.5 py-2 rounded-[3px] border border-red-400/70 bg-red-600/15 hover:bg-red-600/25 text-[10.5px] font-medium text-red-700 dark:text-red-300 cursor-pointer shrink-0"
                title="Cancel background AI HD task immediately"
              >
                Cancel
              </button>
            )}
            {hasAiEnhanced && !isAiRestoring && (
              <button
                type="button"
                onClick={handleRevertAiHd}
                className="px-2 py-2 rounded-[3px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] hover:bg-slate-200 dark:hover:bg-[#424242] text-[10.5px] text-slate-700 dark:text-[#dcdcdc] cursor-pointer shrink-0"
                title="Revert to original un-upscaled image"
              >
                Revert
              </button>
            )}
          </div>

          {aiProgress && (
            <div className="space-y-1">
              <div className="h-1.5 w-full rounded-full bg-slate-300 dark:bg-[#1b1b1b] overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-150"
                  style={{ width: `${Math.max(6, aiProgress.percent)}%` }}
                />
              </div>
              <div className="text-[10px] text-slate-600 dark:text-[#b4b4b4]">
                {aiProgress.label}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1">
            {UPGRADE_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={!photo}
                  onClick={() => {
                    applyParamsWithHistory({ ...DEFAULT_UPGRADE_PARAMS, ...preset.params }, preset.id);
                    if (!splitEnabled) setSplitEnabled(true);
                    onNotify(`${preset.label} preset applied`);
                  }}
                  title={preset.desc}
                  className={`px-2 py-1.5 rounded-[2px] border text-[11px] text-left truncate disabled:opacity-40 cursor-pointer ${
                    active
                      ? 'border-blue-500 bg-blue-600/15 text-blue-700 dark:text-blue-300 font-medium'
                      : 'border-slate-300 dark:border-[#454545] bg-white dark:bg-[#353535] text-slate-700 dark:text-[#dedede] hover:border-blue-400'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Switcher: Prompt Chat | Fine Tune */}
        <div className="grid grid-cols-2 border-b border-slate-300 dark:border-[#3c3c3c] shrink-0">
          <button
            type="button"
            onClick={() => setSidebarTab('chat')}
            className={`flex items-center justify-center gap-1.5 py-2 text-[11px] font-medium cursor-pointer border-b-2 ${
              sidebarTab === 'chat'
                ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-white/50 dark:bg-[#323232]'
                : 'border-transparent text-slate-600 dark:text-[#b4b4b4] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Prompt Chat
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('sliders')}
            className={`flex items-center justify-center gap-1.5 py-2 text-[11px] font-medium cursor-pointer border-b-2 ${
              sidebarTab === 'sliders'
                ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-white/50 dark:bg-[#323232]'
                : 'border-transparent text-slate-600 dark:text-[#b4b4b4] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Fine Tune
          </button>
        </div>

        {/* Sidebar Body */}
        {sidebarTab === 'chat' ? (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Master Prompt Reference Accordion */}
            <div className="px-3 pt-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowMasterPrompt((s) => !s)}
                className="w-full flex items-center justify-between px-2 py-1.5 rounded-[2px] border border-slate-300 dark:border-[#454545] bg-white dark:bg-[#242424] text-[10px] font-medium text-slate-700 dark:text-[#d0d0d0] cursor-pointer"
              >
                <span>Active Master Prompt (Identity Locked)</span>
                {showMasterPrompt ? (
                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>
              {showMasterPrompt && (
                <div className="mt-1 p-2 rounded-[2px] border border-slate-300 dark:border-[#404040] bg-white/80 dark:bg-[#222222] text-[10.5px] leading-relaxed text-slate-700 dark:text-[#c8c8c8] select-text">
                  {MASTER_PROMPT_BN}
                </div>
              )}
            </div>

            {/* Quick Skin Color & Opacity Controls */}
            <div
              className={`mx-3 mt-2 p-2.5 rounded-[3px] border border-slate-300 dark:border-[#424242] bg-white/80 dark:bg-[#242424] space-y-2 shrink-0 ${
                !photo ? 'opacity-45 pointer-events-none' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-semibold text-slate-800 dark:text-[#e4e4e4]">
                  Skin Color &amp; Opacity
                </span>
                <button
                  type="button"
                  onClick={() => {
                    updateSlider('skinToneWarmth', 0);
                    updateSlider('skinBrightness', 0);
                  }}
                  disabled={params.skinToneWarmth === 0 && params.skinBrightness === 0}
                  className="text-[9.5px] text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-35 cursor-pointer"
                >
                  Reset tone
                </button>
              </div>
              {sliderRow('Skin Makeup Opacity', 'naturalMakeup', 0, 100, 1, '%')}
              {sliderRow('Skin Color Warmth', 'skinToneWarmth', -50, 50, 1, '')}
              {sliderRow('Skin Brightness', 'skinBrightness', -40, 40, 1, '')}
            </div>

            {/* Conversation Feed */}
            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2 select-text">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-2 rounded-[4px] text-[11px] leading-relaxed ${
                    m.role === 'user'
                      ? 'ml-5 bg-blue-600 text-white'
                      : 'mr-2 bg-white dark:bg-[#353535] border border-slate-300 dark:border-[#454545] text-slate-800 dark:text-[#e4e4e4]'
                  }`}
                >
                  {m.text}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* Quick Suggestion Chips */}
            <div className="px-3 pt-1 pb-1.5 flex flex-wrap gap-1 border-t border-slate-300/70 dark:border-[#3c3c3c] shrink-0">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  disabled={!photo}
                  onClick={() => handleSendPrompt(qp)}
                  className="px-1.5 py-0.5 rounded-[2px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] hover:border-blue-500 text-[10px] text-slate-700 dark:text-[#dcdcdc] disabled:opacity-40 cursor-pointer"
                >
                  {qp}
                </button>
              ))}
            </div>

            {/* Chat Input Box */}
            <div className="p-2.5 pt-1 flex items-end gap-1.5 shrink-0">
              <textarea
                rows={2}
                value={inputText}
                disabled={!photo}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendPrompt();
                  }
                }}
                placeholder="যেকোনো নির্দেশ লিখুন... (যেমন: শার্ট সাদা করুন)"
                className="flex-1 resize-none rounded-[3px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#1f1f1f] px-2 py-1.5 text-[11px] text-slate-900 dark:text-[#f0f0f0] placeholder:text-slate-400 dark:placeholder:text-[#808080] focus:outline-none focus:border-blue-500 disabled:opacity-50"
              />
              <button
                type="button"
                disabled={!photo || !inputText.trim()}
                onClick={() => handleSendPrompt()}
                title="Send prompt (Enter)"
                className="h-[46px] px-3 rounded-[3px] bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className={`flex-1 overflow-y-auto p-3 space-y-3 ${!photo ? 'opacity-50 pointer-events-none' : ''}`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-800 dark:text-[#ececec]">
                Scan Fix, Color & Depth
              </span>
              <button
                type="button"
                disabled={history.length === 0}
                onClick={handleUndo}
                className="flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 disabled:opacity-30 cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
                Undo
              </button>
            </div>
            {sliderRow('Dehaze & Deep Blacks', 'dehaze', 0, 100)}
            {sliderRow('Natural Vibrance & Color', 'vibrance', 0, 100)}
            {sliderRow('Studio Clarity & Depth', 'clarity', 0, 100)}

            <div className="pt-2 border-t border-slate-300 dark:border-[#3c3c3c] space-y-3">
              <span className="text-[11px] font-semibold text-slate-800 dark:text-[#ececec] block">
                Skin & Natural Makeup
              </span>
              {sliderRow('Skin Smooth & Blemishes', 'skinSmooth', 0, 100)}
              {sliderRow('Keep Natural Texture', 'textureKeep', 0, 100, 1, '%')}
              {sliderRow('One-Tone Studio Foundation', 'naturalMakeup', 0, 100, 1, '%')}
              {sliderRow('Skin Color Warmth', 'skinToneWarmth', -50, 50, 1, '')}
              {sliderRow('Skin Brightness', 'skinBrightness', -40, 40, 1, '')}
              {sliderRow('Matte Jet-Black Hair', 'hairPolish', 0, 100)}
              {sliderRow('Soft Lip Freshness', 'lipFreshness', 0, 100)}
            </div>

            <div className="pt-2 border-t border-slate-300 dark:border-[#3c3c3c] space-y-3">
              <span className="text-[11px] font-semibold text-slate-800 dark:text-[#ececec] block">
                Lighting, Noise & Clarity
              </span>
              {sliderRow('Even Face Lighting', 'evenLighting', 0, 100)}
              {sliderRow('Remove Glare & Shine', 'removeGlare', 0, 100)}
              {sliderRow('Noise Reduction', 'noiseReduction', 0, 100)}
              {sliderRow('Eye & Hair Crispness', 'sharpness', 0, 100)}
              {sliderRow('Auto White Balance', 'whiteBalance', 0, 100)}
              {sliderRow('Exposure', 'exposure', -40, 40)}
            </div>

            <div className="pt-2 border-t border-slate-300 dark:border-[#3c3c3c] space-y-2.5">
              <label className="flex items-center justify-between text-[11px] font-semibold text-slate-800 dark:text-[#ececec] cursor-pointer">
                <span className="flex items-center gap-1.5">
                  <Shirt className="w-3.5 h-3.5" />
                  Shirt Color Polish
                </span>
                <input
                  type="checkbox"
                  checked={params.shirtRecolorEnabled}
                  onChange={(e) => updateSlider('shirtRecolorEnabled', e.target.checked)}
                  className="accent-blue-600"
                />
              </label>

              {params.shirtRecolorEnabled && (
                <div className="space-y-2">
                  <div className="grid grid-cols-4 gap-1">
                    {SHIRT_SWATCHES.map((sw) => {
                      const active = params.shirtColorHex.toLowerCase() === sw.hex.toLowerCase();
                      return (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() => updateSlider('shirtColorHex', sw.hex)}
                          title={sw.label}
                          className={`h-6 rounded-[2px] border cursor-pointer ${
                            active ? 'border-blue-500 ring-1 ring-blue-500' : 'border-slate-400/70'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-[#c0c0c0]">
                    <span>Custom Shirt Color</span>
                    <input
                      type="color"
                      value={params.shirtColorHex}
                      onChange={(e) => updateSlider('shirtColorHex', e.target.value.toUpperCase())}
                      className="w-7 h-5 rounded-[2px] border border-slate-300 dark:border-[#4a4a4a] bg-transparent cursor-pointer"
                    />
                  </div>
                  {sliderRow('Color Strength', 'shirtStrength', 0, 100, 1, '%')}
                  {sliderRow('Shirt Brightness', 'shirtBrightness', -40, 40)}
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => overlayInputRef.current?.click()}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-[2px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] hover:border-blue-400 text-[11px] font-medium cursor-pointer"
                >
                  <Shirt className="w-3.5 h-3.5" />
                  Add Suit / Formal Shirt PNG
                </button>
                {clothing.image && (
                  <div className="p-2 rounded-[2px] border border-slate-300 dark:border-[#454545] bg-white dark:bg-[#242424] space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="truncate font-medium">{clothing.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setClothing((prev) => ({
                              ...prev,
                              x: 0,
                              y: photo ? Math.round(photo.height * 0.28) : 0,
                            }))
                          }
                          title="Center overlay"
                          className="p-0.5 text-blue-500 hover:underline cursor-pointer"
                        >
                          <Crosshair className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setClothing({ image: null, name: '', x: 0, y: 0, scale: 0.95 })}
                          title="Remove overlay"
                          className="p-0.5 text-red-500 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] text-slate-600 dark:text-[#b4b4b4]">
                        <span>Suit Size (drag on photo to move)</span>
                        <span className="tabular-nums">{Math.round(clothing.scale * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={2.2}
                        step={0.02}
                        value={clothing.scale}
                        onChange={(e) => setClothing((prev) => ({ ...prev, scale: Number(e.target.value) }))}
                        className="studio-slider w-full block"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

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
              onClick={handleReset}
              className="flex items-center justify-center gap-1 py-1.5 rounded-[2px] border border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] hover:bg-slate-200 dark:hover:bg-[#424242] text-[11px] font-medium disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
          <button
            type="button"
            disabled={!photo}
            onClick={() => {
              const res = buildFinalImage();
              if (res) onApplyToEditor(res, 'Image Upgrade');
            }}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded-[3px] bg-blue-600 hover:bg-blue-500 text-white text-[12px] font-medium disabled:opacity-40 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Apply to Editor
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!photo}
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

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Viewport Bar */}
        <div className="h-9 px-3 bg-slate-100 dark:bg-[#282828] border-b border-slate-300 dark:border-[#1c1c1c] flex items-center justify-between gap-2 shrink-0 select-none">
          <div className="text-[11px] text-slate-600 dark:text-[#b4b4b4] truncate">
            {photo
              ? `${photoName} · ${photo.width} × ${photo.height} px${clothing.image ? ' · Drag clothing PNG to align' : ''}`
              : 'Image Upgrade Studio'}
          </div>
          {photo && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSplitEnabled((s) => !s)}
                title="Toggle Before / After split divider"
                className={`flex items-center gap-1 px-2 py-0.5 rounded-[2px] border text-[11px] cursor-pointer ${
                  splitEnabled
                    ? 'border-blue-500 bg-blue-600 text-white'
                    : 'border-slate-300 dark:border-[#4a4a4a] bg-white dark:bg-[#353535] text-slate-700 dark:text-[#dcdcdc]'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                Split
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z / 1.25).toFixed(4))))}
                className="p-1 rounded-[2px] hover:bg-slate-200 dark:hover:bg-[#3c3c3c] cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] tabular-nums w-12 text-center text-slate-700 dark:text-[#dcdcdc]">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z * 1.25).toFixed(4))))}
                className="p-1 rounded-[2px] hover:bg-slate-200 dark:hover:bg-[#3c3c3c] cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
                className="px-1.5 py-0.5 rounded-[2px] text-[10px] hover:bg-slate-200 dark:hover:bg-[#3c3c3c] cursor-pointer"
              >
                100%
              </button>
              <button
                type="button"
                onClick={() => fitView(photo.width, photo.height)}
                className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-[2px] text-[10px] hover:bg-slate-200 dark:hover:bg-[#3c3c3c] cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
                Fit
              </button>
            </div>
          )}
        </div>

        {/* Canvas Workspace */}
        <div
          ref={viewportRef}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDragOver={(e) => { e.preventDefault(); setIsDraggingFile(true); }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            const f = e.dataTransfer.files?.[0];
            if (f && f.type.startsWith('image/')) handleImportFile(f);
          }}
          className={`flex-1 min-h-0 relative overflow-hidden flex items-center justify-center bg-slate-300 dark:bg-[#191919] ${
            isDraggingFile ? 'ring-2 ring-inset ring-blue-500' : ''
          } ${clothing.image ? 'cursor-move' : 'cursor-grab active:cursor-grabbing'}`}
        >
          {!photo ? (
            <div className="flex flex-col items-center gap-3 text-center px-6">
              <div className="w-12 h-12 rounded-md bg-slate-200 dark:bg-[#2a2a2a] flex items-center justify-center">
                <Wand2 className="w-6 h-6 text-blue-500" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[14px] font-semibold text-slate-800 dark:text-[#ececec]">
                  Image Upgrade Studio
                </h3>
                <p className="text-[12px] text-slate-600 dark:text-[#a8a8a8] max-w-sm">
                  Open a portrait to apply natural skin smoothing, light makeup, even studio lighting & chat commands — 100% offline with zero face distortion.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-blue-600 hover:bg-blue-500 text-white text-[12px] font-medium cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                Open Photo
              </button>
            </div>
          ) : (
            <div
              className="relative shrink-0 flex-none shadow-2xl"
              style={{
                width: `${displayW}px`,
                height: `${displayH}px`,
                transform: `translate(${pan.x}px, ${pan.y}px)`,
              }}
            >
              {/* Upgraded Result Layer */}
              <canvas
                ref={upgradedCanvasRef}
                className="block w-full h-full pointer-events-none"
                style={{ imageRendering: zoom > 3 ? 'pixelated' : 'auto' }}
              />

              {/* Original Layer (full on Hold Compare, or clipped on left half when Split is ON) */}
              <canvas
                ref={originalCanvasRef}
                className="block w-full h-full absolute inset-0 pointer-events-none"
                style={{
                  imageRendering: zoom > 3 ? 'pixelated' : 'auto',
                  display: holdOriginal || splitEnabled ? 'block' : 'none',
                  clipPath:
                    holdOriginal
                      ? 'none'
                      : `inset(0 ${Math.max(0, 100 - splitPos * 100)}% 0 0)`,
                }}
              />

              {/* Interactive Split Before/After Handle */}
              {splitEnabled && !holdOriginal && (
                <>
                  <div
                    className="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_6px_rgba(0,0,0,0.65)] pointer-events-none"
                    style={{ left: `${splitPos * 100}%` }}
                  />
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      dragRef.current.mode = 'split';
                      viewportRef.current?.setPointerCapture(e.pointerId);
                    }}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-white text-slate-900 shadow-lg border border-slate-300 flex items-center justify-center cursor-ew-resize"
                    style={{ left: `${splitPos * 100}%` }}
                    title="Drag left / right to compare Original vs Upgraded"
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                  </div>
                  <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-[2px] bg-black/60 text-white text-[10px] pointer-events-none">
                    Original
                  </span>
                  <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-[2px] bg-blue-600/85 text-white text-[10px] pointer-events-none">
                    Upgraded
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
