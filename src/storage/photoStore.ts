export const PHOTO_DB_NAME = 'the_classics_photos';
export const PHOTO_STORE_NAME = 'photos';
export const PHOTO_MAX_DIMENSION = 1024;

export type CustomPhotoSlot = 'card_back' | 'table_cloth';

interface PhotoRecord {
  id: string;
  slot: CustomPhotoSlot;
  dataUrl: string;
  updatedAt: number;
}

const memoryFallback = new Map<string, PhotoRecord>();

function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openPhotoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PHOTO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PHOTO_STORE_NAME)) {
        db.createObjectStore(PHOTO_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open photo IndexedDB'));
  });
}

export function getPhotoSlotKey(slot: CustomPhotoSlot): string {
  return slot === 'card_back' ? 'custom_card_back' : 'custom_table_cloth';
}

/**
 * Resizes an uploaded image Blob/File so max(width, height) <= maxDimension (default 1024px)
 * and returns a PNG/JPEG data URL suitable for offline IndexedDB persistence.
 */
export async function resizeImageBlobToDataUrl(
  file: Blob,
  maxDimension: number = PHOTO_MAX_DIMENSION,
): Promise<string> {
  if (typeof document === 'undefined') {
    return readBlobAsDataUrl(file);
  }

  const rawDataUrl = await readBlobAsDataUrl(file);

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || maxDimension;
        const h = img.naturalHeight || img.height || maxDimension;
        const scale = Math.min(1, maxDimension / Math.max(1, w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const output = canvas.toDataURL('image/jpeg', 0.88);
        resolve(output || rawDataUrl);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Expected string result from FileReader'));
      };
      reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
      reader.readAsDataURL(blob);
    });
  }
  return blob.arrayBuffer().then((buf) => {
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = typeof btoa === 'function' ? btoa(binary) : '';
    const mime = blob.type || 'image/png';
    return `data:${mime};base64,${base64}`;
  });
}

/**
 * Stores a custom photo data URL in IndexedDB `the_classics_photos` (with graceful in-memory fallback).
 */
export async function saveCustomPhotoDataUrl(
  slot: CustomPhotoSlot,
  dataUrl: string,
  customId?: string,
): Promise<string> {
  const id = customId ?? getPhotoSlotKey(slot);
  const record: PhotoRecord = {
    id,
    slot,
    dataUrl,
    updatedAt: Date.now(),
  };

  memoryFallback.set(id, record);

  if (!hasIndexedDb()) {
    return id;
  }

  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(PHOTO_STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Failed to store photo'));
    });
    db.close();
  } catch {
    // Graceful fallback already cached in memoryFallback
  }

  return id;
}

/**
 * Convenience helper: resizes an uploaded File/Blob (<= 1024px) and saves it to IndexedDB.
 */
export async function uploadAndStoreCustomPhoto(
  slot: CustomPhotoSlot,
  file: Blob,
): Promise<{ id: string; dataUrl: string }> {
  const dataUrl = await resizeImageBlobToDataUrl(file, PHOTO_MAX_DIMENSION);
  const id = await saveCustomPhotoDataUrl(slot, dataUrl);
  return { id, dataUrl };
}

/**
 * Loads a stored custom photo data URL by ID (or slot).
 */
export async function loadCustomPhoto(idOrSlot: string): Promise<string | undefined> {
  const id =
    idOrSlot === 'card_back' || idOrSlot === 'table_cloth'
      ? getPhotoSlotKey(idOrSlot)
      : idOrSlot;

  if (hasIndexedDb()) {
    try {
      const db = await openPhotoDb();
      const record = await new Promise<PhotoRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(PHOTO_STORE_NAME, 'readonly');
        const store = tx.objectStore(PHOTO_STORE_NAME);
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result as PhotoRecord | undefined);
        req.onerror = () => reject(req.error ?? new Error('Failed to read photo'));
      });
      db.close();
      if (record?.dataUrl) {
        memoryFallback.set(id, record);
        return record.dataUrl;
      }
    } catch {
      // Fall back to memory cache
    }
  }

  return memoryFallback.get(id)?.dataUrl;
}

/**
 * Deletes a stored custom photo by ID (or slot).
 */
export async function deleteCustomPhoto(idOrSlot: string): Promise<void> {
  const id =
    idOrSlot === 'card_back' || idOrSlot === 'table_cloth'
      ? getPhotoSlotKey(idOrSlot)
      : idOrSlot;

  memoryFallback.delete(id);

  if (!hasIndexedDb()) return;

  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(PHOTO_STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Failed to delete photo'));
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors gracefully
  }
}
