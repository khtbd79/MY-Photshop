import { PDFDocument, degrees } from 'pdf-lib';
import type { ImageFormat } from '../types';
import { injectJpegDpi, injectPngDpi } from './exportUtils';

export type PdfPageMode = 'exact' | 'a4' | 'letter';
export type PdfCompression = 'lossless' | 'jpeg';
export type PageRotation = 0 | 90 | 180 | 270;

export interface ConverterItemMeta {
  id: string;
  kind: 'image' | 'pdf-page';
  name: string;
  sourceFileName: string;
  mimeType: string;
  originalSize: number;
  width: number;       // native image px OR PDF page pt
  height: number;      // native image px OR PDF page pt
  detectedDpi: number | null;
  previewUrl: string;
  sourceBlob: Blob;
  hasAlpha: boolean;
  rotation: PageRotation;
  addedOrder: number;
  // PDF-page specific metadata
  pdfPageIndex?: number;
  pdfPageCount?: number;
}

export interface ConvertOptions {
  format: ImageFormat;
  quality: number; // 10..100 (for JPEG & PDF JPEG mode)
  dpiMode: 'keep' | 'custom';
  customDpi: number; // e.g., 72, 150, 300, 600
  pdfPageMode: PdfPageMode;
  pdfCompression: PdfCompression;
}

export interface ConvertResult {
  blob: Blob;
  width: number;
  height: number;
  dpi: number;
  elapsedMs: number;
  fileName: string;
  format: ImageFormat;
  pageCount?: number;
}

let nextOrderCounter = 1;

/**
 * Natural numeric comparator so "Page 2" sorts before "Page 10" cleanly.
 */
export function compareNaturalNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Read embedded DPI from PNG (pHYs chunk) or JPEG (JFIF APP0 segment) without external libraries.
 */
export async function detectImageDpi(blob: Blob): Promise<number | null> {
  try {
    const headerSlice = blob.slice(0, Math.min(blob.size, 65536));
    const buf = new Uint8Array(await headerSlice.arrayBuffer());

    // PNG signature check
    if (
      buf.length >= 33 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    ) {
      const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      let pos = 8;
      while (pos + 12 <= buf.length) {
        const len = view.getUint32(pos, false);
        const type =
          String.fromCharCode(buf[pos + 4]) +
          String.fromCharCode(buf[pos + 5]) +
          String.fromCharCode(buf[pos + 6]) +
          String.fromCharCode(buf[pos + 7]);
        if (type === 'pHYs' && len === 9 && pos + 17 <= buf.length) {
          const ppmX = view.getUint32(pos + 8, false);
          const unit = buf[pos + 16];
          if (unit === 1 && ppmX > 0) {
            const dpi = Math.round(ppmX * 0.0254);
            if (dpi >= 10 && dpi <= 2400) return dpi;
          }
          return null;
        }
        if (type === 'IDAT' || type === 'IEND') break;
        pos += 12 + len;
      }
      return null;
    }

    // JPEG SOI check
    if (buf.length >= 20 && buf[0] === 0xff && buf[1] === 0xd8) {
      let pos = 2;
      while (pos + 4 < buf.length) {
        if (buf[pos] !== 0xff) break;
        const marker = buf[pos + 1];
        if (marker === 0xda || marker === 0xd9) break;
        const segLen = (buf[pos + 2] << 8) | buf[pos + 3];
        if (segLen < 2 || pos + 2 + segLen > buf.length) break;

        if (
          marker === 0xe0 &&
          segLen >= 14 &&
          buf[pos + 4] === 0x4a &&
          buf[pos + 5] === 0x46 &&
          buf[pos + 6] === 0x49 &&
          buf[pos + 7] === 0x46 &&
          buf[pos + 8] === 0x00
        ) {
          const units = buf[pos + 11];
          const xDen = (buf[pos + 12] << 8) | buf[pos + 13];
          if (units === 1 && xDen >= 10 && xDen <= 2400) return xDen;
          if (units === 2 && xDen > 0) {
            const dpi = Math.round(xDen * 2.54);
            if (dpi >= 10 && dpi <= 2400) return dpi;
          }
        }
        pos += 2 + segLen;
      }
    }
  } catch {
    // Ignore metadata read errors silently
  }
  return null;
}

/**
 * Decode a Blob into an ImageBitmap (honoring EXIF orientation) or HTMLImageElement at exact native dimensions.
 */
