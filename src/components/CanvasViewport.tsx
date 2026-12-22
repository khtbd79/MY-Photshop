import React, { useEffect, useRef, useState, useCallback } from 'react';
import { FolderOpen, FilePlus2, CreditCard, Check, X } from 'lucide-react';
import type {
  BrushSettings,
  CanvasOverlay,
  CropRect,
  DimensionUnit,
  GuideLine,
  HealingMode,
  HealingSettings,
  ImageAdjustments,
  MarqueeMode,
  MarqueeSettings,
  StudioMode,
  ToningMode,
  ToningSettings,
  ToolId,
} from '../types';
import { applyAdjustmentsToImageData, areAdjustmentsNeutral } from '../image-engine/filters';
import { drawOverlaysToContext } from '../image-engine/canvasRenderer';
import { rgbToHex } from '../image-engine/background';
import {
  applyToningSegment,
  createToningStrokeBuffer,
  type DirtyRect,
  type ToningStrokeBuffer,
} from '../image-engine/toningEngine';
import {
  applyContentAwareMove,
  applyHealingBrushStroke,
  applyPatchTool,
  applyRedEyeFix,
  applySpotHealingStroke,
  createHealingMaskBuffer,
  isPointInPolygon,
  stampHealingMaskSegment,
  type HealingMaskBuffer,
  type Point2D,
} from '../image-engine/healingEngine';
import {
  combineSelectionMasks,
  createEllipseSelectionMask,
  createRectSelectionMask,
  createSingleColSelectionMask,
  createSingleRowSelectionMask,
  getSelectionEdgePixels,
  isPointInSelection,
  translateSelectionMask,
  type SelectionMask,
} from '../image-engine/marqueeEngine';
import { GuidesOverlay, RulerBar, RulerCorner } from './RulersAndGuides';
import { createPreviewProxy } from '../image-engine/previewProxy';

const isMarqueeTool = (t: ToolId): t is MarqueeMode =>
  t === 'rectMarquee' || t === 'ellipseMarquee' || t === 'singleRowMarquee' || t === 'singleColMarquee';
const isToningTool = (t: ToolId): t is ToningMode => t === 'dodge' || t === 'burn' || t === 'sponge';
const isHealingTool = (t: ToolId): t is HealingMode =>
  t === 'spotHealing' || t === 'healingBrush' || t === 'patch' || t === 'contentAwareMove' || t === 'redEye';
const isBrushSizedTool = (t: ToolId): boolean =>
  t === 'brush' || t === 'eraser' || isToningTool(t) || t === 'spotHealing' || t === 'healingBrush';

// Crisp Photoshop-style eyedropper cursor (hotspot at exact bottom-left dropper tip 2,22)
const EYEDROPPER_CURSOR_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">` +
  `<path d="M2 22l4.4-1.2L16.8 10.4a2.2 2.2 0 0 0-3.1-3.1L3.3 17.7 2 22z" fill="#ffffff" stroke="#111111" stroke-width="1.5" stroke-linejoin="round"/>` +
  `<path d="M12.2 6.5l5.3 5.3" stroke="#111111" stroke-width="2.6" stroke-linecap="round"/>` +
  `<path d="M12.2 6.5l5.3 5.3" stroke="#ffffff" stroke-width="1" stroke-linecap="round"/>` +
  `<path d="M15.4 4.3l4.3 4.3a1.9 1.9 0 0 1-2.7 2.7L12.7 7A1.9 1.9 0 0 1 15.4 4.3z" fill="#1e293b" stroke="#ffffff" stroke-width="1.1"/>` +
  `</svg>`;
const EYEDROPPER_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(EYEDROPPER_CURSOR_SVG)}") 2 22, crosshair`;

interface CanvasViewportProps {
  baseImage: ImageData | null;
  previewImage?: ImageData | null;
  adjustments: ImageAdjustments;
  overlays: CanvasOverlay[];
  selectedOverlayId: string | null;
  activeTool: ToolId;
  zoom: number;
  pan: { x: number; y: number };
  brushSettings: BrushSettings;
  toningSettings: ToningSettings;
  healingSettings: HealingSettings;
  marqueeSettings: MarqueeSettings;
  selection: SelectionMask | null;
  onSelectionChange: (sel: SelectionMask | null) => void;
  brushSizeFeedback?: { size: number; seq: number } | null;
  cropRect: CropRect | null;
  cropAspect: number | null;
  onZoomChange: (zoom: number) => void;
  onPanChange: (pan: { x: number; y: number }) => void;
  onCursorMove: (pos: { x: number; y: number } | null) => void;
  onPickColor: (hex: string) => void;
  onCommitStroke: (updatedBase: ImageData, label: string) => void;
  onNotify?: (msg: string) => void;
  onUpdateOverlay: (id: string, patch: Partial<CanvasOverlay>, commitHistory?: boolean) => void;
  onSelectOverlay: (id: string | null) => void;
  onCropChange: (rect: CropRect | null) => void;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
  onOpenFile: () => void;
  onNewDoc: () => void;
  onJumpMode: (mode: StudioMode) => void;
  onDropFile: (file: File) => void;
  showRulers: boolean;
  rulerUnit: DimensionUnit;
  dpi: number;
  guides: GuideLine[];
  onChangeRulerUnit: (unit: DimensionUnit) => void;
  onChangeGuides: (guides: GuideLine[]) => void;
}

type DragHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move';

