/**
 * Cloudflare Cron Trigger Worker for ALMASAHA NEWS.
 * Runs every 12 minutes (cron schedule: every 12m in wrangler.toml) and triggers the autonomous Newsroom pipeline.
 *
 * Required secrets in Cloudflare Worker settings:
 *   - SITE_URL: e.g. https://almasaha.pages.dev
 *   - NEWS_CRON_SECRET: matching the secret in Cloudflare Pages / server environment
 */
export interface Env {
  SITE_URL: string;
  NEWS_CRON_SECRET: string;
}

export default {
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }) {
    const baseUrl = (env.SITE_URL || '').trim().replace(/\/+$/, '');
    const secret = (env.NEWS_CRON_SECRET || '').trim();
    if (!baseUrl || !secret) {
      console.error('ALMASAHA News Cron: missing SITE_URL or NEWS_CRON_SECRET');
      return;
    }

    ctx.waitUntil(
      fetch(`${baseUrl}/api/news/admin/pipeline/cron`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cron-secret': secret,
        },
        body: JSON.stringify({ trigger: 'cron' }),
      })
        .then(async (res) => {
          console.log('ALMASAHA News Cron status:', res.status, await res.text());
        })
        .catch((err) => {
          console.error('ALMASAHA News Cron error:', err);
        })
    );
  },
};
