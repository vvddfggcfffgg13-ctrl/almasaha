/**
 * Compliant Multi-Source Encyclopedic Discovery & Search Engine for ALMASAHA.
 *
 * Uses ONLY official, open, keyless APIs (NO scraping, NO anti-bot bypass, NO fake data):
 *   1. Wikidata SPARQL API (`query.wikidata.org/sparql`) — bulk discovery by origin scope & category
 *   2. Arabic & English Wikipedia MediaWiki API (`ar.wikipedia.org`, `en.wikipedia.org`) —
 *      rich biographies, categories, aliases, dates, works, and category fallback discovery
 *   3. Arabic Wikisource (`ar.wikisource.org/w/api.php`) — lookup of public-domain classical poems
 *      (strictly enforcing copyright rules — never imports modern copyrighted full texts!)
 *
 * Integrates directly with `portraitEngine.ts` to attach real open-licensed portrait
 * suggestions automatically during search & discovery.
 */

import type { GlobalMediaRuntimeEnv } from '../media/globalSearch.ts';
import {
  inferFigureCategories,
  inferOriginScope,
  type DiscoveredEncyclopediaCandidate,
  type FigureCategoryId,
  type FigureOriginScope,
  type FigureWorkItem,
} from '../../../src/lib/figuresConfig.ts';
import {
  classifyPoemRights,
  normalizeForSearchComparison,
  type RightsStatus,
} from '../../../src/lib/poetsConfig.ts';
import { searchRealPortraits } from './portraitEngine.ts';

const USER_AGENT = 'ALMASAHA-Encyclopedia/1.0 (+https://almasaha.pages.dev)';

const WIKIDATA_OCCUPATION_QIDS: Record<FigureCategoryId, string[]> = {
  poetry: ['Q49757'],
  literature: ['Q36180', 'Q6625963', 'Q482980', 'Q4853732'],
  philosophy: ['Q4964182', 'Q1650915', 'Q19350898'],
  science: ['Q901', 'Q169470', 'Q593644', 'Q170790', 'Q39631', 'Q11063'],
  politics: ['Q82955', 'Q193391', 'Q30461'],
  history: ['Q116', 'Q189290', 'Q2304859', 'Q131512'],
  historian: ['Q201788', 'Q3621491'],
  arts: ['Q483501', 'Q1028181', 'Q1281618', 'Q639669', 'Q36834', 'Q177220'],
  cinema: ['Q2526255', 'Q33999', 'Q10800557'],
  journalism: ['Q1930187', 'Q2722764'],
  culture: ['Q1622272', 'Q4263842', 'Q333634'],
  leadership: ['Q82955', 'Q15253558', 'Q1097498'],
  other: ['Q36180', 'Q4964182', 'Q901', 'Q82955', 'Q201788'],
};

const ARAB_COUNTRY_QIDS = [
  'Q796', // Iraq
  'Q79', // Egypt
  'Q858', // Syria
  'Q822', // Lebanon
  'Q219060', // Palestine
  'Q810', // Jordan
  'Q851', // Saudi Arabia
  'Q805', // Yemen
  'Q817', // Kuwait
  'Q398', // Bahrain
  'Q878', // UAE
  'Q846', // Qatar
  'Q842', // Oman
  'Q1028', // Morocco
  'Q948', // Tunisia
  'Q262', // Algeria
  'Q1016', // Libya
  'Q1049', // Sudan
  'Q1025', // Mauritania
];

