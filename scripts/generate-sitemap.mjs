import fs from 'fs';
import path from 'path';

const DEFAULT_ORIGIN = 'https://almasaha.pages.dev';

const AUDIO_WORKS_SHOW_SLUG = 'songs-and-audio-poetry';

const CORE_STATIC_PATHS = [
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

function extractHostname(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  try {
    return new URL(cleaned).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function resolveOrigin(raw, supabaseUrl) {
  const cleaned = (raw || '').trim().replace(/\/+$/, '');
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

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(raw) {
  if (!raw) return undefined;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().split('T')[0];
}

function categoryRoute(slug) {
  const cleaned = String(slug).trim();
  if (cleaned === 'poetry') return '/poetry';
  if (cleaned === 'iraqi-popular-poetry') return '/iraqi-poetry';
  if (cleaned === 'audio' || cleaned === AUDIO_WORKS_SHOW_SLUG) return '/audio';
  if (cleaned === 'podcasts') return '/podcasts';
  if (cleaned === 'videos') return '/videos';
  return `/category/${encodeURIComponent(cleaned)}`;
}

async function fetchPublicRows(baseUrl, anonKey, pathAndQuery) {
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
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function main() {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const origin = resolveOrigin(process.env.VITE_SITE_URL, supabaseUrl);

  const seen = new Set();
  const entries = [];
  const add = (entry) => {
    if (seen.has(entry.loc)) return;
    seen.add(entry.loc);
    entries.push(entry);
  };

  const buildDate = new Date().toISOString().split('T')[0];
  for (const page of CORE_STATIC_PATHS) {
    add({
      loc: `${origin}${page.path}`,
      lastmod: buildDate,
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
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'categories?select=slug,updated_at&is_active=eq.true&order=display_order.asc&limit=200'
      ),
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'articles?select=slug,updated_at,published_at,scheduled_at&status=eq.published&is_visible=eq.true&order=published_at.desc.nullslast&limit=5000'
      ),
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'authors?select=slug,updated_at&order=display_name.asc&limit=1000'
      ),
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'videos?select=slug,updated_at,published_at&is_published=eq.true&order=published_at.desc.nullslast&limit=1000'
      ),
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'podcast_episodes?select=slug,updated_at,published_at,show:podcast_shows(slug)&is_published=eq.true&order=published_at.desc.nullslast&limit=1000'
      ),
    ]);

    if (categories.length > 0) {
      loadedLiveCategories = true;
      for (const c of categories) {
        const slug = String(c.slug ?? '').trim();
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
      const slug = String(a.slug ?? '').trim();
      if (!slug) continue;
      if (a.scheduled_at) {
        const ms = new Date(a.scheduled_at).getTime();
        if (!Number.isNaN(ms) && ms > now) continue;
      }
      add({
        loc: `${origin}/article/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(a.updated_at || a.published_at),
        changefreq: 'weekly',
        priority: '0.9',
      });
    }
    for (const au of authors) {
      const slug = String(au.slug ?? '').trim();
      if (!slug) continue;
      add({
        loc: `${origin}/author/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(au.updated_at),
        changefreq: 'monthly',
        priority: '0.6',
      });
    }
    for (const v of videos) {
      const slug = String(v.slug ?? '').trim();
      if (!slug) continue;
      add({
        loc: `${origin}/video/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(v.updated_at || v.published_at),
        changefreq: 'monthly',
        priority: '0.7',
      });
    }
    for (const ep of podcastEpisodes) {
      const slug = String(ep.slug ?? '').trim();
      if (!slug) continue;
      const showSlug = String(ep.show?.slug ?? '').trim();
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
      const parts = [`<loc>${escapeXml(e.loc)}</loc>`];
      if (e.lastmod) parts.push(`<lastmod>${escapeXml(e.lastmod)}</lastmod>`);
      if (e.changefreq) parts.push(`<changefreq>${e.changefreq}</changefreq>`);
      if (e.priority) parts.push(`<priority>${e.priority}</priority>`);
      return `  <url>${parts.join('')}</url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;
  const target = path.resolve(process.cwd(), 'public/sitemap.xml');
  if (!loadedLiveCategories && fs.existsSync(target)) {
    const existing = fs.readFileSync(target, 'utf8');
    const existingCount = (existing.match(/<loc>/g) || []).length;
    if (existingCount > entries.length) {
      console.log(
        `[sitemap] Preserved existing public/sitemap.xml (${existingCount} URLs) because live Supabase data was unavailable.`
      );
      return;
    }
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, xml, 'utf8');
  console.log(`[sitemap] Generated public/sitemap.xml with ${entries.length} public URL(s).`);
}

main().catch((err) => {
  console.error('[sitemap] Non-fatal error:', err);
});
