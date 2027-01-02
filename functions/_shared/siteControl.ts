import {
  createDefaultSiteControlConfig,
  normalizeSiteControlConfig,
  type SiteControlConfig,
} from '../../src/lib/siteControl.ts';
import { verifyFounderRequest } from './ai/auth.ts';
import type { AiRuntimeEnv } from './ai/types.ts';
import type { VaultAuthContext } from './ai/vault.ts';

const SITE_CONTROL_KEY = 'site_control';
let memSiteControl: SiteControlConfig | null = null;

function json(data: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function getSupabaseConfig(env: AiRuntimeEnv): { url: string; anonKey: string; serviceKey: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || (!anonKey && !serviceKey)) return null;
  return { url, anonKey, serviceKey };
}

export async function readSiteControl(env: AiRuntimeEnv): Promise<SiteControlConfig> {
  const cfg = getSupabaseConfig(env);
  if (cfg) {
    try {
      const apiKey = cfg.serviceKey || cfg.anonKey;
      const res = await fetch(
        `${cfg.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(SITE_CONTROL_KEY)}&select=value&limit=1`,
        {
          headers: {
            apikey: apiKey,
            Authorization: `Bearer ${apiKey}`,
          },
        }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{ value?: unknown }>;
        if (rows[0]?.value) {
          return normalizeSiteControlConfig(rows[0].value);
        }
      }
    } catch {
      // Fall through to memory/defaults
    }
  }
  return memSiteControl ?? createDefaultSiteControlConfig();
}

export async function writeSiteControl(
  env: AiRuntimeEnv,
  rawConfig: unknown,
  authCtx?: VaultAuthContext
): Promise<SiteControlConfig> {
  const next = normalizeSiteControlConfig(rawConfig);
  next.updatedAt = new Date().toISOString();
  const cfg = getSupabaseConfig(env);
  if (cfg) {
    try {
      const token = cfg.serviceKey || authCtx?.accessToken || cfg.anonKey;
      const apiKey = cfg.serviceKey || cfg.anonKey;
      await fetch(`${cfg.url}/rest/v1/site_settings?on_conflict=key`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: apiKey,
          Authorization: `Bearer ${token}`,
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          key: SITE_CONTROL_KEY,
          value: next,
          updated_at: next.updatedAt,
        }),
      });
    } catch {
      // Keep in-memory fallback updated
    }
  }
  memSiteControl = next;
  return next;
}

export async function handleSiteControlRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  if (request.method === 'GET') {
    const config = await readSiteControl(env);
    return json({ ok: true, config });
  }

  if (request.method === 'PUT' || request.method === 'POST') {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    let body: { config?: unknown };
    try {
      body = (await request.json()) as { config?: unknown };
    } catch {
      return json({ ok: false, error: 'بيانات غير صالحة.' }, 400);
    }
    const saved = await writeSiteControl(env, body.config ?? body, {
      userId: auth.session.userId,
      accessToken: auth.session.token,
    });
    return json({ ok: true, config: saved });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}
