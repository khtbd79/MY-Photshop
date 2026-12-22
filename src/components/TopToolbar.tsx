import React, { useEffect, useRef, useState } from 'react';
import {
  FilePlus2,
  FolderOpen,
  Save,
  Download,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Printer,
  Settings,
  Check,
  ChevronRight,
} from 'lucide-react';
import type { StudioMode, ToolId } from '../types';
import type { AdjustmentDialogKind } from '../image-engine/adjustments';
import type { FilterDialogKind } from '../image-engine/proFilters';

export type ColorMode = 'rgb' | 'cmyk';

interface TopToolbarProps {
  studioMode: StudioMode;
  colorMode: ColorMode;
  onChangeMode: (mode: StudioMode) => void;
  hasImage: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasOverlays: boolean;
  zoom: number;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onRevert: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onFill: () => void;
  canPaste: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  onActualSize: () => void;
  onPrint: () => void;
  onOpenSettings: () => void;
  onOpenConverter: () => void;
  onOpenDocResize: () => void;
  onSelectTool: (tool: ToolId) => void;
  onChangeColorMode: (mode: ColorMode) => void;
  onOpenResize: () => void;
  onRotate: () => void;
  onRotateCCW: () => void;
  onRotate180: () => void;
  onOpenArbitraryRotate: () => void;
  onFlipH: () => void;
  onFlipV: () => void;
  onFlattenOverlays: () => void;
  onOpenAdjustment: (kind: AdjustmentDialogKind) => void;
  onOpenFilter: (kind: FilterDialogKind) => void;
  showRulers: boolean;
  hasGuides: boolean;
  onToggleRulers: () => void;
  onClearGuides: () => void;
  onToggleTheme: () => void;
}

interface MenuEntry {
  label?: string;
  shortcut?: string;
  disabled?: boolean;
  separator?: boolean;
  checked?: boolean;
  children?: MenuEntry[];
  onClick?: () => void;
}

const STUDIO_MODES: Array<{ id: StudioMode; label: string }> = [
  { id: 'editor', label: 'Editor' },
  { id: 'passport', label: 'Passport photo' },
  { id: 'cameraraw', label: 'Camera Raw' },
  { id: 'ai', label: 'BG Remove' },
  { id: 'upgrade', label: 'Image Upgrade' },
];

