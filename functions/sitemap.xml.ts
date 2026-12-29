/**
 * Cloudflare Pages Function: Dynamic XML Sitemap for ALMASAHA Magazine
 * Endpoint: https://almasaha.pages.dev/sitemap.xml
 *
 * Uses ONLY the public Supabase anon key (never service_role).
 * Automatically includes published, visible, non-scheduled articles,
 * active categories, authors, and published videos.
 * Strictly excludes drafts, archived items, admin, auth, profile, library, notifications, and search.
 */

interface SitemapEnv {
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SITE_URL?: string;
}

interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: 'daily' | 'weekly' | 'monthly' | 'yearly';
  priority?: string;
}

const DEFAULT_ORIGIN = 'https://almasaha.pages.dev';
const DEFAULT_STATIC_LASTMOD = '2026-12-28';

const AUDIO_WORKS_SHOW_SLUG = 'songs-and-audio-poetry';

const CORE_STATIC_PATHS: Array<{ path: string; changefreq: SitemapEntry['changefreq']; priority: string }> = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/categories', changefreq: 'weekly', priority: '0.9' },
  { path: '/poetry', changefreq: 'weekly', priority: '0.9' },
  { path: '/iraqi-poetry', changefreq: 'weekly', priority: '0.9' },
  { path: '/audio', changefreq: 'weekly', priority: '0.9' },
  { path: '/podcasts', changefreq: 'weekly', priority: '0.8' },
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

