import type { ImageFormat } from '../types';
import { getExtensionForMime } from './units';

// CRC32 lookup table for PNG pHYs chunk injection
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Inject physical DPI (pHYs chunk) into a PNG byte buffer so Windows print shops honor exact dimensions.
 */
export function injectPngDpi(pngBytes: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  if (pngBytes.length < 33) return new Uint8Array(pngBytes);
  const ppm = Math.max(1, Math.round(dpi / 0.0254)); // pixels per meter
  const chunk = new Uint8Array(4 + 4 + 9 + 4);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9, false); // length
  chunk[4] = 0x70; // p
  chunk[5] = 0x48; // H
  chunk[6] = 0x59; // Y
  chunk[7] = 0x73; // s
  view.setUint32(8, ppm, false);
  view.setUint32(12, ppm, false);
  chunk[16] = 1; // unit = meters
  const crc = crc32(chunk.subarray(4, 17));
  view.setUint32(17, crc, false);

  // PNG signature (8 bytes) + IHDR chunk (4 len + 4 type + 13 data + 4 crc = 25 bytes) => insert at offset 33
  const insertPos = 33;
  const out = new Uint8Array(pngBytes.length + chunk.length);
  out.set(pngBytes.subarray(0, insertPos), 0);
  out.set(chunk, insertPos);
  out.set(pngBytes.subarray(insertPos), insertPos + chunk.length);
  return out;
}

/**
 * Set JFIF APP0 DPI density header inside a JPEG byte buffer.
 */
export function injectJpegDpi(jpegBytes: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  const safeDpi = Math.max(1, Math.min(65535, Math.round(dpi)));
  // Check SOI (FF D8) + APP0 JFIF (FF E0 ... 'JFIF\0')
  if (
    jpegBytes.length > 20 &&
    jpegBytes[0] === 0xff &&
    jpegBytes[1] === 0xd8 &&
    jpegBytes[2] === 0xff &&
    jpegBytes[3] === 0xe0 &&
    jpegBytes[6] === 0x4a && // J
    jpegBytes[7] === 0x46 && // F
    jpegBytes[8] === 0x49 && // I
    jpegBytes[9] === 0x46 && // F
    jpegBytes[10] === 0x00
  ) {
    const out = new Uint8Array(jpegBytes);
    out[13] = 1; // dots per inch
    out[14] = (safeDpi >> 8) & 0xff;
    out[15] = safeDpi & 0xff;
    out[16] = (safeDpi >> 8) & 0xff;
    out[17] = safeDpi & 0xff;
    return out;
  }
  return new Uint8Array(jpegBytes);
}

/**
 * Encode an HTMLCanvasElement as a valid, fully offline PDF 1.4 document embedding the JPEG image
 * at the exact physical page dimensions matching the selected DPI.
 */
function encodePdfBlob(
  jpegBytes: Uint8Array,
  widthPx: number,
  heightPx: number,
  dpi: number
): Blob {
  const safeDpi = Math.max(1, dpi || 300);
  const widthPt = Number(((widthPx / safeDpi) * 72).toFixed(2));
  const heightPt = Number(((heightPx / safeDpi) * 72).toFixed(2));
  const enc = new TextEncoder();

  const chunks: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [0]; // object 0 is always free

  const pushBytes = (arr: Uint8Array) => {
    chunks.push(arr);
    offset += arr.length;
  };
  const pushStr = (str: string) => pushBytes(enc.encode(str));

  // Header (with binary marker bytes)
  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Object 1: Catalog
  offsets.push(offset);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Object 2: Pages
  offsets.push(offset);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // Object 3: Page
  offsets.push(offset);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt} ${heightPt}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // Object 4: Image XObject (DCTDecode JPEG stream)
  offsets.push(offset);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // Object 5: Content stream placing the image full-bleed on the page
  const content = `q\n${widthPt} 0 0 ${heightPt} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(offset);
  pushStr(`5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);

  // Cross-reference table
  const xrefStart = offset;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${offsets[i].toString().padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return new Blob([out], { type: 'application/pdf' });
}

/**
 * Convert an HTMLCanvasElement into a Blob in the requested format (JPEG, PNG, PDF) with DPI metadata.
 */
export async function exportCanvasToBlob(
  canvas: HTMLCanvasElement,
  format: ImageFormat,
  quality: number, // 10 to 100
  dpi: number
): Promise<Blob> {
  let exportCanvas = canvas;
  // Flatten transparent areas onto white for JPEG and PDF
  if (format === 'image/jpeg' || format === 'application/pdf') {
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    const ctx = flat.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, flat.width, flat.height);
    ctx.drawImage(canvas, 0, 0);
    exportCanvas = flat;
  }

  const q = Math.max(0.1, Math.min(1, quality / 100));

  if (format === 'application/pdf') {
    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      exportCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('PDF image encoding failed'))),
        'image/jpeg',
        q
      );
    });
    const jpegBytes = injectJpegDpi(new Uint8Array(await jpegBlob.arrayBuffer()), dpi);
    return encodePdfBlob(jpegBytes, canvas.width, canvas.height, dpi);
  }

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    exportCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Export failed'))),
      format,
      format === 'image/png' ? undefined : q
    );
  });

  if (format === 'image/png') {
    const arr = new Uint8Array(await rawBlob.arrayBuffer());
    return new Blob([injectPngDpi(arr, dpi)], { type: 'image/png' });
  }

  if (format === 'image/jpeg') {
    const arr = new Uint8Array(await rawBlob.arrayBuffer());
    return new Blob([injectJpegDpi(arr, dpi)], { type: 'image/jpeg' });
  }

  return rawBlob;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const base64 = result.split(',')[1] || '';
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to encode file data.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Trigger save via Electron native dialog when available, otherwise browser download.
 */
export async function saveBlobToDisk(
  blob: Blob,
  baseName: string,
  format: ImageFormat
): Promise<{ saved: boolean; filePath?: string; canceled?: boolean }> {
  const ext = getExtensionForMime(format);
  const cleanName = baseName.replace(/\.[^.]+$/, '') || 'my-photoshop-image';
  const fileName = `${cleanName}.${ext}`;

  if (window.electronAPI?.isElectron) {
    const base64Data = await blobToBase64(blob);
    const filterLabel = format === 'application/pdf' ? 'PDF Document' : `${ext.toUpperCase()} Image`;
    const res = await window.electronAPI.saveFileDialog({
      defaultPath: fileName,
      filters: [{ name: filterLabel, extensions: [ext] }],
      base64Data,
    });
    return { saved: res.ok, filePath: res.filePath, canceled: res.canceled };
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { saved: true, filePath: fileName };
}
