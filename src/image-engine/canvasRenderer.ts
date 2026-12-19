import type { CanvasOverlay, CropRect, ImageAdjustments } from '../types';
import { applyAdjustmentsToImageData } from './filters';

/**
 * Draw any CanvasOverlay (text or shape) onto a 2D canvas context.
 */
export function drawOverlaysToContext(ctx: CanvasRenderingContext2D, overlays: CanvasOverlay[]): void {
  for (const ov of overlays) {
    ctx.save();
    if (ov.kind === 'text') {
      const weight = ov.bold ? '700' : '400';
      const style = ov.italic ? 'italic' : 'normal';
      ctx.font = `${style} ${weight} ${ov.fontSize}px "${ov.fontFamily}", sans-serif`;
      ctx.fillStyle = ov.color;
      ctx.textBaseline = 'top';
      const lines = ov.text.split('\n');
      const lineHeight = ov.fontSize * 1.2;
      lines.forEach((line, idx) => {
        ctx.fillText(line, ov.x, ov.y + idx * lineHeight);
      });
    } else {
      ctx.strokeStyle = ov.strokeColor;
      ctx.fillStyle = ov.fillColor;
      ctx.lineWidth = ov.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (ov.shape === 'rect') {
        if (ov.fillEnabled) {
          ctx.fillRect(ov.x, ov.y, ov.width, ov.height);
        }
        if (ov.strokeWidth > 0) {
          ctx.strokeRect(ov.x, ov.y, ov.width, ov.height);
        }
      } else if (ov.shape === 'circle') {
        const cx = ov.x + ov.width / 2;
        const cy = ov.y + ov.height / 2;
        const rx = Math.abs(ov.width) / 2;
        const ry = Math.abs(ov.height) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
        if (ov.fillEnabled) ctx.fill();
        if (ov.strokeWidth > 0) ctx.stroke();
      } else if (ov.shape === 'line') {
        ctx.beginPath();
        ctx.moveTo(ov.x, ov.y);
        ctx.lineTo(ov.x + ov.width, ov.y + ov.height);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/**
 * Render an ImageData buffer with live adjustments and overlays onto a new offscreen HTMLCanvasElement.
 */
export function renderCompositeCanvas(
  baseImage: ImageData,
  adjustments: ImageAdjustments,
  overlays: CanvasOverlay[],
  bgFill?: string
): HTMLCanvasElement {
  const adjusted = applyAdjustmentsToImageData(baseImage, adjustments);
  const canvas = document.createElement('canvas');
  canvas.width = adjusted.width;
  canvas.height = adjusted.height;
  const ctx = canvas.getContext('2d')!;

  if (bgFill && bgFill !== 'transparent') {
    ctx.fillStyle = bgFill;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const tmp = document.createElement('canvas');
  tmp.width = adjusted.width;
  tmp.height = adjusted.height;
  tmp.getContext('2d')!.putImageData(adjusted, 0, 0);

  ctx.drawImage(tmp, 0, 0);
  if (overlays.length > 0) {
    drawOverlaysToContext(ctx, overlays);
  }
  return canvas;
}

export function imageDataToCanvas(imageData: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  canvas.getContext('2d')!.putImageData(imageData, 0, 0);
  return canvas;
}

export function cropImageData(source: ImageData, rect: CropRect): ImageData {
  const x = Math.max(0, Math.min(source.width - 1, Math.round(rect.x)));
  const y = Math.max(0, Math.min(source.height - 1, Math.round(rect.y)));
  const w = Math.max(1, Math.min(source.width - x, Math.round(rect.width)));
  const h = Math.max(1, Math.min(source.height - y, Math.round(rect.height)));

  const srcCanvas = imageDataToCanvas(source);
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = w;
  dstCanvas.height = h;
  const ctx = dstCanvas.getContext('2d')!;
  ctx.drawImage(srcCanvas, x, y, w, h, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

export function resizeImageData(source: ImageData, targetWidth: number, targetHeight: number): ImageData {
  const w = Math.max(1, Math.round(targetWidth));
  const h = Math.max(1, Math.round(targetHeight));
  const srcCanvas = imageDataToCanvas(source);
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = w;
  dstCanvas.height = h;
  const ctx = dstCanvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

export function rotateImageData90(source: ImageData): ImageData {
  const srcCanvas = imageDataToCanvas(source);
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = source.height;
  dstCanvas.height = source.width;
  const ctx = dstCanvas.getContext('2d')!;
  ctx.translate(dstCanvas.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(srcCanvas, 0, 0);
  return ctx.getImageData(0, 0, dstCanvas.width, dstCanvas.height);
}

export function rotateImageData90CCW(source: ImageData): ImageData {
  const srcCanvas = imageDataToCanvas(source);
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = source.height;
  dstCanvas.height = source.width;
  const ctx = dstCanvas.getContext('2d')!;
  ctx.translate(0, dstCanvas.height);
  ctx.rotate(-Math.PI / 2);
  ctx.drawImage(srcCanvas, 0, 0);
  return ctx.getImageData(0, 0, dstCanvas.width, dstCanvas.height);
}

export function rotateImageData180(source: ImageData): ImageData {
  const srcCanvas = imageDataToCanvas(source);
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = source.width;
  dstCanvas.height = source.height;
  const ctx = dstCanvas.getContext('2d')!;
  ctx.translate(dstCanvas.width, dstCanvas.height);
  ctx.rotate(Math.PI);
  ctx.drawImage(srcCanvas, 0, 0);
  return ctx.getImageData(0, 0, dstCanvas.width, dstCanvas.height);
}

export function rotateImageDataByAngle(source: ImageData, angleDeg: number, bgHex = 'transparent'): ImageData {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const newW = Math.max(1, Math.round(source.width * cos + source.height * sin));
  const newH = Math.max(1, Math.round(source.width * sin + source.height * cos));

  const srcCanvas = imageDataToCanvas(source);
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = Math.min(6000, newW);
  dstCanvas.height = Math.min(6000, newH);
  const ctx = dstCanvas.getContext('2d')!;
  if (bgHex && bgHex !== 'transparent') {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, dstCanvas.width, dstCanvas.height);
  }
  ctx.translate(dstCanvas.width / 2, dstCanvas.height / 2);
  ctx.rotate(rad);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, -source.width / 2, -source.height / 2);
  return ctx.getImageData(0, 0, dstCanvas.width, dstCanvas.height);
}

export function flipImageData(source: ImageData, direction: 'horizontal' | 'vertical'): ImageData {
  const srcCanvas = imageDataToCanvas(source);
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = source.width;
  dstCanvas.height = source.height;
  const ctx = dstCanvas.getContext('2d')!;
  if (direction === 'horizontal') {
    ctx.translate(dstCanvas.width, 0);
    ctx.scale(-1, 1);
  } else {
    ctx.translate(0, dstCanvas.height);
    ctx.scale(1, -1);
  }
  ctx.drawImage(srcCanvas, 0, 0);
  return ctx.getImageData(0, 0, dstCanvas.width, dstCanvas.height);
}

export function createBlankImageData(width: number, height: number, fillHex: string): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d')!;
  if (fillHex !== 'transparent') {
    ctx.fillStyle = fillHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Load an Image File / Blob into an ImageData safely without exceeding memory limits.
 */
export async function loadFileToImageData(file: File | Blob): Promise<{ imageData: ImageData; mimeType: string; name: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = url;
    });

    // Guard ultra-large images (> 6000px edge) to keep browser/desktop responsive
    const maxEdge = 6000;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > maxEdge || h > maxEdge) {
      const scale = maxEdge / Math.max(w, h);
      w = Math.round(w * scale);
      h = Math.round(h * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    const fileName = file instanceof File ? file.name : 'image.png';
    return {
      imageData: ctx.getImageData(0, 0, w, h),
      mimeType: file.type || 'image/png',
      name: fileName,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function cloneImageData(src: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
}