export const CanvasViewport: React.FC<CanvasViewportProps> = React.memo(({
  baseImage,
  previewImage,
  adjustments,
  overlays,
  selectedOverlayId,
  activeTool,
  zoom,
  pan,
  brushSettings,
  toningSettings,
  healingSettings,
  marqueeSettings,
  selection,
  onSelectionChange,
  brushSizeFeedback,
  cropRect,
  cropAspect,
  onZoomChange,
  onPanChange,
  onCursorMove,
  onPickColor,
  onCommitStroke,
  onNotify,
  onUpdateOverlay,
  onSelectOverlay,
  onCropChange,
  onApplyCrop,
  onCancelCrop,
  onOpenFile,
  onNewDoc,
  onJumpMode,
  onDropFile,
  showRulers,
  rulerUnit,
  dpi,
  guides,
  onChangeRulerUnit,
  onChangeGuides,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const marqueeCanvasRef = useRef<HTMLCanvasElement>(null);
  const healOverlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const marqueeDraftRef = useRef<HTMLDivElement>(null);
  const redEyeBoxRef = useRef<HTMLDivElement>(null);
  const cursorRingRef = useRef<HTMLDivElement>(null);
  const sizeHudRef = useRef<HTMLDivElement>(null);
  const hRulerLineRef = useRef<HTMLDivElement>(null);
  const vRulerLineRef = useRef<HTMLDivElement>(null);
  const lastCursorRef = useRef<{ x: number; y: number } | null>(null);
  const containerRectRef = useRef<DOMRect | null>(null);
  const canvasRectRef = useRef<DOMRect | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const wheelZoomTargetRef = useRef<number | null>(null);
  const brushLastMidRef = useRef<{ x: number; y: number } | null>(null);
  const strokeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseSnapshotCanvasRef = useRef<{ src: ImageData; canvas: HTMLCanvasElement } | null>(null);
  const toningBufferRef = useRef<ToningStrokeBuffer | null>(null);
  const pendingToningDirtyRef = useRef<DirtyRect | null>(null);
  const toningRafRef = useRef<number | null>(null);
  const healingMaskRef = useRef<HealingMaskBuffer | null>(null);
  const healingBaseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const healingSourceRef = useRef<Point2D | null>(null);
  const healingOffsetRef = useRef<Point2D | null>(null);
  const healPreviewPtsRef = useRef<Point2D[]>([]);
  const lassoPolyRef = useRef<Point2D[] | null>(null);
  const lassoClosedRef = useRef(false);
  const lassoDragDeltaRef = useRef<Point2D>({ x: 0, y: 0 });
  const marqueeDraftStateRef = useRef<CropRect | null>(null);
  const marqueeMoveDeltaRef = useRef<Point2D>({ x: 0, y: 0 });
  const redEyeBoxStateRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const pendingPanRef = useRef<{ x: number; y: number } | null>(null);
  const proxyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseProxyRef = useRef<{ src: ImageData; proxy: ImageData } | null>(null);
  const fullResTimerRef = useRef<number | null>(null);
  const isSpacePressedRef = useRef(false);
  const activeStrokeModeRef = useRef<'brush' | 'eraser' | null>(null);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [isAltDown, setIsAltDown] = useState(false);
  const [healSourceReticle, setHealSourceReticle] = useState<Point2D | null>(null);
  const [showSizeHud, setShowSizeHud] = useState(false);
  const sizeHudTimerRef = useRef<number | null>(null);
  const [draggingGuide, setDraggingGuide] = useState<{
    id: string;
    axis: 'h' | 'v';
    position: number;
    clientX: number;
    clientY: number;
    viewportLeft: number;
    viewportTop: number;
    isNew: boolean;
  } | null>(null);
  const guideDragRef = useRef(draggingGuide);
  guideDragRef.current = draggingGuide;
  const guidesRef = useRef(guides);
  guidesRef.current = guides;

  // Measure viewport dimensions accurately for ruler ticks and guide placement
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setViewportSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [baseImage, showRulers]);

  const originX = baseImage ? (viewportSize.width - baseImage.width * zoom) / 2 + pan.x : 0;
  const originY = baseImage ? (viewportSize.height - baseImage.height * zoom) / 2 + pan.y : 0;

  // Window-level pointer move/up handlers for dragging guides cleanly across rulers & canvas
  useEffect(() => {
    if (!draggingGuide) return;
    const onMove = (e: PointerEvent) => {
      const el = containerRef.current;
      const dg = guideDragRef.current;
      if (!el || !dg) return;
      const rect = el.getBoundingClientRect();
      const ox = baseImage ? (el.clientWidth - baseImage.width * zoom) / 2 + pan.x : 0;
      const oy = baseImage ? (el.clientHeight - baseImage.height * zoom) / 2 + pan.y : 0;
      const nextPos =
        dg.axis === 'v'
          ? (e.clientX - rect.left - ox) / zoom
          : (e.clientY - rect.top - oy) / zoom;
      const rx = e.clientX - rect.left;
      const ry = e.clientY - rect.top;
      if (hRulerLineRef.current) {
        hRulerLineRef.current.style.transform = `translate3d(${rx}px, 0, 0)`;
        hRulerLineRef.current.style.opacity = '1';
      }
      if (vRulerLineRef.current) {
        vRulerLineRef.current.style.transform = `translate3d(0, ${ry}px, 0)`;
        vRulerLineRef.current.style.opacity = '1';
      }
      setDraggingGuide({
        ...dg,
        position: nextPos,
        clientX: e.clientX,
        clientY: e.clientY,
        viewportLeft: rect.left,
        viewportTop: rect.top,
      });
    };

    const onUp = (e: PointerEvent) => {
      const el = containerRef.current;
      const dg = guideDragRef.current;
      setDraggingGuide(null);
      if (!el || !dg) return;
      const rect = el.getBoundingClientRect();
      const insideX = e.clientX >= rect.left;
      const insideY = e.clientY >= rect.top;
      const keep = dg.axis === 'v' ? insideX : insideY;

      const list = guidesRef.current;
      if (!keep) {
        // Dragged back onto or past the ruler → delete guide (just like Photoshop)
        if (!dg.isNew) {
          onChangeGuides(list.filter((g) => g.id !== dg.id));
        }
      } else if (dg.isNew) {
        onChangeGuides([...list, { id: dg.id, axis: dg.axis, position: dg.position }]);
      } else {
        onChangeGuides(list.map((g) => (g.id === dg.id ? { ...g, position: dg.position } : g)));
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [draggingGuide !== null, baseImage, zoom, pan.x, pan.y, onChangeGuides]);

  const handleStartCreateGuide = useCallback(
    (axis: 'h' | 'v', e: React.PointerEvent) => {
      if (!containerRef.current || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const el = containerRef.current;
      const rect = el.getBoundingClientRect();
      const ox = baseImage ? (el.clientWidth - baseImage.width * zoom) / 2 + pan.x : 0;
      const oy = baseImage ? (el.clientHeight - baseImage.height * zoom) / 2 + pan.y : 0;
      const pos =
        axis === 'v'
          ? (e.clientX - rect.left - ox) / zoom
          : (e.clientY - rect.top - oy) / zoom;
      setDraggingGuide({
        id: `guide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        axis,
        position: pos,
        clientX: e.clientX,
        clientY: e.clientY,
        viewportLeft: rect.left,
        viewportTop: rect.top,
        isNew: true,
      });
    },
    [baseImage, zoom, pan.x, pan.y]
  );

  const handleStartMoveGuide = useCallback(
    (guide: GuideLine, e: React.PointerEvent) => {
      if (!containerRef.current || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = containerRef.current.getBoundingClientRect();
      setDraggingGuide({
        id: guide.id,
        axis: guide.axis,
        position: guide.position,
        clientX: e.clientX,
        clientY: e.clientY,
        viewportLeft: rect.left,
        viewportTop: rect.top,
        isNew: false,
      });
    },
    []
  );

  const interactionRef = useRef<{
    type:
      | 'pan'
      | 'brush'
      | 'eraser'
      | 'dodge'
      | 'burn'
      | 'sponge'
      | 'spotHealing'
      | 'healingBrush'
      | 'lassoDraw'
      | 'lassoDrag'
      | 'marqueeDraw'
      | 'marqueeMove'
      | 'redEye'
      | 'crop'
      | 'moveOverlay'
      | null;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    startImgX: number;
    startImgY: number;
    lastImgX: number;
    lastImgY: number;
    cropHandle?: DragHandle;
    startCrop?: CropRect;
    overlayId?: string;
    overlayStartX?: number;
    overlayStartY?: number;
    hasPainted?: boolean;
  }>({
    type: null,
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanY: 0,
    startImgX: 0,
    startImgY: 0,
    lastImgX: 0,
    lastImgY: 0,
  });

  const clearHealOverlayCanvas = useCallback(() => {
    const hc = healOverlayCanvasRef.current;
    if (!hc) return;
    const hctx = hc.getContext('2d');
    if (hctx) hctx.clearRect(0, 0, hc.width, hc.height);
  }, []);

  const drawLassoOnOverlay = useCallback(
    (poly: Point2D[] | null, closed: boolean, dx = 0, dy = 0) => {
      const hc = healOverlayCanvasRef.current;
      if (!hc || !baseImage) return;
      if (hc.width !== baseImage.width) hc.width = baseImage.width;
      if (hc.height !== baseImage.height) hc.height = baseImage.height;
      const hctx = hc.getContext('2d');
      if (!hctx) return;
      hctx.clearRect(0, 0, hc.width, hc.height);
      if (!poly || poly.length < 2) return;

      const lw = Math.max(1.2, 1.3 / Math.max(0.25, zoom));
      hctx.save();
      hctx.beginPath();
      hctx.moveTo(poly[0].x + dx, poly[0].y + dy);
      for (let i = 1; i < poly.length; i++) {
        hctx.lineTo(poly[i].x + dx, poly[i].y + dy);
      }
      if (closed) {
        hctx.closePath();
        hctx.fillStyle = 'rgba(255,255,255,0.06)';
        hctx.fill();
      }
      hctx.lineWidth = lw;
      hctx.strokeStyle = '#000000';
      hctx.stroke();
      hctx.setLineDash([5 / Math.max(0.25, zoom), 4 / Math.max(0.25, zoom)]);
      hctx.strokeStyle = '#ffffff';
      hctx.stroke();
      hctx.restore();
    },
    [baseImage, zoom]
  );

  // Track spacebar (quick pan), Alt (Healing Brush source sample), and Escape (clear lasso)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        isSpacePressedRef.current = true;
      }
      if (e.key === 'Alt') {
        setIsAltDown(true);
      }
      if (e.key === 'Escape') {
        lassoPolyRef.current = null;
        lassoClosedRef.current = false;
        lassoDragDeltaRef.current = { x: 0, y: 0 };
        redEyeBoxStateRef.current = null;
        healPreviewPtsRef.current = [];
        if (redEyeBoxRef.current) redEyeBoxRef.current.style.display = 'none';
        clearHealOverlayCanvas();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePressedRef.current = false;
      }
      if (e.key === 'Alt') {
        setIsAltDown(false);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [clearHealOverlayCanvas]);

  // Reset temporary lasso/healing overlays when switching away from Patch/Move tools
  useEffect(() => {
    if (activeTool !== 'patch' && activeTool !== 'contentAwareMove') {
      lassoPolyRef.current = null;
      lassoClosedRef.current = false;
      lassoDragDeltaRef.current = { x: 0, y: 0 };
    }
    if (activeTool !== 'redEye') {
      redEyeBoxStateRef.current = null;
      if (redEyeBoxRef.current) redEyeBoxRef.current.style.display = 'none';
    }
    if (activeTool !== 'healingBrush') {
      setHealSourceReticle(null);
    }
    if (!isHealingTool(activeTool)) {
      healPreviewPtsRef.current = [];
      clearHealOverlayCanvas();
    }
    // Hide brush cursor ring immediately when switching off brush-sized tools
    if (!isBrushSizedTool(activeTool) && cursorRingRef.current) {
      cursorRingRef.current.style.opacity = '0';
    }
  }, [activeTool, clearHealOverlayCanvas]);

  // Sync brush cursor ring diameter smoothly when size or zoom changes
  useEffect(() => {
    const ring = cursorRingRef.current;
    if (!ring) return;
    const rawSize =
      activeTool === 'spotHealing' || activeTool === 'healingBrush'
        ? healingSettings.size
        : isToningTool(activeTool)
        ? toningSettings.size
        : brushSettings.size;
    const px = Math.max(4, rawSize * zoom);
    ring.style.width = `${px}px`;
    ring.style.height = `${px}px`;
  }, [activeTool, brushSettings.size, toningSettings.size, healingSettings.size, zoom]);

  // Brief size pill indicator whenever bracket keys resize the brush
  useEffect(() => {
    if (!brushSizeFeedback) return;
    setShowSizeHud(true);
    if (sizeHudTimerRef.current) window.clearTimeout(sizeHudTimerRef.current);
    sizeHudTimerRef.current = window.setTimeout(() => setShowSizeHud(false), 850);
    return () => {
      if (sizeHudTimerRef.current) window.clearTimeout(sizeHudTimerRef.current);
    };
  }, [brushSizeFeedback]);

  // Clean up any pending rAF on unmount
  useEffect(() => {
    return () => {
      if (toningRafRef.current !== null) {
        window.cancelAnimationFrame(toningRafRef.current);
      }
    };
  }, []);

  // Restore display canvas if user switches document or cancels a lasso drag
  const redrawBaseSnapshot = useCallback(() => {
    const dCanvas = canvasRef.current;
    if (!dCanvas || !baseImage) return;
    const dctx = dCanvas.getContext('2d');
    if (!dctx) return;
    const neutral = areAdjustmentsNeutral(adjustments);
    dctx.putImageData(neutral ? baseImage : applyAdjustmentsToImageData(baseImage, adjustments), 0, 0);
    if (overlays.length > 0) drawOverlaysToContext(dctx, overlays);
  }, [baseImage, adjustments, overlays]);

  // Re-render display canvas: 60fps proxy during active slider drags, crisp full-res on idle
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !baseImage) return;

    if (fullResTimerRef.current) {
      window.clearTimeout(fullResTimerRef.current);
      fullResTimerRef.current = null;
    }

    const drawFrame = (img: ImageData) => {
      if (canvas.width !== baseImage.width) canvas.width = baseImage.width;
      if (canvas.height !== baseImage.height) canvas.height = baseImage.height;
      const ctx = canvas.getContext('2d')!;

      if (img.width === baseImage.width && img.height === baseImage.height) {
        ctx.putImageData(img, 0, 0);
      } else {
        if (!proxyCanvasRef.current) {
          proxyCanvasRef.current = document.createElement('canvas');
        }
        const pc = proxyCanvasRef.current;
        if (pc.width !== img.width) pc.width = img.width;
        if (pc.height !== img.height) pc.height = img.height;
        pc.getContext('2d')!.putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'low';
        ctx.drawImage(pc, 0, 0, canvas.width, canvas.height);
      }

      if (overlays.length > 0) {
        drawOverlaysToContext(ctx, overlays);
      }

      // Highlight selected overlay bounding box
      if (selectedOverlayId) {
        const ov = overlays.find((o) => o.id === selectedOverlayId);
        if (ov) {
          ctx.save();
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = Math.max(1.5, 1.5 / Math.max(0.25, zoom));
          ctx.setLineDash([6 / Math.max(0.25, zoom), 4 / Math.max(0.25, zoom)]);
          if (ov.kind === 'text') {
            ctx.font = `${ov.italic ? 'italic' : 'normal'} ${ov.bold ? '700' : '400'} ${ov.fontSize}px "${ov.fontFamily}", sans-serif`;
            const lines = ov.text.split('\n');
            const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 20);
            const totalH = lines.length * ov.fontSize * 1.2;
            ctx.strokeRect(ov.x - 4, ov.y - 4, maxW + 8, totalH + 8);
          } else {
            const bx = Math.min(ov.x, ov.x + ov.width);
            const by = Math.min(ov.y, ov.y + ov.height);
            const bw = Math.abs(ov.width);
            const bh = Math.abs(ov.height);
            ctx.strokeRect(bx - 4, by - 4, bw + 8, bh + 8);
          }
          ctx.restore();
        }
      }
    };

    const rafId = window.requestAnimationFrame(() => {
      const neutral = areAdjustmentsNeutral(adjustments);

      // If an interactive dialog provides a preview image (proxy or full-res), render it directly
      if (previewImage) {
        drawFrame(neutral ? previewImage : applyAdjustmentsToImageData(previewImage, adjustments));
        return;
      }

      if (neutral) {
        drawFrame(baseImage);
        return;
      }

      // High-res image + active RightPanel adjustment sliders → ultra-fast 512px proxy immediately, full-res after 180ms idle
      const isLarge = Math.max(baseImage.width, baseImage.height) > 512;
      if (isLarge) {
        if (!baseProxyRef.current || baseProxyRef.current.src !== baseImage) {
          baseProxyRef.current = { src: baseImage, proxy: createPreviewProxy(baseImage, 512) };
        }
        drawFrame(applyAdjustmentsToImageData(baseProxyRef.current.proxy, adjustments));
        fullResTimerRef.current = window.setTimeout(() => {
          drawFrame(applyAdjustmentsToImageData(baseImage, adjustments));
        }, 180);
      } else {
        drawFrame(applyAdjustmentsToImageData(baseImage, adjustments));
      }
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      if (fullResTimerRef.current) {
        window.clearTimeout(fullResTimerRef.current);
        fullResTimerRef.current = null;
      }
    };
  }, [baseImage, previewImage, adjustments, overlays, selectedOverlayId]);

  const refreshCachedRects = useCallback(() => {
    if (containerRef.current) {
      containerRectRef.current = containerRef.current.getBoundingClientRect();
    }
    if (canvasRef.current) {
      canvasRectRef.current = canvasRef.current.getBoundingClientRect();
    }
  }, []);

  // Keep cached rects in sync whenever zoom, pan, viewport size, or image changes
  useEffect(() => {
    refreshCachedRects();
  }, [zoom, pan.x, pan.y, viewportSize.width, viewportSize.height, baseImage, refreshCachedRects]);

  useEffect(() => {
    window.addEventListener('resize', refreshCachedRects, { passive: true });
    return () => {
      window.removeEventListener('resize', refreshCachedRects);
      if (wheelRafRef.current !== null) window.cancelAnimationFrame(wheelRafRef.current);
    };
  }, [refreshCachedRects]);

  const clientToImage = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvasRectRef.current || canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return { x: 0, y: 0 };
      const x = ((clientX - rect.left) / rect.width) * canvas.width;
      const y = ((clientY - rect.top) / rect.height) * canvas.height;
      return { x, y };
    },
    []
  );

  const hitTestOverlay = (imgX: number, imgY: number): CanvasOverlay | null => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    for (let i = overlays.length - 1; i >= 0; i--) {
      const ov = overlays[i];
      if (ov.kind === 'text' && ctx) {
        ctx.font = `${ov.italic ? 'italic' : 'normal'} ${ov.bold ? '700' : '400'} ${ov.fontSize}px "${ov.fontFamily}", sans-serif`;
        const lines = ov.text.split('\n');
        const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 24);
        const totalH = lines.length * ov.fontSize * 1.2;
        if (imgX >= ov.x - 8 && imgX <= ov.x + maxW + 8 && imgY >= ov.y - 8 && imgY <= ov.y + totalH + 8) {
          return ov;
        }
      } else if (ov.kind === 'shape') {
        const minX = Math.min(ov.x, ov.x + ov.width) - 8;
        const maxX = Math.max(ov.x, ov.x + ov.width) + 8;
        const minY = Math.min(ov.y, ov.y + ov.height) - 8;
        const maxY = Math.max(ov.y, ov.y + ov.height) + 8;
        if (imgX >= minX && imgX <= maxX && imgY >= minY && imgY <= maxY) {
          return ov;
        }
      }
    }
    return null;
  };

  const setupBrushStrokeCtx = (ctx: CanvasRenderingContext2D, mode: 'brush' | 'eraser') => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSettings.size;
    if (mode === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      ctx.strokeStyle = `rgba(0,0,0,${brushSettings.opacity / 100})`;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = brushSettings.opacity / 100;
      ctx.strokeStyle = brushSettings.color;
    }
  };

  const paintDotOrLine = (ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, mode: 'brush' | 'eraser') => {
    ctx.save();
    setupBrushStrokeCtx(ctx, mode);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  };

  const paintBatchCurve = (
    ctx: CanvasRenderingContext2D,
    startMid: Point2D,
    lastPt: Point2D,
    pts: Point2D[],
    mode: 'brush' | 'eraser'
  ): { lastMid: Point2D; lastPt: Point2D } => {
    ctx.save();
    setupBrushStrokeCtx(ctx, mode);
    ctx.beginPath();
    ctx.moveTo(startMid.x, startMid.y);
    let prev = lastPt;
    let mid = startMid;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      mid = { x: (prev.x + p.x) * 0.5, y: (prev.y + p.y) * 0.5 };
      ctx.quadraticCurveTo(prev.x, prev.y, mid.x, mid.y);
      prev = p;
    }
    ctx.stroke();
    ctx.restore();
    return { lastMid: mid, lastPt: prev };
  };

  const paintDirtyToningRect = (buf: ToningStrokeBuffer, dirty: DirtyRect) => {
    const dCanvas = canvasRef.current;
    if (!dCanvas) return;
    const dctx = dCanvas.getContext('2d');
    if (!dctx) return;

    if (areAdjustmentsNeutral(adjustments)) {
      dctx.putImageData(buf.work, 0, 0, dirty.x, dirty.y, dirty.w, dirty.h);
    } else {
      const patch = new ImageData(dirty.w, dirty.h);
      const src = buf.work.data;
      const dst = patch.data;
      const rowStride = buf.width * 4;
      const patchStride = dirty.w * 4;
      for (let row = 0; row < dirty.h; row++) {
        const sOff = (dirty.y + row) * rowStride + dirty.x * 4;
        dst.set(src.subarray(sOff, sOff + patchStride), row * patchStride);
      }
      const adjPatch = applyAdjustmentsToImageData(patch, adjustments);
      dctx.putImageData(adjPatch, dirty.x, dirty.y);
    }

    if (overlays.length > 0) {
      dctx.save();
      dctx.beginPath();
      dctx.rect(dirty.x, dirty.y, dirty.w, dirty.h);
      dctx.clip();
      drawOverlaysToContext(dctx, overlays);
      dctx.restore();
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!baseImage) return;
    e.preventDefault();
    const base = wheelZoomTargetRef.current ?? zoom;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(0.1, Math.min(8, Number((base * factor).toFixed(3))));
    wheelZoomTargetRef.current = nextZoom;
    if (wheelRafRef.current === null) {
      wheelRafRef.current = window.requestAnimationFrame(() => {
        wheelRafRef.current = null;
        const target = wheelZoomTargetRef.current;
        wheelZoomTargetRef.current = null;
        if (target !== null) onZoomChange(target);
      });
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!baseImage || e.button !== 0) return;
    refreshCachedRects();

    const { x: imgX, y: imgY } = clientToImage(e.clientX, e.clientY);

    // Spacebar pan or middle click
    if (isSpacePressedRef.current) {
      interactionRef.current = {
        type: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startImgX: imgX,
        startImgY: imgY,
        lastImgX: imgX,
        lastImgY: imgY,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (activeTool === 'colorPicker') {
      const ix = Math.max(0, Math.min(baseImage.width - 1, Math.floor(imgX)));
      const iy = Math.max(0, Math.min(baseImage.height - 1, Math.floor(imgY)));
      const canvas = canvasRef.current;
      if (canvas) {
        const px = canvas.getContext('2d')!.getImageData(ix, iy, 1, 1).data;
        onPickColor(rgbToHex(px[0], px[1], px[2]));
      }
      return;
    }

    if (isMarqueeTool(activeTool)) {
      if (activeTool === 'singleRowMarquee') {
        const incoming = createSingleRowSelectionMask(baseImage.width, baseImage.height, imgY, marqueeSettings.feather);
        const effOp = e.shiftKey && e.altKey ? 'intersect' : e.shiftKey ? 'add' : e.altKey ? 'subtract' : marqueeSettings.operation;
        onSelectionChange(combineSelectionMasks(selection, incoming, effOp));
        return;
      }
      if (activeTool === 'singleColMarquee') {
        const incoming = createSingleColSelectionMask(baseImage.width, baseImage.height, imgX, marqueeSettings.feather);
        const effOp = e.shiftKey && e.altKey ? 'intersect' : e.shiftKey ? 'add' : e.altKey ? 'subtract' : marqueeSettings.operation;
        onSelectionChange(combineSelectionMasks(selection, incoming, effOp));
        return;
      }

      // Drag inside existing selection (New mode, no modifier) moves the marquee outline just like Photoshop
      if (
        selection &&
        marqueeSettings.operation === 'new' &&
        !e.shiftKey &&
        !e.altKey &&
        isPointInSelection(selection, imgX, imgY)
      ) {
        marqueeMoveDeltaRef.current = { x: 0, y: 0 };
        interactionRef.current = {
          type: 'marqueeMove',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
          startImgX: imgX,
          startImgY: imgY,
          lastImgX: imgX,
          lastImgY: imgY,
        };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }

      // Fixed Size places selection immediately on click
      if (marqueeSettings.style === 'fixedSize') {
        const fw = Math.max(1, Math.round(marqueeSettings.width));
        const fh = Math.max(1, Math.round(marqueeSettings.height));
        const rx = Math.max(0, Math.min(baseImage.width - 1, Math.round(imgX)));
        const ry = Math.max(0, Math.min(baseImage.height - 1, Math.round(imgY)));
        const rect: CropRect = { x: rx, y: ry, width: fw, height: fh };
        const incoming =
          activeTool === 'ellipseMarquee'
            ? createEllipseSelectionMask(baseImage.width, baseImage.height, rect, marqueeSettings.feather, marqueeSettings.antiAlias)
            : createRectSelectionMask(baseImage.width, baseImage.height, rect, marqueeSettings.feather);
        const effOp = e.shiftKey && e.altKey ? 'intersect' : e.shiftKey ? 'add' : e.altKey ? 'subtract' : marqueeSettings.operation;
        onSelectionChange(combineSelectionMasks(selection, incoming, effOp));
        return;
      }

      marqueeDraftStateRef.current = { x: Math.round(imgX), y: Math.round(imgY), width: 0, height: 0 };
      if (marqueeDraftRef.current) marqueeDraftRef.current.style.display = 'none';
      interactionRef.current = {
        type: 'marqueeDraw',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startImgX: imgX,
        startImgY: imgY,
        lastImgX: imgX,
        lastImgY: imgY,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (activeTool === 'spotHealing') {
      const buf = createHealingMaskBuffer(baseImage.width, baseImage.height);
      stampHealingMaskSegment(buf, imgX, imgY, imgX, imgY, healingSettings.size, healingSettings.hardness);
      healingMaskRef.current = buf;
      healPreviewPtsRef.current = [{ x: imgX, y: imgY }];
      const hc = healOverlayCanvasRef.current;
      if (hc) {
        if (hc.width !== baseImage.width) hc.width = baseImage.width;
        if (hc.height !== baseImage.height) hc.height = baseImage.height;
        const hctx = hc.getContext('2d')!;
        hctx.clearRect(0, 0, hc.width, hc.height);
        hctx.fillStyle = 'rgba(18, 18, 22, 0.42)';
        hctx.beginPath();
        hctx.arc(imgX, imgY, Math.max(2, healingSettings.size / 2), 0, Math.PI * 2);
        hctx.fill();
      }

      interactionRef.current = {
        type: 'spotHealing',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startImgX: imgX,
        startImgY: imgY,
        lastImgX: imgX,
        lastImgY: imgY,
        hasPainted: true,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (activeTool === 'healingBrush') {
      if (e.altKey) {
        const pt = {
          x: Math.max(0, Math.min(baseImage.width - 1, imgX)),
          y: Math.max(0, Math.min(baseImage.height - 1, imgY)),
        };
        healingSourceRef.current = pt;
        healingOffsetRef.current = null;
        setHealSourceReticle(pt);
        onNotify?.(`Healing source set at ${Math.round(pt.x)}, ${Math.round(pt.y)}`);
        return;
      }
      if (!healingSourceRef.current) {
        onNotify?.('Hold Alt and click on a clean area to set the Healing source point');
        return;
      }

      const off =
        healingSettings.aligned && healingOffsetRef.current
          ? healingOffsetRef.current
          : {
              x: healingSourceRef.current.x - imgX,
              y: healingSourceRef.current.y - imgY,
            };
      healingOffsetRef.current = off;

      const buf = createHealingMaskBuffer(baseImage.width, baseImage.height);
      stampHealingMaskSegment(buf, imgX, imgY, imgX, imgY, healingSettings.size, healingSettings.hardness);
      healingMaskRef.current = buf;

      // Copy current display canvas on GPU instead of re-running CPU adjustments on pointerdown
      let tmp = healingBaseCanvasRef.current;
      if (!tmp) {
        tmp = document.createElement('canvas');
        healingBaseCanvasRef.current = tmp;
      }
      if (tmp.width !== baseImage.width) tmp.width = baseImage.width;
      if (tmp.height !== baseImage.height) tmp.height = baseImage.height;
      const tctx = tmp.getContext('2d')!;
      if (canvasRef.current) {
        tctx.drawImage(canvasRef.current, 0, 0);
      } else {
        tctx.putImageData(
          areAdjustmentsNeutral(adjustments) ? baseImage : applyAdjustmentsToImageData(baseImage, adjustments),
          0,
          0
        );
      }

      const sx = imgX + off.x;
      const sy = imgY + off.y;
      setHealSourceReticle({ x: sx, y: sy });

      const dCanvas = canvasRef.current;
      if (dCanvas) {
        const dctx = dCanvas.getContext('2d')!;
        const r = Math.max(2, healingSettings.size / 2);
        dctx.save();
        dctx.beginPath();
        dctx.arc(imgX, imgY, r, 0, Math.PI * 2);
        dctx.clip();
        dctx.drawImage(tmp, sx - r, sy - r, r * 2, r * 2, imgX - r, imgY - r, r * 2, r * 2);
        dctx.restore();
      }

      interactionRef.current = {
        type: 'healingBrush',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startImgX: imgX,
        startImgY: imgY,
        lastImgX: imgX,
        lastImgY: imgY,
        hasPainted: true,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (activeTool === 'patch' || activeTool === 'contentAwareMove') {
      const currPoly = lassoPolyRef.current;
      if (lassoClosedRef.current && currPoly && currPoly.length >= 3 && isPointInPolygon(imgX, imgY, currPoly)) {
        // Prepare base canvas snapshot on GPU for silky live dragged preview
        let tmp = healingBaseCanvasRef.current;
        if (!tmp) {
          tmp = document.createElement('canvas');
          healingBaseCanvasRef.current = tmp;
        }
        if (tmp.width !== baseImage.width) tmp.width = baseImage.width;
        if (tmp.height !== baseImage.height) tmp.height = baseImage.height;
        const tctx = tmp.getContext('2d')!;
        if (canvasRef.current) {
          tctx.drawImage(canvasRef.current, 0, 0);
        } else {
          tctx.putImageData(
            areAdjustmentsNeutral(adjustments) ? baseImage : applyAdjustmentsToImageData(baseImage, adjustments),
            0,
            0
          );
        }
        lassoDragDeltaRef.current = { x: 0, y: 0 };
        interactionRef.current = {
          type: 'lassoDrag',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
          startImgX: imgX,
          startImgY: imgY,
          lastImgX: imgX,
          lastImgY: imgY,
        };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }

      // Start drawing a fresh freehand lasso selection
      lassoClosedRef.current = false;
      lassoDragDeltaRef.current = { x: 0, y: 0 };
      lassoPolyRef.current = [{ x: imgX, y: imgY }];
      drawLassoOnOverlay(lassoPolyRef.current, false, 0, 0);
      interactionRef.current = {
        type: 'lassoDraw',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startImgX: imgX,
        startImgY: imgY,
        lastImgX: imgX,
        lastImgY: imgY,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (activeTool === 'redEye') {
      redEyeBoxStateRef.current = { x: imgX, y: imgY, w: 0, h: 0 };
      if (redEyeBoxRef.current) redEyeBoxRef.current.style.display = 'none';
      interactionRef.current = {
        type: 'redEye',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startImgX: imgX,
        startImgY: imgY,
        lastImgX: imgX,
        lastImgY: imgY,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (isToningTool(activeTool)) {
      const buf = createToningStrokeBuffer(baseImage);
      toningBufferRef.current = buf;
      const dirty = applyToningSegment(buf, imgX, imgY, imgX, imgY, activeTool, toningSettings);
      if (dirty) paintDirtyToningRect(buf, dirty);

      interactionRef.current = {
        type: activeTool,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startImgX: imgX,
        startImgY: imgY,
        lastImgX: imgX,
        lastImgY: imgY,
        hasPainted: Boolean(dirty),
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (activeTool === 'brush' || activeTool === 'eraser') {
      // Reuse a single stroke canvas so pointerdown is instant (0ms GC pause)
      let tmp = strokeCanvasRef.current;
      if (!tmp) {
        tmp = document.createElement('canvas');
        strokeCanvasRef.current = tmp;
      }
      if (tmp.width !== baseImage.width) tmp.width = baseImage.width;
      if (tmp.height !== baseImage.height) tmp.height = baseImage.height;
      const tctx = tmp.getContext('2d')!;
      tctx.clearRect(0, 0, tmp.width, tmp.height);

      // Keep a reusable GPU snapshot of baseImage only for Eraser / final Brush composite
      if (!baseSnapshotCanvasRef.current || baseSnapshotCanvasRef.current.src !== baseImage) {
        const snap = baseSnapshotCanvasRef.current?.canvas || document.createElement('canvas');
        if (snap.width !== baseImage.width) snap.width = baseImage.width;
        if (snap.height !== baseImage.height) snap.height = baseImage.height;
        snap.getContext('2d')!.putImageData(baseImage, 0, 0);
        baseSnapshotCanvasRef.current = { src: baseImage, canvas: snap };
      }

      activeStrokeModeRef.current = activeTool;
      if (activeTool === 'eraser') {
        // Eraser needs base pixels to punch out alpha
        tctx.drawImage(baseSnapshotCanvasRef.current.canvas, 0, 0);
      }
      brushLastMidRef.current = { x: imgX, y: imgY };
      paintDotOrLine(tctx, imgX, imgY, imgX + 0.1, imgY + 0.1, activeTool);

      // Live stroke preview directly onto display canvas
      const dCanvas = canvasRef.current;
      if (dCanvas) {
        const dctx = dCanvas.getContext('2d')!;
        paintDotOrLine(dctx, imgX, imgY, imgX + 0.1, imgY + 0.1, activeTool);
      }

      interactionRef.current = {
        type: activeTool,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startImgX: imgX,
        startImgY: imgY,
        lastImgX: imgX,
        lastImgY: imgY,
        hasPainted: true,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (activeTool === 'move') {
      const hit = hitTestOverlay(imgX, imgY);
      if (hit) {
        onSelectOverlay(hit.id);
        interactionRef.current = {
          type: 'moveOverlay',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
          startImgX: imgX,
          startImgY: imgY,
          lastImgX: imgX,
          lastImgY: imgY,
          overlayId: hit.id,
          overlayStartX: hit.x,
          overlayStartY: hit.y,
        };
      } else {
        onSelectOverlay(null);
        interactionRef.current = {
          type: 'pan',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
          startImgX: imgX,
          startImgY: imgY,
          lastImgX: imgX,
          lastImgY: imgY,
        };
      }
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const startCropDrag = (e: React.PointerEvent, handle: DragHandle) => {
    e.stopPropagation();
    if (!cropRect || !baseImage) return;
    interactionRef.current = {
      type: 'crop',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      startImgX: 0,
      startImgY: 0,
      lastImgX: 0,
      lastImgY: 0,
      cropHandle: handle,
      startCrop: { ...cropRect },
    };
    (containerRef.current as HTMLElement)?.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!baseImage) return;
    const { x: imgX, y: imgY } = clientToImage(e.clientX, e.clientY);

    if (imgX >= 0 && imgY >= 0 && imgX <= baseImage.width && imgY <= baseImage.height) {
      onCursorMove({ x: Math.round(imgX), y: Math.round(imgY) });
    } else {
      onCursorMove(null);
    }

    const ring = cursorRingRef.current;
    if (isBrushSizedTool(activeTool) && containerRef.current && ring) {
      const rect = containerRectRef.current || containerRef.current.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      lastCursorRef.current = { x: cx, y: cy };
      ring.style.transform = `translate3d(${cx}px, ${cy}px, 0) translate(-50%, -50%)`;
      ring.style.opacity = activeTool === 'healingBrush' && isAltDown ? '0' : '1';
      if (sizeHudRef.current && showSizeHud) {
        sizeHudRef.current.style.transform = `translate3d(${cx + 16}px, ${Math.max(8, cy - 26)}px, 0)`;
      }
    } else if (ring) {
      ring.style.opacity = '0';
    }

    const st = interactionRef.current;
    if (!st.type) return;

    if (st.type === 'pan') {
      const nx = st.startPanX + (e.clientX - st.startClientX);
      const ny = st.startPanY + (e.clientY - st.startClientY);
      pendingPanRef.current = { x: nx, y: ny };
      if (canvasWrapperRef.current) {
        canvasWrapperRef.current.style.transform = `translate3d(${nx}px, ${ny}px, 0)`;
      }
      return;
    }

    if (st.type === 'marqueeMove') {
      const dx = Math.round(imgX - st.startImgX);
      const dy = Math.round(imgY - st.startImgY);
      marqueeMoveDeltaRef.current = { x: dx, y: dy };
      if (marqueeCanvasRef.current) {
        marqueeCanvasRef.current.style.transform = `translate3d(${dx * zoom}px, ${dy * zoom}px, 0)`;
      }
      return;
    }

    if (st.type === 'marqueeDraw') {
      let rawDx = imgX - st.startImgX;
      let rawDy = imgY - st.startImgY;

      if (marqueeSettings.style === 'fixedRatio' && marqueeSettings.width > 0 && marqueeSettings.height > 0) {
        const ratio = marqueeSettings.width / marqueeSettings.height;
        const absW = Math.abs(rawDx);
        const absH = Math.abs(rawDy);
        if (absW / ratio > absH) {
          rawDy = (rawDy >= 0 ? 1 : -1) * (absW / ratio);
        } else {
          rawDx = (rawDx >= 0 ? 1 : -1) * (absH * ratio);
        }
      } else if (e.shiftKey) {
        const side = Math.max(Math.abs(rawDx), Math.abs(rawDy));
        rawDx = (rawDx >= 0 ? 1 : -1) * side;
        rawDy = (rawDy >= 0 ? 1 : -1) * side;
      }

      let x: number;
      let y: number;
      let w: number;
      let h: number;
      if (e.altKey) {
        w = Math.abs(rawDx) * 2;
        h = Math.abs(rawDy) * 2;
        x = st.startImgX - Math.abs(rawDx);
        y = st.startImgY - Math.abs(rawDy);
      } else {
        x = rawDx >= 0 ? st.startImgX : st.startImgX + rawDx;
        y = rawDy >= 0 ? st.startImgY : st.startImgY + rawDy;
        w = Math.abs(rawDx);
        h = Math.abs(rawDy);
      }

      const rx = Math.round(x);
      const ry = Math.round(y);
      const rw = Math.round(w);
      const rh = Math.round(h);
      marqueeDraftStateRef.current = { x: rx, y: ry, width: rw, height: rh };

      const draftEl = marqueeDraftRef.current;
      if (draftEl) {
        if (rw >= 1 && rh >= 1) {
          draftEl.style.display = 'block';
          draftEl.style.left = `${rx * zoom}px`;
          draftEl.style.top = `${ry * zoom}px`;
          draftEl.style.width = `${rw * zoom}px`;
          draftEl.style.height = `${rh * zoom}px`;
          draftEl.style.borderRadius = activeTool === 'ellipseMarquee' ? '50%' : '0px';
        } else {
          draftEl.style.display = 'none';
        }
      }
      st.lastImgX = imgX;
      st.lastImgY = imgY;
      return;
    }

    // Use coalesced pointer events when available for silky Photoshop-grade curves
    const nativeEvt = e.nativeEvent as PointerEvent;
    const coalesced =
      typeof nativeEvt.getCoalescedEvents === 'function' ? nativeEvt.getCoalescedEvents() : null;
    const samples = coalesced && coalesced.length > 0 ? coalesced : [nativeEvt];

    if (st.type === 'brush' || st.type === 'eraser') {
      const sc = strokeCanvasRef.current;
      const dc = canvasRef.current;
      const sctx = sc ? sc.getContext('2d') : null;
      const dctx = dc ? dc.getContext('2d') : null;
      const pts: Point2D[] = new Array(samples.length);
      for (let i = 0; i < samples.length; i++) {
        pts[i] = clientToImage(samples[i].clientX, samples[i].clientY);
      }
      const startMid = brushLastMidRef.current || { x: st.lastImgX, y: st.lastImgY };
      const lastPt = { x: st.lastImgX, y: st.lastImgY };
      let res = { lastMid: startMid, lastPt };
      if (sctx) res = paintBatchCurve(sctx, startMid, lastPt, pts, st.type);
      if (dctx) res = paintBatchCurve(dctx, startMid, lastPt, pts, st.type);
      brushLastMidRef.current = res.lastMid;
      st.lastImgX = res.lastPt.x;
      st.lastImgY = res.lastPt.y;
      return;
    }

    if (st.type === 'spotHealing') {
      const buf = healingMaskRef.current;
      const hc = healOverlayCanvasRef.current;
      const hctx = hc ? hc.getContext('2d') : null;
      if (hctx) {
        hctx.save();
        hctx.strokeStyle = 'rgba(18, 18, 22, 0.42)';
        hctx.lineWidth = Math.max(4, healingSettings.size);
        hctx.lineCap = 'round';
        hctx.lineJoin = 'round';
      }
      for (let i = 0; i < samples.length; i++) {
        const pt = clientToImage(samples[i].clientX, samples[i].clientY);
        if (buf) {
          stampHealingMaskSegment(buf, st.lastImgX, st.lastImgY, pt.x, pt.y, healingSettings.size, healingSettings.hardness);
          st.hasPainted = true;
        }
        if (hctx) {
          hctx.beginPath();
          hctx.moveTo(st.lastImgX, st.lastImgY);
          hctx.lineTo(pt.x, pt.y);
          hctx.stroke();
        }
        st.lastImgX = pt.x;
        st.lastImgY = pt.y;
      }
      if (hctx) hctx.restore();
      return;
    }

    if (st.type === 'healingBrush') {
      const buf = healingMaskRef.current;
      const off = healingOffsetRef.current;
      const srcCanvas = healingBaseCanvasRef.current;
      const dCanvas = canvasRef.current;
      const dctx = dCanvas ? dCanvas.getContext('2d') : null;
      const r = Math.max(2, healingSettings.size / 2);

      if (buf && off) {
        for (let i = 0; i < samples.length; i++) {
          const pt = clientToImage(samples[i].clientX, samples[i].clientY);
          stampHealingMaskSegment(buf, st.lastImgX, st.lastImgY, pt.x, pt.y, healingSettings.size, healingSettings.hardness);
          st.hasPainted = true;

          if (dctx && srcCanvas) {
            const dist = Math.hypot(pt.x - st.lastImgX, pt.y - st.lastImgY);
            const steps = Math.max(1, Math.ceil(dist / Math.max(2, r * 0.35)));
            for (let s = 1; s <= steps; s++) {
              const t = s / steps;
              const px = st.lastImgX + (pt.x - st.lastImgX) * t;
              const py = st.lastImgY + (pt.y - st.lastImgY) * t;
              const qx = px + off.x;
              const qy = py + off.y;
              dctx.save();
              dctx.beginPath();
              dctx.arc(px, py, r, 0, Math.PI * 2);
              dctx.clip();
              dctx.drawImage(srcCanvas, qx - r, qy - r, r * 2, r * 2, px - r, py - r, r * 2, r * 2);
              dctx.restore();
            }
          }
          st.lastImgX = pt.x;
          st.lastImgY = pt.y;
        }
        setHealSourceReticle({ x: st.lastImgX + off.x, y: st.lastImgY + off.y });
      }
      return;
    }

    if (st.type === 'lassoDraw') {
      const poly = lassoPolyRef.current || [];
      const last = poly[poly.length - 1];
      if (!last || Math.hypot(imgX - last.x, imgY - last.y) >= 3) {
        poly.push({ x: imgX, y: imgY });
        lassoPolyRef.current = poly;
        drawLassoOnOverlay(poly, false, 0, 0);
      }
      st.lastImgX = imgX;
      st.lastImgY = imgY;
      return;
    }

    if (st.type === 'lassoDrag' && lassoPolyRef.current && lassoPolyRef.current.length >= 3) {
      const poly = lassoPolyRef.current;
      const dx = imgX - st.startImgX;
      const dy = imgY - st.startImgY;
      lassoDragDeltaRef.current = { x: dx, y: dy };

      // Live Photoshop preview inside the polygon!
      const dCanvas = canvasRef.current;
      const srcCanvas = healingBaseCanvasRef.current;
      if (dCanvas && srcCanvas) {
        const dctx = dCanvas.getContext('2d')!;
        dctx.drawImage(srcCanvas, 0, 0);
        dctx.save();
        dctx.beginPath();
        const isPatchSource = activeTool === 'patch' && healingSettings.patchMode === 'source';
        const shiftX = isPatchSource ? 0 : dx;
        const shiftY = isPatchSource ? 0 : dy;
        dctx.moveTo(poly[0].x + shiftX, poly[0].y + shiftY);
        for (let i = 1; i < poly.length; i++) {
          dctx.lineTo(poly[i].x + shiftX, poly[i].y + shiftY);
        }
        dctx.closePath();
        dctx.clip();
        if (isPatchSource) {
          dctx.drawImage(srcCanvas, -dx, -dy);
        } else {
          dctx.drawImage(srcCanvas, dx, dy);
        }
        dctx.restore();
        if (overlays.length > 0) drawOverlaysToContext(dctx, overlays);
      }
      drawLassoOnOverlay(poly, true, dx, dy);
      return;
    }

    if (st.type === 'redEye') {
      const x = Math.min(st.startImgX, imgX);
      const y = Math.min(st.startImgY, imgY);
      const w = Math.abs(imgX - st.startImgX);
      const h = Math.abs(imgY - st.startImgY);
      redEyeBoxStateRef.current = { x, y, w, h };
      const boxEl = redEyeBoxRef.current;
      if (boxEl) {
        if (w > 2 || h > 2) {
          boxEl.style.display = 'block';
          boxEl.style.left = `${x * zoom}px`;
          boxEl.style.top = `${y * zoom}px`;
          boxEl.style.width = `${w * zoom}px`;
          boxEl.style.height = `${h * zoom}px`;
        } else {
          boxEl.style.display = 'none';
        }
      }
      return;
    }

    if (st.type === 'dodge' || st.type === 'burn' || st.type === 'sponge') {
      const buf = toningBufferRef.current;
      if (buf) {
        for (let i = 0; i < samples.length; i++) {
          const pt = clientToImage(samples[i].clientX, samples[i].clientY);
          const dirty = applyToningSegment(buf, st.lastImgX, st.lastImgY, pt.x, pt.y, st.type, toningSettings);
          if (dirty) {
            st.hasPainted = true;
            const prev = pendingToningDirtyRef.current;
            if (!prev) {
              pendingToningDirtyRef.current = dirty;
            } else {
              const x0 = Math.min(prev.x, dirty.x);
              const y0 = Math.min(prev.y, dirty.y);
              const x1 = Math.max(prev.x + prev.w, dirty.x + dirty.w);
              const y1 = Math.max(prev.y + prev.h, dirty.y + dirty.h);
              pendingToningDirtyRef.current = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
            }
          }
          st.lastImgX = pt.x;
          st.lastImgY = pt.y;
        }
        // Flush toning dirty rect at most once per animation frame
        if (pendingToningDirtyRef.current && toningRafRef.current === null) {
          toningRafRef.current = window.requestAnimationFrame(() => {
            toningRafRef.current = null;
            const d = pendingToningDirtyRef.current;
            pendingToningDirtyRef.current = null;
            if (d && toningBufferRef.current) {
              paintDirtyToningRect(toningBufferRef.current, d);
            }
          });
        }
      }
      return;
    }

    if (st.type === 'moveOverlay' && st.overlayId !== undefined) {
      const dx = imgX - st.startImgX;
      const dy = imgY - st.startImgY;
      onUpdateOverlay(
        st.overlayId,
        {
          x: Math.round((st.overlayStartX || 0) + dx),
          y: Math.round((st.overlayStartY || 0) + dy),
        },
        false
      );
      return;
    }

    if (st.type === 'crop' && st.startCrop && st.cropHandle) {
      const dx = (e.clientX - st.startClientX) / zoom;
      const dy = (e.clientY - st.startClientY) / zoom;
      const sc = st.startCrop;
      let nx = sc.x;
      let ny = sc.y;
      let nw = sc.width;
      let nh = sc.height;

      const h = st.cropHandle;
      if (h === 'move') {
        nx = Math.max(0, Math.min(baseImage.width - sc.width, sc.x + dx));
        ny = Math.max(0, Math.min(baseImage.height - sc.height, sc.y + dy));
      } else {
        if (h.includes('e')) nw = Math.max(20, Math.min(baseImage.width - sc.x, sc.width + dx));
        if (h.includes('s')) nh = Math.max(20, Math.min(baseImage.height - sc.y, sc.height + dy));
        if (h.includes('w')) {
          const maxShift = sc.width - 20;
          const shift = Math.max(-sc.x, Math.min(maxShift, dx));
          nx = sc.x + shift;
          nw = sc.width - shift;
        }
        if (h.includes('n')) {
          const maxShift = sc.height - 20;
          const shift = Math.max(-sc.y, Math.min(maxShift, dy));
          ny = sc.y + shift;
          nh = sc.height - shift;
        }

        if (cropAspect && cropAspect > 0) {
          if (h === 'n' || h === 's') {
            nw = nh * cropAspect;
          } else {
            nh = nw / cropAspect;
          }
          if (nx + nw > baseImage.width) {
            nw = baseImage.width - nx;
            nh = nw / cropAspect;
          }
          if (ny + nh > baseImage.height) {
            nh = baseImage.height - ny;
            nw = nh * cropAspect;
          }
        }
      }

      onCropChange({
        x: Math.round(nx),
        y: Math.round(ny),
        width: Math.max(10, Math.round(nw)),
        height: Math.max(10, Math.round(nh)),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const st = interactionRef.current;

    if (st.type === 'pan' && pendingPanRef.current) {
      const finalPan = pendingPanRef.current;
      pendingPanRef.current = null;
      onPanChange(finalPan);
    }

    if (st.type === 'marqueeMove' && selection) {
      const mv = marqueeMoveDeltaRef.current;
      marqueeMoveDeltaRef.current = { x: 0, y: 0 };
      if (marqueeCanvasRef.current) {
        marqueeCanvasRef.current.style.transform = '';
      }
      if (mv.x === 0 && mv.y === 0) {
        // Simple click inside selection with New mode deselects (just like Photoshop)
        onSelectionChange(null);
      } else {
        onSelectionChange(translateSelectionMask(selection, mv.x, mv.y));
      }
    }

    if (st.type === 'marqueeDraw' && baseImage) {
      const draft = marqueeDraftStateRef.current;
      marqueeDraftStateRef.current = null;
      if (marqueeDraftRef.current) marqueeDraftRef.current.style.display = 'none';
      if (!draft || draft.width < 2 || draft.height < 2) {
        // Plain click clears selection when in New mode
        if (marqueeSettings.operation === 'new' && !e.shiftKey && !e.altKey) {
          onSelectionChange(null);
        }
      } else {
        const clampedX = Math.max(0, Math.min(baseImage.width - 1, draft.x));
        const clampedY = Math.max(0, Math.min(baseImage.height - 1, draft.y));
        const clampedW = Math.min(baseImage.width - clampedX, draft.x + draft.width - clampedX);
        const clampedH = Math.min(baseImage.height - clampedY, draft.y + draft.height - clampedY);
        if (clampedW >= 1 && clampedH >= 1) {
          const rect: CropRect = { x: clampedX, y: clampedY, width: clampedW, height: clampedH };
          const incoming =
            activeTool === 'ellipseMarquee'
              ? createEllipseSelectionMask(baseImage.width, baseImage.height, rect, marqueeSettings.feather, marqueeSettings.antiAlias)
              : createRectSelectionMask(baseImage.width, baseImage.height, rect, marqueeSettings.feather);
          const effOp = marqueeSettings.operation;
          onSelectionChange(combineSelectionMasks(selection, incoming, effOp));
        }
      }
    }

    if ((st.type === 'brush' || st.type === 'eraser') && st.hasPainted && strokeCanvasRef.current && baseImage) {
      const sc = strokeCanvasRef.current;
      let nextImg: ImageData;
      if (st.type === 'brush' && baseSnapshotCanvasRef.current) {
        // Composite brush stroke overlay onto clean base snapshot
        const snap = baseSnapshotCanvasRef.current.canvas;
        const sctx = snap.getContext('2d')!;
        sctx.drawImage(sc, 0, 0);
        nextImg = sctx.getImageData(0, 0, baseImage.width, baseImage.height);
        // Mark snapshot dirty so next stroke re-syncs cleanly
        baseSnapshotCanvasRef.current = null;
      } else {
        nextImg = sc.getContext('2d')!.getImageData(0, 0, baseImage.width, baseImage.height);
        baseSnapshotCanvasRef.current = null;
      }
      activeStrokeModeRef.current = null;
      onCommitStroke(nextImg, st.type === 'brush' ? 'Brush Stroke' : 'Eraser Stroke');
    }

    if (st.type === 'spotHealing' && healingMaskRef.current && baseImage) {
      if (st.hasPainted) {
        const healed = applySpotHealingStroke(baseImage, healingMaskRef.current, healingSettings);
        onCommitStroke(healed, 'Spot Healing');
      }
      healingMaskRef.current = null;
      healPreviewPtsRef.current = [];
      clearHealOverlayCanvas();
    }

    if (st.type === 'healingBrush' && healingMaskRef.current && healingOffsetRef.current && baseImage) {
      if (st.hasPainted) {
        const healed = applyHealingBrushStroke(
          baseImage,
          healingMaskRef.current,
          healingOffsetRef.current.x,
          healingOffsetRef.current.y,
          healingSettings
        );
        onCommitStroke(healed, 'Healing Brush');
      }
      healingMaskRef.current = null;
    }

    if (st.type === 'lassoDraw') {
      const poly = lassoPolyRef.current;
      if (poly && poly.length >= 4) {
        lassoClosedRef.current = true;
        drawLassoOnOverlay(poly, true, 0, 0);
      } else {
        lassoPolyRef.current = null;
        lassoClosedRef.current = false;
        clearHealOverlayCanvas();
      }
    }

    if (st.type === 'lassoDrag' && lassoPolyRef.current && lassoPolyRef.current.length >= 3 && baseImage) {
      const poly = lassoPolyRef.current;
      const delta = lassoDragDeltaRef.current;
      const moved = Math.hypot(delta.x, delta.y);
      if (moved >= 3) {
        const updated =
          activeTool === 'patch'
            ? applyPatchTool(baseImage, poly, delta.x, delta.y, healingSettings.patchMode)
            : applyContentAwareMove(
                baseImage,
                poly,
                delta.x,
                delta.y,
                healingSettings.moveMode
              );
        onCommitStroke(updated, activeTool === 'patch' ? 'Patch Tool' : 'Content-Aware Move');
      } else {
        redrawBaseSnapshot();
      }
      lassoPolyRef.current = null;
      lassoClosedRef.current = false;
      lassoDragDeltaRef.current = { x: 0, y: 0 };
      clearHealOverlayCanvas();
    }

    if (st.type === 'redEye' && baseImage) {
      const box = redEyeBoxStateRef.current;
      redEyeBoxStateRef.current = null;
      if (redEyeBoxRef.current) redEyeBoxRef.current.style.display = 'none';
      let region: { x: number; y: number; w: number; h: number };
      if (box && box.w >= 8 && box.h >= 8) {
        region = box;
      } else {
        const autoSize = Math.max(24, Math.round(healingSettings.pupilSize * 1.1));
        region = {
          x: st.startImgX - autoSize / 2,
          y: st.startImgY - autoSize / 2,
          w: autoSize,
          h: autoSize,
        };
      }
      const { result, changed } = applyRedEyeFix(baseImage, region, healingSettings.pupilSize, healingSettings.darkenAmount);
      if (changed) {
        onCommitStroke(result, 'Red Eye Removal');
        onNotify?.('Red-eye removed');
      } else {
        onNotify?.('No red-eye pixels detected in selected area');
      }
    }

    if ((st.type === 'dodge' || st.type === 'burn' || st.type === 'sponge') && toningBufferRef.current) {
      if (toningRafRef.current !== null) {
        window.cancelAnimationFrame(toningRafRef.current);
        toningRafRef.current = null;
      }
      pendingToningDirtyRef.current = null;
      if (st.hasPainted) {
        const label =
          st.type === 'dodge' ? 'Dodge Stroke' : st.type === 'burn' ? 'Burn Stroke' : 'Sponge Stroke';
        onCommitStroke(toningBufferRef.current.work, label);
      }
      toningBufferRef.current = null;
    }

    if (st.type === 'moveOverlay' && st.overlayId) {
      onUpdateOverlay(st.overlayId, {}, true);
    }

    interactionRef.current = {
      type: null,
      startClientX: 0,
      startClientY: 0,
      startPanX: 0,
      startPanY: 0,
      startImgX: 0,
      startImgY: 0,
      lastImgX: 0,
      lastImgY: 0,
    };
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onDropFile(file);
    }
  };

  // Animate Photoshop marching ants directly on canvas — ZERO React re-renders, ZERO full-res ImageData allocs
  useEffect(() => {
    const mc = marqueeCanvasRef.current;
    if (!mc || !baseImage) return;
    if (mc.width !== baseImage.width) mc.width = baseImage.width;
    if (mc.height !== baseImage.height) mc.height = baseImage.height;
    const mctx = mc.getContext('2d');
    if (!mctx) return;

    if (!selection || !selection.bounds) {
      mctx.clearRect(0, 0, mc.width, mc.height);
      return;
    }

    const edges = getSelectionEdgePixels(selection);
    if (edges.length === 0) {
      mctx.clearRect(0, 0, mc.width, mc.height);
      return;
    }

    const dashScale = Math.max(1, Math.round(4 / Math.max(0.2, zoom)));
    const phaseStep = Math.max(1, Math.round(dashScale * 0.4));
    const useFillRect = edges.length <= 25000;
    const bounds = selection.bounds;
    const boxImg = useFillRect ? null : mctx.createImageData(bounds.width, bounds.height);

    let phase = 0;
    const paint = () => {
      const phaseShift = phase * phaseStep;
      if (useFillRect) {
        mctx.clearRect(0, 0, mc.width, mc.height);
        mctx.fillStyle = 'rgba(0,0,0,0.96)';
        for (let i = 0; i < edges.length; i++) {
          const packed = edges[i];
          const y = packed >>> 16;
          const x = packed & 0xffff;
          if ((((x + y + phaseShift) / dashScale) | 0) & 1) continue;
          mctx.fillRect(x, y, 1, 1);
        }
        mctx.fillStyle = 'rgba(255,255,255,0.96)';
        for (let i = 0; i < edges.length; i++) {
          const packed = edges[i];
          const y = packed >>> 16;
          const x = packed & 0xffff;
          if (!((((x + y + phaseShift) / dashScale) | 0) & 1)) continue;
          mctx.fillRect(x, y, 1, 1);
        }
      } else if (boxImg) {
        const data = boxImg.data;
        data.fill(0);
        const bw = bounds.width;
        const bx = bounds.x;
        const by = bounds.y;
        for (let i = 0; i < edges.length; i++) {
          const packed = edges[i];
          const y = packed >>> 16;
          const x = packed & 0xffff;
          const isWhite = (((x + y + phaseShift) / dashScale) | 0) & 1;
          const off = ((y - by) * bw + (x - bx)) * 4;
          const c = isWhite ? 255 : 0;
          data[off] = c;
          data[off + 1] = c;
          data[off + 2] = c;
          data[off + 3] = 245;
        }
        mctx.clearRect(0, 0, mc.width, mc.height);
        mctx.putImageData(boxImg, bx, by);
      }
      phase = (phase + 1) & 7;
    };

    paint();
    const id = window.setInterval(paint, 150);
    return () => window.clearInterval(id);
  }, [selection, baseImage, zoom]);

  const cursorClass = isSpacePressedRef.current
    ? 'cursor-grab'
    : activeTool === 'colorPicker'
    ? ''
    : activeTool === 'healingBrush' && isAltDown
    ? 'cursor-crosshair'
    : isBrushSizedTool(activeTool)
    ? 'cursor-none'
    : isMarqueeTool(activeTool) || activeTool === 'patch' || activeTool === 'contentAwareMove' || activeTool === 'redEye'
    ? 'cursor-crosshair'
    : activeTool === 'move'
    ? 'cursor-grab'
    : 'cursor-default';

  const customCursorStyle: React.CSSProperties | undefined =
    baseImage && !isSpacePressedRef.current && activeTool === 'colorPicker'
      ? { cursor: EYEDROPPER_CURSOR }
      : undefined;

  const rulersActive = showRulers;

  return (
    <div className="relative flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden bg-slate-200 dark:bg-[#282828] select-none">
      {rulersActive && (
        <div className="flex shrink-0">
          <RulerCorner unit={rulerUnit} onChangeUnit={onChangeRulerUnit} />
          <div className="flex-1 min-w-0 overflow-hidden">
            <RulerBar
              axis="h"
              length={viewportSize.width}
              originOffset={originX}
              zoom={zoom}
              dpi={dpi}
              unit={rulerUnit}
              cursorLineRef={hRulerLineRef}
              onStartCreateGuide={handleStartCreateGuide}
            />
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 min-w-0 flex overflow-hidden">
        {rulersActive && (
          <div className="shrink-0 overflow-hidden">
            <RulerBar
              axis="v"
              length={viewportSize.height}
              originOffset={originY}
              zoom={zoom}
              dpi={dpi}
              unit={rulerUnit}
              cursorLineRef={vRulerLineRef}
              onStartCreateGuide={handleStartCreateGuide}
            />
          </div>
        )}

        <main
          ref={containerRef}
          onWheel={handleWheel}
          onPointerEnter={refreshCachedRects}
          onPointerDown={handlePointerDown}
          onPointerMove={(e) => {
            if (containerRef.current) {
              const r = containerRectRef.current || containerRef.current.getBoundingClientRect();
              const rx = e.clientX - r.left;
              const ry = e.clientY - r.top;
              if (hRulerLineRef.current) {
                hRulerLineRef.current.style.transform = `translate3d(${rx}px, 0, 0)`;
                hRulerLineRef.current.style.opacity = '1';
              }
              if (vRulerLineRef.current) {
                vRulerLineRef.current.style.transform = `translate3d(0, ${ry}px, 0)`;
                vRulerLineRef.current.style.opacity = '1';
              }
            }
            handlePointerMove(e);
          }}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            if (cursorRingRef.current) cursorRingRef.current.style.opacity = '0';
            if (hRulerLineRef.current) hRulerLineRef.current.style.opacity = '0';
            if (vRulerLineRef.current) vRulerLineRef.current.style.opacity = '0';
            onCursorMove(null);
          }}
          onDragOver={handleDragOver}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={handleDrop}
          style={customCursorStyle}
          className={`relative flex-1 overflow-hidden bg-slate-200 dark:bg-[#282828] flex items-center justify-center select-none ${
            baseImage ? cursorClass : ''
          } ${isDraggingFile ? 'ring-2 ring-inset ring-blue-500' : ''}`}
        >
          {!baseImage ? (
            <div className="max-w-lg w-full px-8 py-10 text-center">
              <div className="w-12 h-12 mx-auto mb-4 rounded-lg bg-slate-300/70 dark:bg-zinc-800 flex items-center justify-center text-slate-700 dark:text-zinc-200">
                <FolderOpen className="w-6 h-6" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                Open an image to start editing
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-zinc-400">
                Drop a JPEG or PNG file here. All editing, passport layouts, background removal, and printing run locally on your device.
              </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              onClick={onOpenFile}
              className="flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium bg-blue-600 text-white hover:bg-blue-500 transition-colors cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              Open Image
            </button>
            <button
              onClick={onNewDoc}
              className="flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              New Canvas
            </button>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-300/80 dark:border-zinc-800 flex items-center justify-center gap-6 text-xs text-slate-600 dark:text-zinc-400">
            <button
              onClick={() => onJumpMode('passport')}
              className="flex items-center gap-1.5 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              Passport Photo Maker
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={canvasWrapperRef}
          className="relative shadow-2xl shrink-0 flex-none"
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0)`,
            width: baseImage.width * zoom,
            height: baseImage.height * zoom,
            willChange: 'transform',
          }}
        >
          <canvas
            ref={canvasRef}
            className="studio-checkerboard block w-full h-full"
            style={{ imageRendering: zoom > 2.5 ? 'pixelated' : 'auto' }}
          />

          {/* Fast 2D Canvas Overlay for Spot Healing stroke & Patch/Move lasso (zero React re-renders) */}
          <canvas
            ref={healOverlayCanvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {/* Healing Brush Alt+Click source sample crosshair */}
          {activeTool === 'healingBrush' && healSourceReticle && (
            <svg
              viewBox={`0 0 ${baseImage.width} ${baseImage.height}`}
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              <g strokeWidth={Math.max(1.2, 1.5 / Math.max(0.25, zoom))}>
                <line
                  x1={healSourceReticle.x - 10 / Math.max(0.25, zoom)}
                  y1={healSourceReticle.y}
                  x2={healSourceReticle.x + 10 / Math.max(0.25, zoom)}
                  y2={healSourceReticle.y}
                  stroke="#000000"
                  opacity={0.75}
                />
                <line
                  x1={healSourceReticle.x}
                  y1={healSourceReticle.y - 10 / Math.max(0.25, zoom)}
                  x2={healSourceReticle.x}
                  y2={healSourceReticle.y + 10 / Math.max(0.25, zoom)}
                  stroke="#000000"
                  opacity={0.75}
                />
                <line
                  x1={healSourceReticle.x - 8 / Math.max(0.25, zoom)}
                  y1={healSourceReticle.y}
                  x2={healSourceReticle.x + 8 / Math.max(0.25, zoom)}
                  y2={healSourceReticle.y}
                  stroke="#ffffff"
                />
                <line
                  x1={healSourceReticle.x}
                  y1={healSourceReticle.y - 8 / Math.max(0.25, zoom)}
                  x2={healSourceReticle.x}
                  y2={healSourceReticle.y + 8 / Math.max(0.25, zoom)}
                  stroke="#ffffff"
                />
              </g>
            </svg>
          )}

          {/* Direct-DOM Red Eye drag region box */}
          <div
            ref={redEyeBoxRef}
            className="hidden absolute pointer-events-none border border-dashed border-blue-500 bg-blue-500/15"
          />

          {/* Animated Photoshop Marching-Ants Selection Overlay */}
          <canvas
            ref={marqueeCanvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
            style={{
              imageRendering: 'pixelated',
              willChange: 'transform',
            }}
          />

          {/* Direct-DOM Live Marquee Drag Preview Outline (zero React re-renders) */}
          <div
            ref={marqueeDraftRef}
            className="hidden absolute pointer-events-none border border-white outline-1 outline-dashed outline-black/85 bg-blue-500/10"
          />

          {/* Interactive Crop Overlay */}
          {activeTool === 'crop' && cropRect && (
            <div className="absolute inset-0 pointer-events-none">
              <div
                onPointerDown={(e) => startCropDrag(e, 'move')}
                className="absolute border-2 border-blue-500 shadow-[0_0_0_9999px_rgba(0,0,0,0.48)] pointer-events-auto cursor-move"
                style={{
                  left: cropRect.x * zoom,
                  top: cropRect.y * zoom,
                  width: cropRect.width * zoom,
                  height: cropRect.height * zoom,
                }}
              >
                {/* Rule of thirds guide */}
                <div className="w-full h-full grid grid-cols-3 grid-rows-3 pointer-events-none opacity-45">
                  <div className="border-r border-b border-white" />
                  <div className="border-r border-b border-white" />
                  <div className="border-b border-white" />
                  <div className="border-r border-b border-white" />
                  <div className="border-r border-b border-white" />
                  <div className="border-b border-white" />
                  <div className="border-r border-white" />
                  <div className="border-r border-white" />
                  <div />
                </div>

                {/* Corner & Edge handles */}
                {(
                  [
                    { h: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                    { h: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { h: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                    { h: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' },
                    { h: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                    { h: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { h: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                    { h: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize' },
                  ] as const
                ).map(({ h, cls }) => (
                  <div
                    key={h}
                    onPointerDown={(e) => startCropDrag(e, h)}
                    className={`absolute w-3 h-3 bg-white border border-blue-600 rounded-[2px] ${cls}`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Crop Apply / Cancel Bar */}
      {baseImage && activeTool === 'crop' && cropRect && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3 px-3 py-2 rounded-md bg-white/95 dark:bg-zinc-900/95 border border-slate-300 dark:border-zinc-700 shadow-lg text-xs"
        >
          <span className="font-mono tabular-nums text-slate-700 dark:text-zinc-300">
            {cropRect.width} × {cropRect.height} px
          </span>
          <button
            onClick={onApplyCrop}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 text-white font-medium hover:bg-blue-500 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            Apply Crop
          </button>
          <button
            onClick={onCancelCrop}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-300 dark:hover:bg-zinc-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Cancel
          </button>
        </div>
      )}

      {/* GPU-composited Brush / Eraser / Toning / Healing Cursor Preview Ring */}
      <div
        ref={cursorRingRef}
        className="pointer-events-none absolute top-0 left-0 rounded-full border border-white mix-blend-difference opacity-0"
        style={{
          willChange: 'transform',
          transform: 'translate3d(-100px, -100px, 0) translate(-50%, -50%)',
        }}
      />

      {/* Brief live Brush Size HUD pill when resizing via [ / ] or { / } */}
      {baseImage && showSizeHud && brushSizeFeedback && isBrushSizedTool(activeTool) && (
        <div
          ref={sizeHudRef}
          className="pointer-events-none absolute top-0 left-0 z-40 px-2 py-0.5 rounded bg-black/80 text-white text-[11px] font-mono tabular-nums shadow-md border border-white/15"
          style={
            lastCursorRef.current
              ? {
                  transform: `translate3d(${lastCursorRef.current.x + 16}px, ${Math.max(
                    8,
                    lastCursorRef.current.y - 26
                  )}px, 0)`,
                }
              : { left: '50%', top: 14, transform: 'translateX(-50%)' }
          }
        >
          {brushSizeFeedback.size} px
        </div>
      )}

      {/* Photoshop Cyan Ruler Guides & Drag Tooltip */}
      {(guides.length > 0 || draggingGuide) && (
        <GuidesOverlay
          guides={guides}
          originX={originX}
          originY={originY}
          zoom={zoom}
          dpi={dpi}
          unit={rulerUnit}
          draggingGuide={draggingGuide}
          onStartMoveGuide={handleStartMoveGuide}
        />
      )}
        </main>
      </div>
    </div>
  );
});
