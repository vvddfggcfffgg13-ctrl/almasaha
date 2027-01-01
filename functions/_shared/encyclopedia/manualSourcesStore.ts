/**
 * Persistence & safe optional reachability probe for ALMASAHA's Manual Sources System.
 *
 * - Persists records inside existing `public.site_settings` under key `manual_sources_v1`
 *   (ZERO schema migrations required).
 * - Falls back safely to in-memory storage when Supabase env vars aren't configured
 *   (e.g., local sandbox preview).
 * - Accepts ANY valid public http/https website URL (NO closed allowlist).
 * - Strict SSRF guard: blocks localhost, loopback, link-local, RFC1918 private IPs,
 *   and credentialed URLs.
 * - Optional HTTP reachability probe records HTTP status & clearly distinguishes
 *   `invalid_url` vs `blocked` (403/429/Cloudflare) vs `unreachable` (timeout/5xx) —
 *   NEVER rejects or deletes a manual source just because automated checks are blocked.
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  MANUAL_SOURCES_SITE_SETTINGS_KEY,
  extractSiteOrigin,
  type ManualSourceEntityType,
  type ManualSourceInput,
  type ManualSourceLink,
  type ManualSourceRecord,
  type ManualSourceStatus,
  type ManualSourceType,
} from '../../../src/lib/manualSources.ts';
import { validateSafeExternalUrl } from './poetrySourcesStore.ts';

const USER_AGENT = 'ALMASAHA-Editorial-Sources/1.0 (link-check; no-scraping)';
const VALID_TYPES = new Set<ManualSourceType>([
  'website',
  'archive',
  'book',
  'journal',
  'encyclopedia',
  'newspaper',
  'academic',
  'diwan',
  'official',
  'other',
]);
const VALID_STATUSES = new Set<ManualSourceStatus>([
  'pending',
  'active',
  'blocked',
  'unreachable',
  'archived',
]);
const VALID_ENTITY_TYPES = new Set<ManualSourceEntityType>([
  'poet',
  'poem',
  'figure',
  'article',
  'news',
]);

let memoryManualSourcesFallback: ManualSourceRecord[] = [];

function getDbConfig(env: AiRuntimeEnv): { url: string; apiKey: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRole = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceRole || anonKey;
  if (!url || !apiKey) return null;
  return { url, apiKey };
}

function buildHeaders(env: AiRuntimeEnv, vaultAuth?: VaultAuthContext): Record<string, string> {
  const cfg = getDbConfig(env);
  if (!cfg) return {};
  const bearer = vaultAuth?.accessToken || cfg.apiKey;
  return {
    apikey: cfg.apiKey,
    Authorization: `Bearer ${bearer}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

function sanitizeLinks(raw: unknown): ManualSourceLink[] {
  if (!Array.isArray(raw)) return [];
  const out: ManualSourceLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const entityType = String(o.entityType || 'poet') as ManualSourceEntityType;
    const entityId = String(o.entityId || '').trim().slice(0, 120);
    const entityLabel = String(o.entityLabel || '').trim().slice(0, 160);
    if (!VALID_ENTITY_TYPES.has(entityType) || (!entityId && !entityLabel)) continue;
    out.push({
      entityType,
      entityId: entityId || entityLabel,
      entityLabel: entityLabel || entityId,
      isPrimary: Boolean(o.isPrimary),
    });
  }
  return out.slice(0, 50);
}

export function sanitizeManualSourceInput(
  input: Partial<ManualSourceInput>
): { ok: true; data: Required<Pick<ManualSourceInput, 'name' | 'siteUrl' | 'pageUrl' | 'itemTitle' | 'author' | 'sourceType' | 'notes' | 'accessedAt' | 'status' | 'isPrimary' | 'links'>> } | { ok: false; error: string } {
  const name = String(input.name || '').trim().slice(0, 160);
  const rawPageUrl = String(input.pageUrl || '').trim();
  const rawSiteUrl = String(input.siteUrl || '').trim();

  if (!name) {
    return { ok: false, error: 'اسم المصدر مطلوب.' };
  }

  const pageCheck = validateSafeExternalUrl(rawPageUrl || rawSiteUrl);
  if (!pageCheck.ok) {
    return { ok: false, error: `رابط الصفحة غير صالح: ${pageCheck.error}` };
  }

  let safeSiteUrl = extractSiteOrigin(pageCheck.url);
  if (rawSiteUrl) {
    const siteCheck = validateSafeExternalUrl(rawSiteUrl);
    if (!siteCheck.ok) {
      return { ok: false, error: `رابط الموقع غير صالح: ${siteCheck.error}` };
    }
    safeSiteUrl = siteCheck.url;
  }

  const rawType = String(input.sourceType || 'website') as ManualSourceType;
  const sourceType: ManualSourceType = VALID_TYPES.has(rawType) ? rawType : 'website';
  const rawStatus = String(input.status || 'pending') as ManualSourceStatus;
  const status: ManualSourceStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : 'pending';

  return {
    ok: true,
    data: {
      name,
      siteUrl: safeSiteUrl,
      pageUrl: pageCheck.url,
      itemTitle: String(input.itemTitle || '').trim().slice(0, 240),
      author: String(input.author || '').trim().slice(0, 160),
      sourceType,
      notes: String(input.notes || '').trim().slice(0, 1200),
      accessedAt: String(input.accessedAt || '').trim() || new Date().toISOString().slice(0, 10),
      status,
      isPrimary: Boolean(input.isPrimary),
      links: sanitizeLinks(input.links),
    },
  };
}

export async function readManualSources(
  env: AiRuntimeEnv,
  vaultAuth?: VaultAuthContext
): Promise<{ sources: ManualSourceRecord[]; backend: 'supabase' | 'memory' }> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return { sources: [...memoryManualSourcesFallback], backend: 'memory' };
  }
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/site_settings?select=value&key=eq.${encodeURIComponent(MANUAL_SOURCES_SITE_SETTINGS_KEY)}&limit=1`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) {
      return { sources: [...memoryManualSourcesFallback], backend: 'memory' };
    }
    const rows = (await res.json()) as Array<{ value?: unknown }>;
    const val = rows?.[0]?.value;
    const list = Array.isArray(val) ? (val as ManualSourceRecord[]) : [];
    memoryManualSourcesFallback = list;
    return { sources: [...list], backend: 'supabase' };
  } catch {
    return { sources: [...memoryManualSourcesFallback], backend: 'memory' };
  }
}

export async function writeManualSources(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext | undefined,
  sources: ManualSourceRecord[]
): Promise<{ ok: boolean; backend: 'supabase' | 'memory'; error?: string }> {
  memoryManualSourcesFallback = [...sources];
  const cfg = getDbConfig(env);
  if (!cfg) {
    return { ok: true, backend: 'memory' };
  }
  try {
    const res = await fetch(`${cfg.url}/rest/v1/site_settings?on_conflict=key`, {
      method: 'POST',
      headers: {
        ...buildHeaders(env, vaultAuth),
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        key: MANUAL_SOURCES_SITE_SETTINGS_KEY,
        value: sources,
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return {
        ok: false,
        backend: 'supabase',
        error: `تعذّر حفظ المصادر اليدوية (${res.status}): ${txt.slice(0, 140)}`,
      };
    }
    return { ok: true, backend: 'supabase' };
  } catch (err) {
    return {
      ok: false,
      backend: 'supabase',
      error: err instanceof Error ? err.message : 'تعذّر الاتصال بقاعدة البيانات.',
    };
  }
}

export async function probeManualSourceUrl(rawUrl: string): Promise<{
  ok: boolean;
  url: string;
  httpStatus: number | null;
  status: ManualSourceStatus;
  kind: 'valid' | 'invalid_url' | 'blocked' | 'unreachable';
  note: string;
  checkedAt: string;
}> {
  const checkedAt = new Date().toISOString();
  const check = validateSafeExternalUrl(rawUrl);
  if (!check.ok) {
    return {
      ok: false,
      url: rawUrl,
      httpStatus: null,
      status: 'pending',
      kind: 'invalid_url',
      note: check.error,
      checkedAt,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    let res: Response;
    try {
      res = await fetch(check.url, {
        method: 'HEAD',
        redirect: 'follow',
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal,
      });
      if (res.status === 405 || res.status === 403 || res.status === 501) {
        res = await fetch(check.url, {
          method: 'GET',
          redirect: 'follow',
          headers: { 'User-Agent': USER_AGENT },
          signal: controller.signal,
        });
      }
    } catch {
      res = await fetch(check.url, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal,
      });
    }

    const code = res.status;
    if (code >= 200 && code < 400) {
      return {
        ok: true,
        url: check.url,
        httpStatus: code,
        status: 'active',
        kind: 'valid',
        note: `الرابط يستجيب بنجاح (HTTP ${code}).`,
        checkedAt,
      };
    }
    if (code === 401 || code === 403 || code === 429 || code === 503) {
      return {
        ok: true,
        url: check.url,
        httpStatus: code,
        status: 'blocked',
        kind: 'blocked',
        note: `الرابط صالح لكن الموقع يحظر الفحص الآلي (HTTP ${code}) — يُحفظ المصدر دون حذف.`,
        checkedAt,
      };
    }
    return {
      ok: true,
      url: check.url,
      httpStatus: code,
      status: 'unreachable',
      kind: 'unreachable',
      note: `أعاد الموقع رمز HTTP ${code} — يرجى مراجعة الرابط يدوياً دون حذفه تلقائياً.`,
      checkedAt,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: true,
      url: check.url,
      httpStatus: null,
      status: 'unreachable',
      kind: 'unreachable',
      note: isAbort
        ? 'انتهت مهلة الفحص الآلي (7 ثوانٍ) — يُحفظ المصدر كما هو ويمكن فتحه يدوياً.'
        : 'تعذّر الفحص الآلي حالياً (شبكة/DNS) — يُحفظ المصدر دون حذف.',
      checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}
