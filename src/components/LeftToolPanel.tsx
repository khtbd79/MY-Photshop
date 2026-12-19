import React from 'react';
import {
  Move,
  Crop,
  Scaling,
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  Paintbrush,
  Eraser,
  Type,
  Shapes,
  Pipette,
  Sparkles,
} from 'lucide-react';
import type { ToolId } from '../types';
import { LEFT_TOOLS } from '../tools/toolMeta';

interface LeftToolPanelProps {
  activeTool: ToolId;
  hasImage: boolean;
  onSelectTool: (tool: ToolId) => void;
}

const TOOL_ICONS: Record<ToolId, React.ComponentType<{ className?: string }>> = {
  move: Move,
  crop: Crop,
  resize: Scaling,
  rotate: RotateCw,
  flipH: FlipHorizontal,
  flipV: FlipVertical,
  brush: Paintbrush,
  eraser: Eraser,
  text: Type,
  shape: Shapes,
  colorPicker: Pipette,
  highpass: Sparkles,
};

export const LeftToolPanel: React.FC<LeftToolPanelProps> = ({ activeTool, hasImage, onSelectTool }) => {
  return (
    <aside
      aria-label="Tools"
      className="w-[70px] bg-slate-100 dark:bg-[#323232] border-r border-slate-300 dark:border-[#1f1f1f] flex flex-col items-center py-2 gap-0.5 overflow-y-auto studio-scroll shrink-0 select-none"
    >
      {LEFT_TOOLS.map((tool) => {
        const Icon = TOOL_ICONS[tool.id];
        const isActive = activeTool === tool.id && tool.actionType === 'mode';
        const isDisabled = !hasImage && tool.id !== 'highpass';

        return (
          <button
            key={tool.id}
            onClick={() => onSelectTool(tool.id)}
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
    </aside>
  );
};
