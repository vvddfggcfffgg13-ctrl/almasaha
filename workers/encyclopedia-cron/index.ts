/**
 * Dedicated Cloudflare Cron Trigger Worker for ALMASAHA's Autonomous
 * Encyclopedia Discovery & Research Center.
 *
 * Strictly ISOLATED from the Newsroom worker (`workers/news-cron`) and its
 * `NEWS_LOCK` Durable Object — zero shared state or lock interference.
 *
 * Runs every 15 minutes (`* /15 * * * *`), invokes POST /api/encyclopedia/autonomous/cron
 * authenticated by constant-time `x-cron-secret`. The backend checks the master
 * switch, due engine schedules, and atomic DB lease locks — and NEVER auto-publishes.
 *
 * Required secrets in Worker settings:
 *   - SITE_URL: e.g. https://almasaha.pages.dev
 *   - ENCYCLOPEDIA_CRON_SECRET (or shared NEWS_CRON_SECRET if configured)
 */

export interface EncyclopediaCronEnv {
  SITE_URL: string;
  ENCYCLOPEDIA_CRON_SECRET?: string;
  NEWS_CRON_SECRET?: string;
}

export async function dispatchEncyclopediaCron(
  baseUrl: string,
  secret: string,
  opts?: { timeoutMs?: number }
): Promise<{ ok: boolean; status: number; body: string }> {
  const timeoutMs = opts?.timeoutMs ?? 45_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/api/encyclopedia/autonomous/cron`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-cron-secret': secret,
      },
      body: JSON.stringify({ trigger: 'cron' }),
      signal: controller.signal,
    });
    const text = (await res.text().catch(() => '')).slice(0, 600);
    console.log(`ALMASAHA Encyclopedia Cron status=${res.status}:`, text);
    return { ok: res.ok, status: res.status, body: text };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Cron dispatch error';
    console.error('ALMASAHA Encyclopedia Cron error:', msg);
    return { ok: false, status: 0, body: msg };
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(): Promise<Response> {
    return new Response(
      JSON.stringify({
        ok: true,
        service: 'almasaha-encyclopedia-cron',
        mode: 'autonomous_review_only_no_auto_publish',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  },

  async scheduled(
    _event: { scheduledTime?: number; cron?: string } | undefined,
    env: EncyclopediaCronEnv,
    ctx: { waitUntil: (p: Promise<unknown>) => void }
  ): Promise<void> {
    const baseUrl = (env.SITE_URL || '').trim().replace(/\/+$/, '');
    const secret = (env.ENCYCLOPEDIA_CRON_SECRET || env.NEWS_CRON_SECRET || '').trim();
    if (!baseUrl || !secret) {
      console.error('ALMASAHA Encyclopedia Cron: missing SITE_URL or ENCYCLOPEDIA_CRON_SECRET');
      return;
    }
    ctx.waitUntil(dispatchEncyclopediaCron(baseUrl, secret));
  },
};
