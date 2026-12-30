/**
 * Cloudflare Durable Object: NewsLock
 * Single authoritative, strongly-consistent, persistent mutex for ALMASAHA NEWSROOM.
 *
 * Uses Durable Object transactional Storage (compatible with SQLite-backed DO via `new_sqlite_classes`).
 * Does NOT rely on setTimeout or in-memory JS timers for lock expiration.
 * Never exposes or logs ownership tokens in status responses or error logs.
 */

export type NewsLockScope = 'ingest' | 'ai' | 'publish' | 'full';

export interface StoredNewsLock {
  owner: string;
  token: string;
  scope: NewsLockScope;
  trigger: string;
  startedAt: string;
  heartbeatAt: string;
  expiresAt: string;
  leaseVersion: number;
}

export interface PublicNewsLock {
  owner: string;
  scope: NewsLockScope;
  trigger: string;
  startedAt: string;
  heartbeatAt: string;
  expiresAt: string;
  leaseVersion: number;
  backend: 'durable_object';
}

export interface DurableObjectStorageLike {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  transaction?<T>(closure: (txn: DurableObjectStorageLike) => Promise<T>): Promise<T>;
}

export interface DurableObjectStateLike {
  storage: DurableObjectStorageLike;
}

export const NEWS_LOCK_STORAGE_KEY = 'news_lock_state_v1';
export const DEFAULT_LOCK_TTL_MS = 2 * 60_000;
export const MIN_LOCK_TTL_MS = 10_000;
export const MAX_LOCK_TTL_MS = 10 * 60_000;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function clampTtlMs(raw: unknown): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : DEFAULT_LOCK_TTL_MS;
  return Math.max(MIN_LOCK_TTL_MS, Math.min(MAX_LOCK_TTL_MS, Math.floor(n)));
}

function normalizeScope(raw: unknown): NewsLockScope {
  if (raw === 'ingest' || raw === 'ai' || raw === 'publish' || raw === 'full') return raw;
  return 'full';
}

function sanitizeNowMs(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return Date.now();
}

function isExpired(lock: StoredNewsLock, nowMs: number): boolean {
  const expMs = Date.parse(lock.expiresAt);
  if (!Number.isFinite(expMs)) return true;
  return nowMs >= expMs;
}

function toPublicLock(lock: StoredNewsLock): PublicNewsLock {
  return {
    owner: lock.owner,
    scope: lock.scope,
    trigger: lock.trigger,
    startedAt: lock.startedAt,
    heartbeatAt: lock.heartbeatAt,
    expiresAt: lock.expiresAt,
    leaseVersion: lock.leaseVersion,
    backend: 'durable_object',
  };
}

function generateLockToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const uuid = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now().toString(36);
  return `ntk-${uuid}-${hex}`;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export class NewsLock {
  private readonly state: DurableObjectStateLike;
  private opQueue: Promise<unknown> = Promise.resolve();

  constructor(state: DurableObjectStateLike) {
    this.state = state;
  }

  private runExclusive<T>(fn: (storage: DurableObjectStorageLike) => Promise<T>): Promise<T> {
    const run = this.opQueue.then(async () => {
      if (typeof this.state.storage.transaction === 'function') {
        return await this.state.storage.transaction((txn) => fn(txn));
      }
      return await fn(this.state.storage);
    });
    this.opQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');

    if (path.endsWith('/status') && (request.method === 'GET' || request.method === 'POST')) {
      return this.handleStatus(request);
    }
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
    }

    let body: Record<string, unknown> = {};
    try {
      const text = await request.text();
      if (text) {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          body = parsed as Record<string, unknown>;
        }
      }
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON request body' }, 400);
    }

    if (path.endsWith('/acquire')) return this.handleAcquire(body);
    if (path.endsWith('/heartbeat')) return this.handleHeartbeat(body);
    if (path.endsWith('/release')) return this.handleRelease(body);
    return jsonResponse({ ok: false, error: 'Unknown lock action' }, 404);
  }

  private async handleStatus(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const nowParam = url.searchParams.get('nowMs');
    const nowMs = nowParam ? sanitizeNowMs(Number(nowParam)) : Date.now();

    return this.runExclusive(async (storage) => {
      const current = await storage.get<StoredNewsLock>(NEWS_LOCK_STORAGE_KEY);
      if (!current) {
        return jsonResponse({
          ok: true,
          backend: 'durable_object',
          locked: false,
          expired: false,
          lock: null,
        });
      }
      if (isExpired(current, nowMs)) {
        return jsonResponse({
          ok: true,
          backend: 'durable_object',
          locked: false,
          expired: true,
          lock: toPublicLock(current),
        });
      }
      return jsonResponse({
        ok: true,
        backend: 'durable_object',
        locked: true,
        expired: false,
        lock: toPublicLock(current),
      });
    });
  }

  private async handleAcquire(body: Record<string, unknown>): Promise<Response> {
    const owner = typeof body.owner === 'string' ? body.owner.trim() : '';
    const trigger = typeof body.trigger === 'string' && body.trigger.trim() ? body.trigger.trim().slice(0, 64) : 'unknown';
    const scope = normalizeScope(body.scope);
    const ttlMs = clampTtlMs(body.ttlMs);
    const nowMs = sanitizeNowMs(body.nowMs);
    const providedToken = typeof body.token === 'string' ? body.token.trim() : '';

    if (!owner || owner.length > 160) {
      return jsonResponse({ ok: false, acquired: false, backend: 'durable_object', error: 'Invalid lock owner' }, 400);
    }

    return this.runExclusive(async (storage) => {
      const current = await storage.get<StoredNewsLock>(NEWS_LOCK_STORAGE_KEY);
      let recoveredExpired = false;
      let expiredOwner: string | null = null;
      let expiredAt: string | null = null;

      if (current) {
        if (!isExpired(current, nowMs)) {
          // Allow idempotent renewal ONLY if caller proves exact owner + token
          if (current.owner === owner && providedToken && constantTimeEqual(providedToken, current.token)) {
            const renewed: StoredNewsLock = {
              ...current,
              heartbeatAt: new Date(nowMs).toISOString(),
              expiresAt: new Date(nowMs + ttlMs).toISOString(),
            };
            await storage.put(NEWS_LOCK_STORAGE_KEY, renewed);
            return jsonResponse({
              ok: true,
              acquired: true,
              reentrant: true,
              backend: 'durable_object',
              recoveredExpired: false,
              lock: toPublicLock(renewed),
              token: renewed.token,
            });
          }

          return jsonResponse(
            {
              ok: true,
              acquired: false,
              backend: 'durable_object',
              reason: 'conflict',
              lock: toPublicLock(current),
            },
            409
          );
        }

        recoveredExpired = true;
        expiredOwner = current.owner;
        expiredAt = current.expiresAt;
      }

      const next: StoredNewsLock = {
        owner,
        token: generateLockToken(),
        scope,
        trigger,
        startedAt: new Date(nowMs).toISOString(),
        heartbeatAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(nowMs + ttlMs).toISOString(),
        leaseVersion: (current?.leaseVersion ?? 0) + 1,
      };
      await storage.put(NEWS_LOCK_STORAGE_KEY, next);

      return jsonResponse({
        ok: true,
        acquired: true,
        backend: 'durable_object',
        recoveredExpired,
        expiredOwner,
        expiredAt,
        lock: toPublicLock(next),
        token: next.token,
      });
    });
  }

  private async handleHeartbeat(body: Record<string, unknown>): Promise<Response> {
    const owner = typeof body.owner === 'string' ? body.owner.trim() : '';
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const ttlMs = clampTtlMs(body.ttlMs);
    const nowMs = sanitizeNowMs(body.nowMs);

    if (!owner || !token) {
      return jsonResponse(
        { ok: false, renewed: false, backend: 'durable_object', reason: 'missing_credentials' },
        400
      );
    }

    return this.runExclusive(async (storage) => {
      const current = await storage.get<StoredNewsLock>(NEWS_LOCK_STORAGE_KEY);
      if (!current) {
        return jsonResponse(
          { ok: false, renewed: false, backend: 'durable_object', reason: 'missing' },
          404
        );
      }
      if (isExpired(current, nowMs)) {
        await storage.delete(NEWS_LOCK_STORAGE_KEY);
        return jsonResponse(
          {
            ok: false,
            renewed: false,
            backend: 'durable_object',
            reason: 'expired',
            lock: toPublicLock(current),
          },
          409
        );
      }
      if (current.owner !== owner || !constantTimeEqual(token, current.token)) {
        return jsonResponse(
          {
            ok: false,
            renewed: false,
            backend: 'durable_object',
            reason: 'token_mismatch',
            lock: toPublicLock(current),
          },
          403
        );
      }

      const updated: StoredNewsLock = {
        ...current,
        heartbeatAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(nowMs + ttlMs).toISOString(),
      };
      await storage.put(NEWS_LOCK_STORAGE_KEY, updated);

      return jsonResponse({
        ok: true,
        renewed: true,
        backend: 'durable_object',
        lock: toPublicLock(updated),
      });
    });
  }

  private async handleRelease(body: Record<string, unknown>): Promise<Response> {
    const owner = typeof body.owner === 'string' ? body.owner.trim() : '';
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const nowMs = sanitizeNowMs(body.nowMs);

    if (!owner || !token) {
      return jsonResponse(
        { ok: false, released: false, backend: 'durable_object', reason: 'missing_credentials' },
        400
      );
    }

    return this.runExclusive(async (storage) => {
      const current = await storage.get<StoredNewsLock>(NEWS_LOCK_STORAGE_KEY);
      if (!current) {
        return jsonResponse({
          ok: true,
          released: true,
          backend: 'durable_object',
          reason: 'already_absent',
        });
      }

      const matchesOwner = current.owner === owner && constantTimeEqual(token, current.token);
      if (isExpired(current, nowMs)) {
        await storage.delete(NEWS_LOCK_STORAGE_KEY);
        if (matchesOwner) {
          return jsonResponse({
            ok: true,
            released: true,
            backend: 'durable_object',
            reason: 'expired_and_cleared',
            lock: toPublicLock(current),
          });
        }
        return jsonResponse(
          {
            ok: false,
            released: false,
            backend: 'durable_object',
            reason: 'owner_mismatch_expired_cleared',
            lock: toPublicLock(current),
          },
          409
        );
      }

      if (!matchesOwner) {
        return jsonResponse(
          {
            ok: false,
            released: false,
            backend: 'durable_object',
            reason: 'token_mismatch',
            lock: toPublicLock(current),
          },
          403
        );
      }

      await storage.delete(NEWS_LOCK_STORAGE_KEY);
      return jsonResponse({
        ok: true,
        released: true,
        backend: 'durable_object',
        reason: 'released',
      });
    });
  }
}
