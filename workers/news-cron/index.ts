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
export interface Env {
  SITE_URL: string;
  NEWS_CRON_SECRET: string;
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

export default {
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
        console.log(`ALMASAHA News Cron tick start=${new Date(tickStart).toISOString()} modes=${modes.join(',')}`);
        const results: Record<string, boolean> = {};
        for (const mode of modes) {
          results[mode] = await dispatchMode(baseUrl, secret, mode);
        }
        console.log(
          `ALMASAHA News Cron tick done elapsed=${Date.now() - tickStart}ms results=${JSON.stringify(results)}`
        );
      })()
    );
  },
};
