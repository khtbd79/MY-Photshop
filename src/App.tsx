import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_APP_SETTINGS,
  DEFAULT_HEALING_SETTINGS,
  DEFAULT_MARQUEE_SETTINGS,
  DEFAULT_TONING_SETTINGS,
  type AppSettings,
  type BrushSettings,
  type CanvasOverlay,
  type CropRect,
  type DimensionUnit,
  type GuideLine,
  type HealingMode,
  type HealingSettings,
  type HistorySnapshot,
  type ImageAdjustments,
  type MarqueeMode,
  type MarqueeSettings,
  type StudioMode,
  type ToningMode,
  type ToningSettings,
  type ToolId,
} from './types';
import {
  clearPixelsWithMask,
  createFullSelectionMask,
  extractSelectionImageData,
  fillPixelsWithMask,
  invertSelectionMask,
  type SelectionMask,
} from './image-engine/marqueeEngine';
import { TopToolbar, type ColorMode } from './components/TopToolbar';
import { LeftToolPanel } from './components/LeftToolPanel';
import { CanvasViewport } from './components/CanvasViewport';
import { RightPanel } from './components/RightPanel';
import { StatusBar } from './components/StatusBar';
import { NewDocModal } from './components/NewDocModal';
import { ExportModal } from './components/ExportModal';
import { ImageConverterModal } from './components/ImageConverterModal';
import { DocResizeModal } from './components/DocResizeModal';
import { ResizeModal } from './components/ResizeModal';
import { FillModal, type FillOptions } from './components/FillModal';
import { RotateModal } from './components/RotateModal';
import { AdjustmentModal } from './components/AdjustmentModal';
import { FilterModal } from './components/FilterModal';
import { DocumentTabsBar } from './components/DocumentTabsBar';
import { CloseConfirmModal } from './components/CloseConfirmModal';
import { PassportMaker } from './passport-maker/PassportMaker';
import { HighPassStudio } from './highpass-studio/HighPassStudio';
import { CameraRawStudio } from './cameraraw-studio/CameraRawStudio';
import { AiBackgroundStudio } from './ai-studio/AiBackgroundStudio';
import { ImageUpgradeStudio } from './upgrade-studio/ImageUpgradeStudio';
import { PrintModal } from './printing/PrintModal';
import { SettingsModal } from './settings/SettingsModal';
import {
  cloneImageData,
  createBlankImageData,
  cropImageData,
  flipImageData,
  imageDataToCanvas,
  loadFileToImageData,
  renderCompositeCanvas,
  resizeImageData,
  rotateImageData90,
  rotateImageData90CCW,
  rotateImageData180,
  rotateImageDataByAngle,
} from './image-engine/canvasRenderer';
import {
  applyAdjustmentsToImageData,
  applyAutoColorBalance,
  applyAutoContrastStretch,
  applyCmykGamutProof,
  areAdjustmentsNeutral,
  computeAutoBrightness,
  desaturateImageData,
  invertImageData,
} from './image-engine/filters';
import type { AdjustmentDialogKind } from './image-engine/adjustments';
import type { FilterDialogKind } from './image-engine/proFilters';
import { exportCanvasToBlob, saveBlobToDisk } from './image-engine/exportUtils';
import {
  imageDataToPngBlob,
  loadPersistedSession,
  pngBlobToImageData,
  savePersistedSession,
  type PersistedDocEntry,
} from './image-engine/sessionStore';

const SETTINGS_KEY = 'my-photoshop-settings-v1';

interface OpenDocument {
  id: string;
  fileName: string;
  mimeType: string;
  dpi: number;
  colorMode: ColorMode;
  originalImage: ImageData;
  baseImage: ImageData;
  preCmykImage: ImageData | null;
  adjustments: ImageAdjustments;
  overlays: CanvasOverlay[];
  history: HistorySnapshot[];
  historyIndex: number;
  zoom: number;
  pan: { x: number; y: number };
  guides: GuideLine[];
  isDirty: boolean;
}

function loadSavedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_APP_SETTINGS, ...parsed };
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(merged.defaultExportFormat)) {
      merged.defaultExportFormat = 'image/jpeg';
    }
    if (merged.defaultPassportPresetId === 'passport-bd-45x55') {
      merged.defaultPassportPresetId = 'passport-bd-40x50';
    }
    return merged;
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const statusTimerRef = useRef<number | null>(null);
  const preCmykImageRef = useRef<ImageData | null>(null);
  const hasLoadedSessionRef = useRef(false);
  const saveSessionTimerRef = useRef<number | null>(null);
  const blobCacheRef = useRef<WeakMap<ImageData, Blob>>(new WeakMap());

  const [settings, setSettings] = useState<AppSettings>(loadSavedSettings);
  const [studioMode, setStudioMode] = useState<StudioMode>('editor');
  const [activeTool, setActiveTool] = useState<ToolId>('move');

  // Open document tabs state
  const [documents, setDocuments] = useState<OpenDocument[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const activeDocIdRef = useRef<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [pendingCloseDocId, setPendingCloseDocId] = useState<string | null>(null);
  const docCounterRef = useRef(0);

  useEffect(() => {
    activeDocIdRef.current = activeDocId;
  }, [activeDocId]);

  // Active document state
  const [fileName, setFileName] = useState('Untitled.png');
  const [mimeType, setMimeType] = useState('image/png');
  const [dpi, setDpi] = useState(settings.defaultDpi);
  const [originalImage, setOriginalImage] = useState<ImageData | null>(null);
  const [baseImage, setBaseImage] = useState<ImageData | null>(null);
  const [adjustments, setAdjustments] = useState<ImageAdjustments>({ ...DEFAULT_ADJUSTMENTS });
  const [overlays, setOverlays] = useState<CanvasOverlay[]>([]);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);

  // Undo / Redo history
  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Viewport
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showRulers, setShowRulers] = useState(true);
  const [rulerUnit, setRulerUnit] = useState<DimensionUnit>('px');
  const [guides, setGuides] = useState<GuideLine[]>([]);
  const cursorReadoutRef = useRef<HTMLSpanElement | null>(null);
  const [sampledHex, setSampledHex] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Crop
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [cropAspect, setCropAspect] = useState<number | null>(null);

  // Tool settings
  const [brushSettings, setBrushSettings] = useState<BrushSettings>({
    size: 20,
    hardness: 90,
    opacity: 100,
    color: '#1D6FB8',
  });
  const [toningSettings, setToningSettings] = useState<ToningSettings>({ ...DEFAULT_TONING_SETTINGS });
  const [healingSettings, setHealingSettings] = useState<HealingSettings>({ ...DEFAULT_HEALING_SETTINGS });
  const [marqueeSettings, setMarqueeSettings] = useState<MarqueeSettings>({ ...DEFAULT_MARQUEE_SETTINGS });
  const [selection, setSelection] = useState<SelectionMask | null>(null);
  const [brushSizeFeedback, setBrushSizeFeedback] = useState<{ size: number; seq: number } | null>(null);
  const lastToningToolRef = useRef<ToningMode>('burn');
  const lastHealingToolRef = useRef<HealingMode>('spotHealing');
  const lastMarqueeToolRef = useRef<MarqueeMode>('rectMarquee');

  // Modals & color mode
  const [colorMode, setColorMode] = useState<ColorMode>('rgb');
  const [showNewModal, setShowNewModal] = useState(false);
  const [showResizeModal, setShowResizeModal] = useState(false);
  const [showFillModal, setShowFillModal] = useState(false);
  const [showRotateModal, setShowRotateModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showConverterModal, setShowConverterModal] = useState(false);
  const [showDocResizeModal, setShowDocResizeModal] = useState(false);
  const [activeAdjustmentDialog, setActiveAdjustmentDialog] = useState<AdjustmentDialogKind | null>(null);
  const [activeFilterDialog, setActiveFilterDialog] = useState<FilterDialogKind | null>(null);
  const [previewImage, setPreviewImage] = useState<ImageData | null>(null);
  const [clipboardImage, setClipboardImage] = useState<ImageData | null>(null);
  const [clipboardOverlay, setClipboardOverlay] = useState<CanvasOverlay | null>(null);
  const [exportPayload, setExportPayload] = useState<{ canvas: HTMLCanvasElement; name: string } | null>(null);
  const [printPayload, setPrintPayload] = useState<{
    canvas: HTMLCanvasElement;
    dpi: number;
    paperMm?: { widthMm: number; heightMm: number; landscape: boolean };
  } | null>(null);

  // Sync theme class on <html> and persist settings
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  // Clear stale selection when switching tabs or when canvas dimensions change
  const baseWidth = baseImage?.width ?? 0;
  const baseHeight = baseImage?.height ?? 0;
  useEffect(() => {
    setSelection(null);
  }, [activeDocId, baseWidth, baseHeight]);

  const notify = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusMessage(null), 3500);
  }, []);

  // Update status bar coordinate readout directly on the DOM — ZERO App re-renders on mouse move
  const handleCursorMove = useCallback((pos: { x: number; y: number } | null) => {
    const el = cursorReadoutRef.current;
    if (!el) return;
    if (pos) {
      el.textContent = `X ${pos.x}, Y ${pos.y}  · `;
    } else {
      el.textContent = '';
    }
  }, []);

  const handleChangeAdjustment = useCallback(
    <K extends keyof ImageAdjustments>(k: K, v: ImageAdjustments[K]) => {
      setAdjustments((prev) => ({ ...prev, [k]: v }));
      setIsDirty(true);
    },
    []
  );

  const handleChangeBrush = useCallback((p: Partial<BrushSettings>) => {
    setBrushSettings((b) => ({ ...b, ...p }));
  }, []);

  const handleChangeToning = useCallback((p: Partial<ToningSettings>) => {
    setToningSettings((t) => ({ ...t, ...p }));
  }, []);

  const handleChangeHealing = useCallback((p: Partial<HealingSettings>) => {
    setHealingSettings((h) => ({ ...h, ...p }));
  }, []);

  const handleChangeMarquee = useCallback((p: Partial<MarqueeSettings>) => {
    setMarqueeSettings((m) => ({ ...m, ...p }));
  }, []);

  // Only compute full-res studioSourceImage when actually inside a studio tab (prevents double full-res work during editor slider drags!)
  const studioSourceImage = useMemo(() => {
    if (studioMode === 'editor' || !baseImage) return null;
    return areAdjustmentsNeutral(adjustments)
      ? baseImage
      : applyAdjustmentsToImageData(baseImage, adjustments);
  }, [studioMode, baseImage, adjustments]);

  const fitToScreen = useCallback((w: number, h: number) => {
    const availW = Math.max(300, window.innerWidth - 72 - 276 - 64);
    const availH = Math.max(240, window.innerHeight - 48 - 28 - 64);
    const nextZoom = Math.min(2, Math.max(0.12, Math.min(availW / w, availH / h)));
    setZoom(Number(nextZoom.toFixed(3)));
    setPan({ x: 0, y: 0 });
  }, []);

  const pushSnapshot = useCallback(
    (
      label: string,
      img: ImageData,
      nextDpi: number,
      nextAdj: ImageAdjustments,
      nextOverlays: CanvasOverlay[]
    ) => {
      const snap: HistorySnapshot = {
        label,
        width: img.width,
        height: img.height,
        dpi: nextDpi,
        imageData: cloneImageData(img),
        adjustments: { ...nextAdj },
        overlays: nextOverlays.map((o) => ({ ...o })),
      };
      const approxBytes = Math.max(1, img.width * img.height * 4);
      const maxEntries = Math.max(5, Math.min(24, Math.floor(180_000_000 / approxBytes)));

      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const appended = [...sliced, snap];
        const trimmed = appended.length > maxEntries ? appended.slice(appended.length - maxEntries) : appended;
        setHistoryIndex(trimmed.length - 1);
        return trimmed;
      });
      setIsDirty(true);
    },
    [historyIndex]
  );

  const buildActiveDocSnapshot = useCallback((): OpenDocument | null => {
    if (!activeDocId || !baseImage || !originalImage) return null;
    return {
      id: activeDocId,
      fileName,
      mimeType,
      dpi,
      colorMode,
      originalImage,
      baseImage,
      preCmykImage: preCmykImageRef.current,
      adjustments,
      overlays,
      history,
      historyIndex,
      zoom,
      pan,
      guides,
      isDirty,
    };
  }, [
    activeDocId,
    baseImage,
    originalImage,
    fileName,
    mimeType,
    dpi,
    colorMode,
    adjustments,
    overlays,
    history,
    historyIndex,
    zoom,
    pan,
    guides,
    isDirty,
  ]);

  const applyDocToActiveState = useCallback((doc: OpenDocument, preserveMode = false) => {
    setActiveDocId(doc.id);
    setFileName(doc.fileName);
    setMimeType(doc.mimeType);
    setDpi(doc.dpi);
    setColorMode(doc.colorMode);
    setOriginalImage(doc.originalImage);
    setBaseImage(doc.baseImage);
    preCmykImageRef.current = doc.preCmykImage;
    setAdjustments(doc.adjustments);
    setOverlays(doc.overlays);
    setHistory(doc.history);
    setHistoryIndex(doc.historyIndex);
    setZoom(doc.zoom);
    setPan(doc.pan);
    setGuides(doc.guides);
    setIsDirty(doc.isDirty);
    setSelectedOverlayId(null);
    setCropRect(null);
    setActiveAdjustmentDialog(null);
    setActiveFilterDialog(null);
    setPreviewImage(null);
    setActiveTool('move');
    if (!preserveMode) setStudioMode('editor');
  }, []);

  const clearActiveDocument = useCallback(() => {
    setActiveDocId(null);
    setFileName('Untitled.png');
    setMimeType('image/png');
    setColorMode('rgb');
    setOriginalImage(null);
    setBaseImage(null);
    preCmykImageRef.current = null;
    setAdjustments({ ...DEFAULT_ADJUSTMENTS });
    setOverlays([]);
    setHistory([]);
    setHistoryIndex(-1);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setGuides([]);
    setIsDirty(false);
    setSelectedOverlayId(null);
    setCropRect(null);
    setActiveAdjustmentDialog(null);
    setActiveFilterDialog(null);
    setPreviewImage(null);
    setActiveTool('move');
  }, []);

  const loadDocumentFromImageData = useCallback(
    (img: ImageData, name: string, mime: string, docDpi: number) => {
      const currentSnap = buildActiveDocSnapshot();
      docCounterRef.current += 1;
      const newId = `doc-${Date.now()}-${docCounterRef.current}`;
      const availW = Math.max(300, window.innerWidth - 72 - 276 - 64);
      const availH = Math.max(240, window.innerHeight - 48 - 28 - 64 - 26);
      const nextZoom = Number(Math.min(2, Math.max(0.12, Math.min(availW / img.width, availH / img.height))).toFixed(3));
      const snap: HistorySnapshot = {
        label: 'Open',
        width: img.width,
        height: img.height,
        dpi: docDpi,
        imageData: cloneImageData(img),
        adjustments: { ...DEFAULT_ADJUSTMENTS },
        overlays: [],
      };
      const newDoc: OpenDocument = {
        id: newId,
        fileName: name,
        mimeType: mime,
        dpi: docDpi,
        colorMode: 'rgb',
        originalImage: cloneImageData(img),
        baseImage: cloneImageData(img),
        preCmykImage: null,
        adjustments: { ...DEFAULT_ADJUSTMENTS },
        overlays: [],
        history: [snap],
        historyIndex: 0,
        zoom: nextZoom,
        pan: { x: 0, y: 0 },
        guides: [],
        isDirty: false,
      };
      setDocuments((prev) => {
        const updated = currentSnap ? prev.map((d) => (d.id === currentSnap.id ? currentSnap : d)) : prev;
        return [...updated, newDoc];
      });
      applyDocToActiveState(newDoc);
    },
    [buildActiveDocSnapshot, applyDocToActiveState]
  );

  // Register a photo opened or AI-enhanced inside AI OPTION / Image Upgrade without leaving the studio
  const handleRegisterStudioPhoto = useCallback(
    (img: ImageData, name: string, replaceActive = false) => {
      if (replaceActive && activeDocId) {
        setBaseImage(img);
        setIsDirty(true);
        setDocuments((prev) =>
          prev.map((d) => (d.id === activeDocId ? { ...d, baseImage: img, isDirty: true } : d))
        );
        return;
      }
      const currentSnap = buildActiveDocSnapshot();
      docCounterRef.current += 1;
      const newId = `doc-${Date.now()}-${docCounterRef.current}`;
      const availW = Math.max(300, window.innerWidth - 72 - 276 - 64);
      const availH = Math.max(240, window.innerHeight - 48 - 28 - 64 - 26);
      const nextZoom = Number(Math.min(2, Math.max(0.12, Math.min(availW / img.width, availH / img.height))).toFixed(3));
      const snap: HistorySnapshot = {
        label: 'Open',
        width: img.width,
        height: img.height,
        dpi: settings.defaultDpi,
        imageData: cloneImageData(img),
        adjustments: { ...DEFAULT_ADJUSTMENTS },
        overlays: [],
      };
      const newDoc: OpenDocument = {
        id: newId,
        fileName: name,
        mimeType: 'image/png',
        dpi: settings.defaultDpi,
        colorMode: 'rgb',
        originalImage: cloneImageData(img),
        baseImage: img,
        preCmykImage: null,
        adjustments: { ...DEFAULT_ADJUSTMENTS },
        overlays: [],
        history: [snap],
        historyIndex: 0,
        zoom: nextZoom,
        pan: { x: 0, y: 0 },
        guides: [],
        isDirty: false,
      };
      setDocuments((prev) => {
        const updated = currentSnap ? prev.map((d) => (d.id === currentSnap.id ? currentSnap : d)) : prev;
        return [...updated, newDoc];
      });
      applyDocToActiveState(newDoc, true);
    },
    [activeDocId, buildActiveDocSnapshot, settings.defaultDpi, applyDocToActiveState]
  );

  // Restore open photos, active tab, and workspace mode once on startup from IndexedDB
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = await loadPersistedSession();
        if (cancelled || !saved) return;
        if (saved.rulerUnit) setRulerUnit(saved.rulerUnit);
        if (saved.studioMode) setStudioMode(saved.studioMode);
        if (saved.docs.length > 0 && !activeDocIdRef.current) {
          const restored: OpenDocument[] = [];
          for (const entry of saved.docs) {
            try {
              const baseImg = await pngBlobToImageData(entry.baseBlob);
              const origImg = entry.originalBlob
                ? await pngBlobToImageData(entry.originalBlob)
                : cloneImageData(baseImg);
              blobCacheRef.current.set(baseImg, entry.baseBlob);
              blobCacheRef.current.set(origImg, entry.originalBlob || entry.baseBlob);
              const availW = Math.max(300, window.innerWidth - 72 - 276 - 64);
              const availH = Math.max(240, window.innerHeight - 48 - 28 - 64 - 26);
              const nextZoom = Number(
                Math.min(2, Math.max(0.12, Math.min(availW / baseImg.width, availH / baseImg.height))).toFixed(3)
              );
              const snap: HistorySnapshot = {
                label: 'Restored',
                width: baseImg.width,
                height: baseImg.height,
                dpi: entry.meta.dpi,
                imageData: cloneImageData(baseImg),
                adjustments: { ...entry.meta.adjustments },
                overlays: entry.meta.overlays.map((o) => ({ ...o })),
              };
              restored.push({
                id: entry.meta.id,
                fileName: entry.meta.fileName,
                mimeType: entry.meta.mimeType,
                dpi: entry.meta.dpi,
                colorMode: entry.meta.colorMode,
                originalImage: origImg,
                baseImage: baseImg,
                preCmykImage: null,
                adjustments: { ...entry.meta.adjustments },
                overlays: entry.meta.overlays.map((o) => ({ ...o })),
                history: [snap],
                historyIndex: 0,
                zoom: nextZoom,
                pan: { x: 0, y: 0 },
                guides: entry.meta.guides.map((g) => ({ ...g })),
                isDirty: entry.meta.isDirty,
              });
            } catch {
              // Skip any corrupted entry
            }
          }
          if (!cancelled && restored.length > 0 && !activeDocIdRef.current) {
            setDocuments(restored);
            const active = restored.find((d) => d.id === saved.activeDocId) || restored[0];
            applyDocToActiveState(active, true);
          }
        }
      } finally {
        hasLoadedSessionRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced non-blocking auto-save of open documents & active studio mode to IndexedDB
  useEffect(() => {
    if (!hasLoadedSessionRef.current) return;
    if (saveSessionTimerRef.current !== null) {
      window.clearTimeout(saveSessionTimerRef.current);
    }
    saveSessionTimerRef.current = window.setTimeout(() => {
      saveSessionTimerRef.current = null;
      const activeSnap = buildActiveDocSnapshot();
      const mergedDocs = activeSnap
        ? documents.map((d) => (d.id === activeSnap.id ? activeSnap : d))
        : documents;

      const runSave = () => {
        void (async () => {
          const docsToSave: PersistedDocEntry[] = [];
          for (const doc of mergedDocs) {
            try {
              let baseBlob = blobCacheRef.current.get(doc.baseImage);
              if (!baseBlob) {
                baseBlob = await imageDataToPngBlob(doc.baseImage);
                blobCacheRef.current.set(doc.baseImage, baseBlob);
              }
              let originalBlob = blobCacheRef.current.get(doc.originalImage);
              if (!originalBlob) {
                originalBlob =
                  doc.originalImage === doc.baseImage
                    ? baseBlob
                    : await imageDataToPngBlob(doc.originalImage);
                blobCacheRef.current.set(doc.originalImage, originalBlob);
              }
              docsToSave.push({
                meta: {
                  id: doc.id,
                  fileName: doc.fileName,
                  mimeType: doc.mimeType,
                  dpi: doc.dpi,
                  colorMode: doc.colorMode,
                  adjustments: doc.adjustments,
                  overlays: doc.overlays,
                  guides: doc.guides,
                  isDirty: doc.isDirty,
                },
                baseBlob,
                originalBlob,
              });
            } catch {
              // Ignore encoding failure for individual doc
            }
          }
          await savePersistedSession({
            activeDocId,
            studioMode,
            rulerUnit,
            docs: docsToSave,
          });
        })();
      };

      const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
      if (ric) {
        ric(runSave, { timeout: 2000 });
      } else {
        window.setTimeout(runSave, 50);
      }
    }, 2500);
    return () => {
      if (saveSessionTimerRef.current !== null) {
        window.clearTimeout(saveSessionTimerRef.current);
      }
    };
  }, [documents, activeDocId, studioMode, rulerUnit, buildActiveDocSnapshot]);

  const handleSwitchDocument = useCallback(
    (targetId: string) => {
      if (targetId === activeDocId) {
        setStudioMode('editor');
        return;
      }
      const targetDoc = documents.find((d) => d.id === targetId);
      if (!targetDoc) return;
      const currentSnap = buildActiveDocSnapshot();
      if (currentSnap) {
        setDocuments((prev) => prev.map((d) => (d.id === currentSnap.id ? currentSnap : d)));
      }
      applyDocToActiveState(targetDoc);
    },
    [activeDocId, documents, buildActiveDocSnapshot, applyDocToActiveState]
  );

  const forceCloseDocument = useCallback(
    (targetId: string) => {
      setPendingCloseDocId(null);
      const idx = documents.findIndex((d) => d.id === targetId);
      if (idx === -1) return;
      const remaining = documents.filter((d) => d.id !== targetId);
      setDocuments(remaining);
      if (targetId === activeDocId) {
        if (remaining.length === 0) {
          clearActiveDocument();
        } else {
          const nextDoc = remaining[Math.min(idx, remaining.length - 1)];
          applyDocToActiveState(nextDoc);
        }
      }
    },
    [documents, activeDocId, applyDocToActiveState, clearActiveDocument]
  );

  const handleRequestCloseDocument = useCallback(
    (targetId: string) => {
      const targetDoc = documents.find((d) => d.id === targetId);
      if (!targetDoc) return;
      const dirty = targetId === activeDocId ? isDirty : targetDoc.isDirty;
      if (dirty) {
        setPendingCloseDocId(targetId);
      } else {
        forceCloseDocument(targetId);
      }
    },
    [documents, activeDocId, isDirty, forceCloseDocument]
  );

  const handleConfirmCloseYes = useCallback(async () => {
    if (!pendingCloseDocId) return;
    const targetId = pendingCloseDocId;
    const doc =
      targetId === activeDocId
        ? buildActiveDocSnapshot()
        : documents.find((d) => d.id === targetId) || null;
    if (!doc) {
      forceCloseDocument(targetId);
      return;
    }
    const canvas = renderCompositeCanvas(doc.baseImage, doc.adjustments, doc.overlays);
    const format = settings.defaultExportFormat;
    const blob = await exportCanvasToBlob(canvas, format, settings.defaultQuality, doc.dpi);
    const res = await saveBlobToDisk(blob, doc.fileName, format);
    if (res.saved) {
      notify(`Saved ${doc.fileName.replace(/\.[^.]+$/, '')}`);
      forceCloseDocument(targetId);
    } else {
      // User canceled OS Save dialog; keep tab open
      setPendingCloseDocId(null);
    }
  }, [pendingCloseDocId, activeDocId, buildActiveDocSnapshot, documents, settings, notify, forceCloseDocument]);

  const handleOpenFile = useCallback(async () => {
    if (window.electronAPI?.isElectron) {
      const res = await window.electronAPI.openFileDialog();
      if (res.canceled || !res.ok || !res.base64Data) return;
      try {
        const bin = atob(res.base64Data);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: res.mimeType || 'image/png' });
        const loaded = await loadFileToImageData(blob);
        loadDocumentFromImageData(loaded.imageData, res.name || loaded.name, res.mimeType || loaded.mimeType, settings.defaultDpi);
        notify(`Opened ${res.name || loaded.name}`);
      } catch {
        notify('Could not open the selected file.');
      }
      return;
    }
    fileInputRef.current?.click();
  }, [loadDocumentFromImageData, notify, settings.defaultDpi]);

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const loaded = await loadFileToImageData(file);
      loadDocumentFromImageData(loaded.imageData, loaded.name, loaded.mimeType, settings.defaultDpi);
      notify(`Opened ${loaded.name}`);
    } catch {
      notify('Could not decode image file.');
    }
    e.target.value = '';
  };

  const handleDropFile = async (file: File) => {
    try {
      const loaded = await loadFileToImageData(file);
      loadDocumentFromImageData(loaded.imageData, loaded.name, loaded.mimeType, settings.defaultDpi);
      notify(`Opened ${loaded.name}`);
    } catch {
      notify('Could not decode dropped file.');
    }
  };

  const handleCreateNewDoc = (w: number, h: number, docDpi: number, bgHex: string, name: string) => {
    const blank = createBlankImageData(w, h, bgHex);
    loadDocumentFromImageData(blank, `${name}.png`, 'image/png', docDpi);
    setShowNewModal(false);
    notify(`Created ${w} × ${h} px canvas`);
  };

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    const prevIdx = historyIndex - 1;
    const snap = history[prevIdx];
    if (!snap) return;
    setHistoryIndex(prevIdx);
    setBaseImage(cloneImageData(snap.imageData));
    setPreviewImage(null);
    setDpi(snap.dpi);
    setAdjustments({ ...snap.adjustments });
    setOverlays(snap.overlays.map((o) => ({ ...o })));
    setCropRect(null);
    notify(`Undid ${history[historyIndex]?.label || 'action'}`);
  }, [history, historyIndex, notify]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    const snap = history[nextIdx];
    if (!snap) return;
    setHistoryIndex(nextIdx);
    setBaseImage(cloneImageData(snap.imageData));
    setPreviewImage(null);
    setDpi(snap.dpi);
    setAdjustments({ ...snap.adjustments });
    setOverlays(snap.overlays.map((o) => ({ ...o })));
    setCropRect(null);
    notify(`Redid ${snap.label}`);
  }, [history, historyIndex, notify]);

  const handleSelectTool = (tool: ToolId) => {
    if (!baseImage) return;

    if (tool === 'resize') {
      setShowResizeModal(true);
      return;
    }
    if (tool === 'rotate') {
      const next = rotateImageData90(baseImage);
      setBaseImage(next);
      setCropRect(null);
      pushSnapshot('Rotate 90°', next, dpi, adjustments, overlays);
      fitToScreen(next.width, next.height);
      notify('Rotated 90° clockwise');
      return;
    }
    if (tool === 'flipH') {
      const next = flipImageData(baseImage, 'horizontal');
      setBaseImage(next);
      pushSnapshot('Flip Horizontal', next, dpi, adjustments, overlays);
      notify('Flipped horizontally');
      return;
    }
    if (tool === 'flipV') {
      const next = flipImageData(baseImage, 'vertical');
      setBaseImage(next);
      pushSnapshot('Flip Vertical', next, dpi, adjustments, overlays);
      notify('Flipped vertically');
      return;
    }
    if (tool === 'crop') {
      const marginX = Math.round(baseImage.width * 0.1);
      const marginY = Math.round(baseImage.height * 0.1);
      setCropRect({
        x: marginX,
        y: marginY,
        width: Math.max(20, baseImage.width - marginX * 2),
        height: Math.max(20, baseImage.height - marginY * 2),
      });
      setCropAspect(null);
    } else {
      setCropRect(null);
    }
    if (
      tool === 'rectMarquee' ||
      tool === 'ellipseMarquee' ||
      tool === 'singleRowMarquee' ||
      tool === 'singleColMarquee'
    ) {
      lastMarqueeToolRef.current = tool;
    }
    if (
      tool === 'spotHealing' ||
      tool === 'healingBrush' ||
      tool === 'patch' ||
      tool === 'contentAwareMove' ||
      tool === 'redEye'
    ) {
      lastHealingToolRef.current = tool;
    }
    if (tool === 'dodge' || tool === 'burn' || tool === 'sponge') {
      lastToningToolRef.current = tool;
    }
    setActiveTool(tool);
  };

  const handleChangeCropAspect = (ratio: number | null) => {
    setCropAspect(ratio);
    if (!ratio || !baseImage || !cropRect) return;
    let w = cropRect.width;
    let h = Math.round(w / ratio);
    if (h > baseImage.height) {
      h = Math.round(baseImage.height * 0.85);
      w = Math.round(h * ratio);
    }
    if (w > baseImage.width) {
      w = Math.round(baseImage.width * 0.85);
      h = Math.round(w / ratio);
    }
    const x = Math.max(0, Math.round((baseImage.width - w) / 2));
    const y = Math.max(0, Math.round((baseImage.height - h) / 2));
    setCropRect({ x, y, width: w, height: h });
  };

  const handleApplyCrop = () => {
    if (!baseImage || !cropRect) return;
    const cropped = cropImageData(baseImage, cropRect);
    setBaseImage(cropped);
    setOverlays([]);
    setSelectedOverlayId(null);
    setCropRect(null);
    setActiveTool('move');
    pushSnapshot('Crop', cropped, dpi, adjustments, []);
    fitToScreen(cropped.width, cropped.height);
    notify(`Cropped to ${cropped.width} × ${cropped.height} px`);
  };

  const handleApplyResize = (newW: number, newH: number, newDpi: number) => {
    if (!baseImage) return;
    const resized = resizeImageData(baseImage, newW, newH);
    setBaseImage(resized);
    setDpi(newDpi);
    setShowResizeModal(false);
    pushSnapshot('Resize', resized, newDpi, adjustments, overlays);
    fitToScreen(resized.width, resized.height);
    notify(`Resized to ${newW} × ${newH} px @ ${newDpi} DPI`);
  };

  const handleCommitAdjustments = () => {
    if (!baseImage) return;
    const baked = applyAdjustmentsToImageData(baseImage, adjustments);
    setBaseImage(baked);
    setAdjustments({ ...DEFAULT_ADJUSTMENTS });
    pushSnapshot('Adjustments', baked, dpi, DEFAULT_ADJUSTMENTS, overlays);
    notify('Applied adjustments to image');
  };

  const handleAutoBrightness = () => {
    if (!baseImage) return;
    const delta = computeAutoBrightness(baseImage);
    setAdjustments((prev) => ({ ...prev, brightness: delta }));
    notify(`Auto-brightness set (${delta > 0 ? '+' : ''}${delta})`);
  };

  const handleAutoContrast = () => {
    if (!baseImage) return;
    const stretched = applyAutoContrastStretch(baseImage);
    setBaseImage(stretched);
    pushSnapshot('Auto Contrast', stretched, dpi, adjustments, overlays);
    notify('Auto-contrast stretch applied');
  };

  const handleAutoColor = () => {
    if (!baseImage) return;
    const balanced = applyAutoColorBalance(baseImage);
    setBaseImage(balanced);
    pushSnapshot('Auto Color', balanced, dpi, adjustments, overlays);
    notify('Auto-color balance applied');
  };

  const handleFlattenOverlays = () => {
    if (!baseImage || overlays.length === 0) return;
    const comp = renderCompositeCanvas(baseImage, adjustments, overlays);
    const flatImg = comp.getContext('2d')!.getImageData(0, 0, comp.width, comp.height);
    setBaseImage(flatImg);
    setAdjustments({ ...DEFAULT_ADJUSTMENTS });
    setOverlays([]);
    setSelectedOverlayId(null);
    pushSnapshot('Flatten Overlays', flatImg, dpi, DEFAULT_ADJUSTMENTS, []);
    notify('Flattened text and shapes onto image');
  };

  const handleResetToOriginal = () => {
    if (!originalImage) return;
    const restored = cloneImageData(originalImage);
    setBaseImage(restored);
    setAdjustments({ ...DEFAULT_ADJUSTMENTS });
    setOverlays([]);
    setSelectedOverlayId(null);
    setCropRect(null);
    pushSnapshot('Revert Original', restored, dpi, DEFAULT_ADJUSTMENTS, []);
    fitToScreen(restored.width, restored.height);
    notify('Reverted to original image');
  };

  const handleQuickSave = useCallback(async () => {
    if (!baseImage) return;
    const canvas = renderCompositeCanvas(baseImage, adjustments, overlays);
    const format = settings.defaultExportFormat;
    const blob = await exportCanvasToBlob(canvas, format, settings.defaultQuality, dpi);
    const res = await saveBlobToDisk(blob, fileName, format);
    if (res.saved) {
      setIsDirty(false);
      notify(`Saved ${fileName.replace(/\.[^.]+$/, '')}`);
    }
  }, [baseImage, adjustments, overlays, settings, dpi, fileName, notify]);

  const handleOpenSaveAs = () => {
    if (!baseImage) return;
    const canvas = renderCompositeCanvas(baseImage, adjustments, overlays);
    setExportPayload({ canvas, name: fileName });
  };

  const handleOpenPrintFromToolbar = () => {
    if (!baseImage) return;
    const canvas = renderCompositeCanvas(baseImage, adjustments, overlays);
    setPrintPayload({ canvas, dpi });
  };

  const handleApplyStudioResult = (result: ImageData, label: string) => {
    if (!originalImage) {
      loadDocumentFromImageData(result, `${label.toLowerCase().replace(/\s+/g, '-')}.png`, 'image/png', dpi);
    } else {
      setBaseImage(cloneImageData(result));
      setAdjustments({ ...DEFAULT_ADJUSTMENTS });
      setOverlays([]);
      setSelectedOverlayId(null);
      setStudioMode('editor');
      pushSnapshot(label, result, dpi, DEFAULT_ADJUSTMENTS, []);
      fitToScreen(result.width, result.height);
    }
    notify(`${label} applied to Editor`);
  };

  const handleSendResultToPassport = (result: ImageData) => {
    if (!originalImage) {
      loadDocumentFromImageData(result, 'ai-passport.png', 'image/png', dpi);
    } else {
      setBaseImage(cloneImageData(result));
      setAdjustments({ ...DEFAULT_ADJUSTMENTS });
      setOverlays([]);
      setSelectedOverlayId(null);
      pushSnapshot('AI Background', result, dpi, DEFAULT_ADJUSTMENTS, []);
    }
    setStudioMode('passport');
    notify('Sent photo to Passport photo maker');
  };

  // Write copied ImageData to OS clipboard when allowed (best-effort)
  const writeImageDataToSystemClipboard = useCallback(async (img: ImageData) => {
    try {
      if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
        const c = imageDataToCanvas(img);
        const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'));
        if (blob) {
          await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        }
      }
    } catch {
      // Fallback internal clipboard remains active
    }
  }, []);

  const handleCopy = useCallback(() => {
    if (!baseImage) return;
    if (selectedOverlayId) {
      const ov = overlays.find((o) => o.id === selectedOverlayId);
      if (ov) {
        setClipboardOverlay({ ...ov });
        setClipboardImage(null);
        notify(`Copied ${ov.kind === 'text' ? 'text' : 'shape'}`);
        return;
      }
    }
    const compCanvas = renderCompositeCanvas(baseImage, adjustments, overlays);
    const fullImg = compCanvas.getContext('2d')!.getImageData(0, 0, compCanvas.width, compCanvas.height);
    const copied = selection
      ? extractSelectionImageData(fullImg, selection) || fullImg
      : cropRect
      ? cropImageData(fullImg, cropRect)
      : fullImg;
    setClipboardImage(cloneImageData(copied));
    setClipboardOverlay(null);
    writeImageDataToSystemClipboard(copied);
    notify(
      selection || cropRect
        ? `Copied selection (${copied.width} × ${copied.height} px)`
        : `Copied image (${copied.width} × ${copied.height} px)`
    );
  }, [baseImage, selectedOverlayId, overlays, adjustments, selection, cropRect, notify, writeImageDataToSystemClipboard]);

  const handleCut = useCallback(() => {
    if (!baseImage) return;
    if (selectedOverlayId) {
      const ov = overlays.find((o) => o.id === selectedOverlayId);
      if (ov) {
        setClipboardOverlay({ ...ov });
        setClipboardImage(null);
        const nextOverlays = overlays.filter((o) => o.id !== selectedOverlayId);
        setOverlays(nextOverlays);
        setSelectedOverlayId(null);
        pushSnapshot('Cut Overlay', baseImage, dpi, adjustments, nextOverlays);
        notify(`Cut ${ov.kind === 'text' ? 'text' : 'shape'}`);
        return;
      }
    }
    const compCanvas = renderCompositeCanvas(baseImage, adjustments, overlays);
    const fullImg = compCanvas.getContext('2d')!.getImageData(0, 0, compCanvas.width, compCanvas.height);
    const cutRegion = selection
      ? extractSelectionImageData(fullImg, selection) || fullImg
      : cropRect
      ? cropImageData(fullImg, cropRect)
      : fullImg;
    setClipboardImage(cloneImageData(cutRegion));
    setClipboardOverlay(null);
    writeImageDataToSystemClipboard(cutRegion);

    let nextBase: ImageData;
    if (selection) {
      nextBase = clearPixelsWithMask(baseImage, selection);
    } else {
      const canvas = imageDataToCanvas(baseImage);
      const ctx = canvas.getContext('2d')!;
      if (cropRect) {
        ctx.clearRect(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      nextBase = ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    setBaseImage(nextBase);
    pushSnapshot('Cut', nextBase, dpi, adjustments, overlays);
    notify(selection || cropRect ? `Cut selection (${cutRegion.width} × ${cutRegion.height} px)` : 'Cut canvas to clipboard');
  }, [baseImage, selectedOverlayId, overlays, adjustments, selection, cropRect, dpi, pushSnapshot, notify, writeImageDataToSystemClipboard]);

  const pasteImageDataOntoDocument = useCallback(
    (incoming: ImageData, sourceLabel = 'clipboard') => {
      if (!baseImage) {
        loadDocumentFromImageData(incoming, 'Pasted-Image.png', 'image/png', settings.defaultDpi);
        notify(`Pasted image from ${sourceLabel} (${incoming.width} × ${incoming.height} px)`);
        return;
      }
      const canvas = imageDataToCanvas(baseImage);
      const ctx = canvas.getContext('2d')!;
      const src = imageDataToCanvas(incoming);
      const maxScale = Math.min(1, canvas.width / src.width, canvas.height / src.height);
      const dw = Math.round(src.width * maxScale);
      const dh = Math.round(src.height * maxScale);
      const dx = Math.round((canvas.width - dw) / 2);
      const dy = Math.round((canvas.height - dh) / 2);
      ctx.drawImage(src, dx, dy, dw, dh);
      const nextBase = ctx.getImageData(0, 0, canvas.width, canvas.height);
      setBaseImage(nextBase);
      setStudioMode('editor');
      pushSnapshot('Paste', nextBase, dpi, adjustments, overlays);
      notify(`Pasted image (${dw} × ${dh} px)`);
    },
    [baseImage, dpi, adjustments, overlays, settings.defaultDpi, loadDocumentFromImageData, pushSnapshot, notify]
  );

  const handlePaste = useCallback(async () => {
    if (clipboardOverlay && baseImage) {
      const id = `${clipboardOverlay.kind}-${Date.now()}`;
      const pastedOverlay: CanvasOverlay = {
        ...clipboardOverlay,
        id,
        x: Math.min(baseImage.width - 20, clipboardOverlay.x + 24),
        y: Math.min(baseImage.height - 20, clipboardOverlay.y + 24),
      };
      const nextOverlays = [...overlays, pastedOverlay];
      setOverlays(nextOverlays);
      setSelectedOverlayId(id);
      setClipboardOverlay(pastedOverlay);
      pushSnapshot('Paste Overlay', baseImage, dpi, adjustments, nextOverlays);
      notify(`Pasted ${pastedOverlay.kind === 'text' ? 'text' : 'shape'}`);
      return;
    }

    // Check internal clipboard first if present, otherwise try OS clipboard
    if (clipboardImage) {
      pasteImageDataOntoDocument(clipboardImage, 'clipboard');
      return;
    }

    try {
      if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            const loaded = await loadFileToImageData(blob);
            pasteImageDataOntoDocument(loaded.imageData, 'system clipboard');
            return;
          }
        }
      }
    } catch {
      // Clipboard permission not granted
    }
    notify('Clipboard is empty. Copy an image or selection first.');
  }, [clipboardOverlay, clipboardImage, baseImage, overlays, dpi, adjustments, pushSnapshot, pasteImageDataOntoDocument, notify]);

  const handleApplyFill = useCallback(
    (opts: FillOptions) => {
      if (!baseImage) return;
      const colorMap: Record<string, string> = {
        foreground: brushSettings.color,
        background: '#FFFFFF',
        color: opts.customColor,
        black: '#000000',
        gray50: '#808080',
        white: '#FFFFFF',
      };
      const fillHex = colorMap[opts.contents] || '#FFFFFF';

      let nextBase: ImageData;
      if (selection && selection.bounds) {
        nextBase =
          opts.contents === 'transparent'
            ? clearPixelsWithMask(baseImage, selection)
            : fillPixelsWithMask(
                baseImage,
                selection,
                fillHex,
                opts.opacity,
                opts.preserveTransparency,
                opts.blendMode
              );
      } else {
        const canvas = imageDataToCanvas(baseImage);
        const ctx = canvas.getContext('2d')!;
        const rx = cropRect ? cropRect.x : 0;
        const ry = cropRect ? cropRect.y : 0;
        const rw = cropRect ? cropRect.width : canvas.width;
        const rh = cropRect ? cropRect.height : canvas.height;

        if (opts.contents === 'transparent') {
          ctx.clearRect(rx, ry, rw, rh);
        } else {
          ctx.save();
          if (opts.preserveTransparency) {
            ctx.globalCompositeOperation = 'source-atop';
          } else {
            ctx.globalCompositeOperation = opts.blendMode;
          }
          ctx.globalAlpha = Math.max(0.01, Math.min(1, opts.opacity / 100));
          ctx.fillStyle = fillHex;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.restore();
        }
        nextBase = ctx.getImageData(0, 0, canvas.width, canvas.height);
      }

      setBaseImage(nextBase);
      setShowFillModal(false);
      pushSnapshot('Fill', nextBase, dpi, adjustments, overlays);
      notify(selection || cropRect ? 'Filled active selection' : 'Filled canvas');
    },
    [baseImage, selection, cropRect, brushSettings.color, dpi, adjustments, overlays, pushSnapshot, notify]
  );

  const handleClearSelection = useCallback(() => {
    if (!baseImage || !selection || !selection.bounds) return;
    const next = clearPixelsWithMask(baseImage, selection);
    setBaseImage(next);
    pushSnapshot('Clear Selection', next, dpi, adjustments, overlays);
    notify('Cleared selected pixels');
  }, [baseImage, selection, dpi, adjustments, overlays, pushSnapshot, notify]);

  const handleCropToSelection = useCallback(() => {
    if (!baseImage || !selection || !selection.bounds) return;
    const next = cropImageData(baseImage, selection.bounds);
    setBaseImage(next);
    setSelection(null);
    pushSnapshot('Crop to Selection', next, dpi, adjustments, overlays);
    fitToScreen(next.width, next.height);
    notify(`Cropped to ${next.width} × ${next.height} px`);
  }, [baseImage, selection, dpi, adjustments, overlays, pushSnapshot, fitToScreen, notify]);

  // Native OS paste event support (allows Ctrl+V from Windows Snipping Tool / browsers)
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName)) return;
      const items = e.clipboardData?.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          if (items[i].type.startsWith('image/')) {
            const blob = items[i].getAsFile();
            if (blob) {
              e.preventDefault();
              try {
                const loaded = await loadFileToImageData(blob);
                pasteImageDataOntoDocument(loaded.imageData, 'system clipboard');
              } catch {
                notify('Could not paste image from clipboard.');
              }
              return;
            }
          }
        }
      }
      // Fall back to internal copied/cut overlay or pixel clipboard
      if (clipboardOverlay || clipboardImage) {
        e.preventDefault();
        handlePaste();
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [pasteImageDataOntoDocument, notify, clipboardOverlay, clipboardImage, handlePaste]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handleOpenFile();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setShowNewModal(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (e.shiftKey) handleOpenSaveAs();
        else handleQuickSave();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handleOpenPrintFromToolbar();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '0' && baseImage) {
        e.preventDefault();
        fitToScreen(baseImage.width, baseImage.height);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        setShowRulers((v) => !v);
        return;
      }
      if (inInput) return;

      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'i' && baseImage) {
        e.preventDefault();
        setShowResizeModal(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'i' && baseImage) {
        e.preventDefault();
        const inv = invertImageData(baseImage);
        setBaseImage(inv);
        pushSnapshot('Invert', inv, dpi, adjustments, overlays);
        notify('Inverted image colors');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'u' && baseImage) {
        e.preventDefault();
        const des = desaturateImageData(baseImage);
        setBaseImage(des);
        pushSnapshot('Desaturate', des, dpi, adjustments, overlays);
        notify('Desaturated image');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a' && baseImage) {
        e.preventDefault();
        setStudioMode('editor');
        setActiveAdjustmentDialog(null);
        setActiveFilterDialog('cameraRaw');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'l' && baseImage) {
        e.preventDefault();
        setStudioMode('editor');
        setActiveAdjustmentDialog('levels');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'm' && baseImage) {
        e.preventDefault();
        setStudioMode('editor');
        setActiveAdjustmentDialog('curves');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'u' && baseImage) {
        e.preventDefault();
        setStudioMode('editor');
        setActiveAdjustmentDialog('hueSaturation');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b' && baseImage) {
        e.preventDefault();
        setStudioMode('editor');
        setActiveAdjustmentDialog('colorBalance');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.altKey && e.key.toLowerCase() === 'b' && baseImage) {
        e.preventDefault();
        setStudioMode('editor');
        setActiveAdjustmentDialog('blackWhite');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'l' && baseImage) {
        e.preventDefault();
        handleAutoBrightness();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.altKey && e.key.toLowerCase() === 'l' && baseImage) {
        e.preventDefault();
        handleAutoContrast();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b' && baseImage) {
        e.preventDefault();
        handleAutoColor();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x' && baseImage) {
        e.preventDefault();
        handleCut();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && baseImage) {
        e.preventDefault();
        handleCopy();
        return;
      }
      if (e.shiftKey && e.key === 'F5' && baseImage) {
        e.preventDefault();
        setShowFillModal(true);
        return;
      }

      if (e.key === 'F12' && baseImage) {
        e.preventDefault();
        handleResetToOriginal();
      } else if (e.key === 'Escape') {
        setCropRect(null);
        setShowNewModal(false);
        setShowResizeModal(false);
        setShowFillModal(false);
        setShowRotateModal(false);
        setShowSettingsModal(false);
        setActiveAdjustmentDialog(null);
        setPreviewImage(null);
        setExportPayload(null);
        setPrintPayload(null);
      } else if (activeAdjustmentDialog) {
        return;
      } else if (e.key === 'Enter' && activeTool === 'crop' && cropRect) {
        handleApplyCrop();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'a' && studioMode === 'editor' && baseImage) {
        e.preventDefault();
        setSelection(createFullSelectionMask(baseImage.width, baseImage.height));
        notify('Selected all');
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'd' && studioMode === 'editor') {
        e.preventDefault();
        setSelection(null);
        notify('Deselected');
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'i' && studioMode === 'editor' && baseImage && selection) {
        e.preventDefault();
        setSelection(invertSelectionMask(selection));
        notify('Inverted selection');
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && studioMode === 'editor' && selection?.bounds) {
        e.preventDefault();
        handleClearSelection();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedOverlayId && studioMode === 'editor') {
        setOverlays((prev) => prev.filter((o) => o.id !== selectedOverlayId));
        setSelectedOverlayId(null);
      } else if (studioMode === 'editor' && baseImage) {
        const k = e.key.toLowerCase();
        // Bracket brush-size adjustment: supports BOTH [ ] (square) and { } (second/curly) + physical key codes
        const isBracketDec = e.key === '[' || e.key === '{' || e.code === 'BracketLeft';
        const isBracketInc = e.key === ']' || e.key === '}' || e.code === 'BracketRight';
        if (isBracketDec || isBracketInc) {
          const stepFor = (sz: number) =>
            sz < 10 ? 1 : sz < 25 ? 2 : sz < 60 ? 5 : sz < 150 ? 10 : 20;
          const dir = isBracketInc ? 1 : -1;
          if (activeTool === 'brush' || activeTool === 'eraser') {
            e.preventDefault();
            const next = Math.max(2, Math.min(300, brushSettings.size + dir * stepFor(brushSettings.size)));
            setBrushSettings((b) => ({ ...b, size: next }));
            setBrushSizeFeedback((prev) => ({ size: next, seq: (prev?.seq || 0) + 1 }));
            return;
          }
          if (activeTool === 'dodge' || activeTool === 'burn' || activeTool === 'sponge') {
            e.preventDefault();
            const next = Math.max(4, Math.min(300, toningSettings.size + dir * stepFor(toningSettings.size)));
            setToningSettings((t) => ({ ...t, size: next }));
            setBrushSizeFeedback((prev) => ({ size: next, seq: (prev?.seq || 0) + 1 }));
            return;
          }
          if (activeTool === 'spotHealing' || activeTool === 'healingBrush') {
            e.preventDefault();
            const next = Math.max(4, Math.min(300, healingSettings.size + dir * stepFor(healingSettings.size)));
            setHealingSettings((h) => ({ ...h, size: next }));
            setBrushSizeFeedback((prev) => ({ size: next, seq: (prev?.seq || 0) + 1 }));
            return;
          }
        }

        if (k === 'v') handleSelectTool('move');
        else if (k === 'm') {
          const nextTool: MarqueeMode =
            activeTool === 'rectMarquee'
              ? 'ellipseMarquee'
              : activeTool === 'ellipseMarquee'
              ? 'rectMarquee'
              : lastMarqueeToolRef.current === 'ellipseMarquee'
              ? 'ellipseMarquee'
              : 'rectMarquee';
          lastMarqueeToolRef.current = nextTool;
          handleSelectTool(nextTool);
        }
        else if (k === 'c') handleSelectTool('crop');
        else if (k === 'j') {
          const order: HealingMode[] = ['spotHealing', 'healingBrush', 'patch', 'contentAwareMove', 'redEye'];
          const currentIdx = order.indexOf(activeTool as HealingMode);
          const nextTool: HealingMode =
            currentIdx >= 0 ? order[(currentIdx + 1) % order.length] : lastHealingToolRef.current;
          lastHealingToolRef.current = nextTool;
          handleSelectTool(nextTool);
        }
        else if (k === 'b') handleSelectTool('brush');
        else if (k === 'e') handleSelectTool('eraser');
        else if (k === 'o') {
          const order: ToningMode[] = ['dodge', 'burn', 'sponge'];
          const currentIdx = order.indexOf(activeTool as ToningMode);
          const nextTool: ToningMode =
            currentIdx >= 0 ? order[(currentIdx + 1) % order.length] : lastToningToolRef.current;
          lastToningToolRef.current = nextTool;
          handleSelectTool(nextTool);
        }
        else if (k === 'i') handleSelectTool('colorPicker');
        else if (k === 'r') handleSelectTool('rotate');
        else if (k === '+' || k === '=') setZoom((z) => Math.min(8, Number((z * 1.15).toFixed(3))));
        else if (k === '-') setZoom((z) => Math.max(0.1, Number((z / 1.15).toFixed(3))));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 dark:bg-[#141518] text-slate-900 dark:text-zinc-100">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/bmp"
        onChange={handleFileInputChange}
        className="hidden"
      />

      <TopToolbar
        studioMode={studioMode}
        colorMode={colorMode}
        onChangeMode={setStudioMode}
        hasImage={Boolean(baseImage)}
        canUndo={historyIndex > 0}
        canRedo={historyIndex >= 0 && historyIndex < history.length - 1}
        hasOverlays={overlays.length > 0}
        zoom={zoom}
        onNew={() => setShowNewModal(true)}
        onOpen={handleOpenFile}
        onSave={handleQuickSave}
        onSaveAs={handleOpenSaveAs}
        onRevert={handleResetToOriginal}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onCut={handleCut}
        onCopy={handleCopy}
        onPaste={handlePaste}
        onFill={() => baseImage && setShowFillModal(true)}
        canPaste={Boolean(clipboardImage || clipboardOverlay)}
        onZoomIn={() => setZoom((z) => Math.min(8, Number((z * 1.15).toFixed(3))))}
        onZoomOut={() => setZoom((z) => Math.max(0.1, Number((z / 1.15).toFixed(3))))}
        onFit={() => baseImage && fitToScreen(baseImage.width, baseImage.height)}
        onActualSize={() => {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        }}
        onPrint={handleOpenPrintFromToolbar}
        onOpenSettings={() => setShowSettingsModal(true)}
        onOpenConverter={() => setShowConverterModal(true)}
        onOpenDocResize={() => setShowDocResizeModal(true)}
        onSelectTool={(t) => {
          setStudioMode('editor');
          handleSelectTool(t);
        }}
        onChangeColorMode={(nextMode) => {
          if (!baseImage || nextMode === colorMode) return;
          if (nextMode === 'cmyk') {
            preCmykImageRef.current = cloneImageData(baseImage);
            const proofed = applyCmykGamutProof(baseImage);
            setColorMode('cmyk');
            setBaseImage(proofed);
            pushSnapshot('Mode: CMYK Color', proofed, dpi, adjustments, overlays);
            notify('Converted to CMYK Color (printable gamut proof)');
          } else {
            const restored = preCmykImageRef.current ? cloneImageData(preCmykImageRef.current) : baseImage;
            preCmykImageRef.current = null;
            setColorMode('rgb');
            setBaseImage(restored);
            pushSnapshot('Mode: RGB Color', restored, dpi, adjustments, overlays);
            notify('Converted to RGB Color');
          }
        }}
        onOpenResize={() => setShowResizeModal(true)}
        onRotate={() => handleSelectTool('rotate')}
        onRotateCCW={() => {
          if (!baseImage) return;
          const next = rotateImageData90CCW(baseImage);
          setBaseImage(next);
          setCropRect(null);
          pushSnapshot('Rotate 90° CCW', next, dpi, adjustments, overlays);
          fitToScreen(next.width, next.height);
          notify('Rotated 90° counter-clockwise');
        }}
        onRotate180={() => {
          if (!baseImage) return;
          const next = rotateImageData180(baseImage);
          setBaseImage(next);
          setCropRect(null);
          pushSnapshot('Rotate 180°', next, dpi, adjustments, overlays);
          fitToScreen(next.width, next.height);
          notify('Rotated 180°');
        }}
        onOpenArbitraryRotate={() => baseImage && setShowRotateModal(true)}
        onFlipH={() => handleSelectTool('flipH')}
        onFlipV={() => handleSelectTool('flipV')}
        onFlattenOverlays={handleFlattenOverlays}
        onOpenAdjustment={(kind) => {
          if (!baseImage) return;
          setStudioMode('editor');
          setActiveFilterDialog(null);
          setActiveAdjustmentDialog(kind);
        }}
        onOpenFilter={(kind) => {
          if (!baseImage) return;
          setStudioMode('editor');
          setActiveAdjustmentDialog(null);
          setActiveFilterDialog(kind);
        }}
        onToggleTheme={() =>
          setSettings((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }))
        }
        showRulers={showRulers}
        hasGuides={guides.length > 0}
        onToggleRulers={() => setShowRulers((v) => !v)}
        onClearGuides={() => {
          setGuides([]);
          notify('Cleared all guides');
        }}
      />

      {studioMode === 'editor' && (
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <LeftToolPanel
            activeTool={activeTool}
            hasImage={Boolean(baseImage)}
            onSelectTool={handleSelectTool}
          />
          <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden">
            <DocumentTabsBar
              tabs={documents.map((d) =>
                d.id === activeDocId
                  ? { id: d.id, fileName, zoom, colorMode, isDirty }
                  : { id: d.id, fileName: d.fileName, zoom: d.zoom, colorMode: d.colorMode, isDirty: d.isDirty }
              )}
              activeId={activeDocId}
              onSelectTab={handleSwitchDocument}
              onCloseTab={handleRequestCloseDocument}
            />
            <CanvasViewport
              baseImage={baseImage}
              previewImage={previewImage}
              adjustments={adjustments}
              overlays={overlays}
              selectedOverlayId={selectedOverlayId}
              activeTool={activeTool}
              zoom={zoom}
              pan={pan}
              brushSettings={brushSettings}
              toningSettings={toningSettings}
              healingSettings={healingSettings}
              marqueeSettings={marqueeSettings}
              selection={selection}
              onSelectionChange={setSelection}
              brushSizeFeedback={brushSizeFeedback}
              cropRect={cropRect}
              cropAspect={cropAspect}
              onZoomChange={setZoom}
              onPanChange={setPan}
              onCursorMove={handleCursorMove}
              onPickColor={(hex) => {
                setSampledHex(hex);
                setBrushSettings((b) => ({ ...b, color: hex }));
                notify(`Sampled color ${hex}`);
              }}
              onNotify={notify}
              onCommitStroke={(updated, label) => {
                setBaseImage(updated);
                pushSnapshot(label, updated, dpi, adjustments, overlays);
              }}
              onUpdateOverlay={(id, patch, commitHistory) => {
                setOverlays((prev) => {
                  const next = prev.map((o) => (o.id === id ? ({ ...o, ...patch } as CanvasOverlay) : o));
                  if (commitHistory && baseImage) {
                    pushSnapshot('Move Overlay', baseImage, dpi, adjustments, next);
                  }
                  return next;
                });
              }}
              onSelectOverlay={setSelectedOverlayId}
              onCropChange={setCropRect}
              onApplyCrop={handleApplyCrop}
              onCancelCrop={() => {
                setCropRect(null);
                setActiveTool('move');
              }}
              onOpenFile={handleOpenFile}
              onNewDoc={() => setShowNewModal(true)}
              onJumpMode={setStudioMode}
              onDropFile={handleDropFile}
              showRulers={showRulers}
              rulerUnit={rulerUnit}
              dpi={dpi}
              guides={guides}
              onChangeRulerUnit={setRulerUnit}
              onChangeGuides={setGuides}
            />
          </div>
          <RightPanel
            hasImage={Boolean(baseImage)}
            colorMode={colorMode}
            width={baseImage?.width || 0}
            height={baseImage?.height || 0}
            dpi={dpi}
            mimeType={mimeType}
            activeTool={activeTool}
            adjustments={adjustments}
            brushSettings={brushSettings}
            toningSettings={toningSettings}
            healingSettings={healingSettings}
            marqueeSettings={marqueeSettings}
            selectionBounds={selection?.bounds || null}
            cropRect={cropRect}
            cropAspect={cropAspect}
            overlays={overlays}
            selectedOverlayId={selectedOverlayId}
            sampledHex={sampledHex}
            onChangeAdjustment={handleChangeAdjustment}
            onCommitAdjustments={handleCommitAdjustments}
            onResetAdjustments={() => setAdjustments({ ...DEFAULT_ADJUSTMENTS })}
            onResetToOriginal={handleResetToOriginal}
            onAutoBrightness={handleAutoBrightness}
            onAutoContrast={handleAutoContrast}
            onAutoColor={handleAutoColor}
            onChangeBrush={handleChangeBrush}
            onChangeToning={handleChangeToning}
            onChangeHealing={handleChangeHealing}
            onChangeMarquee={handleChangeMarquee}
            onSelectAll={() => {
              if (!baseImage) return;
              setSelection(createFullSelectionMask(baseImage.width, baseImage.height));
              notify('Selected all');
            }}
            onInvertSelection={() => {
              if (!selection) return;
              setSelection(invertSelectionMask(selection));
              notify('Inverted selection');
            }}
            onDeselect={() => {
              setSelection(null);
              notify('Deselected');
            }}
            onCropToSelection={handleCropToSelection}
            onOpenFill={() => setShowFillModal(true)}
            onClearSelection={handleClearSelection}
            onSelectTool={handleSelectTool}
            onChangeCropAspect={handleChangeCropAspect}
            onApplyCrop={handleApplyCrop}
            onOpenResize={() => setShowResizeModal(true)}
            onUpdateOverlay={(id, patch) => {
              setOverlays((prev) => prev.map((o) => (o.id === id ? ({ ...o, ...patch } as CanvasOverlay) : o)));
              setIsDirty(true);
            }}
            onDeleteOverlay={(id) => {
              setOverlays((prev) => prev.filter((o) => o.id !== id));
              if (selectedOverlayId === id) setSelectedOverlayId(null);
              setIsDirty(true);
            }}
            onFlattenOverlays={handleFlattenOverlays}
            onSelectOverlay={setSelectedOverlayId}
          />
        </div>
      )}

      {studioMode === 'passport' && (
        <PassportMaker
          sourceImage={studioSourceImage}
          defaultDpi={settings.defaultDpi}
          defaultPaperId={settings.defaultPaperId}
          defaultPresetId={settings.defaultPassportPresetId}
          onExportCanvas={(canvas, defaultName) => setExportPayload({ canvas, name: defaultName })}
          onPrintSheet={(canvas, widthMm, heightMm, landscape) =>
            setPrintPayload({ canvas, dpi: settings.defaultDpi, paperMm: { widthMm, heightMm, landscape } })
          }
          onNotify={notify}
        />
      )}

      {studioMode === 'highpass' && (
        <HighPassStudio
          sourceImage={studioSourceImage}
          fileName={fileName}
          onApplyToEditor={handleApplyStudioResult}
          onExportCanvas={(canvas, defaultName) => setExportPayload({ canvas, name: defaultName })}
          onNotify={notify}
        />
      )}

      {studioMode === 'cameraraw' && (
        <CameraRawStudio
          sourceImage={studioSourceImage}
          fileName={fileName}
          onApplyToEditor={handleApplyStudioResult}
          onExportCanvas={(canvas, defaultName) => setExportPayload({ canvas, name: defaultName })}
          onNotify={notify}
        />
      )}

      {studioMode === 'ai' && (
        <AiBackgroundStudio
          sourceImage={studioSourceImage}
          fileName={fileName}
          onRegisterPhoto={handleRegisterStudioPhoto}
          onApplyToEditor={handleApplyStudioResult}
          onSendToPassport={handleSendResultToPassport}
          onExportCanvas={(canvas, defaultName) => setExportPayload({ canvas, name: defaultName })}
          onNotify={notify}
        />
      )}

      {studioMode === 'upgrade' && (
        <ImageUpgradeStudio
          sourceImage={studioSourceImage}
          fileName={fileName}
          onRegisterPhoto={handleRegisterStudioPhoto}
          onApplyToEditor={handleApplyStudioResult}
          onSendToPassport={handleSendResultToPassport}
          onExportCanvas={(canvas, defaultName) => setExportPayload({ canvas, name: defaultName })}
          onNotify={notify}
        />
      )}

      <StatusBar
        studioMode={studioMode}
        colorMode={colorMode}
        width={baseImage?.width || 0}
        height={baseImage?.height || 0}
        dpi={dpi}
        zoom={zoom}
        activeTool={activeTool}
        mimeType={mimeType}
        fileName={fileName}
        cursorReadoutRef={cursorReadoutRef}
        sampledHex={sampledHex}
        hasImage={Boolean(baseImage)}
        statusMessage={statusMessage}
      />

      {showNewModal && (
        <NewDocModal
          defaultDpi={settings.defaultDpi}
          onClose={() => setShowNewModal(false)}
          onCreate={handleCreateNewDoc}
        />
      )}

      {showResizeModal && baseImage && (
        <ResizeModal
          currentWidth={baseImage.width}
          currentHeight={baseImage.height}
          currentDpi={dpi}
          onClose={() => setShowResizeModal(false)}
          onApply={handleApplyResize}
        />
      )}

      {showFillModal && baseImage && (
        <FillModal
          foregroundColor={brushSettings.color}
          hasSelection={Boolean(cropRect)}
          onClose={() => setShowFillModal(false)}
          onApply={handleApplyFill}
        />
      )}

      {showRotateModal && baseImage && (
        <RotateModal
          onClose={() => setShowRotateModal(false)}
          onApply={(angleDeg, bgHex) => {
            const next = rotateImageDataByAngle(baseImage, angleDeg, bgHex);
            setBaseImage(next);
            setCropRect(null);
            setShowRotateModal(false);
            pushSnapshot(`Rotate ${angleDeg}°`, next, dpi, adjustments, overlays);
            fitToScreen(next.width, next.height);
            notify(`Rotated canvas by ${angleDeg}°`);
          }}
        />
      )}

      {activeAdjustmentDialog && baseImage && (
        <AdjustmentModal
          key={activeAdjustmentDialog}
          kind={activeAdjustmentDialog}
          sourceImage={baseImage}
          onPreview={setPreviewImage}
          onApply={(result, label) => {
            setBaseImage(result);
            setPreviewImage(null);
            setActiveAdjustmentDialog(null);
            pushSnapshot(label, result, dpi, adjustments, overlays);
            notify(`Applied ${label}`);
          }}
          onClose={() => {
            setPreviewImage(null);
            setActiveAdjustmentDialog(null);
          }}
        />
      )}

      {activeFilterDialog && baseImage && (
        <FilterModal
          key={activeFilterDialog}
          kind={activeFilterDialog}
          sourceImage={baseImage}
          onPreview={setPreviewImage}
          onApply={(result, label) => {
            setBaseImage(result);
            setPreviewImage(null);
            setActiveFilterDialog(null);
            pushSnapshot(label, result, dpi, adjustments, overlays);
            notify(`Applied ${label}`);
          }}
          onClose={() => {
            setPreviewImage(null);
            setActiveFilterDialog(null);
          }}
        />
      )}

      {exportPayload && (
        <ExportModal
          canvas={exportPayload.canvas}
          defaultFileName={exportPayload.name}
          defaultFormat={settings.defaultExportFormat}
          defaultQuality={settings.defaultQuality}
          defaultDpi={dpi}
          onClose={() => setExportPayload(null)}
          onSaved={(msg) => {
            if (exportPayload.name === fileName) {
              setIsDirty(false);
            }
            notify(msg);
          }}
        />
      )}

      {pendingCloseDocId && (
        <CloseConfirmModal
          fileName={
            (pendingCloseDocId === activeDocId
              ? fileName
              : documents.find((d) => d.id === pendingCloseDocId)?.fileName) || 'Untitled'
          }
          onYes={handleConfirmCloseYes}
          onNo={() => forceCloseDocument(pendingCloseDocId)}
          onCancel={() => setPendingCloseDocId(null)}
        />
      )}

      {printPayload && (
        <PrintModal
          canvas={printPayload.canvas}
          imageDpi={printPayload.dpi}
          defaultPaperId={settings.defaultPaperId}
          initialPaperMm={printPayload.paperMm}
          onClose={() => setPrintPayload(null)}
          onNotify={notify}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          onUpdate={setSettings}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {showConverterModal && (
        <ImageConverterModal
          hasEditorImage={Boolean(baseImage)}
          editorFileName={fileName}
          editorDpi={dpi}
          getEditorCanvas={() =>
            baseImage ? renderCompositeCanvas(baseImage, adjustments, overlays) : null
          }
          onClose={() => setShowConverterModal(false)}
          onNotify={notify}
        />
      )}

      {showDocResizeModal && (
        <DocResizeModal
          initialImage={baseImage}
          initialFileName={fileName}
          initialDpi={dpi}
          onApplyToEditor={(result, nextName) => {
            setStudioMode('editor');
            if (!activeDocId || !baseImage) {
              handleRegisterStudioPhoto(result, nextName, false);
              return;
            }
            setBaseImage(result);
            setCropRect(null);
            setOverlays([]);
            setSelectedOverlayId(null);
            setAdjustments({ ...DEFAULT_ADJUSTMENTS });
            setDocuments((prev) =>
              prev.map((d) =>
                d.id === activeDocId ? { ...d, baseImage: result, isDirty: true } : d
              )
            );
            pushSnapshot('DOC RESIZE', result, dpi, DEFAULT_ADJUSTMENTS, []);
            setIsDirty(true);
            fitToScreen(result.width, result.height);
          }}
          onClose={() => setShowDocResizeModal(false)}
          onNotify={notify}
        />
      )}
    </div>
  );
}
