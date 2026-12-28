/**
 * Cloudflare Pages Function: Dynamic RSS 2.0 Feed for ALMASAHA Magazine
 * Endpoint: https://almasaha.pages.dev/rss.xml
 *
 * Uses ONLY the public Supabase anon key (never service_role).
 * Emits only real published, visible, non-scheduled content — zero fabricated entries.
 */

interface RssEnv {
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SITE_URL?: string;
}

const DEFAULT_ORIGIN = 'https://almasaha.pages.dev';
const AUDIO_WORKS_SHOW_SLUG = 'songs-and-audio-poetry';

function resolveOrigin(raw?: string, supabaseUrl?: string): string {
  const cleaned = (raw ?? '').trim().replace(/\/+$/, '');
  try {
    const host = new URL(cleaned).hostname.toLowerCase();
    const supaHost = supabaseUrl ? new URL(supabaseUrl).hostname.toLowerCase() : '';
    if (
      cleaned &&
      /^https:\/\//i.test(cleaned) &&
      !host.includes('example.com') &&
      !host.includes('localhost') &&
      !host.includes('127.0.0.1') &&
      !host.endsWith('.supabase.co') &&
      (!supaHost || host !== supaHost)
    ) {
      return cleaned;
    }
  } catch {
    // fallback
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

function cleanText(text?: string | null, maxLen = 280): string {
  const plain = String(text ?? '')
    .replace(/<!--ALMASAHA_AUDIO_META:[\s\S]*?-->/g, ' ')
    .replace(/\|\|\|/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[#*_`>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= maxLen) return plain;
  const sliced = plain.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 100 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function toRfc822(raw?: string | null): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toUTCString();
}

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

const RSS_HEADERS: Record<string, string> = {
  'Content-Type': 'application/rss+xml; charset=utf-8',
  'Cache-Control': 'public, max-age=600, s-maxage=600',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export async function onRequestGet(context: { env: RssEnv }): Promise<Response> {
  const supabaseUrl = (context.env?.SUPABASE_URL ?? context.env?.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (context.env?.SUPABASE_ANON_KEY ?? context.env?.VITE_SUPABASE_ANON_KEY ?? '').trim();
  const origin = resolveOrigin(context.env?.VITE_SITE_URL, supabaseUrl);

  const hasValidSupabase =
    Boolean(supabaseUrl && supabaseAnonKey) &&
    !supabaseUrl.includes('YOUR_PROJECT_ID') &&
    !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY');

  const items: Array<{
    title: string;
    link: string;
    description: string;
    category: string;
    pubDate: string;
    timestamp: number;
  }> = [];

  if (hasValidSupabase) {
    const now = Date.now();
    const [articles, videos, episodes] = await Promise.all([
      fetchSupabaseRest<{
        slug: string;
        title?: string | null;
        excerpt?: string | null;
        subtitle?: string | null;
        body_text?: string | null;
        published_at?: string | null;
        updated_at?: string | null;
        scheduled_at?: string | null;
        kind?: string | null;
      }>(
        supabaseUrl,
        supabaseAnonKey,
        'articles?select=slug,title,excerpt,subtitle,body_text,published_at,updated_at,scheduled_at,kind&status=eq.published&is_visible=eq.true&order=published_at.desc.nullslast&limit=50'
      ),
      fetchSupabaseRest<{
        slug: string;
        title?: string | null;
        description?: string | null;
        published_at?: string | null;
        updated_at?: string | null;
      }>(
        supabaseUrl,
        supabaseAnonKey,
        'videos?select=slug,title,description,published_at,updated_at&is_published=eq.true&order=published_at.desc.nullslast&limit=20'
      ),
      fetchSupabaseRest<{
        slug: string;
        title?: string | null;
        description?: string | null;
        published_at?: string | null;
        updated_at?: string | null;
        show?: { slug?: string | null } | null;
      }>(
        supabaseUrl,
        supabaseAnonKey,
        'podcast_episodes?select=slug,title,description,published_at,updated_at,show:podcast_shows(slug)&is_published=eq.true&order=published_at.desc.nullslast&limit=20'
      ),
    ]);

    for (const a of articles) {
      const slug = (a.slug ?? '').trim();
      if (!slug) continue;
      if (a.scheduled_at) {
        const ms = new Date(a.scheduled_at).getTime();
        if (!Number.isNaN(ms) && ms > now) continue;
      }
      const rawDate = a.published_at || a.updated_at || '';
      items.push({
        title: a.title || slug,
        link: `${origin}/article/${encodeURIComponent(slug)}`,
        description: cleanText(a.excerpt || a.subtitle || a.body_text || a.title),
        category: a.kind === 'poem' ? 'شعر' : 'مقالات',
        pubDate: toRfc822(rawDate),
        timestamp: rawDate ? Date.parse(rawDate) || 0 : 0,
      });
    }

    for (const v of videos) {
      const slug = (v.slug ?? '').trim();
      if (!slug) continue;
      const rawDate = v.published_at || v.updated_at || '';
      items.push({
        title: v.title || slug,
        link: `${origin}/video/${encodeURIComponent(slug)}`,
        description: cleanText(v.description || v.title),
        category: 'مرئيات',
        pubDate: toRfc822(rawDate),
        timestamp: rawDate ? Date.parse(rawDate) || 0 : 0,
      });
    }

    for (const ep of episodes) {
      const slug = (ep.slug ?? '').trim();
      if (!slug) continue;
      const isAudio = ep.show?.slug === AUDIO_WORKS_SHOW_SLUG;
      const rawDate = ep.published_at || ep.updated_at || '';
      items.push({
        title: ep.title || slug,
        link: `${origin}${isAudio ? '/audio' : '/podcast'}/${encodeURIComponent(slug)}`,
        description: cleanText(ep.description || ep.title),
        category: isAudio ? 'الأغاني والشعر الصوتي' : 'بودكاست',
        pubDate: toRfc822(rawDate),
        timestamp: rawDate ? Date.parse(rawDate) || 0 : 0,
      });
    }
  }

  items.sort((a, b) => b.timestamp - a.timestamp);
  const topItems = items.slice(0, 60);

  const itemsXml = topItems
    .map((item) => {
      const lines = [
        `      <title>${escapeXml(item.title)}</title>`,
        `      <link>${escapeXml(item.link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(item.link)}</guid>`,
        `      <description>${escapeXml(item.description)}</description>`,
        `      <category>${escapeXml(item.category)}</category>`,
      ];
      if (item.pubDate) lines.push(`      <pubDate>${escapeXml(item.pubDate)}</pubDate>`);
      return `    <item>\n${lines.join('\n')}\n    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>مجلة المساحة | ALMASAHA</title>
    <link>${escapeXml(origin)}/</link>
    <description>مجلة ثقافية فكرية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.</description>
    <language>ar</language>
    <atom:link href="${escapeXml(origin)}/rss.xml" rel="self" type="application/rss+xml" />
    <image>
      <url>${escapeXml(origin)}/icon-512.png</url>
      <title>مجلة المساحة</title>
      <link>${escapeXml(origin)}/</link>
    </image>${itemsXml ? `\n${itemsXml}` : ''}
  </channel>
</rss>
`;

  return new Response(xml, { status: 200, headers: RSS_HEADERS });
}

export async function onRequestHead(context: { env: RssEnv }): Promise<Response> {
  const res = await onRequestGet(context);
  return new Response(null, { status: res.status, headers: res.headers });
}