const AR_WIKI_DISCOVERY_CATEGORIES: Record<string, string[]> = {
  'poet:iraqi': ['تصنيف:شعراء_عراقيون', 'تصنيف:شعراء_عراقيون_في_القرن_20', 'تصنيف:شعراء_عراقيون_في_القرن_21', 'تصنيف:شاعرات_عراقيات'],
  'poet:arab': ['تصنيف:شعراء_مصريون', 'تصنيف:شعراء_سوريون', 'تصنيف:شعراء_لبنانيون', 'تصنيف:شعراء_فلسطينيون', 'تصنيف:شعراء_أندلسيون', 'تصنيف:شعراء_عباسيون', 'تصنيف:شعراء_مغاربة'],
  'poet:global': ['تصنيف:شعراء_فرنسيون', 'تصنيف:شعراء_روس', 'تصنيف:شعراء_أمريكيون', 'تصنيف:شعراء_بريطانيون', 'تصنيف:شعراء_إسبان'],
  'figure:iraqi:literature': ['تصنيف:روائيون_عراقيون', 'تصنيف:أدباء_عراقيون', 'تصنيف:كتاب_عراقيون'],
  'figure:iraqi:philosophy': ['تصنيف:فلاسفة_عراقيون', 'تصنيف:مفكرون_عراقيون', 'تصنيف:علماء_اجتماع_عراقيون'],
  'figure:iraqi:science': ['تصنيف:علماء_عراقيون', 'تصنيف:أطباء_عراقيون', 'تصنيف:معماريون_عراقيون'],
  'figure:iraqi:politics': ['تصنيف:سياسيون_عراقيون', 'تصنيف:رؤساء_وزراء_العراق', 'تصنيف:رؤساء_العراق'],
  'figure:iraqi:history': ['تصنيف:مؤرخون_عراقيون', 'تصنيف:ملوك_العراق', 'تصنيف:علماء_آثار_عراقيون'],
  'figure:iraqi:arts': ['تصنيف:رسامون_عراقيون', 'تصنيف:نحاتون_عراقيون', 'تصنيف:موسيقيون_عراقيون', 'تصنيف:مغنون_عراقيون'],
  'figure:iraqi:cinema': ['تصنيف:مخرجون_عراقيون', 'تصنيف:ممثلون_عراقيون'],
  'figure:iraqi:journalism': ['تصنيف:صحفيون_عراقيون'],
  'figure:iraqi:all': ['تصنيف:شعراء_عراقيون', 'تصنيف:روائيون_عراقيون', 'تصنيف:علماء_عراقيون', 'تصنيف:مؤرخون_عراقيون', 'تصنيف:رسامون_عراقيون', 'تصنيف:مفكرون_عراقيون', 'تصنيف:سياسيون_عراقيون'],
  'figure:arab:all': ['تصنيف:روائيون_مصريون', 'تصنيف:فلاسفة_عرب', 'تصنيف:مؤرخون_عرب', 'تصنيف:علماء_عرب', 'تصنيف:موسيقيون_عرب', 'تصنيف:مخرجون_مصريون', 'تصنيف:أدباء_لبنانيون'],
  'figure:global:all': ['تصنيف:حائزون_على_جائزة_نوبل_في_الأدب', 'تصنيف:حائزون_على_جائزة_نوبل_في_الفيزياء', 'تصنيف:فلاسفة_فرنسيون', 'تصنيف:فلاسفة_ألمان', 'تصنيف:مخرجون_سينمائيون_أمريكيون'],
};

