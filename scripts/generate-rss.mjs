import fs from 'fs';
import path from 'path';

const DEFAULT_ORIGIN = 'https://almasaha.pages.dev';
const AUDIO_WORKS_SHOW_SLUG = 'songs-and-audio-poetry';

function resolveOrigin(raw, supabaseUrl) {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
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
    // fallback below
  }
  return DEFAULT_ORIGIN;
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanText(text, maxLen = 280) {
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

function toRfc822(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toUTCString();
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

  const hasValidSupabase =
    Boolean(supabaseUrl && supabaseAnonKey) &&
    !supabaseUrl.includes('YOUR_PROJECT_ID') &&
    !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY');

  const items = [];

  if (hasValidSupabase) {
    const now = Date.now();
    const [articles, videos, episodes] = await Promise.all([
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'articles?select=slug,title,excerpt,subtitle,body_text,published_at,updated_at,scheduled_at,kind&status=eq.published&is_visible=eq.true&order=published_at.desc.nullslast&limit=50'
      ),
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'videos?select=slug,title,description,published_at,updated_at&is_published=eq.true&order=published_at.desc.nullslast&limit=20'
      ),
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'podcast_episodes?select=slug,title,description,published_at,updated_at,show:podcast_shows(slug)&is_published=eq.true&order=published_at.desc.nullslast&limit=20'
      ),
    ]);

    for (const a of articles) {
      const slug = String(a.slug ?? '').trim();
      if (!slug) continue;
      if (a.scheduled_at) {
        const ms = new Date(a.scheduled_at).getTime();
        if (!Number.isNaN(ms) && ms > now) continue;
      }
      const dateRaw = a.published_at || a.updated_at || '';
      items.push({
        title: a.title || slug,
        link: `${origin}/article/${encodeURIComponent(slug)}`,
        description: cleanText(a.excerpt || a.subtitle || a.body_text || a.title),
        pubDate: toRfc822(dateRaw),
        timestamp: dateRaw ? Date.parse(dateRaw) || 0 : 0,
        category: a.kind === 'poem' ? 'شعر' : 'مقالات',
      });
    }

    for (const v of videos) {
      const slug = String(v.slug ?? '').trim();
      if (!slug) continue;
      const dateRaw = v.published_at || v.updated_at || '';
      items.push({
        title: v.title || slug,
        link: `${origin}/video/${encodeURIComponent(slug)}`,
        description: cleanText(v.description || v.title),
        pubDate: toRfc822(dateRaw),
        timestamp: dateRaw ? Date.parse(dateRaw) || 0 : 0,
        category: 'مرئيات',
      });
    }

    for (const ep of episodes) {
      const slug = String(ep.slug ?? '').trim();
      if (!slug) continue;
      const isAudio = ep.show?.slug === AUDIO_WORKS_SHOW_SLUG;
      const dateRaw = ep.published_at || ep.updated_at || '';
      items.push({
        title: ep.title || slug,
        link: `${origin}${isAudio ? '/audio' : '/podcast'}/${encodeURIComponent(slug)}`,
        description: cleanText(ep.description || ep.title),
        pubDate: toRfc822(dateRaw),
        timestamp: dateRaw ? Date.parse(dateRaw) || 0 : 0,
        category: isAudio ? 'الأغاني والشعر الصوتي' : 'بودكاست',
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
      ];
      if (item.category) lines.push(`      <category>${escapeXml(item.category)}</category>`);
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

  const target = path.resolve(process.cwd(), 'public/rss.xml');
  if (topItems.length === 0 && fs.existsSync(target)) {
    console.log(
      '[rss] Preserved existing public/rss.xml because live Supabase data was unavailable.'
    );
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, xml, 'utf8');
  console.log(`[rss] Generated public/rss.xml with ${topItems.length} published item(s).`);
}

main().catch((err) => {
  console.error('[rss] Non-fatal error:', err);
});
