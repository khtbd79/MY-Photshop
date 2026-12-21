import React from 'react';
import type { StudioMode, ToolId } from '../types';
import { LEFT_TOOLS } from '../tools/toolMeta';
import { fromPixels, getShortFormatLabel } from '../image-engine/units';
import { hexToRgb } from '../image-engine/background';
import { rgbToCmyk } from '../image-engine/filters';

interface StatusBarProps {
  studioMode: StudioMode;
  colorMode: 'rgb' | 'cmyk';
  width: number;
  height: number;
  dpi: number;
  zoom: number;
  activeTool: ToolId;
  mimeType: string;
  fileName: string;
  cursorPos: { x: number; y: number } | null;
  sampledHex: string | null;
  hasImage: boolean;
  statusMessage?: string | null;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  studioMode,
  colorMode,
  width,
  height,
  dpi,
  zoom,
  activeTool,
  mimeType,
  fileName,
  cursorPos,
  sampledHex,
  hasImage,
  statusMessage,
}) => {
  const toolLabel =
    studioMode === 'editor'
      ? LEFT_TOOLS.find((t) => t.id === activeTool)?.label || 'Move'
      : studioMode === 'passport'
      ? 'Passport photo'
      : studioMode === 'highpass'
      ? 'High Pass Photo'
      : studioMode === 'cameraraw'
      ? 'Camera Raw'
      : studioMode === 'ai'
      ? 'BG Remove'
      : 'Image Upgrade';

  const wMm = hasImage ? fromPixels(width, 'mm', dpi) : 0;
  const hMm = hasImage ? fromPixels(height, 'mm', dpi) : 0;
  const sampledCmyk = sampledHex ? (() => {
    const rgb = hexToRgb(sampledHex);
    return rgbToCmyk(rgb.r, rgb.g, rgb.b);
  })() : null;

  return (
    <footer className="h-[26px] bg-slate-100 dark:bg-[#2a2a2a] border-t border-slate-300 dark:border-[#1f1f1f] px-3 flex items-center justify-between text-[11px] font-normal text-slate-600 dark:text-[#bdbdbd] select-none shrink-0">
      <div className="flex items-center gap-2 min-w-0 truncate">
        {hasImage ? (
          <>
            <span className="text-slate-800 dark:text-[#e2e2e2] truncate max-w-[180px]">{fileName}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {width} × {height} px ({wMm} × {hMm} mm @ {dpi} DPI)
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-medium text-slate-800 dark:text-[#e6e6e6]">
              {colorMode.toUpperCase()}/8
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{getShortFormatLabel(mimeType)}</span>
          </>
        ) : (
          <span>No document open</span>
        )}
        {statusMessage && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-blue-600 dark:text-[#66b8ff] truncate">{statusMessage}</span>
          </>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {sampledHex && (
          <>
            <span className="flex items-center gap-1 tabular-nums">
              <span
                className="w-2.5 h-2.5 rounded-[1px] border border-slate-400 dark:border-[#555] inline-block"
                style={{ backgroundColor: sampledHex }}
              />
              {colorMode === 'cmyk' && sampledCmyk
                ? `C${sampledCmyk.c} M${sampledCmyk.m} Y${sampledCmyk.y} K${sampledCmyk.k}`
                : sampledHex}
            </span>
            <span aria-hidden="true">·</span>
          </>
        )}
        {cursorPos && hasImage && studioMode === 'editor' && (
          <>
            <span className="tabular-nums">
              X {cursorPos.x}, Y {cursorPos.y}
            </span>
            <span aria-hidden="true">·</span>
          </>
        )}
        <span className="text-slate-700 dark:text-[#dcdcdc]">{toolLabel}</span>
        {studioMode === 'editor' && hasImage && (
          <>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{Math.round(zoom * 100)}%</span>
          </>
        )}
      </div>
    </footer>
  );
};
