/**
 * Non-blocking IndexedDB session persistence for MY PHOTOSHOP.
 * Automatically saves & restores open documents and active workspace mode so
 * open photos never vanish if the browser tab refreshes, reloads, or wakes from sleep.
 * (No 5 MB localStorage quota limits; stores lossless PNG Blobs asynchronously.)
 */

import type { CanvasOverlay, DimensionUnit, GuideLine, ImageAdjustments, StudioMode } from '../types';
import type { ColorMode } from '../components/TopToolbar';

export interface PersistedDocMeta {
  id: string;
  fileName: string;
  mimeType: string;
  dpi: number;
  colorMode: ColorMode;
  adjustments: ImageAdjustments;
  overlays: CanvasOverlay[];
  guides: GuideLine[];
  isDirty: boolean;
}

export interface PersistedDocEntry {
  meta: PersistedDocMeta;
  baseBlob: Blob;
  originalBlob: Blob;
}

export interface PersistedSession {
  activeDocId: string | null;
  studioMode: StudioMode;
  rulerUnit: DimensionUnit;
  docs: PersistedDocEntry[];
}

const DB_NAME = 'my-photoshop-session-db';
const DB_VERSION = 1;
const STORE_NAME = 'session';
const SESSION_KEY = 'active-session-v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function imageDataToPngBlob(img: ImageData): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.putImageData(img, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to encode PNG blob');
  return blob;
}

export async function pngBlobToImageData(blob: Blob): Promise<ImageData> {
  const url = URL.createObjectURL(blob);
  try {
    const el = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode cached session image'));
      img.src = url;
    });
    const c = document.createElement('canvas');
    c.width = el.naturalWidth;
    c.height = el.naturalHeight;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(el, 0, 0);
    return ctx.getImageData(0, 0, c.width, c.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function savePersistedSession(session: PersistedSession): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(session, SESSION_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage quota/private-mode errors gracefully
  }
}

export async function loadPersistedSession(): Promise<PersistedSession | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openDb();
    const res = await new Promise<PersistedSession | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(SESSION_KEY);
      req.onsuccess = () => resolve((req.result as PersistedSession) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}
