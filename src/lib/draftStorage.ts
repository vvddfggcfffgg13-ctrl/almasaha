/**
 * Reliable local IndexedDB draft storage for ALMASAHA editors.
 *
 * - Keeps drafts strictly separated by kind (article / poem / poem-submit),
 *   authenticated user ID, and item ID ('new' vs existing article id).
 * - Stores optional pending/cropped cover image Blobs directly in IndexedDB
 *   (no localStorage 5MB limit and no loss of selected images on refresh).
 * - Never auto-publishes drafts and never modifies Supabase/RLS.
 */

export type DraftScope = 'article' | 'poem' | 'poem-submit';

export interface StoredCoverBlob {
  blob: Blob;
  fileName: string;
  mimeType: string;
}

export interface StoredDraft<T> {
  key: string;
  scope: DraftScope;
  ownerId: string;
  recordId: string;
  savedAt: number;
  baseUpdatedAt?: string | null;
  data: T;
  coverImage?: StoredCoverBlob | null;
}

const DB_NAME = 'almasaha_editor_drafts_v1';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';

let dbPromise: Promise<IDBDatabase | null> | null = null;

const IDB_OP_TIMEOUT_MS = 2000;

function openDraftDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null, resetCache = false) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (resetCache) dbPromise = null;
      resolve(db);
    };
    const timer = window.setTimeout(() => finish(null, true), IDB_OP_TIMEOUT_MS);

    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        if (settled) {
          db.close();
          return;
        }
        finish(db);
      };
      req.onerror = () => finish(null, true);
      req.onblocked = () => finish(null, true);
    } catch {
      finish(null, true);
    }
  });

  return dbPromise;
}

export function buildDraftKey(
  scope: DraftScope,
  ownerId?: string | null,
  recordId?: string | null
): string {
  const safeOwner = (ownerId ?? '').trim() || 'guest';
  const safeRecord = (recordId ?? '').trim() || 'new';
  return `${scope}:${safeOwner}:${safeRecord}`;
}

export async function saveDraft<T>(draft: StoredDraft<T>): Promise<boolean> {
  const db = await openDraftDb();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), IDB_OP_TIMEOUT_MS);

    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(draft);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

export async function loadDraft<T>(key: string): Promise<StoredDraft<T> | null> {
  const db = await openDraftDb();
  if (!db) return null;

  return new Promise<StoredDraft<T> | null>((resolve) => {
    let settled = false;
    const finish = (value: StoredDraft<T> | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), IDB_OP_TIMEOUT_MS);

    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        finish((req.result as StoredDraft<T> | undefined) ?? null);
      };
      req.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function deleteDraft(key: string): Promise<boolean> {
  const db = await openDraftDb();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), IDB_OP_TIMEOUT_MS);

    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

export function formatDraftTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function formatDraftDateTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

/**
 * Checks whether a restored draft for an existing record should be applied.
 * - For new items ('new'), always restore a non-empty draft.
 * - For existing saved items, restore only if the local draft is newer than the server copy
 *   (prevents silently overwriting newer server edits with an old stale draft).
 */
export function shouldRestoreDraft(
  draftSavedAt: number,
  isNewRecord: boolean,
  serverUpdatedAt?: string | null
): boolean {
  if (isNewRecord) return true;
  if (!serverUpdatedAt) return true;
  const serverMs = new Date(serverUpdatedAt).getTime();
  if (Number.isNaN(serverMs)) return true;
  // Allow a tiny 2-second grace buffer for clock skew right after save
  return draftSavedAt > serverMs + 2000;
}
