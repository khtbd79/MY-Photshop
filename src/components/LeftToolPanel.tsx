import React, { useEffect, useRef, useState } from 'react';
import {
  Move,
  Crop,
  Scaling,
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  Paintbrush,
  Eraser,
  Pipette,
} from 'lucide-react';
import type { HealingMode, MarqueeMode, ToolId, ToningMode } from '../types';
import { HEALING_TOOLS, LEFT_TOOLS, MARQUEE_TOOLS, TONING_TOOLS } from '../tools/toolMeta';

interface LeftToolPanelProps {
  activeTool: ToolId;
  hasImage: boolean;
  onSelectTool: (tool: ToolId) => void;
}

/** Photoshop-style Rectangular Marquee (dashed rectangle) icon */
export const RectMarqueeIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" className={className} aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="14" strokeDasharray="3.2 2.4" />
  </svg>
);

/** Photoshop-style Elliptical Marquee (dashed oval) icon */
export const EllipseMarqueeIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" className={className} aria-hidden="true">
    <ellipse cx="12" cy="12" rx="8.5" ry="6.5" strokeDasharray="3 2.3" />
  </svg>
);

/** Photoshop-style Single Row Marquee icon */
export const SingleRowMarqueeIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
    <line x1="2.5" y1="10.2" x2="21.5" y2="10.2" strokeDasharray="2.8 2.2" />
    <line x1="2.5" y1="13.8" x2="21.5" y2="13.8" strokeDasharray="2.8 2.2" />
  </svg>
);

/** Photoshop-style Single Column Marquee icon */
export const SingleColMarqueeIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
    <line x1="10.2" y1="2.5" x2="10.2" y2="21.5" strokeDasharray="2.8 2.2" />
    <line x1="13.8" y1="2.5" x2="13.8" y2="21.5" strokeDasharray="2.8 2.2" />
  </svg>
);

/** Photoshop-style Spot Healing Brush (bandage with sparkle dots) icon */
export const SpotHealingIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="3.5" y="8.5" width="17" height="7" rx="3.2" transform="rotate(-45 12 12)" fill="currentColor" fillOpacity="0.16" />
    <path d="M9.5 9.5l5 5" strokeWidth="1.4" />
    <circle cx="10.2" cy="12" r="0.85" fill="currentColor" stroke="none" />
    <circle cx="12" cy="10.2" r="0.85" fill="currentColor" stroke="none" />
    <circle cx="13.8" cy="12" r="0.85" fill="currentColor" stroke="none" />
    <circle cx="12" cy="13.8" r="0.85" fill="currentColor" stroke="none" />
    <path d="M5 4v2.5M3.8 5.2H6.2" strokeWidth="1.4" />
  </svg>
);

/** Photoshop-style Healing Brush (clean bandage) icon */
export const HealingBrushIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <rect x="3.5" y="8.5" width="17" height="7" rx="3.2" transform="rotate(-45 12 12)" fill="currentColor" fillOpacity="0.16" />
    <line x1="9.2" y1="9.2" x2="14.8" y2="14.8" strokeWidth="1.2" opacity="0.6" />
    <circle cx="10.5" cy="12" r="0.7" fill="currentColor" stroke="none" />
    <circle cx="12" cy="10.5" r="0.7" fill="currentColor" stroke="none" />
    <circle cx="13.5" cy="12" r="0.7" fill="currentColor" stroke="none" />
    <circle cx="12" cy="13.5" r="0.7" fill="currentColor" stroke="none" />
  </svg>
);

/** Photoshop-style Patch Tool (stitched patch) icon */
export const PatchIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M6.5 8.5c0-1.6 1.3-3 3-3h5c1.7 0 3 1.4 3 3v7c0 1.7-1.3 3-3 3h-5c-1.7 0-3-1.3-3-3z" fill="currentColor" fillOpacity="0.14" strokeDasharray="2.8 2.2" />
    <line x1="5" y1="10" x2="8" y2="10" />
    <line x1="5" y1="14" x2="8" y2="14" />
    <line x1="16" y1="10" x2="19" y2="10" />
    <line x1="16" y1="14" x2="19" y2="14" />
    <line x1="10" y1="4" x2="10" y2="7" />
    <line x1="14" y1="4" x2="14" y2="7" />
  </svg>
);

/** Photoshop-style Content-Aware Move (double crossing arrows) icon */
export const ContentAwareMoveIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M6 16l10-10" />
    <path d="M12.5 6H16v3.5" />
    <path d="M8.5 18.5c1.2 1.2 3.2 1.2 4.4 0l2.8-2.8" />
    <path d="M15.7 18.5v-2.8h-2.8" />
    <path d="M5.5 11.5L8.3 8.7c1.2-1.2 3.2-1.2 4.4 0" strokeDasharray="2.4 2" />
  </svg>
);