const FALLBACK_CATEGORY_SLUGS = [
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

function extractHostname(raw?: string): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return '';
  try {
    return new URL(cleaned).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function resolveOrigin(raw?: string, supabaseUrl?: string): string {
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

function categoryRoute(slug: string): string {
  const cleaned = slug.trim();
  if (cleaned === 'poetry') return '/poetry';
  if (cleaned === 'iraqi-popular-poetry') return '/iraqi-poetry';
  if (cleaned === 'audio' || cleaned === AUDIO_WORKS_SHOW_SLUG) return '/audio';
  if (cleaned === 'podcasts') return '/podcasts';
  if (cleaned === 'videos') return '/videos';
  return `/category/${encodeURIComponent(cleaned)}`;
}

const SITEMAP_HEADERS: Record<string, string> = {
  'Content-Type': 'application/xml; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=600, s-maxage=600',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Robots-Tag': 'all',
};

async function fetchSupabaseRest<T>(
  baseUrl: string,
  anonKey: string,
  pathAndQuery: string
): Promise<T[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${baseUrl}/rest/v1/${pathAndQuery}`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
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

export async function onRequestGet(context: { env: SitemapEnv }): Promise<Response> {
  const supabaseUrl = (context.env?.SUPABASE_URL ?? context.env?.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (context.env?.SUPABASE_ANON_KEY ?? context.env?.VITE_SUPABASE_ANON_KEY ?? '').trim();
  const origin = resolveOrigin(context.env?.VITE_SITE_URL, supabaseUrl);

  const seen = new Set<string>();
  const entries: SitemapEntry[] = [];

  const add = (entry: SitemapEntry) => {
    if (seen.has(entry.loc)) return;
    seen.add(entry.loc);
    entries.push(entry);
  };

  for (const page of CORE_STATIC_PATHS) {
    add({
      loc: `${origin}${page.path}`,
      lastmod: DEFAULT_STATIC_LASTMOD,
      changefreq: page.changefreq,
      priority: page.priority,
    });
  }

  const hasValidSupabase =
    Boolean(supabaseUrl && supabaseAnonKey) &&
    !supabaseUrl.includes('YOUR_PROJECT_ID') &&
    !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY');

  let loadedLiveCategories = false;

  if (hasValidSupabase) {
    const now = Date.now();
    const [categories, articles, authors, videos, podcastEpisodes] = await Promise.all([
      fetchSupabaseRest<{ slug: string; updated_at?: string | null }>(
        supabaseUrl,
        supabaseAnonKey,
        'categories?select=slug,updated_at&is_active=eq.true&order=display_order.asc&limit=200'
      ),
      fetchSupabaseRest<{
        slug: string;
        updated_at?: string | null;
        published_at?: string | null;
        scheduled_at?: string | null;
      }>(
        supabaseUrl,
        supabaseAnonKey,
        'articles?select=slug,updated_at,published_at,scheduled_at&status=eq.published&is_visible=eq.true&order=published_at.desc.nullslast&limit=5000'
      ),
      fetchSupabaseRest<{ slug: string; updated_at?: string | null }>(
        supabaseUrl,
        supabaseAnonKey,
        'authors?select=slug,updated_at&order=display_name.asc&limit=1000'
      ),
      fetchSupabaseRest<{ slug: string; updated_at?: string | null; published_at?: string | null }>(
        supabaseUrl,
        supabaseAnonKey,
        'videos?select=slug,updated_at,published_at&is_published=eq.true&order=published_at.desc.nullslast&limit=1000'
      ),
      fetchSupabaseRest<{
        slug: string;
        updated_at?: string | null;
        published_at?: string | null;
        show?: { slug?: string | null } | null;
      }>(
        supabaseUrl,
        supabaseAnonKey,
        'podcast_episodes?select=slug,updated_at,published_at,show:podcast_shows(slug)&is_published=eq.true&order=published_at.desc.nullslast&limit=1000'
      ),
    ]);

    if (categories.length > 0) {
      loadedLiveCategories = true;
      for (const c of categories) {
        const slug = (c.slug ?? '').trim();
        if (!slug) continue;
        add({
          loc: `${origin}${categoryRoute(slug)}`,
          lastmod: toIsoDate(c.updated_at),
          changefreq: 'weekly',
          priority: '0.8',
        });
      }
    }

    for (const a of articles) {
      const slug = (a.slug ?? '').trim();
      if (!slug) continue;
      if (a.scheduled_at) {
        const scheduledMs = new Date(a.scheduled_at).getTime();
        if (!Number.isNaN(scheduledMs) && scheduledMs > now) continue;
      }
      add({
        loc: `${origin}/article/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(a.updated_at || a.published_at),
        changefreq: 'weekly',
        priority: '0.9',
      });
    }

    for (const au of authors) {
      const slug = (au.slug ?? '').trim();
      if (!slug) continue;
      add({
        loc: `${origin}/author/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(au.updated_at),
        changefreq: 'monthly',
        priority: '0.6',
      });
    }

    for (const v of videos) {
      const slug = (v.slug ?? '').trim();
      if (!slug) continue;
      add({
        loc: `${origin}/video/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(v.updated_at || v.published_at),
        changefreq: 'monthly',
        priority: '0.7',
      });
    }

    for (const ep of podcastEpisodes) {
      const slug = (ep.slug ?? '').trim();
      if (!slug) continue;
      const showSlug = (ep.show?.slug ?? '').trim();
      const basePath = showSlug === AUDIO_WORKS_SHOW_SLUG ? '/audio' : '/podcast';
      add({
        loc: `${origin}${basePath}/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(ep.updated_at || ep.published_at),
        changefreq: 'monthly',
        priority: '0.7',
      });
    }
  }

  if (!loadedLiveCategories) {
    for (const slug of FALLBACK_CATEGORY_SLUGS) {
      add({
        loc: `${origin}/category/${slug}`,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }
  }

  const urlsXml = entries
    .map((e) => {
      const lines = [`    <loc>${escapeXml(e.loc)}</loc>`];
      if (e.lastmod) lines.push(`    <lastmod>${escapeXml(e.lastmod)}</lastmod>`);
      if (e.changefreq) lines.push(`    <changefreq>${e.changefreq}</changefreq>`);
      if (e.priority) lines.push(`    <priority>${e.priority}</priority>`);
      return `  <url>\n${lines.join('\n')}\n  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;

  return new Response(xml, {
    status: 200,
    headers: SITEMAP_HEADERS,
  });
}

export async function onRequestHead(context: { env: SitemapEnv }): Promise<Response> {
  const getResponse = await onRequestGet(context);
  return new Response(null, {
    status: getResponse.status,
    headers: getResponse.headers,
  });
}
