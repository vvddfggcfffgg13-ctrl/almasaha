/**
 * STRICTLY FIGURES-ONLY discovery engine (NO poets!).
 * - Discovers Iraqi, Arab, and Global thinkers, philosophers, scientists,
 *   politicians, historians, novelists, artists, musicians, directors, actors,
 *   journalists, and cultural/historical leaders.
 * - HARD EXCLUSION GUARD: rejects pure poets (`isPrimarilyPoetCandidate`) AND
 *   anyone already present in `public.poets`, preventing duplicate cross-domain records.
 * - Pre-checks `public.figures` + discovery ledger so published figures are skipped.
 */

import {
  isPrimarilyPoetCandidate,
  normalizeEncyclopediaKey,
  type SourceConnectorHealth,
} from '../../../src/lib/encyclopediaConfig.ts';
import {
  inferFigureCategories,
  inferOriginScope,
  type FigureCategoryId,
  type FigureOriginScope,
} from '../../../src/lib/figuresConfig.ts';
import type { RightsStatus } from '../../../src/lib/poetsConfig.ts';

const USER_AGENT = 'ALMASAHA-FiguresEngine/2.0 (cultural-magazine; editorial-research)';

export type NonPoetCategoryId = Exclude<FigureCategoryId, 'poetry'>;

export interface DiscoveredFigureCandidate {
  fullName: string;
  englishName: string;
  normalizedName: string;
  aliases: string[];
  originScope: FigureOriginScope;
  categories: NonPoetCategoryId[];
  primaryRole: string;
  nationality: string;
  birthPlace: string;
  birthInfo: string;
  deathInfo: string;
  shortBio: string;
  biography: string;
  // Internal provenance only — stripped before public API/UI
  sourceId: string;
  sourceName: string;
  sourceUrl?: string;
  sourceRef: string;
  rightsStatus: RightsStatus;
  rightsNote: string;
  confidenceScore: number;
}

const FIGURE_WIKI_CATS: Record<string, string[]> = {
  'iraqi:all': ['تصنيف:مفكرون عراقيون', 'تصنيف:مؤرخون عراقيون', 'تصنيف:علماء عراقيون', 'تصنيف:سياسيون عراقيون', 'تصنيف:روائيون عراقيون', 'تصنيف:فنانون عراقيون', 'تصنيف:صحفيون عراقيون'],
  'iraqi:philosophy': ['تصنيف:مفكرون عراقيون', 'تصنيف:فلاسفة عراقيون', 'تصنيف:علماء اجتماع عراقيون'],
  'iraqi:science': ['تصنيف:علماء عراقيون', 'تصنيف:أطباء عراقيون', 'تصنيف:مهندسون عراقيون'],
  'iraqi:politics': ['تصنيف:سياسيون عراقيون', 'تصنيف:رؤساء وزراء العراق', 'تصنيف:وزراء عراقيون'],
  'iraqi:historian': ['تصنيف:مؤرخون عراقيون', 'تصنيف:آثاريون عراقيون'],
  'iraqi:history': ['تصنيف:شخصيات عراقية', 'تصنيف:قادة عسكريون عراقيون'],
  'iraqi:literature': ['تصنيف:روائيون عراقيون', 'تصنيف:كتاب عراقيون', 'تصنيف:قاصون عراقيون'],
  'iraqi:arts': ['تصنيف:فنانون تشكيليون عراقيون', 'تصنيف:موسيقيون عراقيون', 'تصنيف:نحاتون عراقيون'],
  'iraqi:cinema': ['تصنيف:مخرجون عراقيون', 'تصنيف:ممثلون عراقيون'],
  'iraqi:journalism': ['تصنيف:صحفيون عراقيون', 'تصنيف:إعلاميون عراقيون'],
  'arab:all': ['تصنيف:مفكرون عرب', 'تصنيف:فلاسفة عرب', 'تصنيف:مؤرخون عرب', 'تصنيف:روائيون عرب', 'تصنيف:علماء عرب', 'تصنيف:موسيقيون عرب'],
  'arab:philosophy': ['تصنيف:فلاسفة عرب', 'تصنيف:مفكرون مصريون', 'تصنيف:مفكرون مغاربة'],
  'arab:science': ['تصنيف:علماء عرب', 'تصنيف:علماء مسلمون في العصور الوسطى'],
  'arab:literature': ['تصنيف:روائيون عرب', 'تصنيف:أدباء مصريون', 'تصنيف:روائيون لبنانيون'],
  'arab:historian': ['تصنيف:مؤرخون عرب', 'تصنيف:مؤرخون مصريون', 'تصنيف:مؤرخون سوريون'],
  'arab:arts': ['تصنيف:موسيقيون عرب', 'تصنيف:فنانون مصريون'],
  'arab:cinema': ['تصنيف:مخرجون مصريون', 'تصنيف:مخرجون سوريون', 'تصنيف:ممثلون مصريون'],
  'global:all': ['تصنيف:فلاسفة', 'تصنيف:علماء فيزياء', 'تصنيف:مؤرخون', 'تصنيف:روائيون عالميون', 'تصنيف:حاصلون على جائزة نوبل في الفيزياء', 'تصنيف:مخرجو أفلام'],
  'global:philosophy': ['تصنيف:فلاسفة ألمان', 'تصنيف:فلاسفة فرنسيون', 'تصنيف:فلاسفة إغريق قدماء'],
  'global:science': ['تصنيف:حاصلون على جائزة نوبل في الفيزياء', 'تصنيف:علماء رياضيات', 'تصنيف:علماء كيمياء'],
  'global:literature': ['تصنيف:حاصلون على جائزة نوبل في الأدب', 'تصنيف:روائيون روس', 'تصنيف:روائيون فرنسيون'],
  'global:historian': ['تصنيف:مؤرخون بريطانيون', 'تصنيف:مؤرخون فرنسيون'],
  'global:politics': ['تصنيف:حاصلون على جائزة نوبل للسلام', 'تصنيف:رؤساء دول'],
  'global:arts': ['تصنيف:رسامون إيطاليون', 'تصنيف:ملحنون ألمان', 'تصنيف:نحاتون'],
  'global:cinema': ['تصنيف:مخرجو أفلام أمريكيون', 'تصنيف:مخرجو أفلام إيطاليون'],
};

