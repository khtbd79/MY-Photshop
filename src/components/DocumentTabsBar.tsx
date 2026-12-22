import React from 'react';
import { X } from 'lucide-react';
import type { ColorMode } from './TopToolbar';

export interface DocumentTabItem {
  id: string;
  fileName: string;
  zoom: number;
  colorMode: ColorMode;
  isDirty: boolean;
}

interface DocumentTabsBarProps {
  tabs: DocumentTabItem[];
  activeId: string | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
}

export const DocumentTabsBar: React.FC<DocumentTabsBarProps> = React.memo(({
  tabs,
  activeId,
  onSelectTab,
  onCloseTab,
}) => {
  if (tabs.length === 0) return null;

  return (
    <div
      role="tablist"
      aria-label="Open documents"
      className="h-[26px] w-full flex items-end bg-slate-200 dark:bg-[#282828] border-b border-slate-300 dark:border-[#1c1c1c] overflow-x-auto overflow-y-hidden shrink-0 select-none"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeId;
        const modeLabel = tab.colorMode === 'cmyk' ? 'CMYK/8' : 'RGB/8';
        const title = `${tab.fileName} @ ${Math.round(tab.zoom * 100)}% (${modeLabel})${tab.isDirty ? ' *' : ''}`;

        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelectTab(tab.id)}
            onAuxClick={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                onCloseTab(tab.id);
              }
            }}
            title={title}
            className={`group h-full flex items-center gap-2.5 pl-3 pr-2 border-r border-slate-300 dark:border-[#1c1c1c] text-[11px] font-normal whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              isActive
                ? 'bg-slate-50 dark:bg-[#464646] text-slate-900 dark:text-[#f2f2f2]'
                : 'bg-slate-200/90 dark:bg-[#2d2d2d] text-slate-600 dark:text-[#a8a8a8] hover:bg-slate-100 dark:hover:bg-[#383838] hover:text-slate-900 dark:hover:text-[#e5e5e5]'
            }`}
          >
            <span className="truncate max-w-[240px] tabular-nums">{title}</span>
            <button
              type="button"
              aria-label={`Close ${tab.fileName}`}
              title={`Close ${tab.fileName}`}
              onClick={(e) => {
                e.stopPropagation();
                onCloseTab(tab.id);
              }}
              className={`w-4 h-4 rounded-[2px] flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                isActive
                  ? 'text-slate-500 dark:text-[#c8c8c8] hover:bg-slate-300/70 dark:hover:bg-[#5c5c5c] hover:text-slate-900 dark:hover:text-white'
                  : 'text-slate-500 dark:text-[#8c8c8c] hover:bg-slate-300/70 dark:hover:bg-[#4a4a4a] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
});
