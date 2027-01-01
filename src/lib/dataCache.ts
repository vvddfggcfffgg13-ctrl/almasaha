/**
 * Lightweight, zero-dependency SWR cache + in-flight request deduplicator.
 * - Memory layer: instant synchronous access during SPA navigation (0ms).
 * - Optional Web Storage layer: safe public catalog snapshots ONLY (`pub:*`)
 *   persisted in localStorage so returning visitors & new tabs render real
 *   content immediately before background revalidation.
 * - Never persists private user/admin records (`priv:*`) to Web Storage.
 */

interface CacheEntry<T> {
  value: T;
  timestamp: number;
  maxAgeMs: number;
}

const MEMORY_CACHE = new Map<string, CacheEntry<unknown>>();
const IN_FLIGHT = new Map<string, Promise<unknown>>();
const STORAGE_PREFIX = 'almasaha_swr_v1:';
const MAX_PERSIST_AGE_MS = 7 * 24 * 60 * 60_000;
const MAX_PERSIST_BYTES = 450_000;

function getPersistStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    if (window.localStorage) return window.localStorage;
  } catch {
    // Fallback below if localStorage is blocked
  }
  try {
    if (window.sessionStorage) return window.sessionStorage;
  } catch {
    // Ignore storage errors
  }
  return null;
}

function isSafePublicKey(key: string): boolean {
  return key.startsWith('pub:');
}

function safeStorageGet<T>(key: string): CacheEntry<T> | null {
  if (!isSafePublicKey(key)) return null;
  try {
    const storage = getPersistStorage();
    if (!storage) return null;
    const raw =
      storage.getItem(STORAGE_PREFIX + key) ??
      (typeof window !== 'undefined' && storage !== window.sessionStorage
        ? window.sessionStorage?.getItem(STORAGE_PREFIX + key) ?? null
        : null);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.timestamp !== 'number' || !('value' in parsed)) {
      return null;
    }
    if (Date.now() - parsed.timestamp > MAX_PERSIST_AGE_MS) {
      storage.removeItem(STORAGE_PREFIX + key);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function safeStorageSet<T>(key: string, entry: CacheEntry<T>): void {
  if (!isSafePublicKey(key)) return;
  try {
    const storage = getPersistStorage();
    if (!storage) return;
    const serialized = JSON.stringify(entry);
    if (serialized.length > MAX_PERSIST_BYTES) return;
    storage.setItem(STORAGE_PREFIX + key, serialized);
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

function safeStorageRemoveByPrefix(prefix?: string): void {
  if (typeof window === 'undefined') return;
  const fullPrefix = STORAGE_PREFIX + (prefix ?? '');
  const storages: Storage[] = [];
  try {
    if (window.localStorage) storages.push(window.localStorage);
  } catch {
    // Ignore
  }
  try {
    if (window.sessionStorage && window.sessionStorage !== window.localStorage) {
      storages.push(window.sessionStorage);
    }
  } catch {
    // Ignore
  }
  for (const storage of storages) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(fullPrefix)) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        storage.removeItem(k);
      }
    } catch {
      // Ignore storage errors
    }
  }
}

/**
 * Reads a cached value even if stale (for Stale-While-Revalidate instant paint).
 */
export function peekCached<T>(key: string, allowSessionStorage = false): T | undefined {
  const mem = MEMORY_CACHE.get(key) as CacheEntry<T> | undefined;
  if (mem) return mem.value;

  if (allowSessionStorage) {
    const stored = safeStorageGet<T>(key);
    if (stored) {
      MEMORY_CACHE.set(key, stored);
      return stored.value;
    }
  }
  return undefined;
}

/**
 * Reads a cached value ONLY if it is still within its TTL.
 */
export function getFreshCached<T>(key: string, allowSessionStorage = false): T | undefined {
  const mem = MEMORY_CACHE.get(key) as CacheEntry<T> | undefined;
  if (mem) {
    if (Date.now() - mem.timestamp < mem.maxAgeMs) {
      return mem.value;
    }
    return undefined;
  }
  if (allowSessionStorage) {
    const stored = safeStorageGet<T>(key);
    if (stored) {
      MEMORY_CACHE.set(key, stored);
      if (Date.now() - stored.timestamp < stored.maxAgeMs) {
        return stored.value;
      }
    }
  }
  return undefined;
}

export function setCached<T>(
  key: string,
  value: T,
  options?: { maxAgeMs?: number; persist?: boolean }
): T {
  const entry: CacheEntry<T> = {
    value,
    timestamp: Date.now(),
    maxAgeMs: options?.maxAgeMs ?? 60_000,
  };
  MEMORY_CACHE.set(key, entry);
  if (options?.persist) {
    safeStorageSet(key, entry);
  }
  return value;
}

export function invalidateCachePrefix(prefix: string): void {
  for (const k of Array.from(MEMORY_CACHE.keys())) {
    if (k.startsWith(prefix)) {
      MEMORY_CACHE.delete(k);
    }
  }
  safeStorageRemoveByPrefix(prefix);
}

export function clearPrivateCache(): void {
  for (const k of Array.from(MEMORY_CACHE.keys())) {
    if (k.startsWith('priv:')) {
      MEMORY_CACHE.delete(k);
    }
  }
}

export interface DedupeFetchOptions {
  maxAgeMs?: number;
  persist?: boolean;
  forceRefresh?: boolean;
  timeoutMs?: number;
  staleOnError?: boolean;
}

/**
 * Deduplicates simultaneous in-flight requests AND caches successful responses.
 * Guards against stalled promises with a configurable timeout so a single hung
 * network call never permanently locks a cache key.
 */
export async function dedupeFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: DedupeFetchOptions
): Promise<T> {
  const maxAgeMs = options?.maxAgeMs ?? 60_000;
  const persist = Boolean(options?.persist);
  const timeoutMs = options?.timeoutMs ?? 20_000;
  const staleOnError = options?.staleOnError ?? isSafePublicKey(key);

  if (!options?.forceRefresh) {
    const fresh = getFreshCached<T>(key, persist);
    if (fresh !== undefined) {
      return fresh;
    }
  }

  const existing = IN_FLIGHT.get(key) as Promise<T> | undefined;
  if (existing && !options?.forceRefresh) {
    return existing;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const raceTimeout =
    timeoutMs > 0
      ? new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`انتهت مهلة الطلب (${Math.round(timeoutMs / 1000)} ثانية).`));
          }, timeoutMs);
        })
      : null;

  const basePromise = fetcher();
  const promise = (raceTimeout ? Promise.race([basePromise, raceTimeout]) : basePromise)
    .then((result) => {
      setCached(key, result, { maxAgeMs, persist });
      return result;
    })
    .catch((err) => {
      if (staleOnError) {
        const stale = peekCached<T>(key, persist);
        if (stale !== undefined) {
          return stale;
        }
      }
      throw err;
    })
    .finally(() => {
      if (timer !== undefined) clearTimeout(timer);
      if (IN_FLIGHT.get(key) === promise) {
        IN_FLIGHT.delete(key);
      }
    });

  IN_FLIGHT.set(key, promise);
  return promise;
}
