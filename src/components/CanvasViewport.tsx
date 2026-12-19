import React, { useEffect, useRef, useState, useCallback } from 'react';
import { FolderOpen, FilePlus2, CreditCard, Check, X } from 'lucide-react';
import type {
  BrushSettings,
  CanvasOverlay,
  CropRect,
  DimensionUnit,
  GuideLine,
  ImageAdjustments,
  ShapeToolSettings,
  StudioMode,
  TextToolSettings,
  ToolId,
} from '../types';
import { applyAdjustmentsToImageData, areAdjustmentsNeutral } from '../image-engine/filters';
import { drawOverlaysToContext } from '../image-engine/canvasRenderer';
import { rgbToHex } from '../image-engine/background';
import { GuidesOverlay, RulerBar, RulerCorner } from './RulersAndGuides';
import { createPreviewProxy } from '../image-engine/previewProxy';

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
  textSettings: TextToolSettings;
  shapeSettings: ShapeToolSettings;
  cropRect: CropRect | null;
  cropAspect: number | null;
  onZoomChange: (zoom: number) => void;
  onPanChange: (pan: { x: number; y: number }) => void;
  onCursorMove: (pos: { x: number; y: number } | null) => void;
  onPickColor: (hex: string) => void;
  onCommitStroke: (updatedBase: ImageData, label: string) => void;
  onAddOverlay: (overlay: CanvasOverlay) => void;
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

