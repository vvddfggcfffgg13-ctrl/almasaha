/**
 * STRICTLY POETS-ONLY discovery engine.
 * - Discovers Iraqi, Arab, and Global poets across classical, modern, contemporary,
 *   fusha, and Iraqi popular/vernacular poetry.
 * - Queries Wikidata SPARQL + AR/EN Wikipedia + PoetryDB in parallel.
 * - NEVER imports non-poet figures.
 * - Pre-checks DB / published exclusion set so already-published poets are skipped.
 */

import {
  normalizeEncyclopediaKey,
  type PoetOriginScope,
  type PoetPeriodFilter,
  type PoetStyleFilter,
  type SourceConnectorHealth,
} from '../../../src/lib/encyclopediaConfig.ts';
import {
  classifyPoemRights,
  type RightsStatus,
} from '../../../src/lib/poetsConfig.ts';

function inferArabicEra(extract: string, deathYear: number | null): string {
  const t = extract || '';
  if (/جاهلي|قبل الإسلام/.test(t)) return 'العصر الجاهلي';
  if (/أموي/.test(t)) return 'العصر الأموي';
  if (/عباسي/.test(t)) return 'العصر العباسي';
  if (/أندلسي/.test(t)) return 'العصر الأندلسي';
  if (/عثماني/.test(t)) return 'العصر العثماني';
  if (deathYear !== null && deathYear < 661) return 'العصر الجاهلي وصدر الإسلام';
  if (deathYear !== null && deathYear < 750) return 'العصر الأموي';
  if (deathYear !== null && deathYear < 1258) return 'العصر العباسي';
  if (deathYear !== null && deathYear < 1850) return 'العصر الوسيط';
  if (deathYear !== null && deathYear < 1975) return 'العصر الحديث';
  return 'العصر المعاصر';
}

const USER_AGENT = 'ALMASAHA-PoetsEngine/2.0 (cultural-magazine; editorial-research)';

export interface DiscoveredPoetCandidate {
  fullName: string;
  englishName: string;
  normalizedName: string;
  aliases: string[];
  originScope: PoetOriginScope;
  poetryStyle: 'fusha' | 'popular_iraqi' | 'global';
  era: string;
  country: string;
  birthInfo: string;
  deathInfo: string;
  poeticSchool: string;
  shortBio: string;
  literaryBiography: string;
  notableWorks: string[];
  // Internal provenance only — stripped before public API/UI
  sourceId: string;
  sourceName: string;
  sourceUrl?: string;
  sourceRef: string;
  rightsStatus: RightsStatus;
  rightsNote: string;
  duplicate?: boolean;
  duplicateStatus?: 'published' | 'draft' | 'needs_review' | 'exists';
  duplicateReason?: string;
}

