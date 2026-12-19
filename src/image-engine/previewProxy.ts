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

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
  srcCanvas.getContext('2d')!.putImageData(source, 0, 0);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = pw;
  dstCanvas.height = ph;
  const ctx = dstCanvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'low';
  ctx.drawImage(srcCanvas, 0, 0, pw, ph);

  return ctx.getImageData(0, 0, pw, ph);
}