async function decodeBlobToSource(
  blob: Blob
): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Fallback for SVG or unusual MIME types
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = url;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    return {
      source: img,
      width,
      height,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

/**
 * Inspect an image file and generate a crisp preview thumbnail (max 320px for card grid).
 */
export async function inspectImageFile(file: File | Blob, displayName: string): Promise<ConverterItemMeta> {
  const [decoded, detectedDpi] = await Promise.all([decodeBlobToSource(file), detectImageDpi(file)]);
  const { width, height } = decoded;
  let hasAlpha = false;
  let previewUrl = '';

  try {
    const thumbScale = Math.min(1, 320 / Math.max(1, Math.max(width, height)));
    const tw = Math.max(1, Math.round(width * thumbScale));
    const th = Math.max(1, Math.round(height * thumbScale));
    const tc = document.createElement('canvas');
    tc.width = tw;
    tc.height = th;
    const ctx = tc.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(decoded.source, 0, 0, tw, th);
      const mime = file.type || '';
      if (mime !== 'image/jpeg' && mime !== 'image/jpg') {
        const pixels = ctx.getImageData(0, 0, tw, th).data;
        for (let i = 3; i < pixels.length; i += 24) {
          if (pixels[i] < 250) {
            hasAlpha = true;
            break;
          }
        }
      }
      previewUrl = tc.toDataURL('image/jpeg', 0.86);
    }
  } finally {
    decoded.close();
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    kind: 'image',
    name: displayName,
    sourceFileName: displayName,
    mimeType: file.type || 'image/png',
    originalSize: file.size,
    width,
    height,
    detectedDpi,
    previewUrl,
    sourceBlob: file,
    hasAlpha,
    rotation: 0,
    addedOrder: nextOrderCounter++,
  };
}

/**
 * Expand an existing PDF file into individual reorderable page cards (100% offline via pdf-lib).
 */
