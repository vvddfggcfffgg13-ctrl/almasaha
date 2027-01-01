/**
 * Shared Dynamic XML Sitemap & Sitemap Index Builder for ALMASAHA Magazine.
 *
 * Works identically in Cloudflare Pages Functions and Node.js/Express (`server.ts`).
 * - Uses ONLY the public Supabase anon key (never service_role).
 * - Strictly excludes drafts, archived items, future scheduled content,
 *   redirected legacy paths (`/audio`, `/podcasts`, `/podcast/*`, `/news`),
 *   and private routes (`/admin`, `/auth`, `/profile`, `/library`, `/notifications`, `/search`, `/api/*`).
 * - Deduplicates all canonical URLs and respects the 50,000 URLs-per-sitemap limit.
 */

export interface SitemapEnv {
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SITE_URL?: string;
}

export interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority?: string;
}

export type SitemapSegment =
  | 'pages'
  | 'categories'
  | 'articles'
  | 'poems'
  | 'poets'
  | 'figures'
  | 'authors'
  | 'videos';

export const SITEMAP_SEGMENTS: ReadonlyArray<SitemapSegment> = [
  'pages',
  'categories',
  'articles',
  'poems',
  'poets',
  'figures',
  'authors',
  'videos',
];

const MAX_URLS_PER_SITEMAP = 45000;
const DEFAULT_ORIGIN = 'https://almasaha.pages.dev';
const DEFAULT_STATIC_LASTMOD = '2027-01-01';

/** Active, non-redirecting public core routes of ALMASAHA */
export const CORE_STATIC_PATHS: ReadonlyArray<{
  path: string;
  changefreq: SitemapEntry['changefreq'];
  priority: string;
}> = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/categories', changefreq: 'weekly', priority: '0.9' },
  { path: '/poetry', changefreq: 'daily', priority: '0.9' },
  { path: '/iraqi-poetry', changefreq: 'daily', priority: '0.9' },
  { path: '/poets', changefreq: 'weekly', priority: '0.9' },
  { path: '/figures', changefreq: 'weekly', priority: '0.9' },
  { path: '/videos', changefreq: 'weekly', priority: '0.8' },
  { path: '/authors', changefreq: 'weekly', priority: '0.8' },
  { path: '/submit-poem', changefreq: 'monthly', priority: '0.7' },
  { path: '/join', changefreq: 'monthly', priority: '0.7' },
  { path: '/about', changefreq: 'monthly', priority: '0.7' },
  { path: '/founder', changefreq: 'monthly', priority: '0.8' },
  { path: '/editorial-board', changefreq: 'monthly', priority: '0.6' },
  { path: '/contact', changefreq: 'monthly', priority: '0.6' },
  { path: '/editorial-policy', changefreq: 'yearly', priority: '0.4' },
  { path: '/privacy', changefreq: 'yearly', priority: '0.4' },
  { path: '/terms', changefreq: 'yearly', priority: '0.4' },
];

export const FALLBACK_CATEGORY_SLUGS: ReadonlyArray<string> = [
  'philosophy',
  'literature',
  'literary-criticism',
  'opinion',
  'society',
  'politics-culture',
  'history',
  'culture-arts',
  'dialogues',
  'reviews',
  'translations',
  'special-dossiers',
  'contemporary-issues',
  'studies-research',
  'iraqi-arab-figures',
];

export const FIGURE_MAIN_CATEGORIES: ReadonlyArray<string> = [
  'literature',
  'poetry',
  'philosophy',
  'science',
  'politics',
  'history',
  'arts',
  'cinema',
  'journalism',
  'culture',
  'leadership',
];

const FORBIDDEN_PREFIXES = [
  '/admin',
  '/auth',
  '/profile',
  '/library',
  '/notifications',
  '/api/',
  '/search',
  '/audio',
  '/podcasts',
  '/podcast/',
  '/news',
];

export const SITEMAP_HEADERS: Record<string, string> = {
  'Content-Type': 'application/xml; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=600, s-maxage=600',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Robots-Tag': 'all',
};