function stripHtml(raw: string): string {
  return (raw || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanWikiTitle(title: string): string {
  return (title || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseYearsFromExtract(extract: string): { birthInfo: string; deathInfo: string; deathYear: number | null } {
  const text = extract || '';
  let birthInfo = '';
  let deathInfo = '';
  let deathYear: number | null = null;

  // Common Arabic Wikipedia intro patterns: (1926 - 1964) or (وُلد عام 1926 وتُوفي 1964)
  const parenMatch = text.match(/\(([^)]{4,80})\)/);
  if (parenMatch) {
    const inside = parenMatch[1];
    const rangeMatch = inside.match(/(\d{3,4}\s*(?:م|هـ|ق\.م)?)\s*[-–—]\s*(\d{3,4}\s*(?:م|هـ|ق\.م)?)/);
    if (rangeMatch) {
      birthInfo = rangeMatch[1].trim();
      deathInfo = rangeMatch[2].trim();
      const dy = deathInfo.match(/(\d{3,4})/);
      if (dy && !deathInfo.includes('ق.م') && !deathInfo.includes('هـ')) {
        deathYear = Number(dy[1]);
      }
    } else {
      const bornOnly = inside.match(/(?:وُلد|ولد|مواليد)\s*[^؛,،)]{1,30}(\d{4})/);
      if (bornOnly) birthInfo = bornOnly[1];
    }
  }

  return { birthInfo, deathInfo, deathYear };
}

function inferArabicEra(extract: string, deathYear: number | null): string {
  const t = extract || '';
  if (/جاهلي|قبل الإسلام/.test(t)) return 'العصر الجاهلي';
  if (/صدر الإسلام|مخضرم/.test(t)) return 'صدر الإسلام';
  if (/أموي|الأموي/.test(t)) return 'العصر الأموي';
  if (/عباسي|العباسي/.test(t)) return 'العصر العباسي';
  if (/أندلس|الأندلس/.test(t)) return 'الأندلس';
  if (/عثماني|مملوكي/.test(t)) return 'العصور اللاحقة';
  if (deathYear !== null) {
    if (deathYear < 622) return 'العصر الجاهلي';
    if (deathYear <= 661) return 'صدر الإسلام';
    if (deathYear <= 750) return 'العصر الأموي';
    if (deathYear <= 1258) return 'العصر العباسي';
    if (deathYear <= 1850) return 'العصور اللاحقة';
    if (deathYear <= 1980) return 'العصر الحديث';
    return 'العصر المعاصر';
  }
  if (/شاعر معاصر|معاصرة|عراقي معاصر/.test(t)) return 'العصر المعاصر';
  if (/القرن العشرين|القرن 20/.test(t)) return 'العصر الحديث';
  if (/القرن الحادي والعشرين|القرن 21/.test(t)) return 'العصر المعاصر';
  return 'غير محدد';
}

function extractNotableWorksFromExtract(extract: string): FigureWorkItem[] {
  const works: FigureWorkItem[] = [];
  const patterns = [
    /(?:من أبرز (?:أعماله|أعمالها|مؤلفاته|مؤلفاتها|دواوينه|دواوينها|كتبه|كتبها)|أشهر (?:أعماله|دواوينه|مؤلفاته))\s*[:：]?\s*([^.\n]{8,220})/g,
  ];
  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(extract)) !== null) {
      const parts = m[1]
        .split(/[،,؛]|و«/)
        .map((p) => p.replace(/[«»"']/g, '').trim())
        .filter((p) => p.length >= 3 && p.length <= 80);
      for (const p of parts) {
        if (works.length < 12 && !works.some((w) => w.title === p)) {
          works.push({ title: p });
        }
      }
    }
  }
  return works;
}

function inferPrimaryRole(extract: string, categories: FigureCategoryId[]): string {
  const snippet = (extract || '').slice(0, 220);
  const afterIs = snippet.match(/(?:هو|هي|كان|كانت)\s+([^.،؛\n]{4,75})/);
  if (afterIs) return afterIs[1].replace(/\s+/g, ' ').trim();
  const labelMap: Record<FigureCategoryId, string> = {
    poetry: 'شاعر',
    literature: 'أديب وكاتب',
    philosophy: 'مفكر وفيلسوف',
    science: 'عالم وباحث',
    politics: 'سياسي',
    history: 'شخصية تاريخية',
    historian: 'مؤرخ',
    arts: 'فنان وموسيقي',
    cinema: 'مخرج وممثل',
    journalism: 'صحفي',
    culture: 'شخصية ثقافية',
    leadership: 'قائد وشخصية عامة',
    other: 'شخصية عامة',
  };
  return labelMap[categories[0] || 'other'] || 'شخصية عامة';
}

function extractNationalityFromExtract(extract: string, fallbackScope: FigureOriginScope): string {
  const head = (extract || '').slice(0, 200);
  const matches = [
    ['عراقي', 'العراق'],
    ['عراقية', 'العراق'],
    ['مصري', 'مصر'],
    ['مصرية', 'مصر'],
    ['سوري', 'سوريا'],
    ['سورية', 'سوريا'],
    ['لبناني', 'لبنان'],
    ['لبنانية', 'لبنان'],
    ['فلسطيني', 'فلسطين'],
    ['فلسطينية', 'فلسطين'],
    ['أردني', 'الأردن'],
    ['سعودي', 'السعودية'],
    ['يمني', 'اليمن'],
    ['كويتي', 'الكويت'],
    ['بحريني', 'البحرين'],
    ['إماراتي', 'الإمارات'],
    ['قطري', 'قطر'],
    ['عماني', 'عُمان'],
    ['مغربي', 'المغرب'],
    ['تونسي', 'تونس'],
    ['جزائري', 'الجزائر'],
    ['ليبي', 'ليبيا'],
    ['سوداني', 'السودان'],
    ['موريتاني', 'موريتانيا'],
    ['فرنسي', 'فرنسا'],
    ['ألماني', 'ألمانيا'],
    ['بريطاني', 'بريطانيا'],
    ['إنجليزي', 'إنجلترا'],
    ['أمريكي', 'الولايات المتحدة'],
    ['روسي', 'روسيا'],
    ['إسباني', 'إسبانيا'],
    ['إيطالي', 'إيطاليا'],
    ['إيراني', 'إيران'],
    ['تركي', 'تركيا'],
    ['هندي', 'الهند'],
    ['صيني', 'الصين'],
    ['ياباني', 'اليابان'],
  ];
  for (const [adj, country] of matches) {
    if (head.includes(adj)) return country;
  }
  if (fallbackScope === 'iraqi') return 'العراق';
  return '';
}

interface WikiPageDetails {
  pageid: number;
  title: string;
  fullurl?: string;
  extract?: string;
  langlinks?: Array<{ lang: string; '*': string }>;
  pageprops?: { wikibase_item?: string };
  thumbnail?: { source?: string; width?: number; height?: number };
}

async function fetchWikipediaPagesBatch(
  lang: 'ar' | 'en',
  titles: string[]
): Promise<WikiPageDetails[]> {
  const clean = Array.from(new Set(titles.map((t) => t.trim()).filter(Boolean))).slice(0, 20);
  if (clean.length === 0) return [];

  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    prop: 'extracts|info|langlinks|pageprops|pageimages',
    exintro: '1',
    explaintext: '1',
    inprop: 'url',
    lllang: lang === 'ar' ? 'en' : 'ar',
    lllimit: '20',
    piprop: 'thumbnail',
    pithumbsize: '600',
    redirects: '1',
    titles: clean.join('|'),
  });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params.toString()}`, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { pages?: Record<string, WikiPageDetails & { missing?: string }> };
    };
    return Object.values(data.query?.pages || {}).filter(
      (p) => p && p.missing === undefined && p.title && (p.extract || '').length >= 40
    );
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function lookupWikisourcePoemsForPoet(
  poetName: string,
  allowPublicDomain: boolean
): Promise<Array<{ title: string; sourceUrl?: string; excerpt?: string; rightsStatus: RightsStatus }>> {
  if (!allowPublicDomain || !poetName.trim()) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7_000);
  try {
    const url = `https://ar.wikisource.org/w/api.php?action=query&format=json&origin=*&list=search&srlimit=6&srsearch=${encodeURIComponent(poetName.trim())}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { search?: Array<{ title: string; snippet?: string }> };
    };
    const hits = data.query?.search || [];
    return hits
      .filter((h) => !h.title.startsWith('مؤلف:') && !h.title.startsWith('تصنيف:') && h.title.length >= 3)
      .slice(0, 5)
      .map((h) => ({
        title: h.title,
        sourceUrl: `https://ar.wikisource.org/wiki/${encodeURIComponent(h.title.replace(/\s+/g, '_'))}`,
        excerpt: stripHtml(h.snippet || '').slice(0, 180),
        rightsStatus: 'public_domain' as RightsStatus,
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function buildCandidateFromWikiPage(params: {
  page: WikiPageDetails;
  lang: 'ar' | 'en';
  entityType: 'poet' | 'figure';
  defaultScope: FigureOriginScope;
}): DiscoveredEncyclopediaCandidate {
  const { page, lang, entityType, defaultScope } = params;
  const extract = (page.extract || '').trim();
  const { birthInfo, deathInfo, deathYear } = parseYearsFromExtract(extract);
  const fullName = cleanWikiTitle(page.title);
  const otherLangTitle = page.langlinks?.[0]?.['*'] ? cleanWikiTitle(page.langlinks[0]['*']) : '';
  const englishName = lang === 'en' ? fullName : otherLangTitle;
  const nationality = extractNationalityFromExtract(extract, defaultScope);
  const originScope = inferOriginScope(`${nationality} ${extract.slice(0, 200)}`);
  const categories = inferFigureCategories(`${entityType === 'poet' ? 'شاعر' : ''} ${extract.slice(0, 260)}`);
  if (entityType === 'poet' && !categories.includes('poetry')) {
    categories.unshift('poetry');
  }
  const era = inferArabicEra(extract, deathYear);
  const works = extractNotableWorksFromExtract(extract);
  const primaryRole = inferPrimaryRole(extract, categories);
  const shortBio = extract.slice(0, 260).replace(/\s+\S*$/, '').trim() + (extract.length > 260 ? '…' : '');
  const rights = classifyPoemRights({ era, deathYearGregorian: deathYear });
  const wikidataId = page.pageprops?.wikibase_item || undefined;

  return {
    entityType,
    source: lang === 'ar' ? 'wikipedia_ar' : 'wikipedia_en',
    sourceLabel: lang === 'ar' ? 'ويكيبيديا العربية (CC BY-SA 4.0)' : 'ويكيبيديا الإنجليزية (CC BY-SA 4.0)',
    sourceRef: wikidataId || `wiki-${lang}:${page.pageid}`,
    sourceUrl: page.fullurl || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/\s+/g, '_'))}`,
    wikidataId,
    fullName,
    englishName,
    aliases: otherLangTitle && otherLangTitle !== fullName ? [otherLangTitle] : [],
    originScope: defaultScope === 'global' && originScope === 'global' ? 'global' : originScope,
    categories,
    primaryRole,
    nationality: nationality || (originScope === 'iraqi' ? 'العراق' : ''),
    birthPlace: '',
    birthInfo,
    deathInfo,
    era,
    poeticSchool: entityType === 'poet' ? '' : undefined,
    shortBio,
    biography: extract,
    works,
    awards: [],
    references: [
      {
        title: page.title,
        sourceName: lang === 'ar' ? 'ويكيبيديا العربية' : 'ويكيبيديا الإنجليزية',
        url: page.fullurl || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/\s+/g, '_'))}`,
        license: 'CC BY-SA 4.0',
      },
      ...(wikidataId
        ? [
            {
              title: wikidataId,
              sourceName: 'ويكي بيانات (Wikidata)',
              url: `https://www.wikidata.org/wiki/${wikidataId}`,
              license: 'CC0 1.0',
            },
          ]
        : []),
    ],
    rightsStatus: entityType === 'poet' ? rights.status : 'open_licensed',
    rightsNote:
      entityType === 'poet'
        ? rights.note
        : 'سيرة تعريفية مستندة إلى مصدر موسوعي مرخّص (CC BY-SA 4.0) مع توثيق الرابط الأصلي.',
    confidenceScore: Math.min(96, 65 + (wikidataId ? 15 : 0) + (extract.length > 220 ? 10 : 0) + (birthInfo ? 6 : 0)),
    portraitCandidate: null,
    portraitStatus: page.thumbnail?.source ? 'pending_verification' : 'not_found',
  };
}