export async function inspectPdfFile(file: File | Blob, displayName: string): Promise<ConverterItemMeta[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const baseName = stripExt(displayName);

  return pages.map((page, idx) => {
    const { width, height } = page.getSize();
    return {
      id: `${Date.now()}-pdf-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'pdf-page',
      name: pages.length > 1 ? `${baseName} (p${idx + 1})` : displayName,
      sourceFileName: displayName,
      mimeType: 'application/pdf',
      originalSize: Math.round(file.size / Math.max(1, pages.length)),
      width: Math.round(width),
      height: Math.round(height),
      detectedDpi: null,
      previewUrl: '',
      sourceBlob: file,
      hasAlpha: false,
      rotation: 0,
      addedOrder: nextOrderCounter++,
      pdfPageIndex: idx,
      pdfPageCount: pages.length,
    };
  });
}

/**
 * Inspect either an image file OR a PDF file into one or more reorderable page items.
 */
export async function inspectAnyFile(file: File | Blob, displayName: string): Promise<ConverterItemMeta[]> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(displayName);
  if (isPdf) {
    return inspectPdfFile(file, displayName);
  }
  return [await inspectImageFile(file, displayName)];
}

/**
 * Convert an HTMLCanvasElement (such as the active editor document) directly into a ConverterItemMeta.
 */
export async function inspectEditorCanvas(
  canvas: HTMLCanvasElement,
  fileName: string,
  dpi: number
): Promise<ConverterItemMeta> {
  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas capture failed.'))), 'image/png');
  });
  const blob = new Blob([injectPngDpi(new Uint8Array(await rawBlob.arrayBuffer()), dpi)], {
    type: 'image/png',
  });
  return inspectImageFile(blob, fileName);
}

/**
 * Build an exact-resolution HTMLCanvasElement from a Blob with optional rotation & white-background flattening.
 */
async function renderBlobToExactCanvas(
  blob: Blob,
  flattenWhite: boolean,
  rotation: PageRotation
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const decoded = await decodeBlobToSource(blob);
  try {
    const swap = rotation === 90 || rotation === 270;
    const width = swap ? decoded.height : decoded.width;
    const height = swap ? decoded.width : decoded.height;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    if (flattenWhite) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.save();
    if (rotation === 90) {
      ctx.translate(width, 0);
      ctx.rotate(Math.PI / 2);
    } else if (rotation === 180) {
      ctx.translate(width, height);
      ctx.rotate(Math.PI);
    } else if (rotation === 270) {
      ctx.translate(0, height);
      ctx.rotate(-Math.PI / 2);
    }
    ctx.drawImage(decoded.source, 0, 0, decoded.width, decoded.height);
    ctx.restore();
    return { canvas, width, height };
  } finally {
    decoded.close();
  }
}

export function getRotatedDimensions(item: ConverterItemMeta): { width: number; height: number } {
  const swap = item.rotation === 90 || item.rotation === 270;
  return {
    width: swap ? item.height : item.width,
    height: swap ? item.width : item.height,
  };
}

function getEffectiveDpi(item: ConverterItemMeta, options: ConvertOptions): number {
  if (options.dpiMode === 'custom') {
    return Math.max(36, Math.min(2400, Math.round(options.customDpi || 300)));
  }
  return item.detectedDpi && item.detectedDpi >= 10 ? item.detectedDpi : 300;
}

function stripExt(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'converted-image';
}

function getExt(format: ImageFormat): string {
  if (format === 'image/jpeg') return 'jpg';
  if (format === 'application/pdf') return 'pdf';
  return 'png';
}

/**
 * Replace or inject pHYs chunk in an existing PNG byte buffer when DPI changes.
 */
function ensurePngDpi(pngBytes: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  if (pngBytes.length < 33) return new Uint8Array(pngBytes);
  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  let pos = 8;
  let physStart = -1;
  let physEnd = -1;
  while (pos + 12 <= pngBytes.length) {
    const len = view.getUint32(pos, false);
    const type =
      String.fromCharCode(pngBytes[pos + 4]) +
      String.fromCharCode(pngBytes[pos + 5]) +
      String.fromCharCode(pngBytes[pos + 6]) +
      String.fromCharCode(pngBytes[pos + 7]);
    if (type === 'pHYs') {
      physStart = pos;
      physEnd = pos + 12 + len;
      break;
    }
    if (type === 'IDAT' || type === 'IEND') break;
    pos += 12 + len;
  }
  let base: Uint8Array = pngBytes;
  if (physStart >= 0 && physEnd <= pngBytes.length) {
    const stripped = new Uint8Array(pngBytes.length - (physEnd - physStart));
    stripped.set(pngBytes.subarray(0, physStart), 0);
    stripped.set(pngBytes.subarray(physEnd), physStart);
    base = stripped;
  }
  return injectPngDpi(base, dpi);
}

/**
 * Append a single image item as a PDF page preserving exact pixel resolution & aspect ratio.
 */
async function appendImagePageToPdf(
  pdfDoc: PDFDocument,
  item: ConverterItemMeta,
  options: ConvertOptions
): Promise<{ width: number; height: number; dpi: number }> {
  const dpi = getEffectiveDpi(item, options);
  const q = Math.max(0.1, Math.min(1, options.quality / 100));
  const { canvas, width, height } = await renderBlobToExactCanvas(
    item.sourceBlob,
    options.pdfCompression === 'jpeg',
    item.rotation
  );

  const embedded =
    options.pdfCompression === 'lossless'
      ? await pdfDoc.embedPng(
          await new Promise<Uint8Array>((resolve, reject) => {
            canvas.toBlob(
              (b) => {
                if (!b) return reject(new Error('PNG encoding failed.'));
                b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab)), reject);
              },
              'image/png'
            );
          })
        )
      : await pdfDoc.embedJpg(
          injectJpegDpi(
            await new Promise<Uint8Array>((resolve, reject) => {
              canvas.toBlob(
                (b) => {
                  if (!b) return reject(new Error('JPEG encoding failed.'));
                  b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab)), reject);
                },
                'image/jpeg',
                q
              );
            }),
            dpi
          )
        );

  const imgWpt = (width / Math.max(1, dpi)) * 72;
  const imgHpt = (height / Math.max(1, dpi)) * 72;

  let mediaW = Number(imgWpt.toFixed(2));
  let mediaH = Number(imgHpt.toFixed(2));
  let drawW = mediaW;
  let drawH = mediaH;
  let drawX = 0;
  let drawY = 0;

  if (options.pdfPageMode === 'a4' || options.pdfPageMode === 'letter') {
    const sheetShort = options.pdfPageMode === 'a4' ? 595.28 : 612;
    const sheetLong = options.pdfPageMode === 'a4' ? 841.89 : 792;
    const isLandscape = width > height;
    mediaW = isLandscape ? sheetLong : sheetShort;
    mediaH = isLandscape ? sheetShort : sheetLong;
    const margin = 18;
    const fitScale = Math.min((mediaW - margin * 2) / imgWpt, (mediaH - margin * 2) / imgHpt);
    drawW = Number((imgWpt * fitScale).toFixed(2));
    drawH = Number((imgHpt * fitScale).toFixed(2));
    drawX = Number(((mediaW - drawW) / 2).toFixed(2));
    drawY = Number(((mediaH - drawH) / 2).toFixed(2));
  }

  const page = pdfDoc.addPage([mediaW, mediaH]);
  page.drawImage(embedded, {
    x: drawX,
    y: drawY,
    width: drawW,
    height: drawH,
  });

  return { width, height, dpi };
}

/**
 * Convert a single item (image or PDF page) into PDF, JPEG, or PNG at exact native resolution.
 */
export async function convertSingleImage(
  item: ConverterItemMeta,
  options: ConvertOptions
): Promise<ConvertResult> {
  const t0 = performance.now();
  if (item.kind === 'pdf-page') {
    return convertItemsToMergedPdf([item], options, stripExt(item.name));
  }

  const dpi = getEffectiveDpi(item, options);
  const q = Math.max(0.1, Math.min(1, options.quality / 100));
  const targetName = `${stripExt(item.name)}.${getExt(options.format)}`;

  // Ultra-fast lossless passthrough for PNG -> PNG when no rotation
  if (options.format === 'image/png' && item.mimeType === 'image/png' && item.rotation === 0) {
    const raw = new Uint8Array(await item.sourceBlob.arrayBuffer());
    const out = options.dpiMode === 'custom' || !item.detectedDpi ? ensurePngDpi(raw, dpi) : raw;
    return {
      blob: new Blob([new Uint8Array(out)], { type: 'image/png' }),
      width: item.width,
      height: item.height,
      dpi,
      elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
      fileName: targetName,
      format: options.format,
    };
  }

  // Ultra-fast passthrough for JPEG -> JPEG at 100% quality when no rotation
  if (
    options.format === 'image/jpeg' &&
    (item.mimeType === 'image/jpeg' || item.mimeType === 'image/jpg') &&
    options.quality >= 100 &&
    item.rotation === 0
  ) {
    const raw = new Uint8Array(await item.sourceBlob.arrayBuffer());
    const out = injectJpegDpi(raw, dpi);
    return {
      blob: new Blob([out], { type: 'image/jpeg' }),
      width: item.width,
      height: item.height,
      dpi,
      elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
      fileName: targetName,
      format: options.format,
    };
  }

  if (options.format === 'application/pdf') {
    return convertItemsToMergedPdf([item], options, stripExt(item.name));
  }

  const flattenWhite = options.format === 'image/jpeg';
  const { canvas, width, height } = await renderBlobToExactCanvas(
    item.sourceBlob,
    flattenWhite,
    item.rotation
  );

  if (options.format === 'image/png') {
    const rawBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed.'))), 'image/png');
    });
    const outBytes = ensurePngDpi(new Uint8Array(await rawBlob.arrayBuffer()), dpi);
    return {
      blob: new Blob([outBytes], { type: 'image/png' }),
      width,
      height,
      dpi,
      elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
      fileName: targetName,
      format: options.format,
    };
  }

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('JPEG encoding failed.'))),
      'image/jpeg',
      q
    );
  });
  const outBytes = injectJpegDpi(new Uint8Array(await rawBlob.arrayBuffer()), dpi);
  return {
    blob: new Blob([outBytes], { type: 'image/jpeg' }),
    width,
    height,
    dpi,
    elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
    fileName: targetName,
    format: options.format,
  };
}

/**
 * Merge any ordered mix of image items and existing PDF pages into a single PDF 1.4 document,
 * preserving exact serial order, rotations, and native resolutions (100% offline via pdf-lib).
 */
export async function convertItemsToMergedPdf(
  items: ConverterItemMeta[],
  options: ConvertOptions,
  mergedBaseName: string
): Promise<ConvertResult> {
  const t0 = performance.now();
  const outDoc = await PDFDocument.create();
  const pdfSourceCache = new Map<Blob, PDFDocument>();

  let firstW = 0;
  let firstH = 0;
  let firstDpi = 300;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === 'pdf-page' && item.pdfPageIndex !== undefined) {
      let srcDoc = pdfSourceCache.get(item.sourceBlob);
      if (!srcDoc) {
        const bytes = new Uint8Array(await item.sourceBlob.arrayBuffer());
        srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        pdfSourceCache.set(item.sourceBlob, srcDoc);
      }
      const [copied] = await outDoc.copyPages(srcDoc, [item.pdfPageIndex]);
      if (item.rotation !== 0) {
        const existingAngle = copied.getRotation().angle || 0;
        copied.setRotation(degrees((existingAngle + item.rotation) % 360));
      }
      outDoc.addPage(copied);
      if (i === 0) {
        const sz = copied.getSize();
        firstW = Math.round(sz.width);
        firstH = Math.round(sz.height);
      }
    } else {
      const info = await appendImagePageToPdf(outDoc, item, options);
      if (i === 0) {
        firstW = info.width;
        firstH = info.height;
        firstDpi = info.dpi;
      }
    }
  }

  const outBytes = await outDoc.save();
  const pdfBlob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
  return {
    blob: pdfBlob,
    width: firstW,
    height: firstH,
    dpi: firstDpi,
    elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
    fileName: `${stripExt(mergedBaseName)}.pdf`,
    format: 'application/pdf',
    pageCount: items.length,
  };
}

// Keep alias for compatibility if anything imports the old name
export const convertImagesToMergedPdf = convertItemsToMergedPdf;
