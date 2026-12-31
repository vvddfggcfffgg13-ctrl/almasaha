/**
 * Isolated authentication, rate limiting, and audit helpers for
 * ALMASAHA's Poetry Bot Integration API (`/api/bot/v1/*`).
 *
 * Security guarantees:
 * - Independent from regular user/admin browser sessions.
 * - Requires `SITE_BOT_SECRET` on server (never fails open).
 * - Constant-time byte comparison to resist timing attacks.
 * - Works identically in Node.js (Express) and Cloudflare Pages Functions.
 * - Never leaks secrets in responses or audit logs.
 */

import { checkRateLimit, getClientIp } from '../ai/rateLimit.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';

export interface BotRuntimeEnv extends AiRuntimeEnv {
  SITE_BOT_SECRET?: string;
  BOT_IMPORT_ENABLED?: string;
}

export function botJson(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function getDbConfig(env: BotRuntimeEnv): { url: string; apiKey: string; bearer: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRole = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceRole || anonKey;
  if (!url || !apiKey) return null;
  return { url, apiKey, bearer: serviceRole || anonKey };
}

/**
 * Constant-time string comparison using UTF-8 bytes (runtime-agnostic).
 */
function timingSafeEqualString(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  const maxLen = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (bufA[i] ?? 0) ^ (bufB[i] ?? 0);
  }
  return diff === 0;
}

function extractProvidedSecret(request: Request): string {
  const direct = (request.headers.get('X-Bot-Secret') || '').trim();
  if (direct) return direct;
  const auth = (request.headers.get('Authorization') || '').trim();
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

export async function logBotAuditEvent(
  env: BotRuntimeEnv,
  params: {
    action: string;
    entityType?: string;
    entityId?: string | null;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  const cfg = getDbConfig(env);
  if (!cfg) return;
  try {
    await fetch(`${cfg.url}/rest/v1/audit_logs`, {
      method: 'POST',
      headers: {
        apikey: cfg.apiKey,
        Authorization: `Bearer ${cfg.bearer}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        actor_id: null,
        action: params.action.slice(0, 80),
        entity_type: (params.entityType || 'poetry_bot').slice(0, 64),
        entity_id: params.entityId || null,
        details: params.details || {},
      }),
    });
  } catch {
    // Non-fatal audit logging failure
  }
}

export async function verifyBotRequest(
  request: Request,
  env: BotRuntimeEnv,
  options: {
    bucket?: string;
    maxRequests?: number;
    windowMs?: number;
  } = {}
): Promise<{ ok: true; clientIp: string } | { ok: false; response: Response }> {
  const clientIp = getClientIp(request);

  // Explicit kill switch for instant revocation without redeploying code
  const enabledFlag = (env.BOT_IMPORT_ENABLED ?? 'true').trim().toLowerCase();
  if (enabledFlag === 'false' || enabledFlag === '0' || enabledFlag === 'off') {
    return {
      ok: false,
      response: botJson(
        { success: false, error: 'واجهة استيراد البوت معطّلة حالياً من إعدادات الخادم.' },
        503
      ),
    };
  }

  // Sliding-window rate limit
  const rl = checkRateLimit(
    request,
    options.bucket || 'poetry_bot_api',
    options.maxRequests ?? 60,
    options.windowMs ?? 60_000
  );
  if (!rl.allowed) {
    return {
      ok: false,
      response: botJson(
        {
          success: false,
          error: 'تم تجاوز الحد المسموح للطلبات. حاول مجدداً بعد قليل.',
          retryAfterSec: rl.retryAfterSec,
        },
        429
      ),
    };
  }

  const configuredSecret = (env.SITE_BOT_SECRET || '').trim();
  if (!configuredSecret) {
    return {
      ok: false,
      response: botJson(
        {
          success: false,
          error: 'مفتاح ربط البوت (SITE_BOT_SECRET) غير مضبوط على الخادم.',
        },
        503
      ),
    };
  }

  const provided = extractProvidedSecret(request);
  if (!provided || !timingSafeEqualString(provided, configuredSecret)) {
    await logBotAuditEvent(env, {
      action: 'bot_auth_rejected',
      entityType: 'poetry_bot',
      details: {
        ip: clientIp,
        path: new URL(request.url).pathname,
        method: request.method,
        reason: provided ? 'invalid_secret' : 'missing_secret',
      },
    });
    return {
      ok: false,
      response: botJson({ success: false, error: 'غير مصرّح: مفتاح البوت غير صالح.' }, 401),
    };
  }

  return { ok: true, clientIp };
}