function extractHostname(raw?: string): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return '';
  try {
    return new URL(cleaned).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function resolveSitemapOrigin(raw?: string, supabaseUrl?: string): string {
  const cleaned = (raw ?? '').trim().replace(/\/+$/, '');
  const host = extractHostname(cleaned);
  const supabaseHost = extractHostname(supabaseUrl);
  if (
    cleaned &&
    /^https:\/\//i.test(cleaned) &&
    host &&
    !host.includes('example.com') &&
    !host.includes('localhost') &&
    !host.includes('127.0.0.1') &&
    !host.includes('0.0.0.0') &&
    !host.endsWith('.supabase.co') &&
    !host.endsWith('.supabase.in') &&
    (!supabaseHost || host !== supabaseHost)
  ) {
    return cleaned;
  }
  return DEFAULT_ORIGIN;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().split('T')[0];
}

function isAllowedPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  for (const prefix of FORBIDDEN_PREFIXES) {
    if (lower === prefix || lower.startsWith(`${prefix}/`) || (prefix.endsWith('/') && lower.startsWith(prefix))) {
      return false;
    }
  }
  return true;
}

function categoryCanonicalRoute(slug: string): string | null {
  const cleaned = slug.trim();
  if (!cleaned) return null;
  if (
    cleaned === 'poetry' ||
    cleaned === 'iraqi-popular-poetry' ||
    cleaned === 'videos' ||
    cleaned === 'iraqi-arab-figures' ||
    cleaned === 'audio' ||
    cleaned === 'podcasts' ||
    cleaned === 'songs-and-audio-poetry' ||
    cleaned === 'news'
  ) {
    return null;
  }
  return `/category/${encodeURIComponent(cleaned)}`;
}

