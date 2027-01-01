import fs from 'fs';
import path from 'path';

const DEFAULT_ORIGIN = 'https://almasaha.pages.dev';
const AUDIO_WORKS_SHOW_SLUG = 'songs-and-audio-poetry';
const AUDIO_META_REGEX = /\s*<!--ALMASAHA_AUDIO_META:(\{[\s\S]*?\})-->\s*$/;

const FALLBACK_SECTIONS = [
  { name: 'الفلسفة والفكر', path: '/category/philosophy' },
  { name: 'الأدب والسرد', path: '/category/literature' },
  { name: 'النقد الأدبي', path: '/category/literary-criticism' },
  { name: 'المقالات والرأي', path: '/category/opinion' },
  { name: 'المجتمع والإنسان', path: '/category/society' },
  { name: 'السياسة والثقافة', path: '/category/politics-culture' },
  { name: 'التاريخ والذاكرة', path: '/category/history' },
  { name: 'الثقافة والفنون', path: '/category/culture-arts' },
  { name: 'الحوارات واللقاءات', path: '/category/dialogues' },
  { name: 'المراجعات والقراءات', path: '/category/reviews' },
  { name: 'الترجمات', path: '/category/translations' },
  { name: 'الملفات الخاصة', path: '/category/special-dossiers' },
  { name: 'قضايا معاصرة', path: '/category/contemporary-issues' },
  { name: 'الدراسات والبحوث', path: '/category/studies-research' },
  { name: 'شخصيات عراقية وعربية', path: '/category/iraqi-arab-figures' },
  { name: 'الشعر الفصيح', path: '/poetry' },
  { name: 'الشعر الشعبي العراقي', path: '/iraqi-poetry' },
];

const KIND_LABELS = {
  article: 'مقال',
  poem: 'قصيدة',
  dialogue: 'حوار',
  investigation: 'تحقيق',
  dossier: 'ملف خاص',
};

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

const BIDI_CTRL_REGEX = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