/**
 * Manual smart search for a poet or figure by name — enriches with live bio,
 * works, references, optional public-domain Wikisource poems, AND auto-suggested
 * real portrait candidate!
 */
export async function searchEncyclopediaByName(params: {
  query: string;
  entityType: 'poet' | 'figure';
  limit?: number;
  withPortraits?: boolean;
  env?: GlobalMediaRuntimeEnv;
}): Promise<{ ok: boolean; candidates: DiscoveredEncyclopediaCandidate[]; warnings: string[] }> {
  const query = (params.query || '').trim();
  if (!query) return { ok: false, candidates: [], warnings: ['يرجى إدخال اسم الشخصية أو الشاعر.'] };

  const limit = Math.max(1, Math.min(10, params.limit || 6));
  const warnings: string[] = [];
  const isArabic = /[\u0600-\u06FF]/.test(query);
  const lang: 'ar' | 'en' = isArabic ? 'ar' : 'en';

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  let titles: string[] = [];
  try {
    const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srlimit=${limit + 4}&srsearch=${encodeURIComponent(query)}`;
    const res = await fetch(searchUrl, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      return { ok: false, candidates: [], warnings: [`تعذّر الاتصال بويكيبيديا (${res.status}).`] };
    }
    const data = (await res.json()) as {
      query?: { search?: Array<{ title: string }> };
    };
    titles = (data.query?.search || [])
      .map((s) => s.title)
      .filter((t) => !/قائمة|تصنيف|مقالة|جائزة|مهرجان|فيلم|مسلسل|رواية|ديوان|كتاب|List of|Category:/i.test(t));
  } catch {
    return { ok: false, candidates: [], warnings: ['تعذّر الاتصال بواجهة ويكيبيديا الرسمية.'] };
  } finally {
    clearTimeout(timer);
  }

  const pages = await fetchWikipediaPagesBatch(lang, titles.slice(0, limit + 2));
  const qNorm = normalizeForSearchComparison(query);

  const candidates = pages
    .map((p) =>
      buildCandidateFromWikiPage({
        page: p,
        lang,
        entityType: params.entityType,
        defaultScope: 'global',
      })
    )
    .filter((c) => {
      // Filter out clearly non-person articles (e.g., countries, wars, books)
      const txt = c.biography.slice(0, 260);
      if (/^(?:تعد|يعد|هي مدينة|هو بلد|هي دولة|هو فيلم|هي رواية|هو كتاب)/.test(txt)) return false;
      const cNorm = normalizeForSearchComparison(c.fullName);
      if (qNorm && cNorm && (cNorm.includes(qNorm) || qNorm.includes(cNorm))) return true;
      return true;
    })
    .slice(0, limit);

  // Enrich top candidates with live portrait suggestions & (for classical poets) Wikisource poems
  if (params.withPortraits !== false) {
    await Promise.all(
      candidates.slice(0, 4).map(async (c) => {
        const [portraitRes, wsPoems] = await Promise.all([
          searchRealPortraits({
            name: c.fullName,
            englishName: c.englishName,
            role: c.primaryRole,
            country: c.nationality,
            wikiArTitle: lang === 'ar' ? c.fullName : undefined,
            wikiEnTitle: lang === 'en' ? c.fullName : c.englishName,
            fastOnly: true,
            limit: 3,
            env: params.env,
          }),
          c.entityType === 'poet' && c.rightsStatus === 'public_domain'
            ? lookupWikisourcePoemsForPoet(c.fullName, true)
            : Promise.resolve([]),
        ]);
        if (portraitRes.bestCandidate) {
          c.portraitCandidate = portraitRes.bestCandidate;
          c.portraitStatus = portraitRes.portraitStatus;
        }
        if (wsPoems.length > 0) {
          c.publicDomainPoems = wsPoems;
          c.suggestedPoemsCount = wsPoems.length;
        }
      })
    );
  }

  return { ok: true, candidates, warnings };
}

/**
 * Queries Wikidata SPARQL for notable people matching entityType, originScope, and category.
 * Returns Arabic Wikipedia page titles + English labels so we can enrich them via MediaWiki API.
 */
async function discoverTitlesViaWikidata(params: {
  entityType: 'poet' | 'figure';
  originScope: FigureOriginScope;
  category?: FigureCategoryId | 'all';
  limit: number;
  offset?: number;
}): Promise<Array<{ arTitle?: string; enTitle?: string; wikidataId: string; birthYear?: string; deathYear?: string }>> {
  const limit = Math.max(5, Math.min(50, params.limit));
  const offset = Math.max(0, params.offset || 0);
  const occupationIds =
    params.entityType === 'poet'
      ? WIKIDATA_OCCUPATION_QIDS.poetry
      : params.category && params.category !== 'all'
      ? WIKIDATA_OCCUPATION_QIDS[params.category] || WIKIDATA_OCCUPATION_QIDS.other
      : ['Q36180', 'Q49757', 'Q4964182', 'Q901', 'Q82955', 'Q201788', 'Q483501', 'Q2526255', 'Q1930187'];

  const occValues = occupationIds.map((q) => `wd:${q}`).join(' ');
  let countryClause = '';
  if (params.originScope === 'iraqi') {
    countryClause = `?item wdt:P27 wd:Q796 .`;
  } else if (params.originScope === 'arab') {
    const arabVals = ARAB_COUNTRY_QIDS.filter((q) => q !== 'Q796').map((q) => `wd:${q}`).join(' ');
    countryClause = `VALUES ?country { ${arabVals} } ?item wdt:P27 ?country .`;
  } else {
    const excludeVals = ARAB_COUNTRY_QIDS.map((q) => `wd:${q}`).join(' ');
    countryClause = `FILTER NOT EXISTS { VALUES ?arCountry { ${excludeVals} } ?item wdt:P27 ?arCountry . }`;
  }

  const sparql = `
SELECT DISTINCT ?item ?arTitle ?enTitle ?sitelinks WHERE {
  VALUES ?occ { ${occValues} }
  ?item wdt:P31 wd:Q5 ;
        wdt:P106 ?occ ;
        wikibase:sitelinks ?sitelinks .
  ${countryClause}
  ?arArticle schema:about ?item ;
             schema:isPartOf <https://ar.wikipedia.org/> ;
             schema:name ?arTitle .
  OPTIONAL {
    ?enArticle schema:about ?item ;
               schema:isPartOf <https://en.wikipedia.org/> ;
               schema:name ?enTitle .
  }
  FILTER(?sitelinks >= ${params.originScope === 'global' ? 35 : 8})
}
ORDER BY DESC(?sitelinks)
LIMIT ${limit}
OFFSET ${offset}
`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 14_000);
  try {
    const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/sparql-results+json',
        'User-Agent': USER_AGENT,
      },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: {
        bindings?: Array<{
          item?: { value?: string };
          arTitle?: { value?: string };
          enTitle?: { value?: string };
        }>;
      };
    };
    return (data.results?.bindings || [])
      .map((b) => ({
        wikidataId: (b.item?.value || '').split('/').pop() || '',
        arTitle: b.arTitle?.value,
        enTitle: b.enTitle?.value,
      }))
      .filter((r) => r.wikidataId && (r.arTitle || r.enTitle));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function discoverTitlesViaWikipediaCategories(params: {
  entityType: 'poet' | 'figure';
  originScope: FigureOriginScope;
  category?: FigureCategoryId | 'all';
  limit: number;
}): Promise<string[]> {
  const keySpecific = `${params.entityType}:${params.originScope}:${params.category || 'all'}`;
  const keyBroad = `${params.entityType}:${params.originScope}`;
  const keyFallback = `${params.entityType}:${params.originScope}:all`;
  const cats =
    AR_WIKI_DISCOVERY_CATEGORIES[keySpecific] ||
    AR_WIKI_DISCOVERY_CATEGORIES[keyBroad] ||
    AR_WIKI_DISCOVERY_CATEGORIES[keyFallback] ||
    AR_WIKI_DISCOVERY_CATEGORIES['figure:iraqi:all'];

  const perCat = Math.max(5, Math.ceil(params.limit / Math.max(1, cats.length)) + 3);
  const collected: string[] = [];

  await Promise.all(
    cats.slice(0, 4).map(async (cmtitle) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8_000);
      try {
        const url = `https://ar.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=categorymembers&cmnamespace=0&cmlimit=${perCat}&cmtitle=${encodeURIComponent(cmtitle)}`;
        const res = await fetch(url, {
          headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
          signal: ctrl.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          query?: { categorymembers?: Array<{ title: string }> };
        };
        for (const m of data.query?.categorymembers || []) {
          if (m.title && !/قائمة|تصنيف/.test(m.title)) {
            collected.push(m.title);
          }
        }
      } catch {
        // Ignore single category failure
      } finally {
        clearTimeout(timer);
      }
    })
  );

  return Array.from(new Set(collected)).slice(0, params.limit);
}