function hasValidSupabaseEnv(env?: SitemapEnv): { url: string; key: string } | null {
  const url = (env?.SUPABASE_URL ?? env?.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const key = (env?.SUPABASE_ANON_KEY ?? env?.VITE_SUPABASE_ANON_KEY ?? '').trim();
  if (!url || !key) return null;
  if (url.includes('YOUR_PROJECT_ID') || key.includes('YOUR_SUPABASE_ANON_KEY')) return null;
  return { url, key };
}

async function fetchPublicRows<T>(url: string, key: string, pathAndQuery: string): Promise<T[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${url}/rest/v1/${pathAndQuery}`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as T[]) : [];
  } catch {
    return [];
  }
}

function dedupeEntries(raw: SitemapEntry[], origin: string): SitemapEntry[] {
  const seen = new Set<string>();
  const out: SitemapEntry[] = [];
  for (const item of raw) {
    if (!item.loc || !item.loc.startsWith(origin)) continue;
    const rel = item.loc.slice(origin.length) || '/';
    if (!isAllowedPath(rel)) continue;
    if (seen.has(item.loc)) continue;
    seen.add(item.loc);
    out.push(item);
    if (out.length >= MAX_URLS_PER_SITEMAP) break;
  }
  return out;
}

function latestDate(entries: SitemapEntry[]): string | undefined {
  let latest = '';
  for (const e of entries) {
    if (e.lastmod && e.lastmod > latest) latest = e.lastmod;
  }
  return latest || undefined;
}

function renderUrlsetXml(entries: SitemapEntry[]): string {
  const urlsXml = entries
    .map((e) => {
      const lines = [`    <loc>${escapeXml(e.loc)}</loc>`];
      if (e.lastmod) lines.push(`    <lastmod>${escapeXml(e.lastmod)}</lastmod>`);
      if (e.changefreq) lines.push(`    <changefreq>${e.changefreq}</changefreq>`);
      if (e.priority) lines.push(`    <priority>${e.priority}</priority>`);
      return `  <url>\n${lines.join('\n')}\n  </url>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;
}

export function buildStaticPagesEntries(origin: string): SitemapEntry[] {
  return CORE_STATIC_PATHS.map((p) => ({
    loc: `${origin}${p.path}`,
    lastmod: DEFAULT_STATIC_LASTMOD,
    changefreq: p.changefreq,
    priority: p.priority,
  }));
}

export async function fetchSegmentEntries(
  env: SitemapEnv,
  segment: SitemapSegment
): Promise<SitemapEntry[]> {
  const supa = hasValidSupabaseEnv(env);
  const origin = resolveSitemapOrigin(env?.VITE_SITE_URL, supa?.url);

  if (segment === 'pages') {
    return dedupeEntries(buildStaticPagesEntries(origin), origin);
  }

  if (segment === 'categories') {
    const entries: SitemapEntry[] = [];
    if (supa) {
      const categories = await fetchPublicRows<{ slug: string; updated_at?: string | null }>(
        supa.url,
        supa.key,
        'categories?select=slug,updated_at&is_active=eq.true&order=display_order.asc&limit=300'
      );
      for (const c of categories) {
        const route = categoryCanonicalRoute(String(c.slug ?? ''));
        if (!route) continue;
        entries.push({
          loc: `${origin}${route}`,
          lastmod: toIsoDate(c.updated_at),
          changefreq: 'weekly',
          priority: '0.8',
        });
      }
    }
    if (entries.length === 0) {
      for (const slug of FALLBACK_CATEGORY_SLUGS) {
        const route = categoryCanonicalRoute(slug);
        if (!route) continue;
        entries.push({
          loc: `${origin}${route}`,
          lastmod: DEFAULT_STATIC_LASTMOD,
          changefreq: 'weekly',
          priority: '0.8',
        });
      }
    }
    return dedupeEntries(entries, origin);
  }

  if (!supa) {
    if (segment === 'figures') {
      return dedupeEntries(
        FIGURE_MAIN_CATEGORIES.map((id) => ({
          loc: `${origin}/figures/category/${encodeURIComponent(id)}`,
          lastmod: DEFAULT_STATIC_LASTMOD,
          changefreq: 'weekly',
          priority: '0.7',
        })),
        origin
      );
    }
    return [];
  }

  const now = Date.now();

  if (segment === 'articles' || segment === 'poems') {
    const kindFilter = segment === 'poems' ? '&kind=eq.poem' : '&kind=neq.poem';
    const rows = await fetchPublicRows<{
      slug: string;
      updated_at?: string | null;
      published_at?: string | null;
      scheduled_at?: string | null;
    }>(
      supa.url,
      supa.key,
      `articles?select=slug,updated_at,published_at,scheduled_at&status=eq.published&is_visible=eq.true${kindFilter}&order=published_at.desc.nullslast&limit=10000`
    );
    const entries: SitemapEntry[] = [];
    for (const r of rows) {
      const slug = String(r.slug ?? '').trim();
      if (!slug) continue;
      if (r.scheduled_at) {
        const ms = new Date(r.scheduled_at).getTime();
        if (!Number.isNaN(ms) && ms > now) continue;
      }
      entries.push({
        loc: `${origin}/article/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(r.updated_at || r.published_at),
        changefreq: 'weekly',
        priority: segment === 'poems' ? '0.85' : '0.9',
      });
    }
    return dedupeEntries(entries, origin);
  }

  if (segment === 'poets') {
    const [poets, works] = await Promise.all([
      fetchPublicRows<{ slug: string; updated_at?: string | null }>(
        supa.url,
        supa.key,
        'poets?select=slug,updated_at&status=eq.published&order=full_name.asc&limit=5000'
      ),
      fetchPublicRows<{ id: string; updated_at?: string | null }>(
        supa.url,
        supa.key,
        'poet_works?select=id,updated_at&status=eq.published&limit=5000'
      ),
    ]);
    const entries: SitemapEntry[] = [];
    for (const p of poets) {
      const slug = String(p.slug ?? '').trim();
      if (!slug) continue;
      entries.push({
        loc: `${origin}/poet/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(p.updated_at),
        changefreq: 'monthly',
        priority: '0.8',
      });
    }
    for (const w of works) {
      const id = String(w.id ?? '').trim();
      if (!id) continue;
      entries.push({
        loc: `${origin}/poets/work/${encodeURIComponent(id)}`,
        lastmod: toIsoDate(w.updated_at),
        changefreq: 'monthly',
        priority: '0.6',
      });
    }
    return dedupeEntries(entries, origin);
  }

  if (segment === 'figures') {
    const [figures, works] = await Promise.all([
      fetchPublicRows<{ slug: string; updated_at?: string | null }>(
        supa.url,
        supa.key,
        'figures?select=slug,updated_at&status=eq.published&order=full_name.asc&limit=5000'
      ),
      fetchPublicRows<{ id: string; updated_at?: string | null }>(
        supa.url,
        supa.key,
        'figure_works?select=id,updated_at&status=eq.published&limit=5000'
      ),
    ]);
    const entries: SitemapEntry[] = FIGURE_MAIN_CATEGORIES.map((id) => ({
      loc: `${origin}/figures/category/${encodeURIComponent(id)}`,
      lastmod: DEFAULT_STATIC_LASTMOD,
      changefreq: 'weekly',
      priority: '0.7',
    }));
    for (const f of figures) {
      const slug = String(f.slug ?? '').trim();
      if (!slug) continue;
      entries.push({
        loc: `${origin}/figure/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(f.updated_at),
        changefreq: 'monthly',
        priority: '0.8',
      });
    }
    for (const w of works) {
      const id = String(w.id ?? '').trim();
      if (!id) continue;
      entries.push({
        loc: `${origin}/figures/work/${encodeURIComponent(id)}`,
        lastmod: toIsoDate(w.updated_at),
        changefreq: 'monthly',
        priority: '0.6',
      });
    }
    return dedupeEntries(entries, origin);
  }

  if (segment === 'authors') {
    const authors = await fetchPublicRows<{ slug: string; updated_at?: string | null }>(
      supa.url,
      supa.key,
      'authors?select=slug,updated_at&order=display_name.asc&limit=2000'
    );
    return dedupeEntries(
      authors
        .map((a) => ({
          slug: String(a.slug ?? '').trim(),
          updated_at: a.updated_at,
        }))
        .filter((a) => a.slug.length > 0)
        .map((a) => ({
          loc: `${origin}/author/${encodeURIComponent(a.slug)}`,
          lastmod: toIsoDate(a.updated_at),
          changefreq: 'monthly',
          priority: '0.6',
        })),
      origin
    );
  }

  if (segment === 'videos') {
    const videos = await fetchPublicRows<{
      slug: string;
      updated_at?: string | null;
      published_at?: string | null;
    }>(
      supa.url,
      supa.key,
      'videos?select=slug,updated_at,published_at&is_published=eq.true&order=published_at.desc.nullslast&limit=2000'
    );
    return dedupeEntries(
      videos
        .map((v) => ({
          slug: String(v.slug ?? '').trim(),
          date: v.updated_at || v.published_at,
        }))
        .filter((v) => v.slug.length > 0)
        .map((v) => ({
          loc: `${origin}/video/${encodeURIComponent(v.slug)}`,
          lastmod: toIsoDate(v.date),
          changefreq: 'monthly',
          priority: '0.7',
        })),
      origin
    );
  }

  return [];
}

export async function handleSitemapSegmentResponse(
  env: SitemapEnv,
  segment: SitemapSegment
): Promise<Response> {
  const entries = await fetchSegmentEntries(env, segment);
  return new Response(renderUrlsetXml(entries), {
    status: 200,
    headers: SITEMAP_HEADERS,
  });
}

export async function handleUnifiedSitemapResponse(env: SitemapEnv): Promise<Response> {
  const supa = hasValidSupabaseEnv(env);
  const origin = resolveSitemapOrigin(env?.VITE_SITE_URL, supa?.url);
  const allLists = await Promise.all(SITEMAP_SEGMENTS.map((seg) => fetchSegmentEntries(env, seg)));
  const merged = dedupeEntries(allLists.flat(), origin);
  return new Response(renderUrlsetXml(merged), {
    status: 200,
    headers: SITEMAP_HEADERS,
  });
}

export async function handleSitemapIndexResponse(env: SitemapEnv): Promise<Response> {
  const supa = hasValidSupabaseEnv(env);
  const origin = resolveSitemapOrigin(env?.VITE_SITE_URL, supa?.url);
  const results = await Promise.all(
    SITEMAP_SEGMENTS.map(async (segment) => ({
      segment,
      entries: await fetchSegmentEntries(env, segment),
    }))
  );

  const itemsXml = results
    .filter((r) => r.entries.length > 0 || r.segment === 'pages' || r.segment === 'categories')
    .map((r) => {
      const loc = `${origin}/sitemap-${r.segment}.xml`;
      const lastmod = latestDate(r.entries) || DEFAULT_STATIC_LASTMOD;
      return `  <sitemap>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${escapeXml(lastmod)}</lastmod>\n  </sitemap>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${itemsXml}\n</sitemapindex>\n`;
  return new Response(xml, {
    status: 200,
    headers: SITEMAP_HEADERS,
  });
}

export function headFromGetResponse(res: Response): Response {
  return new Response(null, {
    status: res.status,
    headers: res.headers,
  });
}