/** Photoshop-style Red Eye (eye with crosshair plus) icon */
export const RedEyeIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d="M3 13.5c2.4-4 5.8-6 9.5-6s7.1 2 9.5 6c-2.4 4-5.8 6-9.5 6s-7.1-2-9.5-6z" />
    <circle cx="12.5" cy="13.5" r="2.7" fill="currentColor" fillOpacity="0.85" />
    <circle cx="13.4" cy="12.6" r="0.8" fill="#ffffff" stroke="none" />
    <path d="M5.5 3.5v4M3.5 5.5h4" strokeWidth="1.8" />
  </svg>
);

/** Photoshop-style Dodge (lollipop paddle) icon */
export const DodgeIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="15" cy="9" r="5" fill="currentColor" fillOpacity="0.88" />
    <line x1="11.2" y1="12.8" x2="4.5" y2="19.5" strokeWidth="2.4" />
  </svg>
);

/** Photoshop-style Burn (pinched hand / flame) icon */
export const BurnIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.2 3.2c-1.8 0-3.2 1.2-3.4 3-.2 1.2-.8 2.2-1.9 2.7-1.7.8-2.9 2.6-2.9 4.7 0 3.7 2.9 6.6 6.8 6.6 4.2 0 7.7-2.8 7.7-6.9 0-2.5-1.2-4.6-3-5.9.1-.8 0-1.6-.4-2.3-.5-1.2-1.6-1.9-2.9-1.9zm.4 3.4c.5 0 .8.4.7 1-.2.8-.6 1.4-1.3 1.7-.9.4-1.8.3-2.6-.1.5-.8.8-1.5 1-2.1.2-.3.5-.5.9-.5h1.3zm-1.8 6.1a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z" />
  </svg>
);

