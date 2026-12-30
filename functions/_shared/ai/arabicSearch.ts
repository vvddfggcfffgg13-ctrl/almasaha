import type { AiRuntimeEnv, RetrievedMagazineItem } from './types.ts';

const ARABIC_STOP_WORDS = new Set([
  'ما', 'ماذا', 'من', 'في', 'عن', 'على', 'الى', 'إلى', 'هل', 'لديكم', 'عندكم',
  'أريد', 'اريد', 'اعطني', 'أعطني', 'ابحث', 'لي', 'لنا', 'عن', 'التي', 'الذي',
  'الذين', 'اللواتي', 'هذا', 'هذه', 'ذلك', 'تلك', 'هو', 'هي', 'هم', 'هن', 'كان',
  'كانت', 'يكون', 'أن', 'ان', 'إن', 'او', 'أو', 'ثم', 'مع', 'بين', 'حول', 'كما',
  'كل', 'بعض', 'أي', 'اي', 'كيف', 'متى', 'أين', 'اين', 'لماذا', 'يمكن', 'ممكن',
  'تحدث', 'تكلم', 'اكتب', 'اريدك', 'مقالات', 'مقال', 'مواد', 'موضوع', 'موضوعات',
  'قصائد', 'قصيدة', 'كتابات', 'نصوص', 'اعمال', 'أعمال', 'تعرف', 'التعرف', 'اعرف',
  'موجود', 'موجودة', 'المجلة', 'المساحة', 'مجلة', 'الشيء', 'شيء', 'منشور', 'منشورة',
  'تتناول', 'يتناول', 'تتحدث', 'يتحدث', 'كتب', 'كتبه', 'كتبها', 'عنها', 'عنه',
]);

const ARABIC_SYNONYM_GROUPS: string[][] = [
  ['فلسفة', 'فلسفي', 'فلسفية', 'فكر', 'وجودية', 'وجودي', 'سارتر', 'كامو', 'معنى', 'فلاسفة'],
  ['شعر', 'قصيدة', 'قصائد', 'شاعر', 'شعراء', 'ديوان', 'قافية', 'تفعيلة', 'عمودي', 'نثر'],
  ['شعبي', 'عراقي', 'ابوذية', 'ابوذيه', 'دارمي', 'زهيري', 'نصاوي', 'عتابة', 'موال', 'نواب', 'كاطع'],
  ['عراق', 'بغداد', 'البصرة', 'الموصل', 'النجف', 'كربلاء', 'رافدين', 'دجلة', 'الفرات', 'سومر', 'بابل'],
  ['نقد', 'نقدي', 'قراءة', 'تحليل', 'سرد', 'رواية', 'قصة', 'ادب', 'أدب', 'ادبي'],
  ['حرية', 'تحرر', 'انعتاق', 'كرامة', 'سياسة', 'مقاومة', 'ثورة', 'وطن', 'منفى', 'غربة'],
  ['تاريخ', 'تاريخي', 'تراث', 'ذاكرة', 'حضارة', 'ماضي', 'ارشيف'],
  ['مظفر', 'النواب', 'مظفر النواب'],
  ['نازك', 'الملائكة', 'نازك الملائكة', 'كوليرا', 'الحر'],
  ['سياب', 'السياب', 'بدر', 'شاكر', 'انشودة', 'المطر', 'جيكور'],
  ['جواهري', 'الجواهري', 'محمد مهدي', 'دجلة الخير'],
  ['بياتي', 'البياتي', 'عبد الوهاب البياتي'],
  ['رصافي', 'الرصافي', 'معروف الرصافي'],
  ['كاطع', 'عريان', 'سيد خلف', 'الگاطع'],
  ['موسيقى', 'اغنية', 'اغاني', 'غناء', 'صوت', 'بودكاست', 'حوار', 'لقاء', 'مقام'],
  ['مجتمع', 'اسرة', 'عائلة', 'تربية', 'تعليم', 'شباب', 'ثقافة', 'فن', 'سينما', 'مسرح'],
];

