/**
 * Lightweight, zero-dependency SWR cache + in-flight request deduplicator.
 * - Memory layer: instant synchronous access during SPA navigation (0ms).
 * - Optional sessionStorage layer: safe public catalog snapshots only
 *   (settings, categories, authors, public lists) so full reloads stay smooth.
 * - Never persists private user/admin records to Web Storage.
 */

interface CacheEntry<T> {
  value: T;
  timestamp: number;
  maxAgeMs: number;
}

const MEMORY_CACHE = new Map<string, CacheEntry<unknown>>();
const IN_FLIGHT = new Map<string, Promise<unknown>>();
const STORAGE_PREFIX = 'almasaha_swr_v1:';

function safeStorageGet<T>(key: string): CacheEntry<T> | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.timestamp !== 'number' || !('value' in parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function safeStorageSet<T>(key: string, entry: CacheEntry<T>): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

function safeStorageRemoveByPrefix(prefix?: string): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    const fullPrefix = STORAGE_PREFIX + (prefix ?? '');
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(fullPrefix)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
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
}

/**
 * Deduplicates simultaneous in-flight requests AND caches successful responses.
 * Throws real errors without caching failures.
 */
export async function dedupeFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: DedupeFetchOptions
): Promise<T> {
  const maxAgeMs = options?.maxAgeMs ?? 60_000;
  const persist = Boolean(options?.persist);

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

  const promise = fetcher()
    .then((result) => {
      setCached(key, result, { maxAgeMs, persist });
      return result;
    })
    .finally(() => {
      if (IN_FLIGHT.get(key) === promise) {
        IN_FLIGHT.delete(key);
      }
    });

  IN_FLIGHT.set(key, promise);
  return promise;
}
