/**
 * Persistence & safe live reachability probe for ALMASAHA's unified Poetry Sources Registry.
 *
 * - Preferences (enable/disable, priority, admin-verified URL overrides for pending items
 *   like `كنوز` and `موقع قصيدة`) are stored inside existing `public.site_settings`
 *   under key `poetry_sources_prefs_v1`.
 * - Falls back safely to in-memory prefs when Supabase env vars aren't configured
 *   (e.g., local sandbox preview).
 * - Strict SSRF guard on admin-supplied URLs and probe targets: HTTPS/HTTP only,
 *   blocks localhost, loopback, link-local, and RFC1918 private IPs.
 * - ZERO scraping circumvention: Cloudflare challenges / 403 / login walls are
 *   reported honestly as `protected_cloudflare`.
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  POETRY_SOURCES_REGISTRY,
  POETRY_SOURCES_SITE_SETTINGS_KEY,
  getEffectiveSourceUrl,
  isPoetrySourceEnabled,
  type PoetrySourceHealthResult,
  type PoetrySourcesPrefsMap,
} from '../../../src/lib/poetrySourcesRegistry.ts';

const USER_AGENT = 'ALMASAHA-Encyclopedia/2.0 (cultural-magazine; editorial-research-probe)';

let memoryPrefsFallback: PoetrySourcesPrefsMap = {};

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

/**
 * Validates external URLs against SSRF vectors before storing or probing.
 */
export function validateSafeExternalUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { ok: false, error: 'الرابط فارغ.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'صيغة الرابط غير صالحة.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'يُسمح بروابط http أو https فقط.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('[::1]')
  ) {
    return { ok: false, error: 'لا يُسمح بالعناوين المحلية أو الداخلية.' };
  }
  // Reject raw IPv4 private/loopback/link-local ranges
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return { ok: false, error: 'لا يُسمح بعناوين IP الخاصة أو المحجوزة.' };
    }
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'لا يُسمح بتضمين بيانات اعتماد داخل الرابط.' };
  }
  return { ok: true, url: parsed.toString() };
}

export function sanitizePoetrySourcesPrefs(input: unknown): {
  prefs: PoetrySourcesPrefsMap;
  errors: string[];
} {
  const prefs: PoetrySourcesPrefsMap = {};
  const errors: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { prefs, errors: ['بيانات إعدادات المصادر غير صالحة.'] };
  }
  const validIds = new Set(POETRY_SOURCES_REGISTRY.map((s) => s.id));
  for (const [id, rawVal] of Object.entries(input as Record<string, unknown>)) {
    if (!validIds.has(id)) continue;
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    const obj = rawVal as Record<string, unknown>;
    const def = POETRY_SOURCES_REGISTRY.find((s) => s.id === id)!;
    const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : def.defaultEnabled;
    const rawPriority = Number(obj.priority);
    const priority = Number.isFinite(rawPriority)
      ? Math.max(1, Math.min(999, Math.round(rawPriority)))
      : def.defaultPriority;
    let verifiedUrl: string | undefined;
    if (typeof obj.verifiedUrl === 'string' && obj.verifiedUrl.trim()) {
      const check = validateSafeExternalUrl(obj.verifiedUrl);
      if (!check.ok) {
        errors.push(`${def.name}: ${check.error}`);
      } else {
        verifiedUrl = check.url;
      }
    }
    // Never enable a source that still has no URL at all
    const effectiveEnabled = !def.canonicalUrl && !verifiedUrl ? false : enabled;
    prefs[id] = { enabled: effectiveEnabled, priority, ...(verifiedUrl ? { verifiedUrl } : {}) };
  }
  return { prefs, errors };
}