/**
 * Automatic bulk discovery of Iraqi, Arab, or Global poets & figures from
 * compliant open APIs (Wikidata SPARQL primary + Arabic Wikipedia categories fallback).
 */
export async function discoverEncyclopediaCandidates(params: {
  entityType: 'poet' | 'figure';
  originScope: FigureOriginScope;
  category?: FigureCategoryId | 'all';
  limit?: number;
  offset?: number;
}): Promise<{
  ok: boolean;
  sourceUsed: string;
  candidates: DiscoveredEncyclopediaCandidate[];
  warnings: string[];
}> {
  const limit = Math.max(5, Math.min(40, params.limit || 20));
  const warnings: string[] = [];

  let titles: string[] = [];
  let sourceUsed = 'wikidata+wikipedia_ar';

  const sparqlRows = await discoverTitlesViaWikidata({
    entityType: params.entityType,
    originScope: params.originScope,
    category: params.category,
    limit,
    offset: params.offset || 0,
  });

  if (sparqlRows.length > 0) {
    titles = sparqlRows.map((r) => r.arTitle || '').filter(Boolean);
  } else {
    warnings.push('استُخدمت تصنيفات ويكيبيديا العربية الرسمية كمسار اكتشاف رديف لأن استعلام Wikidata استغرق وقتاً أطول من المعتاد.');
    sourceUsed = 'wikipedia_ar_categories';
    titles = await discoverTitlesViaWikipediaCategories({
      entityType: params.entityType,
      originScope: params.originScope,
      category: params.category,
      limit,
    });
  }

  if (titles.length === 0) {
    return {
      ok: false,
      sourceUsed,
      candidates: [],
      warnings: [...warnings, 'لم تُرجع المصادر المفتوحة نتائج جديدة في هذه الدفعة.'],
    };
  }

  // Fetch Wikipedia details in batches of 20
  const allPages: WikiPageDetails[] = [];
  for (let i = 0; i < titles.length; i += 20) {
    const chunk = await fetchWikipediaPagesBatch('ar', titles.slice(i, i + 20));
    allPages.push(...chunk);
  }

  const seen = new Set<string>();
  const candidates: DiscoveredEncyclopediaCandidate[] = [];
  for (const page of allPages) {
    const cleanTitle = cleanWikiTitle(page.title);
    const key = normalizeForSearchComparison(cleanTitle);
    if (!key || seen.has(key)) continue;

    if (sourceUsed === 'wikipedia_ar_categories') {
      const intro = (page.extract || '').slice(0, 320);
      const looksLikeNonPersonTitle =
        /^(أخلاق|فلسفة|نظرية|مدرسة|حركة|كتاب|ديوان|رواية|قصيدة|تاريخ|جائزة|مؤسسة|جمعية|معركة|ثورة|حزب|مفهوم|علم|فن|موسيقى|سينما|قائمة|تصنيف|بوابة)\s/.test(
          cleanTitle
        );
      const hasBioSignal =
        /\(\s*(?:نحو\s+)?\d{3,4}|وُلد|ولد(?:ت)?\s|توفي(?:ت)?\s|عاش(?:ت)?\s|شاعر|شاعرة|كاتب|كاتبة|روائي|أديب|فيلسوف|مفكر|عالم|باحث|مؤرخ|سياسي|فنان|موسيقي|مخرج|ممثل|صحفي|زعيم|قائد/.test(
          intro
        );
      if (looksLikeNonPersonTitle || !hasBioSignal) continue;
    }

    seen.add(key);

    const candidate = buildCandidateFromWikiPage({
      page,
      lang: 'ar',
      entityType: params.entityType,
      defaultScope: params.originScope,
    });

    // Respect requested category when enriching from SPARQL/categories
    if (
      params.entityType === 'figure' &&
      params.category &&
      params.category !== 'all' &&
      !candidate.categories.includes(params.category)
    ) {
      candidate.categories.unshift(params.category);
    }

    candidates.push(candidate);
  }

  return {
    ok: candidates.length > 0,
    sourceUsed,
    candidates: candidates.slice(0, limit),
    warnings,
  };
}
