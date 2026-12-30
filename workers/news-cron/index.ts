/**
 * Cloudflare Cron Trigger Worker for ALMASAHA NEWS.
 * Autonomous 24/7 dispatcher that runs independently of any browser or admin panel.
 *
 * Schedule in wrangler.toml: every 5 minutes (`* /5 * * * *`).
 * Each tick dispatches decoupled phases sequentially so every Pages Function call
 * stays safely within Cloudflare execution limits and checkpoints its own progress:
 *   1. `ingest_only`   -> Fetches active RSS feeds, enforces strict 24h Baghdad freshness, saves queue.
 *   2. `process_ai`    -> Processes pending/retry queue items with AI + prepares editorial covers.
 *   3. `publish_ready` -> Publishes eligible items in Auto mode (keeps them in Ready in Manual mode).
 *   4. Every 30 min    -> `archive_restore` batch for missing archive images.
 *   5. Every 6 hours   -> `image_health` check on published items.
 *
 * Required secrets in Cloudflare Worker settings:
 *   - SITE_URL: e.g. https://almasaha.pages.dev
 *   - NEWS_CRON_SECRET: matching the secret in Cloudflare Pages / server environment
 */
import { NewsLock, constantTimeEqual } from './newsLockDO.ts';

export { NewsLock };

export const NEWS_LOCK_OBJECT_NAME = 'global-newsroom-lock';

export interface DurableObjectStubLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
}

export interface Env {
  SITE_URL: string;
  NEWS_CRON_SECRET: string;
  NEWS_LOCK: DurableObjectNamespaceLike;
}

type CronMode =
  | 'full'
  | 'ingest_only'
  | 'process_ai'
  | 'retry_queue'
  | 'publish_ready'
  | 'archive_restore'
  | 'image_health';

function backoffWithJitter(attempt: number): number {
  const base = 1500 * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * 500);
  return Math.min(6000, base + jitter);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function dispatchMode(
  baseUrl: string,
  secret: string,
  mode: CronMode,
  opts?: { timeoutMs?: number; maxAttempts?: number }
): Promise<boolean> {
  const maxAttempts = opts?.maxAttempts ?? 2;
  const timeoutMs = opts?.timeoutMs ?? 35_000;
  const startedMs = Date.now();
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const res = await fetch(`${baseUrl}/api/news/admin/pipeline/cron`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cron-secret': secret,
        },
        body: JSON.stringify({ trigger: 'cron', mode }),
        signal: controller.signal,
      });
      const snippet = (await res.text().catch(() => '')).slice(0, 400);
      const elapsedMs = Date.now() - startedMs;
      console.log(
        `ALMASAHA News Cron [${mode}] status=${res.status} elapsed=${elapsedMs}ms attempt=${attempt + 1}:`,
        snippet
      );

      if (res.ok) {
        return true;
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        return false;
      }
      if (attempt < maxAttempts - 1) {
        await sleep(backoffWithJitter(attempt));
      }
    } catch (err) {
      const isAbort =
        timedOut ||
        (err instanceof Error && err.name === 'AbortError') ||
        (typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError');
      const elapsedMs = Date.now() - startedMs;
      if (isAbort) {
        console.error(
          `ALMASAHA News Cron [${mode}] timed out after ${elapsedMs}ms (attempt=${attempt + 1}) — skipping retry to prevent overlapping execution.`
        );
        return false;
      }
      console.error(
        `ALMASAHA News Cron [${mode}] attempt=${attempt + 1} elapsed=${elapsedMs}ms error:`,
        err
      );
      if (attempt < maxAttempts - 1) {
        await sleep(backoffWithJitter(attempt));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return false;
}

const ALLOWED_LOCK_PATHS = new Set([
  '/internal/news-lock/acquire',
  '/internal/news-lock/heartbeat',
  '/internal/news-lock/release',
  '/internal/news-lock/status',
]);

function workerJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function extractWorkerSecret(request: Request): string {
  return (
    request.headers.get('x-cron-secret') ||
    (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  ).trim();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');

    if (!ALLOWED_LOCK_PATHS.has(path)) {
      return workerJson({ ok: false, error: 'Not Found' }, 404);
    }

    const expectedSecret = (env.NEWS_CRON_SECRET || '').trim();
    const providedSecret = extractWorkerSecret(request);
    if (!expectedSecret || !providedSecret || !constantTimeEqual(providedSecret, expectedSecret)) {
      return workerJson({ ok: false, error: 'Unauthorized lock request' }, 401);
    }

    if (!env.NEWS_LOCK || typeof env.NEWS_LOCK.idFromName !== 'function' || typeof env.NEWS_LOCK.get !== 'function') {
      console.error('ALMASAHA NewsLock: missing NEWS_LOCK Durable Object binding');
      return workerJson(
        {
          ok: false,
          backend: 'durable_object',
          unavailable: true,
          error: 'NEWS_LOCK Durable Object binding is not configured on Worker almasaha.',
        },
        503
      );
    }

    const action = path.slice('/internal/news-lock'.length);
    const id = env.NEWS_LOCK.idFromName(NEWS_LOCK_OBJECT_NAME);
    const stub = env.NEWS_LOCK.get(id);
    const forwardedUrl = `https://news-lock.internal${action}${url.search}`;
    const bodyText =
      request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text();

    try {
      return await stub.fetch(
        new Request(forwardedUrl, {
          method: request.method,
          headers: { 'Content-Type': 'application/json' },
          body: bodyText,
        })
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Durable Object fetch failed';
      console.error(`ALMASAHA NewsLock forward error action=${action}:`, msg);
      return workerJson(
        {
          ok: false,
          backend: 'durable_object',
          unavailable: true,
          error: msg,
        },
        503
      );
    }
  },

  async scheduled(
    event: { scheduledTime?: number; cron?: string } | undefined,
    env: Env,
    ctx: { waitUntil: (p: Promise<unknown>) => void }
  ) {
    const baseUrl = (env.SITE_URL || '').trim().replace(/\/+$/, '');
    const secret = (env.NEWS_CRON_SECRET || '').trim();
    if (!baseUrl || !secret) {
      console.error('ALMASAHA News Cron: missing SITE_URL or NEWS_CRON_SECRET');
      return;
    }

    const ts = typeof event?.scheduledTime === 'number' ? event.scheduledTime : Date.now();
    const now = new Date(ts);
    const minute = now.getUTCMinutes();
    const hour = now.getUTCHours();

    const modes: CronMode[] = ['ingest_only', 'process_ai', 'publish_ready'];

    if (minute % 30 < 5) {
      modes.push('archive_restore');
    }
    if (hour % 6 === 0 && minute < 5) {
      modes.push('image_health');
    }

    ctx.waitUntil(
      (async () => {
        const tickStart = Date.now();
        console.log(
          `ALMASAHA News Cron tick start=${new Date(tickStart).toISOString()} lockBackend=durable_object modes=${modes.join(',')}`
        );
        const results: Record<string, boolean> = {};
        const durationsMs: Record<string, number> = {};
        for (const mode of modes) {
          const phaseStart = Date.now();
          results[mode] = await dispatchMode(baseUrl, secret, mode);
          durationsMs[mode] = Date.now() - phaseStart;
        }
        console.log(
          `ALMASAHA News Cron tick done elapsed=${Date.now() - tickStart}ms results=${JSON.stringify(results)} durationsMs=${JSON.stringify(durationsMs)}`
        );
      })()
    );
  },
};