export function normalizeArabicText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    // Remove Arabic diacritics (tashkeel) and tatweel
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    // Normalize alef variants
    .replace(/[أإآٱ]/g, 'ا')
    // Normalize alif maqsura / ya
    .replace(/ى/g, 'ي')
    // Normalize hamza carriers
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ي')
    // Normalize ta marbuta for fuzzy matching
    .replace(/ة/g, 'ه')
    // Normalize Iraqi Persian-script letters occasionally used
    .replace(/گ/g, 'ك')
    .replace(/چ/g, 'ج')
    .replace(/پ/g, 'ب')
    // Replace punctuation with spaces
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripArabicPrefixes(token: string): string {
  if (token.length <= 3) return token;
  let t = token;
  const prefixes = ['وال', 'بال', 'كال', 'فال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل'];
  for (const p of prefixes) {
    if (t.startsWith(p) && t.length - p.length >= 3) {
      t = t.slice(p.length);
      break;
    }
  }
  return t;
}

export function extractQueryTerms(query: string): {
  normalizedQuery: string;
  coreTerms: string[];
  expandedTerms: string[];
} {
  const normalizedQuery = normalizeArabicText(query);
  const rawTokens = normalizedQuery.split(' ').filter((w) => w.length >= 2);
  const coreSet = new Set<string>();

  for (const tok of rawTokens) {
    const stripped = stripArabicPrefixes(tok);
    if (!ARABIC_STOP_WORDS.has(tok) && !ARABIC_STOP_WORDS.has(stripped)) {
      coreSet.add(tok);
      if (stripped.length >= 2) coreSet.add(stripped);
    }
  }

  // Fallback if query consisted entirely of stop words
  if (coreSet.size === 0) {
    for (const tok of rawTokens) {
      coreSet.add(tok);
    }
  }

  const expandedSet = new Set<string>(coreSet);
  for (const group of ARABIC_SYNONYM_GROUPS) {
    const normalizedGroup = group.map(normalizeArabicText);
    const matchesGroup = normalizedGroup.some((g) => {
      if (g.includes(' ')) return normalizedQuery.includes(g);
      return coreSet.has(g) || coreSet.has(stripArabicPrefixes(g));
    });
    if (matchesGroup) {
      for (const term of normalizedGroup) {
        if (term.length >= 3) {
          expandedSet.add(term);
          const s = stripArabicPrefixes(term);
          if (s.length >= 3) expandedSet.add(s);
        }
      }
    }
  }

  return {
    normalizedQuery,
    coreTerms: Array.from(coreSet),
    expandedTerms: Array.from(expandedSet),
  };
}

function isArticleLive(row: {
  status?: string;
  is_visible?: boolean;
  scheduled_at?: string | null;
}): boolean {
  if (row.status !== 'published' || row.is_visible !== true) return false;
  if (!row.scheduled_at) return true;
  const scheduledMs = new Date(row.scheduled_at).getTime();
  return Number.isNaN(scheduledMs) || scheduledMs <= Date.now();
}

function makeSnippet(text: string, coreTerms: string[], maxLen = 280): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const norm = normalizeArabicText(clean);
  let bestPos = -1;
  for (const term of coreTerms) {
    if (term.length < 2) continue;
    const idx = norm.indexOf(term);
    if (idx !== -1) {
      bestPos = idx;
      break;
    }
  }
  if (bestPos === -1) {
    return `${clean.slice(0, maxLen).trim()}…`;
  }
  const start = Math.max(0, bestPos - 80);
  const end = Math.min(clean.length, start + maxLen);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