export const TopToolbar: React.FC<TopToolbarProps> = React.memo(({
  studioMode,
  colorMode,
  onChangeMode,
  hasImage,
  canUndo,
  canRedo,
  hasOverlays,
  zoom,
  onNew,
  onOpen,
  onSave,
  onSaveAs,
  onRevert,
  onUndo,
  onRedo,
  onCut,
  onCopy,
  onPaste,
  onFill,
  canPaste,
  onZoomIn,
  onZoomOut,
  onFit,
  onActualSize,
  onPrint,
  onOpenSettings,
  onOpenConverter,
  onOpenDocResize,
  onSelectTool,
  onChangeColorMode,
  onOpenResize,
  onRotate,
  onRotateCCW,
  onRotate180,
  onOpenArbitraryRotate,
  onFlipH,
  onFlipV,
  onFlattenOverlays,
  onOpenAdjustment,
  onOpenFilter,
  showRulers,
  hasGuides,
  onToggleRulers,
  onClearGuides,
  onToggleTheme,
}) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);
  const menuBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setOpenSubmenu(null);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setOpenSubmenu(null);
      }
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', esc);
    };
  }, []);

  const closeAll = () => {
    setOpenMenu(null);
    setOpenSubmenu(null);
  };

  const menus: Array<{ id: string; label: string; items: MenuEntry[] }> = [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'New...', shortcut: 'Ctrl+N', onClick: onNew },
        { label: 'Open...', shortcut: 'Ctrl+O', onClick: onOpen },
        { separator: true },
        { label: 'Save', shortcut: 'Ctrl+S', disabled: !hasImage, onClick: onSave },
        { label: 'Save As...', shortcut: 'Shift+Ctrl+S', disabled: !hasImage, onClick: onSaveAs },
        { label: 'Revert', shortcut: 'F12', disabled: !hasImage, onClick: onRevert },
        { separator: true },
        { label: 'Passport Photo Maker', onClick: () => onChangeMode('passport') },
        { separator: true },
        { label: 'Print...', shortcut: 'Ctrl+P', disabled: !hasImage && studioMode === 'editor', onClick: onPrint },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: 'Ctrl+Z', disabled: !canUndo, onClick: onUndo },
        { label: 'Redo', shortcut: 'Shift+Ctrl+Z', disabled: !canRedo, onClick: onRedo },
        { separator: true },
        { label: 'Cut', shortcut: 'Ctrl+X', disabled: !hasImage, onClick: onCut },
        { label: 'Copy', shortcut: 'Ctrl+C', disabled: !hasImage, onClick: onCopy },
        { label: 'Paste', shortcut: 'Ctrl+V', disabled: !canPaste && !hasImage, onClick: onPaste },
        { separator: true },
        { label: 'Fill...', shortcut: 'Shift+F5', disabled: !hasImage, onClick: onFill },
      ],
    },
    {
      id: 'image',
      label: 'Image',
      items: [
        {
          label: 'Mode',
          children: [
            {
              label: 'RGB Color',
              checked: colorMode === 'rgb',
              disabled: !hasImage,
              onClick: () => onChangeColorMode('rgb'),
            },
            {
              label: 'CMYK Color',
              checked: colorMode === 'cmyk',
              disabled: !hasImage,
              onClick: () => onChangeColorMode('cmyk'),
            },
          ],
        },
        {
          label: 'Adjustments',
          children: [
            { label: 'Brightness/Contrast...', disabled: !hasImage, onClick: () => onOpenAdjustment('brightnessContrast') },
            { label: 'Levels...', shortcut: 'Ctrl+L', disabled: !hasImage, onClick: () => onOpenAdjustment('levels') },
            { label: 'Curves...', shortcut: 'Ctrl+M', disabled: !hasImage, onClick: () => onOpenAdjustment('curves') },
            { label: 'Hue/Saturation...', shortcut: 'Ctrl+U', disabled: !hasImage, onClick: () => onOpenAdjustment('hueSaturation') },
            { label: 'Color Balance...', shortcut: 'Ctrl+B', disabled: !hasImage, onClick: () => onOpenAdjustment('colorBalance') },
            { label: 'Black & White...', shortcut: 'Alt+Shift+Ctrl+B', disabled: !hasImage, onClick: () => onOpenAdjustment('blackWhite') },
            { label: 'Selective Color...', disabled: !hasImage, onClick: () => onOpenAdjustment('selectiveColor') },
          ],
        },
        { separator: true },
        { label: 'Image Size...', shortcut: 'Alt+Ctrl+I', disabled: !hasImage, onClick: onOpenResize },
        {
          label: 'Image Rotation',
          children: [
            { label: '180°', disabled: !hasImage, onClick: onRotate180 },
            { label: '90° Clockwise', shortcut: 'R', disabled: !hasImage, onClick: onRotate },
            { label: '90° Counter Clockwise', disabled: !hasImage, onClick: onRotateCCW },
            { label: 'Arbitrary...', disabled: !hasImage, onClick: onOpenArbitraryRotate },
            { separator: true },
            { label: 'Flip Canvas Horizontal', disabled: !hasImage, onClick: onFlipH },
            { label: 'Flip Canvas Vertical', disabled: !hasImage, onClick: onFlipV },
          ],
        },
      ],
    },
    {
      id: 'filter',
      label: 'Filter',
      items: [
        { label: 'Camera Raw Filter...', shortcut: 'Shift+Ctrl+A', disabled: !hasImage, onClick: () => onOpenFilter('cameraRaw') },
        { separator: true },
        {
          label: 'Blur',
          children: [
            { label: 'Gaussian Blur...', disabled: !hasImage, onClick: () => onOpenFilter('gaussianBlur') },
            { label: 'Box Blur...', disabled: !hasImage, onClick: () => onOpenFilter('boxBlur') },
            { label: 'Surface Blur...', disabled: !hasImage, onClick: () => onOpenFilter('surfaceBlur') },
          ],
        },
        {
          label: 'Other',
          children: [
            { label: 'High Pass...', disabled: !hasImage, onClick: () => onOpenFilter('highPass') },
            { label: 'Minimum...', disabled: !hasImage, onClick: () => onOpenFilter('minimum') },
            { label: 'Maximum...', disabled: !hasImage, onClick: () => onOpenFilter('maximum') },
            { label: 'Offset...', disabled: !hasImage, onClick: () => onOpenFilter('offset') },
          ],
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        { label: 'Zoom In', shortcut: 'Ctrl++', disabled: !hasImage, onClick: onZoomIn },
        { label: 'Zoom Out', shortcut: 'Ctrl+-', disabled: !hasImage, onClick: onZoomOut },
        { label: 'Fit on Screen', shortcut: 'Ctrl+0', disabled: !hasImage, onClick: onFit },
        { label: '100% Actual Pixels', disabled: !hasImage, onClick: onActualSize },
        { separator: true },
        { label: 'Rulers', shortcut: 'Ctrl+R', checked: showRulers, onClick: onToggleRulers },
        { label: 'Clear Guides', disabled: !hasGuides, onClick: onClearGuides },
        { separator: true },
        { label: 'Toggle Dark / Light Theme', onClick: onToggleTheme },
      ],
    },
    {
      id: 'window',
      label: 'Window',
      items: [
        { label: 'Photo Editor', onClick: () => onChangeMode('editor') },
        { label: 'Passport photo', onClick: () => onChangeMode('passport') },
        { label: 'High Pass Photo', onClick: () => onChangeMode('highpass') },
        { label: 'Camera Raw', onClick: () => onChangeMode('cameraraw') },
        { label: 'BG Remove', onClick: () => onChangeMode('ai') },
        { label: 'Image Upgrade', onClick: () => onChangeMode('upgrade') },
        { separator: true },
        { label: 'Settings...', onClick: onOpenSettings },
      ],
    },
  ];

  const iconBtnClass =
    'flex items-center gap-1 px-2 py-1 rounded-xs text-[12px] font-normal text-slate-700 dark:text-[#d8d8d8] hover:bg-slate-200 dark:hover:bg-[#3f3f3f] disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  const renderMenuList = (entries: MenuEntry[], isSubmenu = false) => (
    <div
      className={`${
        isSubmenu ? 'min-w-[216px]' : 'min-w-[228px]'
      } py-1 bg-[#f2f2f2] border border-[#9e9e9e] shadow-[0_6px_18px_rgba(0,0,0,0.35)] text-[#1e1e1e]`}
    >
      {entries.map((item, idx) => {
        if (item.separator) {
          return <div key={idx} className="my-1 border-t border-[#d0d0d0]" />;
        }

        const hasChildren = Boolean(item.children && item.children.length > 0);
        const subKey = `${openMenu}:${item.label}`;
        const isSubOpen = hasChildren && openSubmenu === subKey;

        return (
          <div
            key={idx}
            className="relative"
            onMouseEnter={() => {
              if (!isSubmenu) {
                setOpenSubmenu(hasChildren ? subKey : null);
              }
            }}
          >
            <button
              disabled={item.disabled}
              onClick={() => {
                if (hasChildren) {
                  setOpenSubmenu(isSubOpen ? null : subKey);
                  return;
                }
                closeAll();
                item.onClick?.();
              }}
              className={`w-full px-3 py-[3px] flex items-center justify-between gap-5 text-[12px] font-normal leading-[18px] text-left cursor-pointer disabled:text-[#8c8c8c] disabled:hover:bg-transparent disabled:hover:text-[#8c8c8c] disabled:cursor-default ${
                isSubOpen ? 'bg-[#0078d7] text-white' : 'hover:bg-[#0078d7] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-3 inline-flex items-center justify-center shrink-0">
                  {item.checked && <Check className="w-3 h-3" />}
                </span>
                {item.label}
              </span>
              {hasChildren ? (
                <ChevronRight className="w-3.5 h-3.5 opacity-80 shrink-0" />
              ) : item.shortcut ? (
                <span className="text-[11px] font-normal opacity-80 whitespace-nowrap tabular-nums">
                  {item.shortcut}
                </span>
              ) : null}
            </button>

            {isSubOpen && item.children && (
              <div className="absolute left-full -top-1 z-50">
                {renderMenuList(item.children, true)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <header className="bg-slate-100 dark:bg-[#323232] border-b border-slate-300 dark:border-[#1f1f1f] select-none shrink-0 z-30">
      {/* Row 1: Classic Adobe Photoshop Menu Bar */}
      <div
        ref={menuBarRef}
        className="h-6 bg-slate-200/90 dark:bg-[#424242] border-b border-slate-300/80 dark:border-[#2a2a2a] flex items-center px-2 gap-0.5 text-[12px] font-normal"
      >
        <div
          className="w-4 h-4 mr-1.5 rounded-[2px] bg-[#001e36] border border-[#31a8ff] text-[#31a8ff] flex items-center justify-center text-[9px] font-bold leading-none shrink-0"
          title="MY PHOTOSHOP"
        >
          Mp
        </div>

        {menus.map((menu) => {
          const isOpen = openMenu === menu.id;
          return (
            <React.Fragment key={menu.id}>
              {menu.id === 'window' && (
                <>
                  <button
                    onClick={() => {
                      closeAll();
                      onOpenConverter();
                    }}
                    onMouseEnter={() => {
                      if (openMenu) closeAll();
                    }}
                    title="Offline Image Converter (PDF, JPEG, PNG)"
                    className="px-2 py-0.5 text-[12px] font-normal leading-tight rounded-[2px] cursor-pointer whitespace-nowrap transition-colors text-slate-800 dark:text-[#e6e6e6] hover:bg-slate-300/80 dark:hover:bg-[#535353]"
                  >
                    Image Converter
                  </button>
                  <button
                    onClick={() => {
                      closeAll();
                      onOpenDocResize();
                    }}
                    onMouseEnter={() => {
                      if (openMenu) closeAll();
                    }}
                    title="DOC RESIZE — Auto-straighten NID, Passport & Documents"
                    className="px-2 py-0.5 text-[12px] font-normal leading-tight rounded-[2px] cursor-pointer whitespace-nowrap transition-colors text-slate-800 dark:text-[#e6e6e6] hover:bg-slate-300/80 dark:hover:bg-[#535353]"
                  >
                    DOC RESIZE
                  </button>
                </>
              )}
              <div className="relative">
                <button
                  onClick={() => {
                    setOpenMenu(isOpen ? null : menu.id);
                    setOpenSubmenu(null);
                  }}
                  onMouseEnter={() => {
                    if (openMenu && openMenu !== menu.id) {
                      setOpenMenu(menu.id);
                      setOpenSubmenu(null);
                    }
                  }}
                  className={`px-2 py-0.5 text-[12px] font-normal leading-tight rounded-[2px] cursor-pointer whitespace-nowrap transition-colors ${
                    isOpen
                      ? 'bg-[#e6e6e6] dark:bg-[#2a2a2a] text-slate-900 dark:text-white'
                      : 'text-slate-800 dark:text-[#e6e6e6] hover:bg-slate-300/80 dark:hover:bg-[#535353]'
                  }`}
                >
                  {menu.label}
                </button>

                {isOpen && (
                  <div className="absolute left-0 top-full z-50">
                    {renderMenuList(menu.items)}
                  </div>
                )}
              </div>
            </React.Fragment>
          );
        })}

        <span className="ml-auto text-[11px] font-normal text-slate-600 dark:text-[#b5b5b5] pr-1 hidden sm:inline">
          MY PHOTOSHOP
        </span>
      </div>

      {/* Row 2: Compact Studio Options Bar */}
      <div className="h-9 flex items-center justify-between px-2.5 gap-2">
        <div className="flex items-center gap-0.5 min-w-0">
          <button onClick={onNew} title="New Canvas (Ctrl+N)" className={iconBtnClass}>
            <FilePlus2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">New</span>
          </button>
          <button onClick={onOpen} title="Open Image (Ctrl+O)" className={iconBtnClass}>
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Open</span>
          </button>
          <button onClick={onSave} disabled={!hasImage} title="Save (Ctrl+S)" className={iconBtnClass}>
            <Save className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Save</span>
          </button>
          <button onClick={onSaveAs} disabled={!hasImage} title="Save As (Shift+Ctrl+S)" className={iconBtnClass}>
            <Download className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Save As</span>
          </button>

          <div className="h-4 w-px bg-slate-300 dark:bg-[#4a4a4a] mx-1 shrink-0" />

          <button onClick={onUndo} disabled={!canUndo || studioMode !== 'editor'} title="Undo (Ctrl+Z)" className={iconBtnClass}>
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button onClick={onRedo} disabled={!canRedo || studioMode !== 'editor'} title="Redo (Shift+Ctrl+Z)" className={iconBtnClass}>
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <nav
          aria-label="Workspace modes"
          className="flex items-center gap-0.5 p-0.5 rounded-[3px] bg-slate-200 dark:bg-[#252525] border border-slate-300 dark:border-[#444] shrink-0"
        >
          {STUDIO_MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => onChangeMode(m.id)}
              className={`px-2.5 py-[2px] rounded-[2px] text-[12px] font-normal transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                studioMode === m.id
                  ? 'bg-[#2563eb] text-white'
                  : 'text-slate-600 dark:text-[#b8b8b8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-0.5 shrink-0">
          {studioMode === 'editor' && (
            <>
              <button onClick={onZoomOut} disabled={!hasImage} title="Zoom Out (Ctrl+-)" className={iconBtnClass}>
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[12px] font-normal tabular-nums text-slate-700 dark:text-[#d0d0d0] w-11 text-center shrink-0">
                {Math.round(zoom * 100)}%
              </span>
              <button onClick={onZoomIn} disabled={!hasImage} title="Zoom In (Ctrl++)" className={iconBtnClass}>
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button onClick={onFit} disabled={!hasImage} title="Fit on Screen (Ctrl+0)" className={iconBtnClass}>
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <div className="h-4 w-px bg-slate-300 dark:bg-[#4a4a4a] mx-1 shrink-0" />
            </>
          )}

          <button
            onClick={onPrint}
            disabled={!hasImage && studioMode === 'editor'}
            title="Print (Ctrl+P)"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] text-[12px] font-medium bg-slate-800 dark:bg-[#e5e5e5] text-white dark:text-[#1e1e1e] hover:bg-slate-700 dark:hover:bg-white disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>

          <button onClick={onOpenSettings} title="Preferences" className={iconBtnClass}>
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
});
