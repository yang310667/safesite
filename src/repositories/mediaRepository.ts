/**
 * MediaRepository — 透過 IndexedDB 儲存現場巡檢與缺失改善照片，
 * 避免大量 Base64 圖片寫入 LocalStorage 導致容量不足。
 * 若於非支援 IndexedDB 環境（如單元測試），自動回退至記憶體儲存。
 */

export interface StoredMedia {
  id: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
}

const DB_NAME = 'SafeSiteMediaDB';
const DB_VERSION = 1;
const STORE_NAME = 'media';

const memoryFallback = new Map<string, StoredMedia>();

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const mediaRepository = {
  async saveMedia(fileName: string, mimeType: string, dataUrl: string): Promise<StoredMedia> {
    const item: StoredMedia = {
      id: `MED-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      fileName,
      mimeType,
      dataUrl,
      createdAt: new Date().toISOString(),
    };

    if (!hasIndexedDB()) {
      memoryFallback.set(item.id, item);
      return item;
    }

    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => {
        db.close();
        resolve(item);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  },

  async saveFile(file: File): Promise<StoredMedia> {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    return this.saveMedia(file.name, file.type || 'image/jpeg', dataUrl);
  },

  async getMedia(id: string): Promise<StoredMedia | null> {
    if (!hasIndexedDB()) {
      return memoryFallback.get(id) ?? null;
    }
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredMedia | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  },

  async getMany(ids: string[]): Promise<StoredMedia[]> {
    const results = await Promise.all(ids.map((id) => this.getMedia(id)));
    return results.filter((m): m is StoredMedia => m !== null);
  },

  async deleteMedia(id: string): Promise<void> {
    if (!hasIndexedDB()) {
      memoryFallback.delete(id);
      return;
    }
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  },

  async clearAll(): Promise<void> {
    memoryFallback.clear();
    if (!hasIndexedDB()) return;
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  },
};