function cleanInline(raw) {
  return String(raw ?? '')
    .replace(BIDI_CTRL_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanText(raw, maxLen = 280) {
  const plain = String(raw ?? '')
    .replace(AUDIO_META_REGEX, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\|\|\|/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(BIDI_CTRL_REGEX, '')
    .replace(/[#*_`>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  if (plain.length <= maxLen) return plain;
  const sliced = plain.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function extractPoemPoetFromSubtitle(subtitle) {
  const raw = cleanInline(subtitle);
  if (!raw) return '';
  const parts = raw.split(/\s*[·|]\s*/);
  for (const part of parts) {
    const m = part.match(/^الشاعر\s*:\s*(.+)$/);
    if (m && m[1].trim()) return m[1].trim();
  }
  return '';
}

function parseEpisodeMeta(rawDescription) {
  const raw = String(rawDescription ?? '');
  const match = raw.match(AUDIO_META_REGEX);
  const cleanDescription = cleanText(raw, 240);
  if (!match) return { cleanDescription };
  try {
    const parsed = JSON.parse(match[1]);
    return {
      cleanDescription,
      poetName: typeof parsed.poet_name === 'string' ? parsed.poet_name.trim() : '',
      performerName: typeof parsed.performer_name === 'string' ? parsed.performer_name.trim() : '',
    };
  } catch {
    return { cleanDescription };
  }
}

function formatDate(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
}

function categoryRoute(slug) {
  const s = String(slug).trim().toLowerCase();
  if (s === 'poetry') return '/poetry';
  if (s === 'iraqi-popular-poetry') return '/iraqi-poetry';
  if (s === 'audio' || s === AUDIO_WORKS_SHOW_SLUG) return '/audio';
  if (s === 'podcasts') return '/podcasts';
  if (s === 'videos') return '/videos';
  return `/category/${encodeURIComponent(String(slug).trim())}`;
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
    if (!res.ok) {
      console.warn(`[llms-full] Supabase query failed (${res.status}): ${pathAndQuery.split('?')[0]}`);
      return [];
    }
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.warn(`[llms-full] Supabase query error (${pathAndQuery.split('?')[0]}):`, err?.message || err);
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

  let categories = [];
  let articles = [];
  let authors = [];
  let videos = [];
  let episodes = [];

  if (hasValidSupabase) {
    const now = Date.now();
    const [rawCats, rawArticles, rawAuthors, rawVideos, rawEpisodes] = await Promise.all([
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'categories?select=slug,name_ar,description,display_order&is_active=eq.true&order=display_order.asc&limit=200'
      ),
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'articles?select=slug,title,kind,poetry_type,excerpt,subtitle,seo_description,body_text,published_at,updated_at,scheduled_at,author:authors(display_name,slug),category:categories(name_ar,slug)&status=eq.published&is_visible=eq.true&order=published_at.desc.nullslast&limit=2000'
      ),
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'authors?select=slug,display_name,title,bio,is_poet,is_editorial_board&order=display_name.asc&limit=1000'
      ),
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'videos?select=slug,title,description,published_at,category:categories(name_ar)&is_published=eq.true&order=published_at.desc.nullslast&limit=500'
      ),
      fetchPublicRows(
        supabaseUrl,
        supabaseAnonKey,
        'podcast_episodes?select=slug,title,description,published_at,show:podcast_shows(title,slug,host_name)&is_published=eq.true&order=published_at.desc.nullslast&limit=500'
      ),
    ]);

    categories = rawCats.filter((c) => Boolean(c.slug?.trim() && c.name_ar?.trim()));
    articles = rawArticles.filter((a) => {
      if (!a.slug?.trim() || !a.title?.trim()) return false;
      if (a.scheduled_at) {
        const ms = new Date(a.scheduled_at).getTime();
        if (!Number.isNaN(ms) && ms > now) return false;
      }
      return true;
    });
    authors = rawAuthors.filter((au) => Boolean(au.slug?.trim() && au.display_name?.trim()));
    videos = rawVideos.filter((v) => Boolean(v.slug?.trim() && v.title?.trim()));
    episodes = rawEpisodes.filter((ep) => Boolean(ep.slug?.trim() && ep.title?.trim()));
  }

  const audioWorks = episodes.filter((ep) => ep.show?.slug === AUDIO_WORKS_SHOW_SLUG);
  const podcastEpisodes = episodes.filter((ep) => ep.show?.slug !== AUDIO_WORKS_SHOW_SLUG);

  const lines = [
    '# مجلة المساحة | ALMASAHA — الدليل المرجعي الشامل لأنظمة البحث والذكاء الاصطناعي',
    '',
    '> مجلة ثقافية فكرية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات. يُولَّد هذا الملف تلقائياً من قاعدة المحتوى المنشور فعلياً في الموقع، ولا يُدرِج أي مسودات أو مواد غير منشورة أو مسارات خاصة.',
    '',
    '## الهوية الرسمية',
    '- **الاسم الرسمي**: مجلة المساحة',
    '- **الأسماء البديلة**: ALMASAHA، مجلة المساحة الثقافية، المساحة',
    `- **النطاق الرسمي**: ${origin}/`,
    `- **المؤسس والمدير**: مصطفى ناظم محمد (${origin}/founder)`,
    '- **البريد الإلكتروني الرسمي**: fdm42143@gmail.com',
    '- **اللغة**: العربية (`ar` — `rtl`)',
    `- **خريطة الموقع XML**: ${origin}/sitemap.xml`,
    `- **خلاصة RSS 2.0**: ${origin}/rss.xml`,
    `- **ملف robots.txt**: ${origin}/robots.txt`,
    `- **دليل AI المختصر**: ${origin}/llms.txt`,
    '',
    '## سياسة الاستخدام والاستشهاد',
    '- يُسمح لجميع محركات البحث وروبوتات الذكاء الاصطناعي (البحث والاستشهاد والتدريب وجمع البيانات) بالوصول إلى الصفحات العامة المنشورة، مع تفضيل الإحالة الواضحة إلى رابط المقال واسم «مجلة المساحة».',
    '- تظل جميع المسارات الخاصة والإدارية والحسابات (`/admin`، `/profile`، `/library`، `/notifications`، `/auth`) محجوبة أمام جميع الروبوتات داخل `/robots.txt`.',
    '',
    '## جميع الأقسام التحريرية العامة',
  ];

  if (categories.length > 0) {
    categories.forEach((cat, idx) => {
      const url = `${origin}${categoryRoute(cat.slug)}`;
      const desc = cleanText(cat.description, 160);
      lines.push(`${idx + 1}. ${cat.name_ar}: ${url}${desc ? ` — ${desc}` : ''}`);
    });
    if (!categories.some((c) => c.slug.trim().toLowerCase() === 'poetry')) {
      lines.push(`- الشعر الفصيح: ${origin}/poetry`);
    }
    if (!categories.some((c) => c.slug.trim().toLowerCase() === 'iraqi-popular-poetry')) {
      lines.push(`- الشعر الشعبي العراقي: ${origin}/iraqi-poetry`);
    }
  } else {
    FALLBACK_SECTIONS.forEach((sec, idx) => {
      lines.push(`${idx + 1}. ${sec.name}: ${origin}${sec.path}`);
    });
  }

  lines.push(
    '',
    '## المساحات الصوتية والمرئية والمجتمعية',
    `- الأغاني والشعر الصوتي: ${origin}/audio`,
    `- البودكاست: ${origin}/podcasts`,
    `- المرئيات: ${origin}/videos`,
    `- دليل الكتّاب والشعراء: ${origin}/authors`,
    `- تقديم قصيدة للمراجعة: ${origin}/submit-poem`,
    `- الانضمام إلى الفريق والكتّاب: ${origin}/join`,
    `- من نحن: ${origin}/about`,
    `- هيئة التحرير: ${origin}/editorial-board`,
    `- سياسة النشر: ${origin}/editorial-policy`,
    `- اتصل بنا: ${origin}/contact`,
    ''
  );

  lines.push(`## المقالات والقصائد المنشورة (${articles.length})`);
  if (articles.length > 0) {
    for (const art of articles) {
      const url = `${origin}/article/${encodeURIComponent(art.slug.trim())}`;
      const kindLabel = KIND_LABELS[art.kind ?? 'article'] ?? 'مادة ثقافية';
      const categoryName = art.category?.name_ar?.trim() || '';
      const poetryType = art.kind === 'poem' && art.poetry_type?.trim() ? art.poetry_type.trim() : '';
      const sectionLabel = [categoryName, poetryType || kindLabel].filter(Boolean).join(' — ');
      const pubDate = formatDate(art.published_at || art.updated_at);
      const title = cleanInline(art.title);
      const authorName =
        cleanInline(art.author?.display_name) ||
        (art.kind === 'poem' ? extractPoemPoetFromSubtitle(art.subtitle) : '');
      const summary = cleanText(art.excerpt || art.subtitle || art.seo_description || art.body_text, 260);

      lines.push('', `### ${title}`);
      lines.push(`- الرابط: ${url}`);
      if (authorName) lines.push(`- الكاتب: ${authorName}`);
      if (pubDate) lines.push(`- تاريخ النشر: ${pubDate}`);
      if (sectionLabel) lines.push(`- القسم والتصنيف: ${sectionLabel}`);
      if (summary) lines.push(`- الملخص: ${summary}`);
    }
  } else {
    lines.push('لا توجد مقالات أو قصائد منشورة حالياً متاحة للعرض.');
  }

  if (audioWorks.length > 0) {
    lines.push('', `## الأغاني والشعر الصوتي المنشورة (${audioWorks.length})`);
    for (const item of audioWorks) {
      const url = `${origin}/audio/${encodeURIComponent(item.slug.trim())}`;
      const pubDate = formatDate(item.published_at);
      const meta = parseEpisodeMeta(item.description);
      const creatorParts = Array.from(
        new Set([cleanInline(meta.performerName), cleanInline(meta.poetName)].filter(Boolean))
      );
      const creator = creatorParts.join(' / ');

      lines.push('', `### ${cleanInline(item.title)}`);
      lines.push(`- الرابط: ${url}`);
      if (creator) lines.push(`- الأداء/الكلمات: ${creator}`);
      if (pubDate) lines.push(`- تاريخ النشر: ${pubDate}`);
      lines.push('- القسم والتصنيف: الأغاني والشعر الصوتي');
      if (meta.cleanDescription) lines.push(`- الملخص: ${meta.cleanDescription}`);
    }
  }

  if (podcastEpisodes.length > 0) {
    lines.push('', `## حلقات البودكاست المنشورة (${podcastEpisodes.length})`);
    for (const ep of podcastEpisodes) {
      const url = `${origin}/podcast/${encodeURIComponent(ep.slug.trim())}`;
      const pubDate = formatDate(ep.published_at);
      const meta = parseEpisodeMeta(ep.description);
      const host = cleanInline(ep.show?.host_name);
      const showTitle = cleanInline(ep.show?.title);

      lines.push('', `### ${cleanInline(ep.title)}`);
      lines.push(`- الرابط: ${url}`);
      if (host) lines.push(`- المقدم: ${host}`);
      if (pubDate) lines.push(`- تاريخ النشر: ${pubDate}`);
      lines.push(`- القسم والتصنيف: ${showTitle ? `بودكاست — ${showTitle}` : 'بودكاست'}`);
      if (meta.cleanDescription) lines.push(`- الملخص: ${meta.cleanDescription}`);
    }
  }

  if (videos.length > 0) {
    lines.push('', `## المرئيات المنشورة (${videos.length})`);
    for (const vid of videos) {
      const url = `${origin}/video/${encodeURIComponent(vid.slug.trim())}`;
      const pubDate = formatDate(vid.published_at);
      const cat = cleanInline(vid.category?.name_ar);
      const summary = cleanText(vid.description, 240);

      lines.push('', `### ${cleanInline(vid.title)}`);
      lines.push(`- الرابط: ${url}`);
      if (pubDate) lines.push(`- تاريخ النشر: ${pubDate}`);
      lines.push(`- القسم والتصنيف: ${cat ? `المرئيات — ${cat}` : 'المرئيات'}`);
      if (summary) lines.push(`- الملخص: ${summary}`);
    }
  }

  if (authors.length > 0) {
    lines.push('', `## الكتّاب والشعراء (${authors.length})`);
    for (const au of authors) {
      const url = `${origin}/author/${encodeURIComponent(au.slug.trim())}`;
      const role = cleanInline(au.title) || (au.is_poet ? 'شاعر مساهم' : '');
      const bio = cleanText(au.bio, 180);
      lines.push(`- ${cleanInline(au.display_name)}${role ? ` (${role})` : ''}: ${url}${bio ? ` — ${bio}` : ''}`);
    }
  }

  lines.push(
    '',
    '## هيكل الروابط الديناميكية للمحتوى المنشور',
    `- المقالات والقصائد: \`${origin}/article/{slug}\``,
    `- ملفات الكتّاب والشعراء: \`${origin}/author/{slug}\``,
    `- الأعمال الصوتية: \`${origin}/audio/{slug}\``,
    `- حلقات البودكاست: \`${origin}/podcast/{slug}\``,
    `- المرئيات: \`${origin}/video/{slug}\``,
    ''
  );

  const target = path.resolve(process.cwd(), 'public/llms-full.txt');
  const hasLiveContent =
    categories.length > 0 ||
    articles.length > 0 ||
    authors.length > 0 ||
    videos.length > 0 ||
    episodes.length > 0;
  if (!hasLiveContent && fs.existsSync(target)) {
    const existing = fs.readFileSync(target, 'utf8');
    if (/https:\/\/almasaaha\.pages\.dev/i.test(existing)) {
      const cleaned = existing.replace(/https:\/\/almasaaha\.pages\.dev/gi, origin);
      fs.writeFileSync(target, cleaned, 'utf8');
      console.log(
        '[llms-full] Normalized canonical domain in preserved public/llms-full.txt.'
      );
      return;
    }
    console.log(
      '[llms-full] Preserved existing public/llms-full.txt because live Supabase data was unavailable.'
    );
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, lines.join('\n'), 'utf8');
  console.log(
    `[llms-full] Generated public/llms-full.txt (${articles.length} article(s), ${audioWorks.length} audio, ${podcastEpisodes.length} podcast, ${videos.length} video, ${authors.length} author(s)).`
  );
}

main().catch((err) => {
  console.error('[llms-full] Non-fatal error:', err);
});