/** Photoshop-style Sponge (textured oval) icon */
export const SpongeIcon: React.FC<{ className?: string }> = ({ className = 'w-[15px] h-[15px]' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
    <path d="M5.5 14.5c-1.2-2.6.5-6.8 4.4-8.7 3.9-1.9 7.8-1.1 9 1.6 1.2 2.6-.5 6.8-4.4 8.7-3.9 1.9-7.8 1.1-9-1.6z" fill="currentColor" fillOpacity="0.18" />
    <circle cx="9.5" cy="10.2" r="1" fill="currentColor" stroke="none" />
    <circle cx="13.8" cy="8.7" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="15.2" cy="12" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="11.2" cy="13.4" r="1" fill="currentColor" stroke="none" />
    <circle cx="7.8" cy="13.2" r="0.75" fill="currentColor" stroke="none" />
  </svg>
);

const TOOL_ICONS: Record<ToolId, React.ComponentType<{ className?: string }>> = {
  move: Move,
  rectMarquee: RectMarqueeIcon,
  ellipseMarquee: EllipseMarqueeIcon,
  singleRowMarquee: SingleRowMarqueeIcon,
  singleColMarquee: SingleColMarqueeIcon,
  crop: Crop,
  resize: Scaling,
  rotate: RotateCw,
  flipH: FlipHorizontal,
  flipV: FlipVertical,
  spotHealing: SpotHealingIcon,
  healingBrush: HealingBrushIcon,
  patch: PatchIcon,
  contentAwareMove: ContentAwareMoveIcon,
  redEye: RedEyeIcon,
  brush: Paintbrush,
  eraser: Eraser,
  dodge: DodgeIcon,
  burn: BurnIcon,
  sponge: SpongeIcon,
  colorPicker: Pipette,
};

const MARQUEE_SHORT_LABELS: Record<MarqueeMode, string> = {
  rectMarquee: 'Marquee',
  ellipseMarquee: 'Ellipse',
  singleRowMarquee: 'Row',
  singleColMarquee: 'Column',
};

const HEALING_SHORT_LABELS: Record<HealingMode, string> = {
  spotHealing: 'Spot',
  healingBrush: 'Heal',
  patch: 'Patch',
  contentAwareMove: 'Move+',
  redEye: 'Red Eye',
};

const TONING_SHORT_LABELS: Record<ToningMode, string> = {
  dodge: 'Dodge',
  burn: 'Burn',
  sponge: 'Sponge',
};

const isMarqueeTool = (t: ToolId): t is MarqueeMode =>
  t === 'rectMarquee' || t === 'ellipseMarquee' || t === 'singleRowMarquee' || t === 'singleColMarquee';

const isHealingTool = (t: ToolId): t is HealingMode =>
  t === 'spotHealing' || t === 'healingBrush' || t === 'patch' || t === 'contentAwareMove' || t === 'redEye';

const isToningTool = (t: ToolId): t is ToningMode => t === 'dodge' || t === 'burn' || t === 'sponge';

type GroupKind = 'marquee' | 'healing' | 'toning';
type OpenFlyout = { kind: GroupKind; top: number; left: number } | null;

export const LeftToolPanel: React.FC<LeftToolPanelProps> = React.memo(({ activeTool, hasImage, onSelectTool }) => {
  const [lastMarqueeTool, setLastMarqueeTool] = useState<MarqueeMode>('rectMarquee');
  const [lastHealingTool, setLastHealingTool] = useState<HealingMode>('spotHealing');
  const [lastToningTool, setLastToningTool] = useState<ToningMode>('burn');
  const [flyout, setFlyout] = useState<OpenFlyout>(null);

  const marqueeBtnRef = useRef<HTMLButtonElement | null>(null);
  const healingBtnRef = useRef<HTMLButtonElement | null>(null);
  const toningBtnRef = useRef<HTMLButtonElement | null>(null);
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const heldOpenRef = useRef(false);

  useEffect(() => {
    if (isMarqueeTool(activeTool)) setLastMarqueeTool(activeTool);
    if (isHealingTool(activeTool)) setLastHealingTool(activeTool);
    if (isToningTool(activeTool)) setLastToningTool(activeTool);
  }, [activeTool]);

  useEffect(() => {
    if (!flyout) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        flyoutRef.current?.contains(target) ||
        marqueeBtnRef.current?.contains(target) ||
        healingBtnRef.current?.contains(target) ||
        toningBtnRef.current?.contains(target)
      ) {
        return;
      }
      setFlyout(null);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFlyout(null);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [flyout]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  const openFlyoutFor = (kind: GroupKind) => {
    const el =
      kind === 'marquee'
        ? marqueeBtnRef.current
        : kind === 'healing'
        ? healingBtnRef.current
        : toningBtnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setFlyout({ kind, top: rect.top, left: rect.right + 4 });
  };

  const clearHoldTimer = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const renderGroupButton = (kind: GroupKind) => {
    const currentSub: ToolId =
      kind === 'marquee' ? lastMarqueeTool : kind === 'healing' ? lastHealingTool : lastToningTool;
    const Icon = TOOL_ICONS[currentSub];
    const isActive =
      kind === 'marquee'
        ? isMarqueeTool(activeTool)
        : kind === 'healing'
        ? isHealingTool(activeTool)
        : isToningTool(activeTool);
    const isOpen = flyout?.kind === kind;
    const isDisabled = !hasImage;
    const meta =
      kind === 'marquee'
        ? MARQUEE_TOOLS.find((t) => t.id === lastMarqueeTool) || MARQUEE_TOOLS[0]
        : kind === 'healing'
        ? HEALING_TOOLS.find((t) => t.id === lastHealingTool) || HEALING_TOOLS[0]
        : TONING_TOOLS.find((t) => t.id === lastToningTool) || TONING_TOOLS[1];
    const shortLabel =
      kind === 'marquee'
        ? MARQUEE_SHORT_LABELS[lastMarqueeTool]
        : kind === 'healing'
        ? HEALING_SHORT_LABELS[lastHealingTool]
        : TONING_SHORT_LABELS[lastToningTool];
    const groupTip =
      kind === 'marquee'
        ? `${meta.label}${meta.shortcut ? ` (${meta.shortcut})` : ''} — Right-click or hold for Rectangular, Elliptical, Single Row & Column Marquee`
        : kind === 'healing'
        ? `${meta.label} (${meta.shortcut}) — Right-click or hold for Spot Healing, Healing Brush, Patch, Content-Aware Move, Red Eye`
        : `${meta.label} (${meta.shortcut}) — Right-click or hold for Dodge, Burn, Sponge`;

    return (
      <div key={`${kind}-group`} className="relative flex flex-col items-center">
        <button
          ref={kind === 'marquee' ? marqueeBtnRef : kind === 'healing' ? healingBtnRef : toningBtnRef}
          onClick={(e) => {
            if (heldOpenRef.current) {
              heldOpenRef.current = false;
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            const clickedCorner = e.clientX > rect.right - 15 && e.clientY > rect.bottom - 15;
            if (clickedCorner) {
              if (isOpen) setFlyout(null);
              else openFlyoutFor(kind);
              return;
            }
            if (isActive && !isOpen) {
              openFlyoutFor(kind);
            } else {
              setFlyout(null);
            }
            onSelectTool(currentSub);
          }}
          onContextMenu={(e) => {
            if (isDisabled) return;
            e.preventDefault();
            openFlyoutFor(kind);
          }}
          onPointerDown={() => {
            if (isDisabled) return;
            heldOpenRef.current = false;
            clearHoldTimer();
            holdTimerRef.current = window.setTimeout(() => {
              heldOpenRef.current = true;
              openFlyoutFor(kind);
            }, 260);
          }}
          onPointerUp={clearHoldTimer}
          onPointerLeave={clearHoldTimer}
          disabled={isDisabled}
          title={groupTip}
          className={`relative w-[58px] py-1.5 rounded-[2px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${
            isActive || isOpen
              ? 'bg-[#1f1f1f] text-white'
              : 'text-slate-600 dark:text-[#cfcfcf] hover:bg-slate-200 dark:hover:bg-[#3f3f3f] hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Icon className="w-[15px] h-[15px]" />
          <span className="text-[11px] leading-tight font-normal whitespace-nowrap">{shortLabel}</span>
          {/* Photoshop-style flyout corner triangle */}
          <svg
            viewBox="0 0 6 6"
            className="absolute right-[3px] bottom-[3px] w-[5px] h-[5px] opacity-80"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M6 0L6 6L0 6Z" />
          </svg>
        </button>
      </div>
    );
  };

  const flyoutItems =
    flyout?.kind === 'marquee' ? MARQUEE_TOOLS : flyout?.kind === 'healing' ? HEALING_TOOLS : TONING_TOOLS;
  const flyoutSelectedId: ToolId =
    flyout?.kind === 'marquee' ? lastMarqueeTool : flyout?.kind === 'healing' ? lastHealingTool : lastToningTool;
  const flyoutWidth =
    flyout?.kind === 'marquee' || flyout?.kind === 'healing' ? 'w-[228px]' : 'w-[166px]';

  return (
    <aside
      aria-label="Tools"
      className="w-[70px] bg-slate-100 dark:bg-[#323232] border-r border-slate-300 dark:border-[#1f1f1f] flex flex-col items-center py-2 gap-0.5 overflow-y-auto studio-scroll shrink-0 select-none"
    >
      {LEFT_TOOLS.map((tool) => {
        if (tool.id === 'rectMarquee') return renderGroupButton('marquee');
        if (tool.id === 'spotHealing') return renderGroupButton('healing');
        if (tool.id === 'burn') return renderGroupButton('toning');

        const Icon = TOOL_ICONS[tool.id];
        const isActive = activeTool === tool.id && tool.actionType === 'mode';
        const isDisabled = !hasImage;

        return (
          <button
            key={tool.id}
            onClick={() => {
              setFlyout(null);
              onSelectTool(tool.id);
            }}
            disabled={isDisabled}
            title={`${tool.label}${tool.shortcut ? ` (${tool.shortcut})` : ''} — ${tool.description}`}
            className={`w-[58px] py-1.5 rounded-[2px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${
              isActive
                ? 'bg-[#1f1f1f] text-white'
                : 'text-slate-600 dark:text-[#cfcfcf] hover:bg-slate-200 dark:hover:bg-[#3f3f3f] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Icon className="w-[15px] h-[15px]" />
            <span className="text-[11px] leading-tight font-normal whitespace-nowrap">{tool.label}</span>
          </button>
        );
      })}

      {/* Photoshop-style Flyout Menu for Marquee (M), Healing (J), and Toning (O) tool groups */}
      {flyout && (
        <div
          ref={flyoutRef}
          role="menu"
          aria-label={
            flyout.kind === 'marquee'
              ? 'Marquee Tools'
              : flyout.kind === 'healing'
              ? 'Healing Tools'
              : 'Toning Tools'
          }
          style={{ top: flyout.top, left: flyout.left }}
          className={`fixed z-50 ${flyoutWidth} py-1 rounded-[2px] bg-[#2f2f2f] border border-[#1a1a1a] shadow-[0_8px_24px_rgba(0,0,0,0.55)] text-[#e5e5e5] select-none`}
        >
          {flyoutItems.map((item) => {
            const ItemIcon = TOOL_ICONS[item.id];
            const selected = item.id === flyoutSelectedId;
            return (
              <button
                key={item.id}
                role="menuitem"
                onClick={() => {
                  if (flyout.kind === 'marquee') setLastMarqueeTool(item.id as MarqueeMode);
                  else if (flyout.kind === 'healing') setLastHealingTool(item.id as HealingMode);
                  else setLastToningTool(item.id as ToningMode);
                  onSelectTool(item.id);
                  setFlyout(null);
                }}
                className={`w-full px-2.5 py-[6px] flex items-center justify-between gap-2 text-[12px] leading-none cursor-pointer transition-colors ${
                  selected ? 'bg-[#464646] text-white' : 'hover:bg-[#3f3f3f] text-[#dcdcdc]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-2 flex items-center justify-center shrink-0">
                    {selected && <span className="w-[4px] h-[4px] rounded-full bg-white" />}
                  </span>
                  <ItemIcon className="w-[14px] h-[14px] shrink-0" />
                  <span className="whitespace-nowrap truncate">{item.label}</span>
                </span>
                <span className="text-[11px] text-[#a6a6a6] font-normal shrink-0">{item.shortcut || ''}</span>
              </button>
            );
          })}
        </div>
      )}
    </aside>
  );
});