const POET_WIKI_CATEGORIES: Record<string, string[]> = {
  'iraqi:all:fusha': ['تصنيف:شعراء عراقيون', 'تصنيف:شاعرات عراقيات', 'تصنيف:شعراء عباسيون', 'تصنيف:شعراء عراقيون في القرن 20'],
  'iraqi:all:popular_iraqi': ['تصنيف:شعراء شعبيون عراقيون', 'تصنيف:شعر شعبي عراقي', 'تصنيف:شعراء عراقيون'],
  'iraqi:classical:all': ['تصنيف:شعراء عباسيون', 'تصنيف:شعراء من بغداد', 'تصنيف:شعراء من البصرة', 'تصنيف:شعراء من الكوفة'],
  'iraqi:modern:all': ['تصنيف:شعراء عراقيون في القرن 20', 'تصنيف:شعراء عراقيون في القرن 19'],
  'iraqi:contemporary:all': ['تصنيف:شعراء عراقيون في القرن 21', 'تصنيف:شاعرات عراقيات'],
  'iraqi:all:all': ['تصنيف:شعراء عراقيون', 'تصنيف:شاعرات عراقيات', 'تصنيف:شعراء شعبيون عراقيون', 'تصنيف:شعراء عراقيون في القرن 20'],
  'arab:all:all': ['تصنيف:شعراء عرب', 'تصنيف:شاعرات عربيات', 'تصنيف:شعراء سوريون', 'تصنيف:شعراء مصريون', 'تصنيف:شعراء لبنانيون', 'تصنيف:شعراء فلسطينيون'],
  'arab:classical:all': ['تصنيف:شعراء جاهليون', 'تصنيف:شعراء أمويون', 'تصنيف:شعراء عباسيون', 'تصنيف:شعراء أندلسيون'],
  'arab:modern:all': ['تصنيف:شعراء مصريون في القرن 20', 'تصنيف:شعراء سوريون في القرن 20', 'تصنيف:شعراء لبنانيون في القرن 20'],
  'arab:contemporary:all': ['تصنيف:شعراء فلسطينيون', 'تصنيف:شعراء عرب معاصرون', 'تصنيف:شاعرات عربيات'],
  'global:all:all': ['تصنيف:شعراء إنجليز', 'تصنيف:شعراء فرنسيون', 'تصنيف:شعراء روس', 'تصنيف:شعراء إسبان', 'تصنيف:شعراء ألمان', 'تصنيف:شعراء فرس'],
  'global:classical:all': ['تصنيف:شعراء فرس', 'تصنيف:شعراء إغريق قدماء', 'تصنيف:شعراء رومان'],
  'global:modern:all': ['تصنيف:شعراء إنجليز في القرن 19', 'تصنيف:شعراء فرنسيون في القرن 19', 'تصنيف:شعراء أمريكيون في القرن 20'],
  'global:contemporary:all': ['تصنيف:شعراء أمريكيون في القرن 21', 'تصنيف:شعراء حاصلون على جائزة نوبل'],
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

function parseYears(text: string): { birthInfo: string; deathInfo: string; deathYear: number | null } {
  const m = text.match(/\(?\s*(\d{3,4})\s*(?:م|هـ)?\s*[–\-—]\s*(\d{3,4})?\s*(?:م|هـ)?/);
  if (!m) return { birthInfo: '', deathInfo: '', deathYear: null };
  const deathYear = m[2] ? Number(m[2]) : null;
  return {
    birthInfo: m[1] || '',
    deathInfo: m[2] || '',
    deathYear: deathYear && Number.isFinite(deathYear) ? deathYear : null,
  };
}

function isVerifiedPoetBio(title: string, extract: string): boolean {
  if (/^(قائمة|تصنيف|بوابة|ديوان|قصيدة|شعر|تاريخ|جائزة|مؤسسة|ملحق)\s/.test(title)) return false;
  const intro = (extract || '').slice(0, 380).toLowerCase();
  // MUST contain explicit poet signal and NOT be merely a singer/concept article
  const hasPoet = /شاعر|شاعرة|poet|poetess|شعر\s+شعبي|شعر\s+حر/.test(intro);
  const onlyConcept = /^[^.،]{0,40}(?:هو\s+(?:نوع|فن|مذهب|شكل|أسلوب|ديوان|كتاب|تجمع|مؤسسة))/.test(intro);
  return hasPoet && !onlyConcept;
}

function inferCountryFromBio(extract: string, scope: PoetOriginScope): string {
  if (/عراقي|بغداد|البصرة|الموصل|النجف|كربلاء|الكوفة/.test(extract.slice(0, 260))) return 'العراق';
  if (/سوري|دمشق|حلب/.test(extract.slice(0, 260))) return 'سوريا';
  if (/مصري|القاهرة|الإسكندرية/.test(extract.slice(0, 260))) return 'مصر';
  if (/لبناني|بيروت/.test(extract.slice(0, 260))) return 'لبنان';
  if (/فلسطيني|القدس|غزة|حيفا/.test(extract.slice(0, 260))) return 'فلسطين';
  if (/أردني|عمان/.test(extract.slice(0, 260))) return 'الأردن';
  if (/سعودي|الرياض|نجد|الحجاز/.test(extract.slice(0, 260))) return 'السعودية';
  if (/يمني|صنعاء/.test(extract.slice(0, 260))) return 'اليمن';
  if (/مغربي|فاس|الرباط/.test(extract.slice(0, 260))) return 'المغرب';
  if (/تونسي|تونس/.test(extract.slice(0, 260))) return 'تونس';
  if (/جزائري/.test(extract.slice(0, 260))) return 'الجزائر';
  if (/سوداني/.test(extract.slice(0, 260))) return 'السودان';
  if (/أندلسي|قرطبة|غرناطة/.test(extract.slice(0, 260))) return 'الأندلس';
  return scope === 'iraqi' ? 'العراق' : 'غير محدد';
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

export async function discoverPoetsOnly(params: {
  originScope: PoetOriginScope;
  period?: PoetPeriodFilter;
  poetryStyle?: PoetStyleFilter;
  query?: string;
  limit?: number;
  offset?: number;
  /** Pre-loaded normalized names & external refs from DB + discovery state ledger */
  skipNormalizedNames?: Set<string>;
  skipExternalRefs?: Set<string>;
  existingPoetsMap?: Map<string, { status: string; fullName: string }>;
}): Promise<{
  ok: boolean;
  candidates: DiscoveredPoetCandidate[];
  skippedPublished: number;
  skippedDuplicates: number;
  connectors: SourceConnectorHealth[];
}> {
  const scope = params.originScope;
  const period = params.period || 'all';
  const style = params.poetryStyle || 'all';
  const limit = Math.max(3, Math.min(30, params.limit || 15));
  const offset = Math.max(0, params.offset || 0);
  const connectors: SourceConnectorHealth[] = [];
  const discoveredTitles: Array<{ title: string; source: 'wikidata' | 'wikipedia_ar' | 'poetrydb'; wikidataId?: string }> = [];

  const manualQuery = (params.query || '').trim();

  await Promise.allSettled([
    // 1. Direct manual name search across Arabic Wikipedia if query given
    (async () => {
      if (!manualQuery) return;
      const started = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try {
        const url = `https://ar.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srnamespace=0&srlimit=10&srsearch=${encodeURIComponent(manualQuery + ' شاعر')}`;
        const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': USER_AGENT }, signal: ctrl.signal });
        if (!res.ok) {
          connectors.push({ id: 'wikipedia_ar', name: 'Arabic Wikipedia', domains: ['poets'], languages: ['ar'], status: 'degraded', latencyMs: Date.now() - started });
          return;
        }
        const data = (await res.json()) as { query?: { search?: Array<{ title: string }> } };
        const hits = data.query?.search || [];
        for (const h of hits) discoveredTitles.push({ title: h.title, source: 'wikipedia_ar' });
        connectors.push({ id: 'wikipedia_ar', name: 'Arabic Wikipedia', domains: ['poets'], languages: ['ar'], status: 'available', latencyMs: Date.now() - started, count: hits.length });
      } catch {
        connectors.push({ id: 'wikipedia_ar', name: 'Arabic Wikipedia', domains: ['poets'], languages: ['ar'], status: 'unavailable', latencyMs: Date.now() - started });
      } finally {
        clearTimeout(timer);
      }
    })(),

    // 2. Wikidata SPARQL — Poets ONLY (wd:Q49757), excluding singers/actors as primary
    (async () => {
      if (manualQuery) return;
      const started = Date.now();
      const countryClause =
        scope === 'iraqi'
          ? '?item wdt:P27 wd:Q796 .'
          : scope === 'arab'
          ? 'VALUES ?country { wd:Q79 wd:Q858 wd:Q822 wd:Q219060 wd:Q810 wd:Q851 wd:Q805 wd:Q1028 wd:Q948 wd:Q262 wd:Q1049 wd:Q817 wd:Q1016 } ?item wdt:P27 ?country .'
          : 'FILTER NOT EXISTS { VALUES ?ar { wd:Q796 wd:Q79 wd:Q858 wd:Q822 wd:Q219060 wd:Q810 wd:Q851 wd:Q805 wd:Q1028 wd:Q948 wd:Q262 wd:Q1049 wd:Q817 wd:Q1016 } ?item wdt:P27 ?ar . }';
      const periodFilter =
        period === 'classical'
          ? 'OPTIONAL { ?item wdt:P570 ?d . } FILTER(BOUND(?d) && YEAR(?d) < 1850)'
          : period === 'modern'
          ? 'OPTIONAL { ?item wdt:P569 ?b . } FILTER(BOUND(?b) && YEAR(?b) >= 1850 && YEAR(?b) < 1955)'
          : period === 'contemporary'
          ? 'OPTIONAL { ?item wdt:P569 ?b . } FILTER(BOUND(?b) && YEAR(?b) >= 1945)'
          : '';
      const sparql = `SELECT DISTINCT ?item ?arTitle WHERE {
        ?item wdt:P31 wd:Q5 ;
              wdt:P106 wd:Q49757 .
        MINUS { ?item wdt:P106 wd:Q177220 . }
        ${countryClause}
        ${periodFilter}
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
          connectors.push({ id: 'wikidata', name: 'Wikidata SPARQL', domains: ['poets'], languages: ['multi'], status: 'degraded', latencyMs: Date.now() - started });
          return;
        }
        const data = (await res.json()) as {
          results?: { bindings?: Array<{ item?: { value?: string }; arTitle?: { value?: string } }> };
        };
        const rows = data.results?.bindings || [];
        for (const row of rows) {
          const t = row.arTitle?.value;
          const qid = row.item?.value?.split('/').pop();
          if (t) discoveredTitles.push({ title: t, source: 'wikidata', wikidataId: qid });
        }
        connectors.push({ id: 'wikidata', name: 'Wikidata SPARQL', domains: ['poets'], languages: ['multi'], status: 'available', latencyMs: Date.now() - started, count: rows.length });
      } catch {
        connectors.push({ id: 'wikidata', name: 'Wikidata SPARQL', domains: ['poets'], languages: ['multi'], status: 'unavailable', latencyMs: Date.now() - started });
      } finally {
        clearTimeout(timer);
      }
    })(),

    // 3. Arabic Wikipedia poet categories (parallel fallback / enrichment)
    (async () => {
      if (manualQuery) return;
      const started = Date.now();
      const cats =
        POET_WIKI_CATEGORIES[`${scope}:${period}:${style}`] ||
        POET_WIKI_CATEGORIES[`${scope}:${period}:all`] ||
        POET_WIKI_CATEGORIES[`${scope}:all:${style}`] ||
        POET_WIKI_CATEGORIES[`${scope}:all:all`];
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
                discoveredTitles.push({ title: m.title, source: 'wikipedia_ar' });
                count += 1;
              }
            }
          } catch {
            // Isolate single category failure
          } finally {
            clearTimeout(timer);
          }
        })
      );
      connectors.push({
        id: 'wikipedia_ar',
        name: 'Arabic Wikipedia Categories',
        domains: ['poets'],
        languages: ['ar'],
        status: count > 0 ? 'available' : 'degraded',
        latencyMs: Date.now() - started,
        count,
      });
    })(),
  ]);

  // Deduplicate candidate titles & skip already-known published entries BEFORE fetching full bios
  const uniqueTitles: Array<{ title: string; source: 'wikidata' | 'wikipedia_ar' | 'poetrydb'; wikidataId?: string }> = [];
  const seenKeys = new Set<string>();
  let skippedPublished = 0;
  let skippedDuplicates = 0;

  for (const item of discoveredTitles) {
    const clean = cleanTitle(item.title);
    const key = normalizeEncyclopediaKey(clean);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);

    if (item.wikidataId && params.skipExternalRefs?.has(item.wikidataId)) {
      skippedPublished += 1;
      continue;
    }
    const existing = params.existingPoetsMap?.get(key);
    if (existing) {
      if (existing.status === 'published') skippedPublished += 1;
      else skippedDuplicates += 1;
      continue;
    }
    if (params.skipNormalizedNames?.has(key)) {
      skippedPublished += 1;
      continue;
    }
    uniqueTitles.push(item);
    if (uniqueTitles.length >= Math.min(40, limit * 2)) break;
  }

  // Fetch Wikipedia extracts in batches
  const pages: WikiPage[] = [];
  for (let i = 0; i < uniqueTitles.length; i += 20) {
    const batch = await fetchArWikiBatch(uniqueTitles.slice(i, i + 20).map((t) => t.title));
    pages.push(...batch);
  }

  const refByTitle = new Map(uniqueTitles.map((t) => [cleanTitle(t.title), t]));
  const candidates: DiscoveredPoetCandidate[] = [];

  for (const p of pages) {
    const fullName = cleanTitle(p.title);
    const extract = (p.extract || '').trim();
    if (!isVerifiedPoetBio(fullName, extract)) continue;

    const norm = normalizeEncyclopediaKey(fullName);
    const wdId = p.pageprops?.wikibase_item || refByTitle.get(fullName)?.wikidataId;
    if (wdId && params.skipExternalRefs?.has(wdId)) {
      skippedPublished += 1;
      continue;
    }

    const { birthInfo, deathInfo, deathYear } = parseYears(extract);
    const era = inferArabicEra(extract, deathYear);
    const country = inferCountryFromBio(extract, scope);
    const englishName = p.langlinks?.[0]?.['*'] ? cleanTitle(p.langlinks[0]['*']) : '';
    const rights = classifyPoemRights({ era, deathYearGregorian: deathYear });
    const detectedPopular = /شعر شعبي|شاعر شعبي|أبوذية|دارمي|موال/.test(extract.slice(0, 300));

    candidates.push({
      fullName,
      englishName,
      normalizedName: norm,
      aliases: englishName ? [englishName] : [],
      originScope: country === 'العراق' ? 'iraqi' : scope,
      poetryStyle: scope === 'global' ? 'global' : detectedPopular ? 'popular_iraqi' : 'fusha',
      era,
      country,
      birthInfo,
      deathInfo,
      poeticSchool: detectedPopular ? 'الشعر الشعبي العراقي' : '',
      shortBio: extract.slice(0, 260).replace(/\s+\S*$/, '').trim() + (extract.length > 260 ? '…' : ''),
      literaryBiography: extract,
      notableWorks: [],
      sourceId: wdId ? 'wikidata' : 'wikipedia_ar',
      sourceName: wdId ? 'Wikidata / Wikipedia' : 'Wikipedia AR',
      sourceUrl: p.fullurl,
      sourceRef: wdId || `wiki-ar:${p.pageid}`,
      rightsStatus: rights.status,
      rightsNote: rights.note,
    });

    if (candidates.length >= limit) break;
  }

  return {
    ok: candidates.length > 0 || skippedPublished > 0 || skippedDuplicates > 0,
    candidates,
    skippedPublished,
    skippedDuplicates,
    connectors,
  };
}
