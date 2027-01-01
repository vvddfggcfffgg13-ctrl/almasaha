import fs from 'fs';
import path from 'path';

const DEFAULT_ORIGIN = 'https://almasaha.pages.dev';
const MAX_URLS_PER_SITEMAP = 45000;

const SITEMAP_SEGMENTS = [
  'pages',
  'categories',
  'articles',
  'poems',
  'poets',
  'figures',
  'authors',
  'videos',
];

const CORE_STATIC_PATHS = [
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

const FIGURE_MAIN_CATEGORIES = [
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
    !host.includes('almasaaha.') &&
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

function isAllowedPath(pathname) {
  const lower = pathname.toLowerCase();
  for (const prefix of FORBIDDEN_PREFIXES) {
    if (lower === prefix || lower.startsWith(`${prefix}/`) || (prefix.endsWith('/') && lower.startsWith(prefix))) {
      return false;
    }
  }
  return true;
}

function categoryCanonicalRoute(slug) {
  const cleaned = String(slug).trim();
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

function dedupeEntries(entries, origin) {
  const seen = new Set();
  const out = [];
  for (const entry of entries) {
    if (!entry?.loc) continue;
    try {
      const parsed = new URL(entry.loc);
      if (parsed.origin !== origin) continue;
      if (!isAllowedPath(parsed.pathname)) continue;
      const canonical = parsed.pathname === '/' ? `${origin}/` : `${origin}${parsed.pathname}`;
      if (seen.has(canonical)) continue;
      seen.add(canonical);
      out.push({ ...entry, loc: canonical });
      if (out.length >= MAX_URLS_PER_SITEMAP) break;
    } catch {
      // skip invalid URLs
    }
  }
  return out;
}

function latestDate(entries) {
  let max = '';
  for (const e of entries) {
    if (e.lastmod && e.lastmod > max) max = e.lastmod;
  }
  return max || undefined;
}

function renderUrlsetXml(entries) {
  const urlsXml = entries
    .map((e) => {
      const parts = [`<loc>${escapeXml(e.loc)}</loc>`];
      if (e.lastmod) parts.push(`<lastmod>${escapeXml(e.lastmod)}</lastmod>`);
      if (e.changefreq) parts.push(`<changefreq>${e.changefreq}</changefreq>`);
      if (e.priority) parts.push(`<priority>${e.priority}</priority>`);
      return `  <url>${parts.join('')}</url>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>\n`;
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

function extractPoemUrlsFromRss(rssPath) {
  const poemPaths = new Set();
  if (!fs.existsSync(rssPath)) return poemPaths;
  const xml = fs.readFileSync(rssPath, 'utf8');
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  for (const item of itemMatches) {
    const catMatch = item.match(/<category>([\s\S]*?)<\/category>/i);
    const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/i);
    if (!catMatch || !linkMatch) continue;
    if (catMatch[1].trim() === 'شعر') {
      const rawUrl = linkMatch[1].trim().replace(/https:\/\/almasaaha\.pages\.dev/gi, DEFAULT_ORIGIN);
      try {
        poemPaths.add(new URL(rawUrl).pathname);
      } catch {
        // ignore invalid
      }
    }
  }
  return poemPaths;
}

function parsePreservedSitemap(sitemapPath, origin, poemPaths) {
  const preserved = {
    articles: [],
    poems: [],
    poets: [],
    figures: [],
    authors: [],
    videos: [],
    categories: [],
  };
  if (!fs.existsSync(sitemapPath)) return preserved;
  const xml = fs.readFileSync(sitemapPath, 'utf8');
  const urlBlocks = xml.match(/<url>[\s\S]*?<\/url>/gi) || [];
  for (const block of urlBlocks) {
    const locMatch = block.match(/<loc>([\s\S]*?)<\/loc>/i);
    if (!locMatch) continue;
    const rawLoc = locMatch[1].trim().replace(/https:\/\/almasaaha\.pages\.dev/gi, origin);
    const lastmodMatch = block.match(/<lastmod>([\s\S]*?)<\/lastmod>/i);
    const changefreqMatch = block.match(/<changefreq>([\s\S]*?)<\/changefreq>/i);
    const priorityMatch = block.match(/<priority>([\s\S]*?)<\/priority>/i);

    let pathname = '';
    try {
      pathname = new URL(rawLoc).pathname;
    } catch {
      continue;
    }
    if (!isAllowedPath(pathname)) continue;

    const entry = {
      loc: `${origin}${pathname}`,
      lastmod: lastmodMatch ? lastmodMatch[1].trim() : undefined,
      changefreq: changefreqMatch ? changefreqMatch[1].trim() : undefined,
      priority: priorityMatch ? priorityMatch[1].trim() : undefined,
    };

    if (pathname.startsWith('/article/')) {
      const slug = pathname.slice('/article/'.length);
      if (poemPaths.has(pathname) || /^almasaha-(?:pl|pc)\d+-/i.test(slug)) {
        preserved.poems.push(entry);
      } else {
        preserved.articles.push(entry);
      }
    } else if (pathname.startsWith('/poet/') || pathname.startsWith('/poets/work/')) {
      preserved.poets.push(entry);
    } else if (pathname.startsWith('/figure/') || pathname.startsWith('/figures/work/')) {
      preserved.figures.push(entry);
    } else if (pathname.startsWith('/author/')) {
      preserved.authors.push(entry);
    } else if (pathname.startsWith('/video/')) {
      preserved.videos.push(entry);
    } else if (pathname.startsWith('/category/')) {
      const catSlug = pathname.slice('/category/'.length);
      if (catSlug === 'iraqi-arab-figures') continue;
      preserved.categories.push(entry);
    }
  }
  return preserved;
}

async function main() {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const origin = resolveOrigin(process.env.VITE_SITE_URL, supabaseUrl);
  const publicDir = path.resolve(process.cwd(), 'public');
  const buildDate = new Date().toISOString().split('T')[0];

  const segments = {
    pages: CORE_STATIC_PATHS.map((p) => ({
      loc: `${origin}${p.path}`,
      lastmod: buildDate,
      changefreq: p.changefreq,
      priority: p.priority,
    })),
    categories: [],
    articles: [],
    poems: [],
    poets: [],
    figures: [],
    authors: [],
    videos: [],
  };

  const hasValidSupabase =
    Boolean(supabaseUrl && supabaseAnonKey) &&
    !supabaseUrl.includes('YOUR_PROJECT_ID') &&
    !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY');

  let loadedLive = false;

  if (hasValidSupabase) {
    const now = Date.now();
    const [categories, articles, poets, poetWorks, figures, figureWorks, authors, videos] =
      await Promise.all([
        fetchPublicRows(
          supabaseUrl,
          supabaseAnonKey,
          'categories?select=slug,updated_at&is_active=eq.true&order=display_order.asc&limit=300'
        ),
        fetchPublicRows(
          supabaseUrl,
          supabaseAnonKey,
          'articles?select=slug,kind,updated_at,published_at,scheduled_at&status=eq.published&is_visible=eq.true&order=published_at.desc.nullslast&limit=10000'
        ),
        fetchPublicRows(
          supabaseUrl,
          supabaseAnonKey,
          'poets?select=slug,updated_at&status=eq.published&order=updated_at.desc.nullslast&limit=5000'
        ),
        fetchPublicRows(
          supabaseUrl,
          supabaseAnonKey,
          'poet_works?select=id,updated_at&status=eq.published&order=updated_at.desc.nullslast&limit=5000'
        ),
        fetchPublicRows(
          supabaseUrl,
          supabaseAnonKey,
          'figures?select=slug,updated_at&status=eq.published&order=updated_at.desc.nullslast&limit=5000'
        ),
        fetchPublicRows(
          supabaseUrl,
          supabaseAnonKey,
          'figure_works?select=id,updated_at&status=eq.published&order=updated_at.desc.nullslast&limit=5000'
        ),
        fetchPublicRows(
          supabaseUrl,
          supabaseAnonKey,
          'authors?select=slug,updated_at&order=display_name.asc&limit=2000'
        ),
        fetchPublicRows(
          supabaseUrl,
          supabaseAnonKey,
          'videos?select=slug,updated_at,published_at&is_published=eq.true&order=published_at.desc.nullslast&limit=2000'
        ),
      ]);

    if (categories.length > 0 || articles.length > 0 || poets.length > 0 || figures.length > 0) {
      loadedLive = true;
    }

    for (const c of categories) {
      const route = categoryCanonicalRoute(c.slug ?? '');
      if (!route) continue;
      segments.categories.push({
        loc: `${origin}${route}`,
        lastmod: toIsoDate(c.updated_at),
        changefreq: 'weekly',
        priority: '0.8',
      });
    }

    for (const cat of FIGURE_MAIN_CATEGORIES) {
      segments.categories.push({
        loc: `${origin}/figures/category/${encodeURIComponent(cat)}`,
        lastmod: buildDate,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }

    for (const a of articles) {
      const slug = String(a.slug ?? '').trim();
      if (!slug) continue;
      if (a.scheduled_at) {
        const ms = new Date(a.scheduled_at).getTime();
        if (!Number.isNaN(ms) && ms > now) continue;
      }
      const entry = {
        loc: `${origin}/article/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(a.updated_at || a.published_at),
        changefreq: 'weekly',
        priority: '0.9',
      };
      if (a.kind === 'poem') {
        segments.poems.push(entry);
      } else {
        segments.articles.push(entry);
      }
    }

    for (const p of poets) {
      const slug = String(p.slug ?? '').trim();
      if (!slug) continue;
      segments.poets.push({
        loc: `${origin}/poet/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(p.updated_at),
        changefreq: 'weekly',
        priority: '0.85',
      });
    }
    for (const w of poetWorks) {
      const id = String(w.id ?? '').trim();
      if (!id) continue;
      segments.poets.push({
        loc: `${origin}/poets/work/${encodeURIComponent(id)}`,
        lastmod: toIsoDate(w.updated_at),
        changefreq: 'monthly',
        priority: '0.75',
      });
    }

    for (const f of figures) {
      const slug = String(f.slug ?? '').trim();
      if (!slug) continue;
      segments.figures.push({
        loc: `${origin}/figure/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(f.updated_at),
        changefreq: 'weekly',
        priority: '0.85',
      });
    }
    for (const w of figureWorks) {
      const id = String(w.id ?? '').trim();
      if (!id) continue;
      segments.figures.push({
        loc: `${origin}/figures/work/${encodeURIComponent(id)}`,
        lastmod: toIsoDate(w.updated_at),
        changefreq: 'monthly',
        priority: '0.75',
      });
    }

    for (const au of authors) {
      const slug = String(au.slug ?? '').trim();
      if (!slug) continue;
      segments.authors.push({
        loc: `${origin}/author/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(au.updated_at),
        changefreq: 'monthly',
        priority: '0.65',
      });
    }

    for (const v of videos) {
      const slug = String(v.slug ?? '').trim();
      if (!slug) continue;
      segments.videos.push({
        loc: `${origin}/video/${encodeURIComponent(slug)}`,
        lastmod: toIsoDate(v.updated_at || v.published_at),
        changefreq: 'monthly',
        priority: '0.7',
      });
    }
  }

  if (!loadedLive) {
    const poemPaths = extractPoemUrlsFromRss(path.join(publicDir, 'rss.xml'));
    const preserved = parsePreservedSitemap(path.join(publicDir, 'sitemap.xml'), origin, poemPaths);
    segments.articles.push(...preserved.articles);
    segments.poems.push(...preserved.poems);
    segments.poets.push(...preserved.poets);
    segments.figures.push(...preserved.figures);
    segments.authors.push(...preserved.authors);
    segments.videos.push(...preserved.videos);
    segments.categories.push(...preserved.categories);

    for (const slug of FALLBACK_CATEGORY_SLUGS) {
      const route = categoryCanonicalRoute(slug);
      if (!route) continue;
      segments.categories.push({
        loc: `${origin}${route}`,
        lastmod: buildDate,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }
    for (const cat of FIGURE_MAIN_CATEGORIES) {
      segments.categories.push({
        loc: `${origin}/figures/category/${encodeURIComponent(cat)}`,
        lastmod: buildDate,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }
  }

  fs.mkdirSync(publicDir, { recursive: true });

  const normalized = {};
  for (const seg of SITEMAP_SEGMENTS) {
    normalized[seg] = dedupeEntries(segments[seg], origin);
    const segPath = path.join(publicDir, `sitemap-${seg}.xml`);
    fs.writeFileSync(segPath, renderUrlsetXml(normalized[seg]), 'utf8');
  }

  const unified = dedupeEntries(
    SITEMAP_SEGMENTS.flatMap((seg) => normalized[seg]),
    origin
  );
  fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), renderUrlsetXml(unified), 'utf8');

  const indexItemsXml = SITEMAP_SEGMENTS.filter(
    (seg) => normalized[seg].length > 0 || seg === 'pages' || seg === 'categories'
  )
    .map((seg) => {
      const loc = `${origin}/sitemap-${seg}.xml`;
      const lastmod = latestDate(normalized[seg]) || buildDate;
      return `  <sitemap>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${escapeXml(lastmod)}</lastmod>\n  </sitemap>`;
    })
    .join('\n');

  const indexXml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexItemsXml}\n</sitemapindex>\n`;
  fs.writeFileSync(path.join(publicDir, 'sitemap-index.xml'), indexXml, 'utf8');

  const summary = SITEMAP_SEGMENTS.map((seg) => `${seg}=${normalized[seg].length}`).join(', ');
  console.log(
    `[sitemap] Generated unified sitemap (${unified.length} URLs), sitemap-index.xml, and 8 split sitemaps (${summary}) [source=${loadedLive ? 'live-supabase' : 'preserved+static'}].`
  );
}

main().catch((err) => {
  console.error('[sitemap] Non-fatal error:', err);
});
