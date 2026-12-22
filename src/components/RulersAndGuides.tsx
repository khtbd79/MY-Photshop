import React, { useEffect, useRef } from 'react';
import type { DimensionUnit, GuideLine } from '../types';

export const RULER_SIZE = 18;

const UNIT_ORDER: DimensionUnit[] = ['px', 'cm', 'mm', 'in'];

function pxPerUnit(unit: DimensionUnit, dpi: number): number {
  const safeDpi = Math.max(1, dpi || 300);
  switch (unit) {
    case 'px':
      return 1;
    case 'in':
      return safeDpi;
    case 'cm':
      return safeDpi / 2.54;
    case 'mm':
      return safeDpi / 25.4;
  }
}

export function formatGuideCoord(posPx: number, unit: DimensionUnit, dpi: number): string {
  const val = posPx / pxPerUnit(unit, dpi);
  if (unit === 'px') return `${val.toFixed(1)} px`;
  if (unit === 'in') return `${val.toFixed(2)} in`;
  if (unit === 'cm') return `${val.toFixed(2)} cm`;
  return `${val.toFixed(1)} mm`;
}

function pickStep(pxPerUnitVal: number, zoom: number, unit: DimensionUnit): { major: number; subs: number } {
  const minScreenGap = 52;
  const candidates =
    unit === 'px'
      ? [
          { major: 10, subs: 5 },
          { major: 20, subs: 4 },
          { major: 25, subs: 5 },
          { major: 50, subs: 10 },
          { major: 100, subs: 10 },
          { major: 200, subs: 10 },
          { major: 250, subs: 5 },
          { major: 500, subs: 10 },
          { major: 1000, subs: 10 },
          { major: 2000, subs: 10 },
          { major: 5000, subs: 10 },
        ]
      : [
          { major: 0.25, subs: 5 },
          { major: 0.5, subs: 5 },
          { major: 1, subs: 10 },
          { major: 2, subs: 4 },
          { major: 5, subs: 5 },
          { major: 10, subs: 10 },
          { major: 20, subs: 4 },
          { major: 50, subs: 5 },
          { major: 100, subs: 10 },
        ];

  for (const c of candidates) {
    if (c.major * pxPerUnitVal * zoom >= minScreenGap) {
      return c;
    }
  }
  return candidates[candidates.length - 1];
}

interface RulerBarProps {
  axis: 'h' | 'v';
  length: number;
  originOffset: number; // px from start of ruler to image 0 coordinate
  zoom: number;
  dpi: number;
  unit: DimensionUnit;
  cursorLineRef?: React.RefObject<HTMLDivElement | null>;
  onStartCreateGuide: (axis: 'h' | 'v', e: React.PointerEvent) => void;
}

