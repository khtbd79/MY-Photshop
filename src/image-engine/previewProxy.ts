let cachedSrcCanvas: HTMLCanvasElement | null = null;
let cachedDstCanvas: HTMLCanvasElement | null = null;

/**
 * Creates a fast downscaled ImageData proxy for silky 60fps live slider previews.
 * Full-resolution ImageData is always used when committing OK / saving / printing.
 */
export function createPreviewProxy(source: ImageData, maxDim = 840): ImageData {
  const { width, height } = source;
  const longest = Math.max(width, height);
  if (longest <= maxDim) {
    return source;
  }

  const scale = maxDim / longest;
  const pw = Math.max(1, Math.round(width * scale));
  const ph = Math.max(1, Math.round(height * scale));

  if (!cachedSrcCanvas) cachedSrcCanvas = document.createElement('canvas');
  if (!cachedDstCanvas) cachedDstCanvas = document.createElement('canvas');

  if (cachedSrcCanvas.width !== width) cachedSrcCanvas.width = width;
  if (cachedSrcCanvas.height !== height) cachedSrcCanvas.height = height;
  cachedSrcCanvas.getContext('2d')!.putImageData(source, 0, 0);

  if (cachedDstCanvas.width !== pw) cachedDstCanvas.width = pw;
  if (cachedDstCanvas.height !== ph) cachedDstCanvas.height = ph;
  const ctx = cachedDstCanvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'low';
  ctx.drawImage(cachedSrcCanvas, 0, 0, pw, ph);

  return ctx.getImageData(0, 0, pw, ph);
}