export const CanvasViewport: React.FC<CanvasViewportProps> = ({
  baseImage,
  previewImage,
  adjustments,
  overlays,
  selectedOverlayId,
  activeTool,
  zoom,
  pan,
  brushSettings,
  textSettings,
  shapeSettings,
  cropRect,
  cropAspect,
  onZoomChange,
  onPanChange,
  onCursorMove,
  onPickColor,
  onCommitStroke,
  onAddOverlay,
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const proxyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseProxyRef = useRef<{ src: ImageData; proxy: ImageData } | null>(null);
  const fullResTimerRef = useRef<number | null>(null);
  const isSpacePressedRef = useRef(false);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [cursorRing, setCursorRing] = useState<{ x: number; y: number } | null>(null);
  const [rulerCursor, setRulerCursor] = useState<{ x: number; y: number } | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [draftShape, setDraftShape] = useState<CanvasOverlay | null>(null);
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
      setRulerCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top });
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
    type: 'pan' | 'brush' | 'eraser' | 'crop' | 'shape' | 'moveOverlay' | null;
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

  // Track spacebar for quick pan
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        isSpacePressedRef.current = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePressedRef.current = false;
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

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

      const allOverlays = draftShape ? [...overlays, draftShape] : overlays;
      if (allOverlays.length > 0) {
        drawOverlaysToContext(ctx, allOverlays);
      }

      // Highlight selected overlay bounding box
      if (selectedOverlayId && !draftShape) {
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

      // High-res image + active RightPanel adjustment sliders → fast proxy immediately, full-res after 150ms idle
      const isLarge = Math.max(baseImage.width, baseImage.height) > 840;
      if (isLarge) {
        if (!baseProxyRef.current || baseProxyRef.current.src !== baseImage) {
          baseProxyRef.current = { src: baseImage, proxy: createPreviewProxy(baseImage, 840) };
        }
        drawFrame(applyAdjustmentsToImageData(baseProxyRef.current.proxy, adjustments));
        fullResTimerRef.current = window.setTimeout(() => {
          drawFrame(applyAdjustmentsToImageData(baseImage, adjustments));
        }, 150);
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
  }, [baseImage, previewImage, adjustments, overlays, selectedOverlayId, zoom, draftShape]);

  const clientToImage = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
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

  const paintDotOrLine = (ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, mode: 'brush' | 'eraser') => {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSettings.size;
    if (mode === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = `rgba(0,0,0,${brushSettings.opacity / 100})`;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = brushSettings.opacity / 100;
      ctx.strokeStyle = brushSettings.color;
    }
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!baseImage) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(0.1, Math.min(8, Number((zoom * factor).toFixed(3))));
    onZoomChange(nextZoom);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!baseImage || e.button !== 0) return;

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

    if (activeTool === 'text') {
      const id = `txt-${Date.now()}`;
      const newText: CanvasOverlay = {
        id,
        kind: 'text',
        x: Math.round(Math.max(0, Math.min(baseImage.width - 20, imgX))),
        y: Math.round(Math.max(0, Math.min(baseImage.height - 20, imgY))),
        text: textSettings.text || 'Sample Text',
        fontFamily: textSettings.fontFamily,
        fontSize: textSettings.fontSize,
        color: textSettings.color,
        bold: textSettings.bold,
        italic: textSettings.italic,
      };
      onAddOverlay(newText);
      onSelectOverlay(id);
      return;
    }

    if (activeTool === 'shape') {
      const id = `shp-${Date.now()}`;
      interactionRef.current = {
        type: 'shape',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startImgX: imgX,
        startImgY: imgY,
        lastImgX: imgX,
        lastImgY: imgY,
        overlayId: id,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (activeTool === 'brush' || activeTool === 'eraser') {
      const tmp = document.createElement('canvas');
      tmp.width = baseImage.width;
      tmp.height = baseImage.height;
      const tctx = tmp.getContext('2d')!;
      tctx.putImageData(baseImage, 0, 0);
      paintDotOrLine(tctx, imgX, imgY, imgX + 0.1, imgY + 0.1, activeTool);
      strokeCanvasRef.current = tmp;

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

    if ((activeTool === 'brush' || activeTool === 'eraser') && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setCursorRing({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    } else if (cursorRing) {
      setCursorRing(null);
    }

    const st = interactionRef.current;
    if (!st.type) return;

    if (st.type === 'pan') {
      const dx = e.clientX - st.startClientX;
      const dy = e.clientY - st.startClientY;
      onPanChange({ x: st.startPanX + dx, y: st.startPanY + dy });
      return;
    }

    if (st.type === 'brush' || st.type === 'eraser') {
      const sc = strokeCanvasRef.current;
      if (sc) {
        paintDotOrLine(sc.getContext('2d')!, st.lastImgX, st.lastImgY, imgX, imgY, st.type);
      }
      const dc = canvasRef.current;
      if (dc) {
        paintDotOrLine(dc.getContext('2d')!, st.lastImgX, st.lastImgY, imgX, imgY, st.type);
      }
      st.lastImgX = imgX;
      st.lastImgY = imgY;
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

    if (st.type === 'shape' && st.overlayId) {
      setDraftShape({
        id: st.overlayId,
        kind: 'shape',
        shape: shapeSettings.shape,
        x: Math.round(st.startImgX),
        y: Math.round(st.startImgY),
        width: Math.round(imgX - st.startImgX),
        height: Math.round(imgY - st.startImgY),
        strokeColor: shapeSettings.strokeColor,
        fillColor: shapeSettings.fillColor,
        fillEnabled: shapeSettings.fillEnabled,
        strokeWidth: shapeSettings.strokeWidth,
      });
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

  const handlePointerUp = () => {
    const st = interactionRef.current;
    if ((st.type === 'brush' || st.type === 'eraser') && st.hasPainted && strokeCanvasRef.current && baseImage) {
      const nextImg = strokeCanvasRef.current.getContext('2d')!.getImageData(0, 0, baseImage.width, baseImage.height);
      onCommitStroke(nextImg, st.type === 'brush' ? 'Brush Stroke' : 'Eraser Stroke');
      strokeCanvasRef.current = null;
    }

    if (st.type === 'shape' && draftShape) {
      if (draftShape.kind === 'shape' && (Math.abs(draftShape.width) > 4 || Math.abs(draftShape.height) > 4)) {
        onAddOverlay(draftShape);
        onSelectOverlay(draftShape.id);
      }
      setDraftShape(null);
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

  const cursorClass = isSpacePressedRef.current
    ? 'cursor-grab'
    : activeTool === 'colorPicker'
    ? 'cursor-crosshair'
    : activeTool === 'text'
    ? 'cursor-text'
    : activeTool === 'shape'
    ? 'cursor-crosshair'
    : activeTool === 'brush' || activeTool === 'eraser'
    ? 'cursor-none'
    : activeTool === 'move'
    ? 'cursor-grab'
    : 'cursor-default';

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
              cursorOffset={rulerCursor ? rulerCursor.x : null}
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
              cursorOffset={rulerCursor ? rulerCursor.y : null}
              onStartCreateGuide={handleStartCreateGuide}
            />
          </div>
        )}

        <main
          ref={containerRef}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={(e) => {
            if (containerRef.current) {
              const r = containerRef.current.getBoundingClientRect();
              setRulerCursor({ x: e.clientX - r.left, y: e.clientY - r.top });
            }
            handlePointerMove(e);
          }}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setCursorRing(null);
            setRulerCursor(null);
            onCursorMove(null);
          }}
          onDragOver={handleDragOver}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={handleDrop}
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
          className="relative shadow-2xl shrink-0 flex-none"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px)`,
            width: baseImage.width * zoom,
            height: baseImage.height * zoom,
          }}
        >
          <canvas
            ref={canvasRef}
            className="studio-checkerboard block w-full h-full"
            style={{ imageRendering: zoom > 2.5 ? 'pixelated' : 'auto' }}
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

      {/* Brush / Eraser Cursor Preview Ring */}
      {baseImage && cursorRing && (activeTool === 'brush' || activeTool === 'eraser') && (
        <div
          className="pointer-events-none absolute rounded-full border border-white mix-blend-difference"
          style={{
            left: cursorRing.x,
            top: cursorRing.y,
            width: Math.max(4, brushSettings.size * zoom),
            height: Math.max(4, brushSettings.size * zoom),
            transform: 'translate(-50%, -50%)',
          }}
        />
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
};