export const RulerBar: React.FC<RulerBarProps> = React.memo(({
  axis,
  length,
  originOffset,
  zoom,
  dpi,
  unit,
  cursorLineRef,
  onStartCreateGuide,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [themeTick, setThemeTick] = React.useState(0);

  useEffect(() => {
    const obs = new MutationObserver(() => setThemeTick((t) => t + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || length <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const w = axis === 'h' ? Math.max(1, Math.floor(length)) : RULER_SIZE;
    const h = axis === 'h' ? RULER_SIZE : Math.max(1, Math.floor(length));

    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = document.documentElement.classList.contains('dark');
    const bg = isDark ? '#383838' : '#e4e4e7';
    const borderCol = isDark ? '#1e1e1e' : '#a1a1aa';
    const tickCol = isDark ? '#8e8e8e' : '#64748b';
    const textCol = isDark ? '#a8a8a8' : '#334155';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Inner border facing the canvas
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (axis === 'h') {
      ctx.moveTo(0, h - 0.5);
      ctx.lineTo(w, h - 0.5);
    } else {
      ctx.moveTo(w - 0.5, 0);
      ctx.lineTo(w - 0.5, h);
    }
    ctx.stroke();

    const ppu = pxPerUnit(unit, dpi);
    const { major, subs } = pickStep(ppu, zoom, unit);
    const minorUnit = major / subs;
    const minorPxScreen = minorUnit * ppu * zoom;

    const firstUnit = Math.floor((-originOffset / (ppu * zoom)) / major) * major - major;
    const lastUnit = Math.ceil(((length - originOffset) / (ppu * zoom)) / major) * major + major;

    ctx.font = '10px "Source Sans 3", "Segoe UI", sans-serif';
    ctx.fillStyle = textCol;
    ctx.strokeStyle = tickCol;
    ctx.lineWidth = 1;

    ctx.beginPath();
    for (let u = firstUnit; u <= lastUnit; u += major) {
      const majorScreen = originOffset + u * ppu * zoom;

      if (majorScreen >= -10 && majorScreen <= length + 10) {
        const snapped = Math.round(majorScreen) + 0.5;
        if (axis === 'h') {
          ctx.moveTo(snapped, h - 1);
          ctx.lineTo(snapped, 2);
        } else {
          ctx.moveTo(w - 1, snapped);
          ctx.lineTo(2, snapped);
        }

        const labelVal = Math.abs(u) < 1e-6 ? 0 : Number(u.toFixed(unit === 'in' ? 2 : 1));
        const label = String(labelVal);
        if (axis === 'h') {
          ctx.fillText(label, majorScreen + 3, 10);
        } else {
          ctx.save();
          ctx.translate(10, majorScreen + 3);
          ctx.rotate(-Math.PI / 2);
          ctx.textAlign = 'right';
          ctx.fillText(label, 0, 0);
          ctx.restore();
        }
      }

      // Subdivisions
      if (minorPxScreen >= 4) {
        for (let s = 1; s < subs; s++) {
          const subScreen = majorScreen + s * minorPxScreen;
          if (subScreen < -2 || subScreen > length + 2) continue;
          const snappedSub = Math.round(subScreen) + 0.5;
          const isMid = subs % 2 === 0 && s === subs / 2;
          const tickLen = isMid ? 7 : 4;
          if (axis === 'h') {
            ctx.moveTo(snappedSub, h - 1);
            ctx.lineTo(snappedSub, h - 1 - tickLen);
          } else {
            ctx.moveTo(w - 1, snappedSub);
            ctx.lineTo(w - 1 - tickLen, snappedSub);
          }
        }
      }
    }
    ctx.stroke();
  }, [axis, length, originOffset, zoom, dpi, unit, themeTick]);

  return (
    <div
      className={`relative shrink-0 overflow-hidden ${
        axis === 'h' ? 'h-[18px] w-full' : 'w-[18px] h-full'
      }`}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => onStartCreateGuide(axis, e)}
        title={axis === 'h' ? 'Drag down to create a horizontal guide' : 'Drag right to create a vertical guide'}
        className={`block shrink-0 touch-none ${
          axis === 'h' ? 'cursor-ns-resize' : 'cursor-ew-resize'
        }`}
      />
      <div
        ref={cursorLineRef}
        className={`pointer-events-none absolute top-0 left-0 bg-slate-900 dark:bg-[#e6e6e6] opacity-0 ${
          axis === 'h' ? 'w-px h-full' : 'h-px w-full'
        }`}
        style={{ willChange: 'transform' }}
      />
    </div>
  );
});

interface RulerCornerProps {
  unit: DimensionUnit;
  onChangeUnit: (next: DimensionUnit) => void;
}

export const RulerCorner: React.FC<RulerCornerProps> = ({ unit, onChangeUnit }) => {
  const handleCycle = () => {
    const idx = UNIT_ORDER.indexOf(unit);
    onChangeUnit(UNIT_ORDER[(idx + 1) % UNIT_ORDER.length]);
  };

  return (
    <button
      type="button"
      onClick={handleCycle}
      title={`Ruler unit: ${unit.toUpperCase()} (click to switch px / cm / mm / in)`}
      className="w-[18px] h-[18px] shrink-0 flex items-center justify-center bg-slate-200 dark:bg-[#383838] border-r border-b border-slate-400 dark:border-[#1e1e1e] text-[8px] font-medium uppercase text-slate-600 dark:text-[#9c9c9c] hover:text-slate-900 dark:hover:text-white hover:bg-slate-300 dark:hover:bg-[#484848] cursor-pointer select-none"
    >
      {unit}
    </button>
  );
};

interface GuidesOverlayProps {
  guides: GuideLine[];
  originX: number;
  originY: number;
  zoom: number;
  dpi: number;
  unit: DimensionUnit;
  draggingGuide: {
    id: string;
    axis: 'h' | 'v';
    position: number;
    clientX: number;
    clientY: number;
    viewportLeft: number;
    viewportTop: number;
  } | null;
  onStartMoveGuide: (guide: GuideLine, e: React.PointerEvent) => void;
}

export const GuidesOverlay: React.FC<GuidesOverlayProps> = ({
  guides,
  originX,
  originY,
  zoom,
  dpi,
  unit,
  draggingGuide,
  onStartMoveGuide,
}) => {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {guides.map((g) => {
        const isDraggingThis = draggingGuide?.id === g.id;
        const posPx = isDraggingThis ? draggingGuide.position : g.position;
        if (g.axis === 'v') {
          const left = originX + posPx * zoom;
          return (
            <div
              key={g.id}
              onPointerDown={(e) => {
                e.stopPropagation();
                onStartMoveGuide(g, e);
              }}
              style={{ left: Math.round(left) - 3 }}
              className="pointer-events-auto absolute top-0 bottom-0 w-[7px] cursor-ew-resize group flex justify-center touch-none"
            >
              <div
                className={`w-px h-full transition-colors ${
                  isDraggingThis
                    ? 'bg-[#e5e5e5]'
                    : 'bg-[#42e6e6] group-hover:bg-[#8cfafa]'
                }`}
              />
            </div>
          );
        }
        const top = originY + posPx * zoom;
        return (
          <div
            key={g.id}
            onPointerDown={(e) => {
              e.stopPropagation();
              onStartMoveGuide(g, e);
            }}
            style={{ top: Math.round(top) - 3 }}
            className="pointer-events-auto absolute left-0 right-0 h-[7px] cursor-ns-resize group flex items-center touch-none"
          >
            <div
              className={`h-px w-full transition-colors ${
                isDraggingThis
                  ? 'bg-[#e5e5e5]'
                  : 'bg-[#42e6e6] group-hover:bg-[#8cfafa]'
              }`}
            />
          </div>
        );
      })}

      {/* Newly dragged guide (before it is in saved guides list) */}
      {draggingGuide && !guides.some((g) => g.id === draggingGuide.id) && (
        draggingGuide.axis === 'v' ? (
          <div
            style={{ left: Math.round(originX + draggingGuide.position * zoom) }}
            className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#e5e5e5]"
          />
        ) : (
          <div
            style={{ top: Math.round(originY + draggingGuide.position * zoom) }}
            className="pointer-events-none absolute left-0 right-0 h-px bg-[#e5e5e5]"
          />
        )
      )}

      {/* Photoshop-style floating coordinate tooltip while dragging */}
      {draggingGuide && (
        <div
          style={{
            left: Math.max(8, draggingGuide.clientX - draggingGuide.viewportLeft + 14),
            top: Math.max(8, draggingGuide.clientY - draggingGuide.viewportTop + 14),
          }}
          className="pointer-events-none absolute px-2 py-[3px] rounded-[2px] bg-[#1c1c1c]/95 border border-[#4a4a4a] text-[#f2f2f2] text-[11px] font-normal tabular-nums shadow-lg whitespace-nowrap"
        >
          {draggingGuide.axis === 'v' ? 'X' : 'Y'} : {formatGuideCoord(draggingGuide.position, unit, dpi)}
        </div>
      )}
    </div>
  );
};
