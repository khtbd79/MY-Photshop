import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Plus,
  Download,
  FileImage,
  FileText,
  Trash2,
  RotateCcw,
  RotateCw,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  LayoutGrid,
  List,
  Layers,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { ImageFormat } from '../types';
import { saveBlobToDisk } from '../image-engine/exportUtils';
import { formatBytes, getExtensionForMime } from '../image-engine/units';
import {
  compareNaturalNames,
  convertItemsToMergedPdf,
  convertSingleImage,
  getRotatedDimensions,
  inspectAnyFile,
  inspectEditorCanvas,
  type ConverterItemMeta,
  type ConvertOptions,
  type PageRotation,
  type PdfCompression,
  type PdfPageMode,
} from '../image-engine/imageConverter';

interface ImageConverterModalProps {
  hasEditorImage: boolean;
  editorFileName: string;
  editorDpi: number;
  getEditorCanvas: () => HTMLCanvasElement | null;
  onClose: () => void;
  onNotify: (message: string) => void;
}

interface ItemStatus {
  state: 'idle' | 'converting' | 'done' | 'error';
  message?: string;
  outSize?: number;
  elapsedMs?: number;
}

type SortMode = 'original' | 'name-asc' | 'name-desc' | 'reverse';
type ViewMode = 'grid' | 'list';

const FORMAT_OPTIONS: Array<{ value: ImageFormat; label: string }> = [
  { value: 'application/pdf', label: 'PDF' },
  { value: 'image/jpeg', label: 'JPEG' },
  { value: 'image/png', label: 'PNG' },
];

const DPI_PRESETS = [72, 150, 300, 600];

// Soft color-coded filename pill palette inspired by clean PDF organizers
const FILE_PILL_STYLES = [
  'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-500/30',
  'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/30',
  'bg-cyan-100 text-cyan-800 border-cyan-200 dark:bg-cyan-500/20 dark:text-cyan-200 dark:border-cyan-500/30',
  'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-500/20 dark:text-violet-200 dark:border-violet-500/30',
  'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-500/30',
  'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-500/30',
];

function rotateStep(current: PageRotation, delta: 90 | -90): PageRotation {
  return (((current + delta) % 360) + 360) % 360 as PageRotation;
}

