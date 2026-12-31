/**
 * Unified Poet Search & Cross-Source Comparison Engine.
 *
 * - Searches enabled open APIs in parallel (`wikipedia_ar`, `wikidata`, `wikipedia_en`,
 *   `wikisource_ar`, `openlibrary`).
 * - Compares key profile fields across sources and exposes explicit `conflicts[]`
 *   whenever two or more sources disagree (NEVER guesses birth/death dates or mixes homonyms).
 * - Preserves source URL beside each source entry and returns verified licensed portrait
 *   candidates (empty when no rights-verified portrait exists).
 * - Generates safe public reference links for enabled Arabic poetry/archive sites
 *   without scraping protected websites.
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { GlobalMediaRuntimeEnv } from '../media/globalSearch.ts';
import { inferOriginScope, type PortraitCandidate } from '../../../src/lib/figuresConfig.ts';
import { normalizeEncyclopediaKey } from '../../../src/lib/encyclopediaConfig.ts';
import {
  normalizeForSearchComparison,
  type RightsStatus,
} from '../../../src/lib/poetsConfig.ts';
import {
  POETRY_SOURCES_REGISTRY,
  getEffectiveSourceUrl,
  type PoetrySourcesPrefsMap,
} from '../../../src/lib/poetrySourcesRegistry.ts';
import { searchRealPortraits } from './portraitEngine.ts';

function inferEraFromYear(year: number | null): string {
  if (!year || !Number.isFinite(year)) return '';
  if (year < 622) return 'العصر الجاهلي';
  if (year < 661) return 'صدر الإسلام';
  if (year < 750) return 'العصر الأموي';
  if (year < 1258) return 'العصر العباسي';
  if (year < 1800) return 'العصور اللاحقة';
  if (year < 1950) return 'العصر الحديث';
  return 'العصر المعاصر';
}

const USER_AGENT = 'ALMASAHA-Encyclopedia/2.0 (cultural-magazine; editorial-research)';

export interface PoetSourceProfile {
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  sourceRef: string;
  fullName: string;
  englishName?: string;
  aliases: string[];
  birthInfo: string;
  deathInfo: string;
  birthPlace: string;
  deathPlace: string;
  era: string;
  country: string;
  shortBio: string;
  literaryBiography: string;
  notableWorks: string[];
  rightsStatus: RightsStatus;
  rightsNote: string;
}

export interface PoetFieldConflict {
  field: 'birthInfo' | 'deathInfo' | 'birthPlace' | 'deathPlace' | 'country' | 'era' | 'fullName' | 'englishName';
  label: string;
  options: Array<{
    sourceId: string;
    sourceName: string;
    sourceUrl: string;
    value: string;
  }>;
}

export interface ReferenceSearchLink {
  sourceId: string;
  sourceName: string;
  group: 'poetry_sites' | 'libraries_archives';
  url: string;
  accessMethod: string;
  note?: string;
}

export interface UnifiedPoetSearchResult {
  query: string;
  ok: boolean;
  merged: {
    fullName: string;
    englishName: string;
    aliases: string[];
    birthInfo: string;
    deathInfo: string;
    birthPlace: string;
    deathPlace: string;
    era: string;
    country: string;
    originScope: 'iraqi' | 'arab' | 'global';
    shortBio: string;
    literaryBiography: string;
    notableWorks: string[];
    primarySourceName: string;
    primarySourceUrl: string;
    primarySourceRef: string;
    rightsStatus: RightsStatus;
    rightsNote: string;
  } | null;
  sources: PoetSourceProfile[];
  conflicts: PoetFieldConflict[];
  portraits: PortraitCandidate[];
  referenceLinks: ReferenceSearchLink[];
  searchedSourceIds: string[];
  warnings: string[];
}

const CONFLICT_LABELS: Record<PoetFieldConflict['field'], string> = {
  fullName: 'الاسم الكامل',
  englishName: 'الاسم بالإنجليزية',
  birthInfo: 'تاريخ/سنة الميلاد',
  deathInfo: 'تاريخ/سنة الوفاة',
  birthPlace: 'مكان الميلاد',
  deathPlace: 'مكان الوفاة',
  country: 'البلد / الأصل',
  era: 'العصر الشعري',
};

async function fetchJsonSafe<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractYear(raw: string): string {
  const m = (raw || '').match(/\b(0?[5-9]\d{2}|1\d{3}|20\d{2})\b/);
  return m ? m[1] : '';
}

function normalizeCompareValue(field: PoetFieldConflict['field'], raw: string): string {
  const s = (raw || '').trim();
  if (!s || s === 'غير محدد') return '';
  if (field === 'birthInfo' || field === 'deathInfo') {
    const yr = extractYear(s);
    if (yr) return yr;
  }
  return normalizeForSearchComparison(s);
}

function inferCountryFromText(text: string): string {
  const t = text || '';
  if (/عراقي|العراق|بغداد|البصرة|الموصل|النجف|كربلاء|الكوفة|السماوة|ذي قار|بابل|أربيل|السليمانية|iraq/i.test(t)) return 'العراق';
  if (/سوري|سوريا|دمشق|حلب|حمص|اللاذقية|syria/i.test(t)) return 'سوريا';
  if (/مصري|مصر|القاهرة|الإسكندرية|egypt/i.test(t)) return 'مصر';
  if (/لبناني|لبنان|بيروت|lebanon/i.test(t)) return 'لبنان';
  if (/فلسطيني|فلسطين|القدس|غزة|نابلس|palestin/i.test(t)) return 'فلسطين';
  if (/أردني|الأردن|عمان|jordan/i.test(t)) return 'الأردن';
  if (/سعودي|السعودية|الرياض|جدة|الحجاز|نجد|saudi/i.test(t)) return 'السعودية';
  if (/يمني|اليمن|صنعاء|عدن|yemen/i.test(t)) return 'اليمن';
  if (/مغربي|المغرب|فاس|الرباط|morocc/i.test(t)) return 'المغرب';
  if (/تونسي|تونس|tunis/i.test(t)) return 'تونس';
  if (/جزائري|الجزائر|algeri/i.test(t)) return 'الجزائر';
  if (/أندلس|قرطبة|غرناطة|إشبيلية|andalus/i.test(t)) return 'الأندلس';
  return '';
}

function detectConflicts(sources: PoetSourceProfile[]): PoetFieldConflict[] {
  const fields: PoetFieldConflict['field'][] = [
    'birthInfo',
    'deathInfo',
    'birthPlace',
    'deathPlace',
    'country',
    'era',
    'fullName',
    'englishName',
  ];
  const conflicts: PoetFieldConflict[] = [];
  for (const field of fields) {
    const distinctMap = new Map<string, PoetFieldConflict['options'][number]>();
    for (const s of sources) {
      const val = String(s[field] || '').trim();
      if (!val || val === 'غير محدد') continue;
      const norm = normalizeCompareValue(field, val);
      if (!norm) continue;
      if (!distinctMap.has(norm)) {
        distinctMap.set(norm, {
          sourceId: s.sourceId,
          sourceName: s.sourceName,
          sourceUrl: s.sourceUrl,
          value: val,
        });
      }
    }
    if (distinctMap.size >= 2) {
      conflicts.push({
        field,
        label: CONFLICT_LABELS[field],
        options: Array.from(distinctMap.values()),
      });
    }
  }
  return conflicts;
}

export async function searchPoetUnified(params: {
  query: string;
  enabledSourceIds: Set<string>;
  prefs?: PoetrySourcesPrefsMap;
  includePortraits?: boolean;
  env?: AiRuntimeEnv & GlobalMediaRuntimeEnv;
}): Promise<UnifiedPoetSearchResult> {
  const query = (params.query || '').trim();
  const warnings: string[] = [];
  const searchedSourceIds: string[] = [];
  const sources: PoetSourceProfile[] = [];

  if (!query) {
    return {
      query,
      ok: false,
      merged: null,
      sources: [],
      conflicts: [],
      portraits: [],
      referenceLinks: [],
      searchedSourceIds: [],
      warnings: ['يرجى إدخال اسم الشاعر للبحث.'],
    };
  }

  const isEnabled = (id: string) => params.enabledSourceIds.has(id);
  const isArabic = /[\u0600-\u06FF]/.test(query);

  // Build safe reference links for enabled Arabic poetry & library sites (no scraping!)
  const referenceLinks: ReferenceSearchLink[] = POETRY_SOURCES_REGISTRY.filter(
    (s) =>
      (s.group === 'poetry_sites' || s.group === 'libraries_archives') &&
      isEnabled(s.id) &&
      getEffectiveSourceUrl(s, params.prefs)
  )
    .slice(0, 16)
    .map((s) => {
      const baseUrl = getEffectiveSourceUrl(s, params.prefs)!;
      const url = s.searchUrlTemplate
        ? s.searchUrlTemplate.replace('{q}', encodeURIComponent(query))
        : baseUrl;
      return {
        sourceId: s.id,
        sourceName: s.name,
        group: s.group as 'poetry_sites' | 'libraries_archives',
        url,
        accessMethod: s.accessMethod,
        note: s.notes,
      };
    });

  const tasks: Array<Promise<void>> = [];

  // 1. Arabic Wikipedia
  if (isEnabled('wikipedia_ar')) {
    searchedSourceIds.push('wikipedia_ar');
    tasks.push(
      (async () => {
        const searchData = await fetchJsonSafe<{
          query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
        }>(
          `https://ar.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srlimit=3&srsearch=${encodeURIComponent(query + (isArabic ? ' شاعر' : ''))}`
        );
        const top = searchData?.query?.search?.[0];
        if (!top) return;

        const detail = await fetchJsonSafe<{
          query?: { pages?: Record<string, { pageid: number; title: string; extract?: string; fullurl?: string }> };
        }>(
          `https://ar.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=extracts|info&exintro=1&explaintext=1&inprop=url&pageids=${top.pageid}`
        );
        const page = detail?.query?.pages?.[String(top.pageid)];
        if (!page?.extract) return;

        const extract = page.extract.trim();
        const parenDates = extract.match(/\(([^)]{4,80})\)/)?.[1] || '';
        const years = parenDates.match(/\b(0?[5-9]\d{2}|1\d{3}|20\d{2})\b/g) || [];
        const birthYear = years[0] || '';
        const deathYear = years[1] || '';
        const era = inferEraFromYear(birthYear ? Number(birthYear) : deathYear ? Number(deathYear) : null) || 'غير محدد';
        const country = inferCountryFromText(extract) || 'غير محدد';

        sources.push({
          sourceId: 'wikipedia_ar',
          sourceName: 'ويكيبيديا العربية',
          sourceUrl: page.fullurl || `https://ar.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/\s+/g, '_'))}`,
          sourceRef: `wp-ar:${page.pageid}`,
          fullName: page.title.replace(/\s*\([^)]*\)\s*$/, '').trim(),
          aliases: [],
          birthInfo: birthYear,
          deathInfo: deathYear,
          birthPlace: '',
          deathPlace: '',
          era,
          country,
          shortBio: extract.split(/\n/)[0].slice(0, 260),
          literaryBiography: extract.slice(0, 2800),
          notableWorks: [],
          rightsStatus: 'open_licensed',
          rightsNote: 'ملخص تعريفي بترخيص CC BY-SA 4.0 مع حفظ رابط المصدر داخلياً.',
        });
      })()
    );
  }

  // 2. Wikidata SPARQL (structured dates, places, aliases, notable works P800)
  if (isEnabled('wikidata')) {
    searchedSourceIds.push('wikidata');
    tasks.push(
      (async () => {
        const searchRes = await fetchJsonSafe<{
          search?: Array<{ id: string; label?: string; description?: string }>;
        }>(
          `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&language=${isArabic ? 'ar' : 'en'}&uselang=ar&limit=4&search=${encodeURIComponent(query)}`
        );
        const candidates = searchRes?.search || [];
        const best =
          candidates.find((c) => /شاعر|poet|writer|أديب/i.test(c.description || '')) || candidates[0];
        if (!best?.id) return;

        const entityRes = await fetchJsonSafe<{
          entities?: Record<
            string,
            {
              labels?: Record<string, { value: string }>;
              descriptions?: Record<string, { value: string }>;
              aliases?: Record<string, Array<{ value: string }>>;
              claims?: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>>;
            }
          >;
        }>(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&ids=${encodeURIComponent(best.id)}&props=labels|descriptions|aliases|claims&languages=ar|en`);

        const ent = entityRes?.entities?.[best.id];
        if (!ent) return;

        const extractTime = (prop: string): string => {
          const val = ent.claims?.[prop]?.[0]?.mainsnak?.datavalue?.value as { time?: string } | undefined;
          if (!val?.time) return '';
          const m = val.time.match(/^([+-]?)(\d{4})-(\d{2})-(\d{2})/);
          if (!m) return '';
          const [, , y, mo, d] = m;
          if (mo === '00' || d === '00') return y;
          return `${y}-${mo}-${d}`;
        };

        const birthInfo = extractTime('P569');
        const deathInfo = extractTime('P570');
        const arLabel = ent.labels?.ar?.value || '';
        const enLabel = ent.labels?.en?.value || '';
        const aliases = [
          ...(ent.aliases?.ar || []).map((a) => a.value),
          ...(ent.aliases?.en || []).map((a) => a.value),
        ].slice(0, 8);

        // Fetch notable works labels (P800) + birth/death place labels (P19/P20)
        const refIds = new Set<string>();
        const p19Id = (ent.claims?.P19?.[0]?.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id;
        const p20Id = (ent.claims?.P20?.[0]?.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id;
        const p27Id = (ent.claims?.P27?.[0]?.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id;
        const workIds = (ent.claims?.P800 || [])
          .slice(0, 10)
          .map((c) => (c.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id)
          .filter((x): x is string => Boolean(x));

        for (const rid of [p19Id, p20Id, p27Id, ...workIds]) {
          if (rid) refIds.add(rid);
        }

        const labelMap = new Map<string, string>();
        if (refIds.size > 0) {
          const refs = await fetchJsonSafe<{
            entities?: Record<string, { labels?: Record<string, { value: string }> }>;
          }>(
            `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&ids=${encodeURIComponent(Array.from(refIds).join('|'))}&props=labels&languages=ar|en`
          );
          for (const [qid, obj] of Object.entries(refs?.entities || {})) {
            const lbl = obj.labels?.ar?.value || obj.labels?.en?.value;
            if (lbl) labelMap.set(qid, lbl);
          }
        }

        const refYear = extractYear(birthInfo) || extractYear(deathInfo);
        sources.push({
          sourceId: 'wikidata',
          sourceName: 'ويكي بيانات (Wikidata)',
          sourceUrl: `https://www.wikidata.org/wiki/${best.id}`,
          sourceRef: `wd:${best.id}`,
          fullName: arLabel || enLabel || query,
          englishName: enLabel || undefined,
          aliases,
          birthInfo,
          deathInfo,
          birthPlace: p19Id ? labelMap.get(p19Id) || '' : '',
          deathPlace: p20Id ? labelMap.get(p20Id) || '' : '',
          era: inferEraFromYear(refYear ? Number(refYear) : null) || 'غير محدد',
          country: (p27Id ? labelMap.get(p27Id) || '' : '') || inferCountryFromText(ent.descriptions?.ar?.value || ''),
          shortBio: ent.descriptions?.ar?.value || ent.descriptions?.en?.value || '',
          literaryBiography: '',
          notableWorks: workIds.map((id) => labelMap.get(id) || '').filter(Boolean),
          rightsStatus: 'public_domain',
          rightsNote: 'بيانات مهيكلة مفتوحة (CC0) من ويكي بيانات.',
        });
      })()
    );
  }

  // 3. English Wikipedia
  if (isEnabled('wikipedia_en')) {
    searchedSourceIds.push('wikipedia_en');
    tasks.push(
      (async () => {
        const searchData = await fetchJsonSafe<{
          query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
        }>(
          `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srlimit=2&srsearch=${encodeURIComponent(query + ' poet')}`
        );
        const top = searchData?.query?.search?.[0];
        if (!top) return;
        const detail = await fetchJsonSafe<{
          query?: { pages?: Record<string, { pageid: number; title: string; extract?: string; fullurl?: string }> };
        }>(
          `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=extracts|info&exintro=1&explaintext=1&inprop=url&pageids=${top.pageid}`
        );
        const page = detail?.query?.pages?.[String(top.pageid)];
        if (!page?.extract) return;
        const extract = page.extract.trim();
        const parenDates = extract.match(/\(([^)]{4,90})\)/)?.[1] || '';
        const years = parenDates.match(/\b(0?[5-9]\d{2}|1\d{3}|20\d{2})\b/g) || [];
        const birthYear = years[0] || '';
        const deathYear = years[1] || '';
        sources.push({
          sourceId: 'wikipedia_en',
          sourceName: 'ويكيبيديا الإنجليزية',
          sourceUrl: page.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/\s+/g, '_'))}`,
          sourceRef: `wp-en:${page.pageid}`,
          fullName: isArabic ? '' : page.title.replace(/\s*\([^)]*\)\s*$/, '').trim(),
          englishName: page.title.replace(/\s*\([^)]*\)\s*$/, '').trim(),
          aliases: [],
          birthInfo: birthYear,
          deathInfo: deathYear,
          birthPlace: '',
          deathPlace: '',
          era: inferEraFromYear(birthYear ? Number(birthYear) : deathYear ? Number(deathYear) : null) || 'غير محدد',
          country: inferCountryFromText(extract),
          shortBio: extract.split(/\n/)[0].slice(0, 260),
          literaryBiography: '',
          notableWorks: [],
          rightsStatus: 'open_licensed',
          rightsNote: 'ملخص مرجعي من ويكيبيديا الإنجليزية (CC BY-SA 4.0) لمقارنة الأسماء والتواريخ.',
        });
      })()
    );
  }

  // 4. Arabic Wikisource Author Page
  if (isEnabled('wikisource_ar') && isArabic) {
    searchedSourceIds.push('wikisource_ar');
    tasks.push(
      (async () => {
        const searchData = await fetchJsonSafe<{
          query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
        }>(
          `https://ar.wikisource.org/w/api.php?action=query&format=json&origin=*&list=search&srnamespace=100&srlimit=3&srsearch=${encodeURIComponent(query)}`
        );
        const top = searchData?.query?.search?.[0];
        if (!top) return;
        const cleanName = top.title.replace(/^مؤلف:/, '').trim();
        sources.push({
          sourceId: 'wikisource_ar',
          sourceName: 'ويكي مصدر العربية',
          sourceUrl: `https://ar.wikisource.org/wiki/${encodeURIComponent(top.title.replace(/\s+/g, '_'))}`,
          sourceRef: `ws-author-ar:${top.pageid}`,
          fullName: cleanName,
          aliases: [],
          birthInfo: '',
          deathInfo: '',
          birthPlace: '',
          deathPlace: '',
          era: '',
          country: '',
          shortBio: (top.snippet || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240),
          literaryBiography: '',
          notableWorks: [],
          rightsStatus: 'public_domain',
          rightsNote: 'صفحة مؤلف في ويكي مصدر العربية (ملكية عامة).',
        });
      })()
    );
  }

  // 5. Open Library author record
  if (isEnabled('openlibrary')) {
    searchedSourceIds.push('openlibrary');
    tasks.push(
      (async () => {
        const data = await fetchJsonSafe<{
          docs?: Array<{ key?: string; name?: string; birth_date?: string; death_date?: string; top_work?: string; alternate_names?: string[] }>;
        }>(`https://openlibrary.org/search/authors.json?q=${encodeURIComponent(query)}&limit=3`);
        const top = data?.docs?.[0];
        if (!top?.name) return;
        sources.push({
          sourceId: 'openlibrary',
          sourceName: 'Open Library',
          sourceUrl: top.key ? `https://openlibrary.org/authors/${top.key}` : 'https://openlibrary.org/',
          sourceRef: top.key ? `ol-author:${top.key}` : '',
          fullName: isArabic ? '' : top.name,
          englishName: top.name,
          aliases: (top.alternate_names || []).slice(0, 6),
          birthInfo: top.birth_date || '',
          deathInfo: top.death_date || '',
          birthPlace: '',
          deathPlace: '',
          era: '',
          country: '',
          shortBio: top.top_work ? `أبرز عمل مفهرس: ${top.top_work}` : '',
          literaryBiography: '',
          notableWorks: top.top_work ? [top.top_work] : [],
          rightsStatus: 'open_licensed',
          rightsNote: 'سجل مؤلف ببليوغرافي مفتوح من Open Library.',
        });
      })()
    );
  }

  await Promise.allSettled(tasks);

  if (sources.length === 0) {
    warnings.push('لم تُعثر على بيانات مهيكلة في المصادر المفتوحة المفعّلة لهذا الاسم. يمكنك التحقق عبر الروابط المرجعية أدناه.');
    return {
      query,
      ok: true,
      merged: null,
      sources: [],
      conflicts: [],
      portraits: [],
      referenceLinks,
      searchedSourceIds,
      warnings,
    };
  }

  // Merge strictly preferring explicit Arabic/structured sources without hiding conflicts
  const arWiki = sources.find((s) => s.sourceId === 'wikipedia_ar');
  const wd = sources.find((s) => s.sourceId === 'wikidata');
  const enWiki = sources.find((s) => s.sourceId === 'wikipedia_en');
  const wsAr = sources.find((s) => s.sourceId === 'wikisource_ar');

  const conflicts = detectConflicts(sources);
  const fullName = arWiki?.fullName || wd?.fullName || wsAr?.fullName || sources.find((s) => s.fullName)?.fullName || query;
  const englishName = wd?.englishName || enWiki?.englishName || sources.find((s) => s.englishName)?.englishName || '';
  const allAliases = Array.from(new Set(sources.flatMap((s) => s.aliases || []).filter(Boolean))).slice(0, 12);
  const notableWorks = Array.from(new Set(sources.flatMap((s) => s.notableWorks || []).filter(Boolean))).slice(0, 20);
  const primary = arWiki || wd || wsAr || enWiki || sources[0];

  const birthInfo = wd?.birthInfo || arWiki?.birthInfo || enWiki?.birthInfo || sources.find((s) => s.birthInfo)?.birthInfo || '';
  const deathInfo = wd?.deathInfo || arWiki?.deathInfo || enWiki?.deathInfo || sources.find((s) => s.deathInfo)?.deathInfo || '';
  const country = arWiki?.country && arWiki.country !== 'غير محدد'
    ? arWiki.country
    : wd?.country || enWiki?.country || inferCountryFromText(`${arWiki?.shortBio || ''} ${enWiki?.shortBio || ''}`) || 'غير محدد';
  const refYear = extractYear(birthInfo) || extractYear(deathInfo);
  const era = (arWiki?.era && arWiki.era !== 'غير محدد' ? arWiki.era : '') ||
    (wd?.era && wd.era !== 'غير محدد' ? wd.era : '') ||
    inferEraFromYear(refYear ? Number(refYear) : null) ||
    'غير محدد';

  // Fetch verified portraits only when requested (empty if unavailable/unlicensed)
  let portraits: PortraitCandidate[] = [];
  if (params.includePortraits !== false) {
    try {
      const pRes = await searchRealPortraits({
        name: fullName,
        englishName: englishName || undefined,
        role: 'شاعر',
        country: country !== 'غير محدد' ? country : undefined,
        wikiArTitle: arWiki?.fullName || undefined,
        wikiEnTitle: enWiki?.englishName || undefined,
        limit: 4,
        fastOnly: true,
        env: params.env,
      });
      portraits = pRes.candidates || [];
    } catch {
      portraits = [];
    }
  }

  return {
    query,
    ok: true,
    merged: {
      fullName,
      englishName,
      aliases: allAliases,
      birthInfo,
      deathInfo,
      birthPlace: wd?.birthPlace || '',
      deathPlace: wd?.deathPlace || '',
      era,
      country,
      originScope: inferOriginScope(`${country} ${arWiki?.shortBio || ''} ${enWiki?.shortBio || ''}`),
      shortBio: arWiki?.shortBio || wd?.shortBio || enWiki?.shortBio || '',
      literaryBiography: arWiki?.literaryBiography || '',
      notableWorks,
      primarySourceName: primary.sourceName,
      primarySourceUrl: primary.sourceUrl,
      primarySourceRef: primary.sourceRef || `unified:${normalizeEncyclopediaKey(fullName)}`,
      rightsStatus: primary.rightsStatus,
      rightsNote:
        conflicts.length > 0
          ? `${primary.rightsNote} · تنبيه: يوجد تعارض في ${conflicts.length} حقل بين المصادر — يرجى الاختيار والمراجعة قبل الحفظ.`
          : primary.rightsNote,
    },
    sources,
    conflicts,
    portraits,
    referenceLinks,
    searchedSourceIds,
    warnings,
  };
}