const WIKIDATA_OCCUPATION_MAP: Record<string, string> = {
  philosophy: 'wd:Q4964182',
  science: 'wd:Q901',
  politics: 'wd:Q82955',
  historian: 'wd:Q201788',
  literature: 'wd:Q6625963',
  arts: 'wd:Q1028181',
  cinema: 'wd:Q2526255',
  journalism: 'wd:Q1930187',
};

interface WikiPage {
  pageid: number;
  title: string;
  extract?: string;
  fullurl?: string;
  langlinks?: Array<{ '*': string }>;
  pageprops?: { wikibase_item?: string };
}

function cleanTitle(t: string): string {
  return (t || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function parseYears(text: string): { birthInfo: string; deathInfo: string } {
  const m = text.match(/\(?\s*(\d{3,4})\s*(?:م|هـ)?\s*[–\-—]\s*(\d{3,4})?\s*(?:م|هـ)?/);
  if (!m) return { birthInfo: '', deathInfo: '' };
  return { birthInfo: m[1] || '', deathInfo: m[2] || '' };
}

function hasBiographicalSignal(title: string, extract: string): boolean {
  if (/^(أخلاق|فلسفة|نظرية|مدرسة|حركة|كتاب|ديوان|رواية|قصيدة|تاريخ|جائزة|مؤسسة|جمعية|معركة|ثورة|حزب|مفهوم|علم|فن|موسيقى|سينما|قائمة|تصنيف|بوابة|متحف|جامعة)\s/.test(title)) {
    return false;
  }
  const intro = (extract || '').slice(0, 340);
  return /\(\s*(?:نحو\s+)?\d{3,4}|وُلد|ولد(?:ت)?\s|توفي(?:ت)?\s|عاش(?:ت)?\s|فيلسوف|مفكر|عالم|باحث|مؤرخ|سياسي|روائي|أديب|كاتب|فنان|موسيقي|مخرج|ممثل|صحفي|زعيم|قائد|ملك|خليفة/.test(intro);
}

function inferPrimaryRoleFromNonPoet(extract: string, cats: NonPoetCategoryId[]): string {
  const first = extract.slice(0, 220);
  if (/عالم اجتماع/.test(first)) return 'عالم اجتماع';
  if (/مؤرخ/.test(first)) return 'مؤرخ';
  if (/فيلسوف/.test(first)) return 'فيلسوف';
  if (/مفكر/.test(first)) return 'مفكر';
  if (/روائي/.test(first)) return 'روائي';
  if (/فيزيائي/.test(first)) return 'فيزيائي';
  if (/كيميائي/.test(first)) return 'كيميائي';
  if (/رياضي/.test(first)) return 'عالم رياضيات';
  if (/طبيب/.test(first)) return 'طبيب وباحث';
  if (/مخرج/.test(first)) return 'مخرج';
  if (/ممثل/.test(first)) return 'ممثل';
  if (/موسيقي|ملحن/.test(first)) return 'موسيقي وملحن';
  if (/رسام|نحات|تشكيلي/.test(first)) return 'فنان تشكيلي';
  if (/صحفي|إعلامي/.test(first)) return 'صحفي';
  if (/سياسي|رئيس|وزير/.test(first)) return 'سياسي';
  const map: Record<NonPoetCategoryId, string> = {
    literature: 'أديب وكاتب',
    philosophy: 'مفكر وفيلسوف',
    science: 'عالم وباحث',
    politics: 'سياسي',
    history: 'شخصية تاريخية',
    historian: 'مؤرخ',
    arts: 'فنان',
    cinema: 'مخرج وممثل',
    journalism: 'صحفي',
    culture: 'شخصية ثقافية',
    leadership: 'قائد وشخصية عامة',
    other: 'شخصية بارزة',
  };
  return map[cats[0] || 'other'];
}

async function fetchArWikiBatch(titles: string[]): Promise<WikiPage[]> {
  if (titles.length === 0) return [];
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    prop: 'extracts|info|langlinks|pageprops',
    exintro: '1',
    explaintext: '1',
    inprop: 'url',
    lllang: 'en',
    lllimit: '20',
    redirects: '1',
    titles: titles.slice(0, 20).join('|'),
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(`https://ar.wikipedia.org/w/api.php?${params.toString()}`, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { query?: { pages?: Record<string, WikiPage & { missing?: string }> } };
    return Object.values(data.query?.pages || {}).filter(
      (p) => p && p.missing === undefined && p.title && (p.extract || '').length >= 40
    );
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function discoverFiguresOnly(params: {
  originScope: FigureOriginScope;
  category?: NonPoetCategoryId | 'all';
  query?: string;
  limit?: number;
  offset?: number;
  skipNormalizedNames?: Set<string>;
  skipExternalRefs?: Set<string>;
  /** Normalized names of existing poets — blocked from entering Figures discovery */
  excludePoetNormalizedNames?: Set<string>;
  existingFiguresMap?: Map<string, { status: string; fullName: string }>;
}): Promise<{
  ok: boolean;
  candidates: DiscoveredFigureCandidate[];
  skippedPublished: number;
  skippedPoets: number;
  skippedDuplicates: number;
  connectors: SourceConnectorHealth[];
}> {
  const scope = params.originScope;
  const cat = params.category && params.category !== 'all' ? params.category : 'all';
  const limit = Math.max(3, Math.min(30, params.limit || 15));
  const offset = Math.max(0, params.offset || 0);
  const manualQuery = (params.query || '').trim();
  const connectors: SourceConnectorHealth[] = [];
  const rawTitles: Array<{ title: string; wikidataId?: string }> = [];

  await Promise.allSettled([
    // 1. Direct manual search if query provided
    (async () => {
      if (!manualQuery) return;
      const started = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try {
        const isAr = /[\u0600-\u06FF]/.test(manualQuery);
        const lang = isAr ? 'ar' : 'en';
        const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srnamespace=0&srlimit=10&srsearch=${encodeURIComponent(manualQuery)}`;
        const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': USER_AGENT }, signal: ctrl.signal });
        if (!res.ok) {
          connectors.push({ id: `wikipedia_${lang}`, name: `Wikipedia ${lang.toUpperCase()}`, domains: ['figures'], languages: [lang], status: 'degraded', latencyMs: Date.now() - started });
          return;
        }
        const data = (await res.json()) as { query?: { search?: Array<{ title: string }> } };
        const hits = data.query?.search || [];
        for (const h of hits) rawTitles.push({ title: h.title });
        connectors.push({ id: `wikipedia_${lang}`, name: `Wikipedia ${lang.toUpperCase()}`, domains: ['figures'], languages: [lang], status: 'available', latencyMs: Date.now() - started, count: hits.length });
      } catch {
        connectors.push({ id: 'wikipedia_ar', name: 'Wikipedia', domains: ['figures'], languages: ['multi'], status: 'unavailable', latencyMs: Date.now() - started });
      } finally {
        clearTimeout(timer);
      }
    })(),

    // 2. Wikidata SPARQL — strictly excluding poets (MINUS wdt:P106 wd:Q49757)
    (async () => {
      if (manualQuery) return;
      const started = Date.now();
      const occ = cat !== 'all' ? WIKIDATA_OCCUPATION_MAP[cat] : undefined;
      const occClause = occ
        ? `?item wdt:P106 ${occ} .`
        : 'VALUES ?occ { wd:Q4964182 wd:Q901 wd:Q201788 wd:Q82955 wd:Q6625963 wd:Q1028181 wd:Q2526255 wd:Q1930187 } ?item wdt:P106 ?occ .';
      const countryClause =
        scope === 'iraqi'
          ? '?item wdt:P27 wd:Q796 .'
          : scope === 'arab'
          ? 'VALUES ?country { wd:Q79 wd:Q858 wd:Q822 wd:Q219060 wd:Q810 wd:Q851 wd:Q805 wd:Q1028 wd:Q948 wd:Q262 wd:Q1049 wd:Q817 wd:Q1016 } ?item wdt:P27 ?country .'
          : 'FILTER NOT EXISTS { VALUES ?ar { wd:Q796 wd:Q79 wd:Q858 wd:Q822 wd:Q219060 wd:Q810 wd:Q851 wd:Q805 wd:Q1028 wd:Q948 wd:Q262 wd:Q1049 wd:Q817 wd:Q1016 } ?item wdt:P27 ?ar . }';
      const sparql = `SELECT DISTINCT ?item ?arTitle WHERE {
        ?item wdt:P31 wd:Q5 .
        ${occClause}
        ${countryClause}
        MINUS { ?item wdt:P106 wd:Q49757 . }
        ?article schema:about ?item ; schema:isPartOf <https://ar.wikipedia.org/> ; schema:name ?arTitle .
      } LIMIT ${Math.min(40, limit * 2)} OFFSET ${offset}`;

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      try {
        const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, {
          headers: { Accept: 'application/sparql-results+json', 'User-Agent': USER_AGENT },
          signal: ctrl.signal,
        });
        if (!res.ok) {
          connectors.push({ id: 'wikidata', name: 'Wikidata SPARQL', domains: ['figures'], languages: ['multi'], status: 'degraded', latencyMs: Date.now() - started });
          return;
        }
        const data = (await res.json()) as {
          results?: { bindings?: Array<{ item?: { value?: string }; arTitle?: { value?: string } }> };
        };
        const rows = data.results?.bindings || [];
        for (const row of rows) {
          const t = row.arTitle?.value;
          const qid = row.item?.value?.split('/').pop();
          if (t) rawTitles.push({ title: t, wikidataId: qid });
        }
        connectors.push({ id: 'wikidata', name: 'Wikidata SPARQL', domains: ['figures'], languages: ['multi'], status: 'available', latencyMs: Date.now() - started, count: rows.length });
      } catch {
        connectors.push({ id: 'wikidata', name: 'Wikidata SPARQL', domains: ['figures'], languages: ['multi'], status: 'unavailable', latencyMs: Date.now() - started });
      } finally {
        clearTimeout(timer);
      }
    })(),

    // 3. Arabic Wikipedia non-poet categories
    (async () => {
      if (manualQuery) return;
      const started = Date.now();
      const cats = FIGURE_WIKI_CATS[`${scope}:${cat}`] || FIGURE_WIKI_CATS[`${scope}:all`];
      let count = 0;
      await Promise.all(
        cats.slice(0, 3).map(async (cmtitle) => {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 7500);
          try {
            const url = `https://ar.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=categorymembers&cmnamespace=0&cmlimit=18&cmtitle=${encodeURIComponent(cmtitle)}`;
            const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': USER_AGENT }, signal: ctrl.signal });
            if (!res.ok) return;
            const data = (await res.json()) as { query?: { categorymembers?: Array<{ title: string }> } };
            for (const m of data.query?.categorymembers || []) {
              if (m.title && !/قائمة|تصنيف/.test(m.title)) {
                rawTitles.push({ title: m.title });
                count += 1;
              }
            }
          } catch {
            // Isolate failure
          } finally {
            clearTimeout(timer);
          }
        })
      );
      connectors.push({
        id: 'wikipedia_ar',
        name: 'Arabic Wikipedia Categories',
        domains: ['figures'],
        languages: ['ar'],
        status: count > 0 ? 'available' : 'degraded',
        latencyMs: Date.now() - started,
        count,
      });
    })(),
  ]);

  let skippedPublished = 0;
  let skippedPoets = 0;
  let skippedDuplicates = 0;
  const seen = new Set<string>();
  const toFetch: Array<{ title: string; wikidataId?: string }> = [];

  for (const t of rawTitles) {
    const clean = cleanTitle(t.title);
    const key = normalizeEncyclopediaKey(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    if (params.excludePoetNormalizedNames?.has(key)) {
      skippedPoets += 1;
      continue;
    }
    if (t.wikidataId && params.skipExternalRefs?.has(t.wikidataId)) {
      skippedPublished += 1;
      continue;
    }
    const existing = params.existingFiguresMap?.get(key);
    if (existing) {
      if (existing.status === 'published') skippedPublished += 1;
      else skippedDuplicates += 1;
      continue;
    }
    if (params.skipNormalizedNames?.has(key)) {
      skippedPublished += 1;
      continue;
    }
    toFetch.push(t);
    if (toFetch.length >= Math.min(40, limit * 2)) break;
  }

  const pages: WikiPage[] = [];
  for (let i = 0; i < toFetch.length; i += 20) {
    const batch = await fetchArWikiBatch(toFetch.slice(i, i + 20).map((t) => t.title));
    pages.push(...batch);
  }

  const refByTitle = new Map(toFetch.map((t) => [cleanTitle(t.title), t]));
  const candidates: DiscoveredFigureCandidate[] = [];

  for (const p of pages) {
    const fullName = cleanTitle(p.title);
    const extract = (p.extract || '').trim();
    if (!hasBiographicalSignal(fullName, extract)) continue;

    // HARD POET EXCLUSION GUARD: reject anyone who is primarily a poet!
    if (isPrimarilyPoetCandidate(extract.slice(0, 260))) {
      skippedPoets += 1;
      continue;
    }

    const norm = normalizeEncyclopediaKey(fullName);
    if (params.excludePoetNormalizedNames?.has(norm)) {
      skippedPoets += 1;
      continue;
    }
    const wdId = p.pageprops?.wikibase_item || refByTitle.get(fullName)?.wikidataId;
    if (wdId && params.skipExternalRefs?.has(wdId)) {
      skippedPublished += 1;
      continue;
    }

    const inferredCats = inferFigureCategories(extract.slice(0, 320)).filter((c): c is NonPoetCategoryId => c !== 'poetry');
    if (inferredCats.length === 0) {
      inferredCats.push(cat !== 'all' ? cat : 'other');
    } else if (cat !== 'all' && !inferredCats.includes(cat)) {
      inferredCats.unshift(cat);
    }

    const { birthInfo, deathInfo } = parseYears(extract);
    const englishName = p.langlinks?.[0]?.['*'] ? cleanTitle(p.langlinks[0]['*']) : '';
    const detectedScope = inferOriginScope(extract.slice(0, 220));
    const finalScope: FigureOriginScope =
      scope === 'global' && detectedScope === 'global' ? 'global' : detectedScope === 'iraqi' ? 'iraqi' : scope;

    candidates.push({
      fullName,
      englishName,
      normalizedName: norm,
      aliases: englishName ? [englishName] : [],
      originScope: finalScope,
      categories: inferredCats,
      primaryRole: inferPrimaryRoleFromNonPoet(extract, inferredCats),
      nationality: finalScope === 'iraqi' ? 'العراق' : '',
      birthPlace: '',
      birthInfo,
      deathInfo,
      shortBio: extract.slice(0, 260).replace(/\s+\S*$/, '').trim() + (extract.length > 260 ? '…' : ''),
      biography: extract,
      sourceId: wdId ? 'wikidata' : 'wikipedia_ar',
      sourceName: wdId ? 'Wikidata / Wikipedia' : 'Wikipedia AR',
      sourceUrl: p.fullurl,
      sourceRef: wdId || `wiki-ar:${p.pageid}`,
      rightsStatus: 'open_licensed',
      rightsNote: 'سيرة تعريفية مستندة إلى مصدر موسوعي مفتوح (CC BY-SA 4.0).',
      confidenceScore: Math.min(95, 65 + (wdId ? 15 : 0) + (extract.length > 200 ? 10 : 0)),
    });

    if (candidates.length >= limit) break;
  }

  return {
    ok: candidates.length > 0 || skippedPublished > 0 || skippedDuplicates > 0,
    candidates,
    skippedPublished,
    skippedPoets,
    skippedDuplicates,
    connectors,
  };
}