function scoreCandidate(
  item: Omit<RetrievedMagazineItem, 'score'>,
  fullBodyRaw: string,
  normalizedQuery: string,
  coreTerms: string[],
  expandedTerms: string[]
): number {
  const normTitle = normalizeArabicText(item.title);
  const normAuthor = normalizeArabicText(item.authorName ?? '');
  const normCat = normalizeArabicText(item.categoryName ?? '');
  const normExcerpt = normalizeArabicText(item.excerpt);
  const normPoetry = normalizeArabicText(item.poetryType ?? '');
  const normBody = normalizeArabicText(fullBodyRaw.slice(0, 6000));

  let score = 0;

  if (normalizedQuery.length >= 4 && normTitle.includes(normalizedQuery)) {
    score += 36;
  } else if (normalizedQuery.length >= 4 && normBody.includes(normalizedQuery)) {
    score += 18;
  }

  for (const term of coreTerms) {
    if (term.length < 2) continue;
    if (normTitle.includes(term)) score += 14;
    if (normAuthor.includes(term)) score += 12;
    if (normPoetry.includes(term)) score += 10;
    if (normCat.includes(term)) score += 8;
    if (normExcerpt.includes(term)) score += 7;
    if (normBody.includes(term)) score += 4;
  }

  for (const syn of expandedTerms) {
    if (coreTerms.includes(syn) || syn.length < 3) continue;
    if (normTitle.includes(syn)) score += 4;
    if (normAuthor.includes(syn)) score += 4;
    if (normCat.includes(syn)) score += 3;
    if (normExcerpt.includes(syn)) score += 2;
    if (normBody.includes(syn)) score += 1;
  }

  return score;
}

interface RawArticleRow {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  excerpt?: string | null;
  body_text?: string | null;
  kind?: string | null;
  poetry_type?: string | null;
  status?: string;
  is_visible?: boolean;
  published_at?: string | null;
  scheduled_at?: string | null;
  author_id?: string | null;
  category_id?: string | null;
}

interface RawAuthorRow {
  id: string;
  slug: string;
  display_name: string;
  title?: string | null;
  bio?: string | null;
  literary_biography?: string | null;
}

interface RawCategoryRow {
  id: string;
  slug: string;
  name_ar: string;
  description?: string | null;
  is_active?: boolean;
}

interface RawPoetRow {
  id: string;
  slug: string;
  full_name: string;
  english_name?: string | null;
  country?: string | null;
  era?: string | null;
  poetry_track?: string | null;
  short_bio?: string | null;
  full_bio?: string | null;
}

interface RawFigureRow {
  id: string;
  slug: string;
  full_name: string;
  english_name?: string | null;
  primary_role?: string | null;
  nationality?: string | null;
  short_bio?: string | null;
  full_bio?: string | null;
}

interface RawWorkRow {
  id: string;
  owner_type: 'poet' | 'figure';
  title: string;
  work_type?: string | null;
  year_info?: string | null;
  short_description?: string | null;
}

interface RawVideoRow {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  published_at?: string | null;
  is_published?: boolean;
  category?: { name_ar?: string | null } | null;
}

async function fetchJsonSafe<T>(url: string, headers: Record<string, string>): Promise<T[]> {
  try {
    const res = await fetch(url, { method: 'GET', headers });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as T[]) : [];
  } catch {
    return [];
  }
}

export interface SearchPublishedResult {
  matched: RetrievedMagazineItem[];
  recentFallback: RetrievedMagazineItem[];
  catalogAvailable: boolean;
  totalPublishedChecked: number;
}

/**
 * Searches ONLY publicly published and visible magazine records via Supabase REST API
 * using the public anon key (NEVER drafts, in_review, users, submissions, or admin data).
 */