export const ImageConverterModal: React.FC<ImageConverterModalProps> = ({
  hasEditorImage,
  editorFileName,
  editorDpi,
  getEditorCanvas,
  onClose,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const insertAtRef = useRef<number | null>(null);
  const sortMenuRef = useRef<HTMLDivElement>(null);

  const [items, setItems] = useState<ConverterItemMeta[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [statuses, setStatuses] = useState<Record<string, ItemStatus>>({});
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [convertingAll, setConvertingAll] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [showSortMenu, setShowSortMenu] = useState(false);

  const [format, setFormat] = useState<ImageFormat>('application/pdf');
  const [quality, setQuality] = useState<number>(96);
  const [dpiMode, setDpiMode] = useState<'keep' | 'custom'>('keep');
  const [customDpi, setCustomDpi] = useState<number>(editorDpi || 300);
  const [pdfPageMode, setPdfPageMode] = useState<PdfPageMode>('exact');
  const [pdfCompression, setPdfCompression] = useState<PdfCompression>('jpeg');
  const [mergePdf, setMergePdf] = useState<boolean>(true);
  const [mergedName, setMergedName] = useState<string>('merged-document');
  const [lastSummary, setLastSummary] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showSortMenu) setShowSortMenu(false);
        else onClose();
      }
    };
    const onMouse = (e: MouseEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setShowSortMenu(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onMouse);
    };
  }, [onClose, showSortMenu]);

  // Assign a consistent soft pill color per source file name
  const sourceColorMap = useMemo(() => {
    const map = new Map<string, string>();
    let idx = 0;
    for (const it of items) {
      if (!map.has(it.sourceFileName)) {
        map.set(it.sourceFileName, FILE_PILL_STYLES[idx % FILE_PILL_STYLES.length]);
        idx++;
      }
    }
    return map;
  }, [items]);

  const hasPdfPages = useMemo(() => items.some((it) => it.kind === 'pdf-page'), [items]);
  const allSelected = items.length > 0 && selectedIds.size === items.length;
  const selectedCount = selectedIds.size;

  const options: ConvertOptions = {
    format,
    quality,
    dpiMode,
    customDpi,
    pdfPageMode,
    pdfCompression,
  };

  const resetStatuses = () => {
    setStatuses({});
    setLastSummary(null);
  };

  const openPickerAt = (index: number | null) => {
    insertAtRef.current = index;
    fileInputRef.current?.click();
  };

  const addFilesAt = useCallback(
    async (fileList: FileList | File[], insertIndex: number | null) => {
      const files = Array.from(fileList).filter(
        (f) =>
          f.type.startsWith('image/') ||
          f.type === 'application/pdf' ||
          /\.(png|jpe?g|webp|bmp|gif|avif|svg|tiff?|pdf)$/i.test(f.name)
      );
      if (files.length === 0) {
        onNotify('Please select valid image or PDF files.');
        return;
      }

      // Preserve user's natural filename sequence when selecting multiple files
      files.sort((a, b) => compareNaturalNames(a.name, b.name));

      setLoadingFiles(true);
      setLastSummary(null);
      try {
        const loaded: ConverterItemMeta[] = [];
        for (const f of files) {
          try {
            const expanded = await inspectAnyFile(f, f.name);
            loaded.push(...expanded);
          } catch {
            onNotify(`Could not read ${f.name}`);
          }
        }
        if (loaded.length > 0) {
          if (loaded.some((it) => it.kind === 'pdf-page')) {
            setFormat('application/pdf');
            setMergePdf(true);
          }
          setItems((prev) => {
            if (prev.length === 0 && loaded[0]) {
              setMergedName(loaded[0].sourceFileName.replace(/\.[^.]+$/, '') || 'merged-document');
            }
            if (insertIndex === null || insertIndex < 0 || insertIndex >= prev.length) {
              return [...prev, ...loaded];
            }
            const next = [...prev];
            next.splice(insertIndex, 0, ...loaded);
            return next;
          });
        }
      } finally {
        setLoadingFiles(false);
        insertAtRef.current = null;
      }
    },
    [onNotify]
  );

  const handleUseEditorImage = async () => {
    const canvas = getEditorCanvas();
    if (!canvas) return;
    setLoadingFiles(true);
    setLastSummary(null);
    try {
      const meta = await inspectEditorCanvas(canvas, editorFileName || 'canvas-image.png', editorDpi);
      setItems((prev) => {
        if (prev.length === 0) {
          setMergedName((editorFileName || 'canvas-image').replace(/\.[^.]+$/, '') || 'canvas-image');
        }
        return [...prev, meta];
      });
    } catch {
      onNotify('Could not capture current canvas image.');
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingFiles(false);
    // Ignore internal card drags
    if (dragCardId) return;
    if (e.dataTransfer.files?.length) {
      void addFilesAt(e.dataTransfer.files, null);
    }
  };

  const handleCardDragStart = (e: React.DragEvent, id: string) => {
    setDragCardId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleCardDragOver = (e: React.DragEvent, targetId: string) => {
    if (!dragCardId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragCardId !== targetId) {
      setDropTargetId(targetId);
    }
  };

  const handleCardDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const srcId = dragCardId || e.dataTransfer.getData('text/plain');
    setDragCardId(null);
    setDropTargetId(null);
    if (!srcId || srcId === targetId) return;

    setItems((prev) => {
      const fromIdx = prev.findIndex((it) => it.id === srcId);
      const toIdx = prev.findIndex((it) => it.id === targetId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    resetStatuses();
  };

  const handleCardDragEnd = () => {
    setDragCardId(null);
    setDropTargetId(null);
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    setItems((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    resetStatuses();
  };

  const handleRotateOne = (id: string, delta: 90 | -90) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, rotation: rotateStep(it.rotation, delta) } : it))
    );
    resetStatuses();
  };

  const handleRotateSelected = (delta: 90 | -90) => {
    if (selectedIds.size === 0) return;
    setItems((prev) =>
      prev.map((it) =>
        selectedIds.has(it.id) ? { ...it, rotation: rotateStep(it.rotation, delta) } : it
      )
    );
    resetStatuses();
  };

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((it) => it.id)));
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleRemoveOne = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setStatuses((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    setItems((prev) => prev.filter((it) => !selectedIds.has(it.id)));
    setStatuses((prev) => {
      const next = { ...prev };
      selectedIds.forEach((id) => delete next[id]);
      return next;
    });
    setSelectedIds(new Set());
    setLastSummary(null);
  };

  const handleSort = (mode: SortMode) => {
    setShowSortMenu(false);
    setItems((prev) => {
      const next = [...prev];
      if (mode === 'original') {
        next.sort((a, b) => a.addedOrder - b.addedOrder);
      } else if (mode === 'name-asc') {
        next.sort((a, b) => compareNaturalNames(a.name, b.name));
      } else if (mode === 'name-desc') {
        next.sort((a, b) => compareNaturalNames(b.name, a.name));
      } else if (mode === 'reverse') {
        next.reverse();
      }
      return next;
    });
    resetStatuses();
  };

  const handleConvertOne = async (item: ConverterItemMeta) => {
    setStatuses((prev) => ({ ...prev, [item.id]: { state: 'converting' } }));
    try {
      const targetFmt: ImageFormat = item.kind === 'pdf-page' ? 'application/pdf' : format;
      const result = await convertSingleImage(item, { ...options, format: targetFmt });
      const saveRes = await saveBlobToDisk(result.blob, result.fileName, result.format);
      if (saveRes.saved) {
        setStatuses((prev) => ({
          ...prev,
          [item.id]: {
            state: 'done',
            outSize: result.blob.size,
            elapsedMs: result.elapsedMs,
            message: `${result.width}×${result.height}`,
          },
        }));
        const summary = `Saved ${result.fileName} (${formatBytes(result.blob.size)} · ${result.elapsedMs} ms)`;
        setLastSummary(summary);
        onNotify(summary);
      } else {
        setStatuses((prev) => ({ ...prev, [item.id]: { state: 'idle' } }));
      }
    } catch {
      setStatuses((prev) => ({
        ...prev,
        [item.id]: { state: 'error', message: 'Failed' },
      }));
      onNotify(`Failed to convert ${item.name}`);
    }
  };

  const handleConvertAll = async () => {
    if (items.length === 0) return;
    setConvertingAll(true);
    setLastSummary(null);
    try {
      if (format === 'application/pdf' && (mergePdf || items.length === 1)) {
        const outBase =
          items.length === 1 ? items[0].name.replace(/\.[^.]+$/, '') : mergedName || 'merged-document';
        const res = await convertItemsToMergedPdf(items, options, outBase);
        const saveRes = await saveBlobToDisk(res.blob, res.fileName, 'application/pdf');
        if (saveRes.saved) {
          const nextStatuses: Record<string, ItemStatus> = {};
          items.forEach((it, idx) => {
            nextStatuses[it.id] = {
              state: 'done',
              elapsedMs: res.elapsedMs,
              message: `Page ${idx + 1}`,
            };
          });
          setStatuses(nextStatuses);
          const summary = `Saved ${res.fileName} (${items.length} page${items.length > 1 ? 's' : ''} · ${formatBytes(res.blob.size)} · ${res.elapsedMs} ms)`;
          setLastSummary(summary);
          onNotify(summary);
        }
        return;
      }

      let savedCount = 0;
      let totalMs = 0;
      for (const item of items) {
        if (item.kind === 'pdf-page' && format !== 'application/pdf') {
          setStatuses((prev) => ({
            ...prev,
            [item.id]: { state: 'error', message: 'PDF page exports as PDF only' },
          }));
          continue;
        }
        setStatuses((prev) => ({ ...prev, [item.id]: { state: 'converting' } }));
        try {
          const result = await convertSingleImage(item, options);
          totalMs += result.elapsedMs;
          const saveRes = await saveBlobToDisk(result.blob, result.fileName, result.format);
          if (saveRes.saved) {
            savedCount++;
            setStatuses((prev) => ({
              ...prev,
              [item.id]: {
                state: 'done',
                outSize: result.blob.size,
                elapsedMs: result.elapsedMs,
                message: `${result.width}×${result.height}`,
              },
            }));
          } else {
            setStatuses((prev) => ({ ...prev, [item.id]: { state: 'idle' } }));
            if (saveRes.canceled) break;
          }
        } catch {
          setStatuses((prev) => ({
            ...prev,
            [item.id]: { state: 'error', message: 'Failed' },
          }));
        }
      }
      if (savedCount > 0) {
        const summary = `Converted ${savedCount} file${savedCount > 1 ? 's' : ''} to ${getExtensionForMime(format).toUpperCase()} (${totalMs} ms)`;
        setLastSummary(summary);
        onNotify(summary);
      }
    } finally {
      setConvertingAll(false);
    }
  };

  const isMergedPdfAction = format === 'application/pdf' && mergePdf && items.length > 1;
  const finishLabel = convertingAll
    ? 'Working…'
    : isMergedPdfAction
    ? `Finish & Merge (${items.length})`
    : items.length > 1
    ? `Convert All (${items.length})`
    : `Finish & Save ${format === 'application/pdf' ? 'PDF' : format === 'image/jpeg' ? 'JPEG' : 'PNG'}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-5xl h-[88vh] flex flex-col bg-white dark:bg-[#202226] border border-slate-300 dark:border-zinc-700 rounded-lg shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#26292e] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <RefreshCw className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 leading-tight truncate">
                Image Converter & PDF Merge
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-tight truncate">
                Drag pages to arrange serial order · 100% offline · Exact resolution
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => void handleConvertAll()}
              disabled={items.length === 0 || convertingAll || loadingFiles}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded text-xs font-semibold bg-[#0066ff] text-white hover:bg-[#0056d6] disabled:opacity-45 cursor-pointer shadow-sm"
            >
              {convertingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{finishLabel}</span>
              {!convertingAll && <ArrowRight className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-700 cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Organizer Toolbar (matching the clean Smallpdf Merge action bar) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-zinc-700/80 bg-slate-50 dark:bg-[#1c1e22] text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-1.5 px-2 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allSelected}
                disabled={items.length === 0}
                onChange={handleToggleSelectAll}
                className="accent-[#0066ff]"
              />
              <span>{selectedCount > 0 ? `${selectedCount} selected` : 'Select all'}</span>
            </label>

            <button
              onClick={() => openPickerAt(null)}
              disabled={loadingFiles}
              className="flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#0066ff]" />
              <span>Add Files</span>
            </button>

            {hasEditorImage && (
              <button
                onClick={() => void handleUseEditorImage()}
                disabled={loadingFiles}
                className="flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-50 cursor-pointer"
                title="Insert currently open editor canvas image"
              >
                <Layers className="w-3.5 h-3.5 text-[#0066ff]" />
                <span>Add Canvas</span>
              </button>
            )}

            <div className="h-4 w-px bg-slate-300 dark:bg-zinc-700 mx-0.5" />

            <button
              onClick={() => handleRotateSelected(-90)}
              disabled={selectedCount === 0}
              title="Rotate selected left 90°"
              className="p-1.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-35 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => handleRotateSelected(90)}
              disabled={selectedCount === 0}
              title="Rotate selected right 90°"
              className="p-1.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-35 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleDeleteSelected}
              disabled={selectedCount === 0}
              title="Delete selected pages"
              className="p-1.5 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600 disabled:opacity-35 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Sort dropdown */}
            <div ref={sortMenuRef} className="relative">
              <button
                onClick={() => setShowSortMenu((v) => !v)}
                disabled={items.length < 2}
                className="flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
                title="Sort page serial order"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>Sort</span>
              </button>
              {showSortMenu && (
                <div className="absolute right-0 top-full mt-1 z-30 min-w-[155px] py-1 rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-[#2a2d34] shadow-xl">
                  {(
                    [
                      { id: 'original', label: 'Original Added Order' },
                      { id: 'name-asc', label: 'Name A → Z (1, 2, 10)' },
                      { id: 'name-desc', label: 'Name Z → A (10, 2, 1)' },
                      { id: 'reverse', label: 'Reverse Current Order' },
                    ] as Array<{ id: SortMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => handleSort(opt.id)}
                      className="w-full px-3 py-1.5 text-left text-[11.5px] text-slate-700 dark:text-zinc-200 hover:bg-blue-600 hover:text-white cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Grid / List View Switch */}
            <div className="flex items-center rounded border border-slate-300 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-800">
              <button
                onClick={() => setViewMode('list')}
                title="List view"
                className={`p-1.5 cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setViewMode('grid')}
                title="Grid view (drag pages left/right)"
                className={`p-1.5 cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-700'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Hidden file input (supports images + PDF) */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf,.pdf"
          multiple
          onChange={(e) => {
            if (e.target.files?.length) {
              void addFilesAt(e.target.files, insertAtRef.current);
            }
            e.target.value = '';
          }}
          className="hidden"
        />

        {/* Workspace Canvas: Spacious Drag & Drop Organizer */}
        <div
          onDragOver={(e) => {
            if (dragCardId) return;
            e.preventDefault();
            setDraggingFiles(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setDraggingFiles(false);
          }}
          onDrop={handleFileDrop}
          className={`flex-1 min-h-0 overflow-y-auto p-5 transition-colors ${
            draggingFiles
              ? 'bg-blue-500/10 ring-2 ring-inset ring-blue-500'
              : 'bg-[#f4f6fa] dark:bg-[#17181c]'
          }`}
        >
          {items.length === 0 ? (
            <div className="h-full min-h-[260px] flex items-center justify-center">
              <div
                onClick={() => openPickerAt(null)}
                className="w-full max-w-md border-2 border-dashed border-blue-400/70 dark:border-blue-500/50 rounded-xl bg-white dark:bg-[#22252b] hover:border-blue-600 px-8 py-12 text-center cursor-pointer transition-colors shadow-sm"
              >
                <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  {loadingFiles ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <Plus className="w-6 h-6" />
                  )}
                </div>
                <div className="text-sm font-semibold text-slate-800 dark:text-zinc-100">
                  {loadingFiles ? 'Reading files…' : 'Drop PDF or Image files here'}
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                  Click to browse · Add multiple photos or PDFs to arrange, rotate & merge offline
                </p>
                {hasEditorImage && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleUseEditorImage();
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600/10 border border-blue-500/30 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-600/20 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Or start with current editor image
                  </button>
                )}
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="flex flex-wrap items-center gap-y-5 gap-x-1">
              {items.map((item, idx) => {
                const isSelected = selectedIds.has(item.id);
                const isDragging = dragCardId === item.id;
                const isDropTarget = dropTargetId === item.id;
                const st = statuses[item.id];
                const pillClass = sourceColorMap.get(item.sourceFileName) || FILE_PILL_STYLES[0];
                const rotDims = getRotatedDimensions(item);
                const outDpi = dpiMode === 'custom' ? customDpi : item.detectedDpi || 300;

                return (
                  <React.Fragment key={item.id}>
                    {/* Page Card */}
                    <div
                      draggable
                      onDragStart={(e) => handleCardDragStart(e, item.id)}
                      onDragOver={(e) => handleCardDragOver(e, item.id)}
                      onDrop={(e) => handleCardDrop(e, item.id)}
                      onDragEnd={handleCardDragEnd}
                      className={`group relative w-[168px] h-[228px] flex flex-col rounded-lg border bg-white dark:bg-[#24272d] shadow-sm select-none cursor-grab active:cursor-grabbing transition-all ${
                        isDropTarget
                          ? 'ring-2 ring-[#0066ff] border-[#0066ff] scale-[1.03]'
                          : isSelected
                          ? 'border-[#0066ff] ring-1 ring-[#0066ff]/50'
                          : 'border-slate-200 dark:border-zinc-700 hover:border-blue-400 dark:hover:border-blue-500/70'
                      } ${isDragging ? 'opacity-40 scale-95' : ''}`}
                    >
                      {/* Top-left selection checkbox */}
                      <label
                        onClick={(e) => e.stopPropagation()}
                        className="absolute left-2 top-2 z-10 flex items-center justify-center w-5 h-5 rounded bg-white/90 dark:bg-zinc-900/90 border border-slate-300 dark:border-zinc-600 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(item.id)}
                          className="accent-[#0066ff] w-3.5 h-3.5 cursor-pointer"
                        />
                      </label>

                      {/* Top-right Page Serial Number Badge */}
                      <div className="absolute right-2 top-2 z-10 px-1.5 py-0.5 rounded bg-slate-900/80 dark:bg-black/75 text-white font-mono text-[10px] font-semibold tabular-nums">
                        #{idx + 1}
                      </div>

                      {/* Thumbnail Area */}
                      <div className="flex-1 min-h-0 flex items-center justify-center p-3 pt-8 pb-1.5 overflow-hidden">
                        {item.kind === 'pdf-page' ? (
                          <div
                            style={{ transform: `rotate(${item.rotation}deg)` }}
                            className="w-[106px] h-[132px] rounded border border-slate-300 dark:border-zinc-600 bg-slate-50 dark:bg-zinc-900 shadow-inner flex flex-col items-center justify-center gap-1.5 transition-transform duration-150"
                          >
                            <FileText className="w-8 h-8 text-rose-500" />
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-300">
                              PDF Page
                            </span>
                            <span className="font-mono text-[10px] text-slate-500 dark:text-zinc-400">
                              {(item.pdfPageIndex ?? 0) + 1} / {item.pdfPageCount ?? 1}
                            </span>
                          </div>
                        ) : (
                          <img
                            src={item.previewUrl}
                            alt={item.name}
                            draggable={false}
                            style={{ transform: `rotate(${item.rotation}deg)` }}
                            className="max-w-full max-h-full object-contain rounded-[2px] shadow border border-slate-200 dark:border-zinc-700 bg-white transition-transform duration-150"
                          />
                        )}
                      </div>

                      {/* Hover Quick Controls: Move Left / Rotate / Move Right / Save / Remove */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute inset-x-2 bottom-[50px] z-10 flex items-center justify-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <div className="flex items-center gap-0.5 px-1 py-0.5 rounded-md bg-slate-900/90 text-white shadow-lg">
                          <button
                            onClick={() => handleMove(idx, -1)}
                            disabled={idx === 0}
                            title="Move left"
                            className="p-1 rounded hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => handleRotateOne(item.id, 90)}
                            title="Rotate 90° clockwise"
                            className="p-1 rounded hover:bg-white/20 cursor-pointer"
                          >
                            <RotateCw className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => handleMove(idx, 1)}
                            disabled={idx === items.length - 1}
                            title="Move right"
                            className="p-1 rounded hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => void handleConvertOne(item)}
                            title="Save this file"
                            className="p-1 rounded hover:bg-blue-500/80 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => handleRemoveOne(item.id)}
                            title="Remove"
                            className="p-1 rounded hover:bg-red-500/80 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Footer: Color-coded filename pill + resolution */}
                      <div className="px-2 pb-2 pt-0.5 text-center shrink-0">
                        <div
                          className={`mx-auto max-w-full px-2 py-0.5 rounded border text-[10.5px] font-medium truncate ${pillClass}`}
                          title={item.name}
                        >
                          {item.name}
                        </div>
                        <div className="mt-0.5 font-mono text-[9.5px] tabular-nums text-slate-500 dark:text-zinc-400 truncate">
                          {item.kind === 'pdf-page'
                            ? `${rotDims.width}×${rotDims.height} pt`
                            : `${rotDims.width}×${rotDims.height} px · ${outDpi} DPI`}
                        </div>
                        {st?.state === 'done' && (
                          <div className="flex items-center justify-center gap-0.5 text-[9.5px] text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span>{st.message || 'Done'}</span>
                          </div>
                        )}
                        {st?.state === 'error' && (
                          <div className="flex items-center justify-center gap-0.5 text-[9.5px] text-red-500 font-medium">
                            <AlertCircle className="w-2.5 h-2.5" />
                            <span>{st.message || 'Error'}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Smallpdf-style '+' Insert Button between cards */}
                    <button
                      onClick={() => openPickerAt(idx + 1)}
                      title={`Insert image or PDF at position #${idx + 2}`}
                      className="w-6 h-6 mx-0.5 rounded-full bg-blue-500/15 hover:bg-[#0066ff] text-[#0066ff] hover:text-white border border-blue-400/40 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </React.Fragment>
                );
              })}

              {/* Dashed 'Add PDF or Image files' Card at end */}
              <button
                onClick={() => openPickerAt(null)}
                disabled={loadingFiles}
                className="w-[168px] h-[228px] rounded-lg border-2 border-dashed border-blue-300 dark:border-blue-500/40 bg-white/60 dark:bg-[#22252b]/70 hover:border-[#0066ff] hover:bg-blue-50/50 dark:hover:bg-blue-500/10 flex flex-col items-center justify-center gap-2 px-4 text-center transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full border border-blue-400/60 flex items-center justify-center text-blue-600 dark:text-blue-400">
                  {loadingFiles ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                </div>
                <span className="text-[11.5px] text-slate-600 dark:text-zinc-300 leading-snug">
                  Add <strong className="text-blue-600 dark:text-blue-400">PDF</strong> or{' '}
                  <strong className="text-blue-600 dark:text-blue-400">image</strong> files
                </span>
              </button>
            </div>
          ) : (
            /* List View */
            <div className="rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#24272d] divide-y divide-slate-200 dark:divide-zinc-800 overflow-hidden">
              {items.map((item, idx) => {
                const isSelected = selectedIds.has(item.id);
                const isDropTarget = dropTargetId === item.id;
                const st = statuses[item.id];
                const rotDims = getRotatedDimensions(item);
                const outDpi = dpiMode === 'custom' ? customDpi : item.detectedDpi || 300;
                const pillClass = sourceColorMap.get(item.sourceFileName) || FILE_PILL_STYLES[0];
                return (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={(e) => handleCardDragStart(e, item.id)}
                    onDragOver={(e) => handleCardDragOver(e, item.id)}
                    onDrop={(e) => handleCardDrop(e, item.id)}
                    onDragEnd={handleCardDragEnd}
                    className={`flex items-center gap-3 px-3 py-2 cursor-grab active:cursor-grabbing ${
                      isDropTarget
                        ? 'bg-blue-500/15 ring-1 ring-inset ring-[#0066ff]'
                        : isSelected
                        ? 'bg-blue-500/5'
                        : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleSelect(item.id)}
                      className="accent-[#0066ff] cursor-pointer"
                    />
                    <span className="w-7 text-center font-mono text-[11px] font-semibold text-slate-500 dark:text-zinc-400 tabular-nums">
                      #{idx + 1}
                    </span>
                    {item.kind === 'pdf-page' ? (
                      <div className="w-10 h-10 rounded border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5 text-rose-500" />
                      </div>
                    ) : (
                      <img
                        src={item.previewUrl}
                        alt={item.name}
                        draggable={false}
                        style={{ transform: `rotate(${item.rotation}deg)` }}
                        className="w-10 h-10 rounded object-contain border border-slate-200 dark:border-zinc-700 bg-white shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <span
                        className={`inline-block max-w-full px-2 py-0.5 rounded border text-[11px] font-medium truncate ${pillClass}`}
                      >
                        {item.name}
                      </span>
                      <div className="text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-zinc-400 mt-0.5">
                        {item.kind === 'pdf-page'
                          ? `${rotDims.width}×${rotDims.height} pt`
                          : `${rotDims.width}×${rotDims.height} px · ${outDpi} DPI · ${formatBytes(item.originalSize)}`}
                        {st?.state === 'done' && (
                          <span className="ml-2 text-emerald-600 dark:text-emerald-400">
                            ✓ {st.message || 'Done'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={() => handleMove(idx, -1)}
                        disabled={idx === 0}
                        title="Move up"
                        className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleMove(idx, 1)}
                        disabled={idx === items.length - 1}
                        title="Move down"
                        className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleRotateOne(item.id, 90)}
                        title="Rotate 90°"
                        className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => void handleConvertOne(item)}
                        title="Save this file"
                        className="p-1 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 rounded cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleRemoveOne(item.id)}
                        title="Remove"
                        className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Compact Output Settings Bar */}
        <div className="border-t border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#22252b] px-4 py-2.5 text-xs shrink-0 space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {/* Format Switch */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">Format:</span>
              <div className="flex rounded border border-slate-300 dark:border-zinc-700 overflow-hidden">
                {FORMAT_OPTIONS.map((opt) => {
                  const disabled = hasPdfPages && opt.value !== 'application/pdf';
                  const active = format === opt.value;
                  return (
                    <button
                      key={opt.value}
                      disabled={disabled}
                      onClick={() => {
                        setFormat(opt.value);
                        resetStatuses();
                      }}
                      className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#0066ff] text-white'
                          : 'bg-slate-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* PDF Options */}
            {format === 'application/pdf' && (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">Page:</span>
                  <select
                    value={pdfPageMode}
                    onChange={(e) => {
                      setPdfPageMode(e.target.value as PdfPageMode);
                      resetStatuses();
                    }}
                    className="px-2 py-1 rounded text-[11px] bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-100"
                  >
                    <option value="exact">Exact Image Size</option>
                    <option value="a4">A4 (Auto Rotate)</option>
                    <option value="letter">Letter (Auto Rotate)</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">Mode:</span>
                  <select
                    value={pdfCompression}
                    onChange={(e) => {
                      setPdfCompression(e.target.value as PdfCompression);
                      resetStatuses();
                    }}
                    className="px-2 py-1 rounded text-[11px] bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-100"
                  >
                    <option value="jpeg">Fast High-Q JPEG</option>
                    <option value="lossless">Lossless PNG</option>
                  </select>
                </div>
              </>
            )}

            {/* DPI Selector */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">DPI:</span>
              <select
                value={dpiMode === 'keep' ? 'keep' : String(customDpi)}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'keep') {
                    setDpiMode('keep');
                  } else {
                    setDpiMode('custom');
                    setCustomDpi(Number(v) || 300);
                  }
                  resetStatuses();
                }}
                className="px-2 py-1 rounded text-[11px] bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-100"
              >
                <option value="keep">Keep Original</option>
                {DPI_PRESETS.map((d) => (
                  <option key={d} value={String(d)}>
                    {d} DPI
                  </option>
                ))}
              </select>
            </div>

            {/* Quality slider for JPEG / JPEG-PDF */}
            {(format === 'image/jpeg' || (format === 'application/pdf' && pdfCompression === 'jpeg')) && (
              <div className="flex items-center gap-2 min-w-[165px]">
                <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                  Quality
                </span>
                <input
                  type="range"
                  min={50}
                  max={100}
                  value={quality}
                  onChange={(e) => {
                    setQuality(Number(e.target.value));
                    resetStatuses();
                  }}
                  className="studio-slider flex-1"
                />
                <span className="font-mono text-[11px] tabular-nums text-slate-800 dark:text-zinc-100 w-9 text-right">
                  {quality}%
                </span>
              </div>
            )}

            {/* Merge toggle + output filename when 2+ items and PDF */}
            {format === 'application/pdf' && items.length > 1 && (
              <div className="flex items-center gap-2 ml-auto">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-zinc-200 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={mergePdf}
                    onChange={(e) => setMergePdf(e.target.checked)}
                    className="accent-[#0066ff]"
                  />
                  <span>Merge into 1 PDF</span>
                </label>
                {mergePdf && (
                  <div className="flex">
                    <input
                      type="text"
                      value={mergedName}
                      onChange={(e) => setMergedName(e.target.value)}
                      placeholder="merged-document"
                      className="w-36 px-2 py-1 rounded-l text-[11px] bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                    />
                    <span className="px-1.5 py-1 rounded-r text-[11px] font-mono bg-slate-200 dark:bg-zinc-800 border border-l-0 border-slate-300 dark:border-zinc-700 text-slate-600 dark:text-zinc-300">
                      .pdf
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Status summary line */}
          <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-zinc-400">
            <span className="flex items-center gap-1.5">
              <FileImage className="w-3 h-3 opacity-70" />
              <span>
                {items.length} page{items.length === 1 ? '' : 's'} ready · Serial order strictly follows #1 → #{Math.max(1, items.length)}
              </span>
            </span>
            {lastSummary ? (
              <span className="flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3 h-3" />
                {lastSummary}
              </span>
            ) : (
              <span>100% Offline · Zero server upload</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