export async function readPoetrySourcesPrefs(
  env: AiRuntimeEnv,
  vaultAuth?: VaultAuthContext
): Promise<{ prefs: PoetrySourcesPrefsMap; backend: 'site_settings' | 'server_memory' }> {
  const cfg = getDbConfig(env);
  if (!cfg) {
    return { prefs: { ...memoryPrefsFallback }, backend: 'server_memory' };
  }
  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(POETRY_SOURCES_SITE_SETTINGS_KEY)}&select=value&limit=1`,
      { method: 'GET', headers: buildHeaders(env, vaultAuth) }
    );
    if (!res.ok) {
      return { prefs: { ...memoryPrefsFallback }, backend: 'server_memory' };
    }
    const rows = (await res.json()) as Array<{ value?: unknown }>;
    const raw = rows?.[0]?.value;
    if (!raw) return { prefs: { ...memoryPrefsFallback }, backend: 'site_settings' };
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const { prefs } = sanitizePoetrySourcesPrefs(parsed);
    memoryPrefsFallback = { ...prefs };
    return { prefs, backend: 'site_settings' };
  } catch {
    return { prefs: { ...memoryPrefsFallback }, backend: 'server_memory' };
  }
}

export async function writePoetrySourcesPrefs(
  env: AiRuntimeEnv,
  vaultAuth: VaultAuthContext,
  nextPrefs: PoetrySourcesPrefsMap
): Promise<{ ok: boolean; backend: 'site_settings' | 'server_memory'; error?: string }> {
  memoryPrefsFallback = { ...nextPrefs };
  const cfg = getDbConfig(env);
  if (!cfg) {
    return { ok: true, backend: 'server_memory' };
  }
  try {
    const res = await fetch(`${cfg.url}/rest/v1/site_settings?on_conflict=key`, {
      method: 'POST',
      headers: {
        ...buildHeaders(env, vaultAuth),
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        key: POETRY_SOURCES_SITE_SETTINGS_KEY,
        value: JSON.stringify(nextPrefs),
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return {
        ok: false,
        backend: 'server_memory',
        error: `تعذّر حفظ إعدادات المصادر في قاعدة البيانات (${res.status}). ${txt.slice(0, 120)}`.trim(),
      };
    }
    return { ok: true, backend: 'site_settings' };
  } catch {
    return { ok: false, backend: 'server_memory', error: 'تعذّر الاتصال بقاعدة البيانات لحفظ الإعدادات.' };
  }
}

export function buildEnabledSourceIdsSet(prefs: PoetrySourcesPrefsMap): Set<string> {
  const set = new Set<string>();
  for (const s of POETRY_SOURCES_REGISTRY) {
    if (isPoetrySourceEnabled(s.id, prefs)) set.add(s.id);
  }
  return set;
}

/**
 * Probes a single source safely without bypassing Cloudflare, login walls, or paywalls.
 */
async function probeSingleSource(
  sourceId: string,
  targetUrl: string | null,
  isOfficialApi: boolean,
  isCatalogOnly: boolean
): Promise<PoetrySourceHealthResult> {
  const checkedAt = new Date().toISOString();
  if (!targetUrl) {
    return {
      id: sourceId,
      status: 'needs_url_verification',
      httpStatus: null,
      checkedAt,
      note: 'لم يُحدَّد رابط رسمي موثّق بعد — أدخل الرابط الصحيح من لوحة المصادر قبل التفعيل.',
    };
  }

  const safe = validateSafeExternalUrl(targetUrl);
  if (!safe.ok) {
    return { id: sourceId, status: 'unreachable', httpStatus: null, checkedAt, note: safe.error };
  }

  // Prefer lightweight official API siteinfo endpoint when probing Wikimedia APIs
  let probeUrl = safe.url;
  if (sourceId === 'wikisource_ar') probeUrl = 'https://ar.wikisource.org/w/api.php?action=query&meta=siteinfo&format=json';
  else if (sourceId === 'wikipedia_ar') probeUrl = 'https://ar.wikipedia.org/w/api.php?action=query&meta=siteinfo&format=json';
  else if (sourceId === 'wikidata') probeUrl = 'https://www.wikidata.org/w/api.php?action=query&meta=siteinfo&format=json';
  else if (sourceId === 'wikipedia_en') probeUrl = 'https://en.wikipedia.org/w/api.php?action=query&meta=siteinfo&format=json';
  else if (sourceId === 'wikisource_en') probeUrl = 'https://en.wikisource.org/w/api.php?action=query&meta=siteinfo&format=json';
  else if (sourceId === 'poetrydb') probeUrl = 'https://poetrydb.org/author/Shakespeare/title';
  else if (sourceId === 'openlibrary') probeUrl = 'https://openlibrary.org/search.json?q=arabic&limit=1';
  else if (sourceId === 'internet_archive') probeUrl = 'https://archive.org/advancedsearch.php?q=mediatype:texts&rows=1&output=json';
  else if (sourceId === 'google_books') probeUrl = 'https://www.googleapis.com/books/v1/volumes?q=poetry&maxResults=1';
  else if (sourceId === 'gutendex') probeUrl = 'https://gutendex.com/books/?page=1&topic=poetry';
  else if (sourceId === 'loc') probeUrl = 'https://www.loc.gov/search/?q=arabic+poetry&fo=json&c=1';
  else if (sourceId === 'gallica') probeUrl = 'https://gallica.bnf.fr/SRU?version=1.2&operation=searchRetrieve&query=dc.title+all+%22Baghdad%22&maximumRecords=1';

  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(probeUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: isOfficialApi ? 'application/json, application/xml, text/xml' : 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      },
      signal: ctrl.signal,
    });
    const latencyMs = Date.now() - started;
    const cfMitigated = (res.headers.get('cf-mitigated') || '').toLowerCase();
    const serverHeader = (res.headers.get('server') || '').toLowerCase();

    if (cfMitigated === 'challenge' || res.status === 403 || res.status === 429 || res.status === 503) {
      let bodySnippet = '';
      if (!isOfficialApi) {
        try {
          bodySnippet = (await res.text()).slice(0, 2500).toLowerCase();
        } catch {
          bodySnippet = '';
        }
      }
      const looksCloudflare =
        cfMitigated === 'challenge' ||
        bodySnippet.includes('just a moment') ||
        bodySnippet.includes('cf-browser-verification') ||
        bodySnippet.includes('attention required') ||
        (serverHeader.includes('cloudflare') && res.status === 403);
      if (looksCloudflare) {
        return {
          id: sourceId,
          status: 'protected_cloudflare',
          httpStatus: res.status,
          latencyMs,
          finalUrl: res.url,
          checkedAt,
          note: 'الموقع محمي ببوابة Cloudflare / تحقّق متصفّح — لا نتجاوز الحماية.',
        };
      }
      return {
        id: sourceId,
        status: isOfficialApi ? 'degraded' : 'protected_cloudflare',
        httpStatus: res.status,
        latencyMs,
        finalUrl: res.url,
        checkedAt,
        note: `استجابة مقيّدة أو حماية وصول (HTTP ${res.status}).`,
      };
    }

    if (res.ok) {
      let hasRss = false;
      let hasSitemap = false;
      if (!isOfficialApi) {
        try {
          const sample = (await res.text()).slice(0, 16000);
          hasRss = /<link[^>]+type=["']application\/(?:rss|atom)\+xml["']/i.test(sample);
          hasSitemap = /sitemap/i.test(sample);
        } catch {
          // ignore body read failures
        }
      }
      return {
        id: sourceId,
        status: isOfficialApi ? 'available' : isCatalogOnly ? 'catalog_only' : 'public_reachable',
        httpStatus: res.status,
        latencyMs,
        finalUrl: res.url,
        checkedAt,
        hasRss,
        hasSitemap,
        note: isOfficialApi
          ? 'واجهة برمجية مفتوحة متصلة وتستجيب بنجاح.'
          : isCatalogOnly
            ? 'الفهرس متاح علنياً كمرجع توثيقي (بدون سحب آلي للنصوص).'
            : hasRss
              ? 'موقع متاح علنياً مع مؤشر RSS — يحتاج موصّل بحث مخصّص للاستيراد الآلي.'
              : 'موقع متاح علنياً — يحتاج موصّل بحث مخصّص أو يُستخدم كمرجع تحريري.',
      };
    }

    return {
      id: sourceId,
      status: res.status >= 500 ? 'degraded' : 'unreachable',
      httpStatus: res.status,
      latencyMs,
      finalUrl: res.url,
      checkedAt,
      note: `HTTP ${res.status}`,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return {
      id: sourceId,
      status: 'unreachable',
      httpStatus: null,
      latencyMs,
      checkedAt,
      note: isTimeout ? 'انتهت مهلة الاتصال (5 ثوانٍ).' : 'تعذّر الوصول إلى النطاق من الخادم.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probes all registered poetry sources in controlled parallel batches.
 */
export async function probeAllPoetrySources(
  prefs: PoetrySourcesPrefsMap,
  onlyIds?: string[]
): Promise<PoetrySourceHealthResult[]> {
  const filterSet = onlyIds && onlyIds.length > 0 ? new Set(onlyIds) : null;
  const targets = POETRY_SOURCES_REGISTRY.filter((s) => !filterSet || filterSet.has(s.id));

  const results: PoetrySourceHealthResult[] = [];
  const batchSize = 10;
  for (let i = 0; i < targets.length; i += batchSize) {
    const slice = targets.slice(i, i + batchSize);
    const batchRes = await Promise.all(
      slice.map((def) =>
        probeSingleSource(
          def.id,
          getEffectiveSourceUrl(def, prefs),
          def.accessMethod === 'official_api',
          def.accessMethod === 'catalog_only'
        )
      )
    );
    results.push(...batchRes);
  }
  return results;
}