export async function searchPublishedMagazine(
  query: string,
  env: AiRuntimeEnv,
  maxMatches = 8
): Promise<SearchPublishedResult> {
  const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl || !anonKey) {
    return {
      matched: [],
      recentFallback: [],
      catalogAvailable: false,
      totalPublishedChecked: 0,
    };
  }

  const headers: Record<string, string> = {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    Accept: 'application/json',
  };

  // Query ONLY published/visible public tables — strictly excludes drafts/admin/users/removed audio sections
  const [articles, authors, categories, poets, figures, works, videos] = await Promise.all([
    fetchJsonSafe<RawArticleRow>(
      `${supabaseUrl}/rest/v1/articles?select=id,slug,title,subtitle,excerpt,body_text,kind,poetry_type,status,is_visible,published_at,scheduled_at,author_id,category_id&status=eq.published&is_visible=eq.true&order=published_at.desc.nullslast&limit=250`,
      headers
    ),
    fetchJsonSafe<RawAuthorRow>(
      `${supabaseUrl}/rest/v1/authors?select=id,slug,display_name,title,bio,literary_biography&limit=200`,
      headers
    ),
    fetchJsonSafe<RawCategoryRow>(
      `${supabaseUrl}/rest/v1/categories?select=id,slug,name_ar,description,is_active&is_active=eq.true&limit=100`,
      headers
    ),
    fetchJsonSafe<RawPoetRow>(
      `${supabaseUrl}/rest/v1/poets?select=id,slug,full_name,english_name,country,era,poetry_track,short_bio,full_bio&status=eq.published&limit=200`,
      headers
    ),
    fetchJsonSafe<RawFigureRow>(
      `${supabaseUrl}/rest/v1/figures?select=id,slug,full_name,english_name,primary_role,nationality,short_bio,full_bio&status=eq.published&limit=200`,
      headers
    ),
    fetchJsonSafe<RawWorkRow>(
      `${supabaseUrl}/rest/v1/encyclopedia_works?select=id,owner_type,title,work_type,year_info,short_description&status=eq.published&limit=200`,
      headers
    ),
    fetchJsonSafe<RawVideoRow>(
      `${supabaseUrl}/rest/v1/videos?select=id,slug,title,description,published_at,is_published,category:categories(name_ar)&is_published=eq.true&order=published_at.desc.nullslast&limit=100`,
      headers
    ),
  ]);

  const authorMap = new Map<string, string>();
  for (const a of authors) {
    authorMap.set(a.id, a.display_name);
  }
  const categoryMap = new Map<string, string>();
  for (const c of categories) {
    categoryMap.set(c.id, c.name_ar);
  }

  const { normalizedQuery, coreTerms, expandedTerms } = extractQueryTerms(query);
  const scored: RetrievedMagazineItem[] = [];
  const liveArticles = articles.filter(isArticleLive);

  for (const row of liveArticles) {
    const type: 'article' | 'poem' = row.kind === 'poem' ? 'poem' : 'article';
    const rawExcerpt = (row.excerpt || row.subtitle || '').trim();
    const fullText = [row.subtitle || '', row.excerpt || '', row.body_text || ''].join(' ');
    const baseItem = {
      id: row.id,
      type,
      title: row.title,
      slug: row.slug,
      url: `/article/${row.slug}`,
      excerpt: rawExcerpt || makeSnippet(row.body_text || '', coreTerms, 180),
      bodySnippet: makeSnippet(fullText, coreTerms, 420),
      categoryName: row.category_id ? categoryMap.get(row.category_id) ?? null : null,
      authorName: row.author_id ? authorMap.get(row.author_id) ?? null : null,
      publishedAt: row.published_at ?? null,
      poetryType: row.poetry_type ?? null,
    };
    const score = scoreCandidate(baseItem, fullText, normalizedQuery, coreTerms, expandedTerms);
    if (score > 0) {
      scored.push({ ...baseItem, score });
    }
  }

  for (const p of poets) {
    const bioText = [p.english_name || '', p.country || '', p.era || '', p.short_bio || '', p.full_bio || ''].join(' ');
    const baseItem = {
      id: p.id,
      type: 'poet' as const,
      title: p.full_name,
      slug: p.slug,
      url: `/poet/${encodeURIComponent(p.slug)}`,
      excerpt: (p.short_bio || [p.country, p.era].filter(Boolean).join(' · ')).trim().slice(0, 180),
      bodySnippet: makeSnippet(bioText, coreTerms, 320),
      categoryName: 'موسوعة الشعراء',
      authorName: p.full_name,
      publishedAt: null,
      poetryType: p.poetry_track ?? null,
    };
    const score = scoreCandidate(baseItem, bioText, normalizedQuery, coreTerms, expandedTerms);
    if (score >= 8) {
      scored.push({ ...baseItem, score: score + 2 });
    }
  }

  for (const f of figures) {
    const bioText = [f.english_name || '', f.primary_role || '', f.nationality || '', f.short_bio || '', f.full_bio || ''].join(' ');
    const baseItem = {
      id: f.id,
      type: 'figure' as const,
      title: f.full_name,
      slug: f.slug,
      url: `/figure/${encodeURIComponent(f.slug)}`,
      excerpt: (f.short_bio || [f.primary_role, f.nationality].filter(Boolean).join(' · ')).trim().slice(0, 180),
      bodySnippet: makeSnippet(bioText, coreTerms, 320),
      categoryName: 'موسوعة الشخصيات',
      authorName: f.full_name,
      publishedAt: null,
    };
    const score = scoreCandidate(baseItem, bioText, normalizedQuery, coreTerms, expandedTerms);
    if (score >= 8) {
      scored.push({ ...baseItem, score: score + 2 });
    }
  }

  for (const w of works) {
    const workText = [w.work_type || '', w.year_info || '', w.short_description || ''].join(' ');
    const baseItem = {
      id: w.id,
      type: 'work' as const,
      title: w.title,
      slug: w.id,
      url: `/work/${encodeURIComponent(w.id)}`,
      excerpt: (w.short_description || [w.work_type, w.year_info].filter(Boolean).join(' · ')).trim().slice(0, 180),
      bodySnippet: makeSnippet(workText, coreTerms, 280),
      categoryName: w.owner_type === 'poet' ? 'دواوين وأعمال الشعراء' : 'أعمال ومؤلفات الشخصيات',
      authorName: null,
      publishedAt: null,
    };
    const score = scoreCandidate(baseItem, workText, normalizedQuery, coreTerms, expandedTerms);
    if (score >= 8) {
      scored.push({ ...baseItem, score });
    }
  }

  for (const v of videos) {
    if (!v.is_published) continue;
    const baseItem = {
      id: v.id,
      type: 'video' as const,
      title: v.title,
      slug: v.slug,
      url: `/video/${v.slug}`,
      excerpt: (v.description || '').trim().slice(0, 180),
      bodySnippet: makeSnippet(v.description || '', coreTerms, 280),
      categoryName: v.category?.name_ar ?? 'المرئيات',
      authorName: null,
      publishedAt: v.published_at ?? null,
    };
    const score = scoreCandidate(
      baseItem,
      v.description || '',
      normalizedQuery,
      coreTerms,
      expandedTerms
    );
    if (score > 0) {
      scored.push({ ...baseItem, score });
    }
  }

  for (const a of authors) {
    const bioText = [a.title || '', a.bio || '', a.literary_biography || ''].join(' ');
    const baseItem = {
      id: a.id,
      type: 'author' as const,
      title: a.display_name,
      slug: a.slug,
      url: `/author/${a.slug}`,
      excerpt: (a.title || a.bio || '').trim().slice(0, 180),
      bodySnippet: makeSnippet(bioText, coreTerms, 280),
      categoryName: 'الكتّاب والشعراء',
      authorName: a.display_name,
      publishedAt: null,
    };
    const score = scoreCandidate(baseItem, bioText, normalizedQuery, coreTerms, expandedTerms);
    if (score >= 8) {
      scored.push({ ...baseItem, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const recentFallback: RetrievedMagazineItem[] = liveArticles.slice(0, 4).map((row) => ({
    id: row.id,
    type: row.kind === 'poem' ? 'poem' : 'article',
    title: row.title,
    slug: row.slug,
    url: `/article/${row.slug}`,
    excerpt: (row.excerpt || row.subtitle || '').trim().slice(0, 160),
    bodySnippet: '',
    categoryName: row.category_id ? categoryMap.get(row.category_id) ?? null : null,
    authorName: row.author_id ? authorMap.get(row.author_id) ?? null : null,
    publishedAt: row.published_at ?? null,
    poetryType: row.poetry_type ?? null,
    score: 0,
  }));

  return {
    matched: scored.slice(0, maxMatches),
    recentFallback,
    catalogAvailable: true,
    totalPublishedChecked:
      liveArticles.length + poets.length + figures.length + works.length + videos.length + authors.length,
  };
}
