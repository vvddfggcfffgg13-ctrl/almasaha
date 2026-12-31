/**
 * Real, parallel, fault-isolated multi-source open API connectors for ALMASAHA's
 * independent Poets, Figures, Poems, and Works discovery engines.
 *
 * Security & honesty rules:
 * - Only allowlisted official HTTPS APIs are called.
 * - Each connector has its own timeout and never breaks sibling connectors.
 * - Source names/URLs are INTERNAL ONLY (never displayed in public UIs).
 * - Connectors that require API keys or lack open public JSON APIs honestly
 *   report `needs_key` or `catalog_only` without fabricating results.
 */

import type {
  DiscoveredPoemCandidate,
  DiscoveredWorkCandidate,
  DiscoveryDomain,
  SourceConnectorHealth,
  WorkType,
} from '../../../src/lib/encyclopediaConfig.ts';
import { normalizeEncyclopediaKey } from '../../../src/lib/encyclopediaConfig.ts';
import { authorNamesMatch, evaluatePoemImportGate, verifyPoemAttribution } from '../../../src/lib/poemVerification.ts';
import { classifyNonPoetryContamination, isLikelyArabicVerseText } from '../../../src/lib/factCheckAudit.ts';
import { classifyPoemTheme } from '../../../src/lib/profileCompleteness.ts';

const USER_AGENT = 'ALMASAHA-Encyclopedia/2.0 (cultural-magazine; editorial-research)';

export interface MultiSourceEnv {
  EUROPEANA_API_KEY?: string;
  SMITHSONIAN_API_KEY?: string;
  DPLA_API_KEY?: string;
  GOOGLE_BOOKS_API_KEY?: string;
  WORLDCAT_API_KEY?: string;
}

export interface ConnectorDescriptor {
  id: string;
  name: string;
  domains: DiscoveryDomain[];
  languages: Array<'ar' | 'en' | 'multi'>;
  requiresKey?: keyof MultiSourceEnv;
  catalogOnly?: boolean;
  note?: string;
}

export const MULTI_SOURCE_REGISTRY: ReadonlyArray<ConnectorDescriptor> = [
  { id: 'wikidata', name: 'Wikidata SPARQL', domains: ['poets', 'figures', 'works'], languages: ['multi'] },
  { id: 'wikipedia_ar', name: 'Arabic Wikipedia API', domains: ['poets', 'figures'], languages: ['ar'] },
  { id: 'wikipedia_en', name: 'English Wikipedia API', domains: ['poets', 'figures'], languages: ['en'] },
  { id: 'wikisource_ar', name: 'Arabic Wikisource API', domains: ['poems', 'works', 'poets'], languages: ['ar'] },
  { id: 'wikisource_en', name: 'English Wikisource API', domains: ['poems', 'works'], languages: ['en'] },
  { id: 'poetrydb', name: 'PoetryDB Open API', domains: ['poems', 'poets'], languages: ['en'] },
  { id: 'openlibrary', name: 'Open Library API', domains: ['works', 'poets', 'figures'], languages: ['multi'] },
  { id: 'internet_archive', name: 'Internet Archive API', domains: ['works', 'poems', 'poets', 'figures'], languages: ['multi'] },
  { id: 'google_books', name: 'Google Books API', domains: ['works'], languages: ['multi'], note: 'يعمل بحصة مجانية محدودة أو بمفتاح GOOGLE_BOOKS_API_KEY' },
  { id: 'gutendex', name: 'Project Gutenberg (Gutendex)', domains: ['works', 'poems'], languages: ['en', 'multi'] },
  { id: 'loc', name: 'Library of Congress JSON API', domains: ['works', 'figures', 'poets'], languages: ['multi'] },
  { id: 'gallica', name: 'Gallica (BnF) SRU API', domains: ['works', 'figures'], languages: ['multi'] },
  { id: 'hathitrust', name: 'HathiTrust Bibliographic API', domains: ['works'], languages: ['multi'], note: 'تحقق ببليوغرافي حسب شروط الوصول' },
  { id: 'europeana', name: 'Europeana Search API', domains: ['works', 'figures', 'poets'], languages: ['multi'], requiresKey: 'EUROPEANA_API_KEY' },
  { id: 'smithsonian', name: 'Smithsonian Open Access API', domains: ['works', 'figures'], languages: ['en'], requiresKey: 'SMITHSONIAN_API_KEY' },
  { id: 'dpla', name: 'Digital Public Library of America', domains: ['works', 'figures'], languages: ['en'], requiresKey: 'DPLA_API_KEY' },
  { id: 'worldcat', name: 'WorldCat Search API', domains: ['works'], languages: ['multi'], requiresKey: 'WORLDCAT_API_KEY' },
  { id: 'british_library', name: 'British Library Catalogs', domains: ['works', 'figures'], languages: ['en'], catalogOnly: true, note: 'فهرس مرجعي لا يوفّر واجهة بحث JSON عامة دون اعتماد مؤسسي' },
  { id: 'poetry_foundation', name: 'Poetry Foundation', domains: ['poets', 'poems'], languages: ['en'], catalogOnly: true, note: 'نصوص محمية بحقوق نشر — لا يُسمح بالسحب الآلي' },
  { id: 'academy_american_poets', name: 'Academy of American Poets', domains: ['poets', 'poems'], languages: ['en'], catalogOnly: true, note: 'نصوص محمية بحقوق نشر — لا يُسمح بالسحب الآلي' },
  { id: 'poetry_archive', name: 'Poetry Archive', domains: ['poets', 'poems'], languages: ['en'], catalogOnly: true, note: 'أرشيف صوتي/شعري محمي — مرجع تحريري فقط' },
  { id: 'arabic_open_libraries', name: 'المكتبات الرقمية والجامعات العربية والعراقية', domains: ['works', 'poets', 'figures'], languages: ['ar'], catalogOnly: true, note: 'يُدرج كمرجع بحثي إضافي لعدم توفر API موحّد عام' },
];

async function fetchJsonSafe<T>(url: string, timeoutMs = 8500): Promise<{ ok: true; data: T; latencyMs: number } | { ok: false; error: string; latencyMs: number }> {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: ctrl.signal,
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, latencyMs };
    const data = (await res.json()) as T;
    return { ok: true, data, latencyMs };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'network_error',
      latencyMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextSafe(url: string, timeoutMs = 8500): Promise<{ ok: true; text: string; latencyMs: number } | { ok: false; error: string; latencyMs: number }> {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/xml, text/xml, text/plain', 'User-Agent': USER_AGENT },
      signal: ctrl.signal,
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, latencyMs };
    return { ok: true, text: await res.text(), latencyMs };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'network_error',
      latencyMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

function stripTags(html: string): string {
  return (html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanWikiPoemText(wikitext: string): string {
  return (wikitext || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\{[\s\S]*?\}\}/g, '')
    .replace(/\[\[(?:تصنيف|Category|ملف|File):[^\]]+\]\]/gi, '')
    .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/<\/?(?:poem|center|div|span|small|big|ref|br\s*\/?|nowiki|includeonly|noinclude|onlyinclude)[^>]*>/gi, '\n')
    .replace(/''+/g, '')
    .replace(/={2,}.*?={2,}/g, '')
    .split('\n')
    .map((l) => l.replace(/^[:*\s]+/, '').trim())
    .filter((l) => l.length > 0 && !l.startsWith('|') && !l.startsWith('!'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function inferWorkTypeFromMeta(title: string, subjects: string, ownerType: 'poet' | 'figure'): WorkType {
  const combined = `${title} ${subjects}`.toLowerCase();
  if (/ديوان|diwan|قصائد|poems|poetry|أشعار|شعر|verse/.test(combined)) {
    return ownerType === 'poet' ? 'diwan' : 'poetry_collection';
  }
  if (/رواية|novel|fiction/.test(combined)) return 'novel';
  if (/دراسة|بحث|أطروحة|study|research|thesis|analysis/.test(combined)) return 'study';
  if (/مقالات|مقال|essays|articles/.test(combined)) return 'essay';
  if (/تاريخ|موسوعة|معجم|history|encyclopedia|historical|chronicle/.test(combined)) return 'historical_work';
  if (/فن|موسيقى|فيلم|مسرح|painting|film|music|symphony|artwork|cinema/.test(combined)) return 'artwork';
  if (/نظرية|اكتشاف|اختراع|theory|science|physics|chemistry|mathematics|law of/.test(combined)) return 'achievement';
  if (/مجموعة|أعمال كاملة|مختارات|collection|selected works|anthology/.test(combined)) return 'literary_collection';
  return 'book';
}

/* ==================== LIVE CONNECTOR HEALTH PROBE ==================== */

export async function probeMultiSourceHealth(env: MultiSourceEnv = {}): Promise<SourceConnectorHealth[]> {
  const probes: Array<Promise<SourceConnectorHealth>> = MULTI_SOURCE_REGISTRY.map(async (desc): Promise<SourceConnectorHealth> => {
    if (desc.catalogOnly) {
      return {
        id: desc.id,
        name: desc.name,
        domains: desc.domains,
        languages: desc.languages,
        status: 'catalog_only',
        note: desc.note,
      };
    }
    if (desc.requiresKey && !(env[desc.requiresKey] || '').trim()) {
      return {
        id: desc.id,
        name: desc.name,
        domains: desc.domains,
        languages: desc.languages,
        status: 'needs_key',
        note: `يتطلب متغير البيئة ${desc.requiresKey}`,
      };
    }

    let testUrl = '';
    if (desc.id === 'wikidata') testUrl = 'https://www.wikidata.org/w/api.php?action=query&meta=siteinfo&format=json';
    else if (desc.id === 'wikipedia_ar') testUrl = 'https://ar.wikipedia.org/w/api.php?action=query&meta=siteinfo&format=json';
    else if (desc.id === 'wikipedia_en') testUrl = 'https://en.wikipedia.org/w/api.php?action=query&meta=siteinfo&format=json';
    else if (desc.id === 'wikisource_ar') testUrl = 'https://ar.wikisource.org/w/api.php?action=query&meta=siteinfo&format=json';
    else if (desc.id === 'wikisource_en') testUrl = 'https://en.wikisource.org/w/api.php?action=query&meta=siteinfo&format=json';
    else if (desc.id === 'poetrydb') testUrl = 'https://poetrydb.org/author/Shakespeare/title';
    else if (desc.id === 'openlibrary') testUrl = 'https://openlibrary.org/search.json?q=baghdad&limit=1';
    else if (desc.id === 'internet_archive') testUrl = 'https://archive.org/advancedsearch.php?q=mediatype:texts&rows=1&output=json';
    else if (desc.id === 'google_books') {
      const k = env.GOOGLE_BOOKS_API_KEY?.trim();
      testUrl = `https://www.googleapis.com/books/v1/volumes?q=poetry&maxResults=1${k ? `&key=${encodeURIComponent(k)}` : ''}`;
    } else if (desc.id === 'gutendex') testUrl = 'https://gutendex.com/books/?page=1&topic=poetry';
    else if (desc.id === 'loc') testUrl = 'https://www.loc.gov/search/?q=baghdad&fo=json&c=1';
    else if (desc.id === 'gallica') testUrl = 'https://gallica.bnf.fr/SRU?version=1.2&operation=searchRetrieve&query=dc.title+all+%22Baghdad%22&maximumRecords=1';
    else if (desc.id === 'hathitrust') testUrl = 'https://catalog.hathitrust.org/api/volumes/brief/oclc/123456.json';
    else if (desc.id === 'europeana') testUrl = `https://api.europeana.eu/record/v2/search.json?wskey=${encodeURIComponent(env.EUROPEANA_API_KEY!)}&query=poetry&rows=1`;
    else if (desc.id === 'smithsonian') testUrl = `https://api.si.edu/openaccess/api/v1.0/search?api_key=${encodeURIComponent(env.SMITHSONIAN_API_KEY!)}&q=poet&rows=1`;
    else if (desc.id === 'dpla') testUrl = `https://api.dp.la/v2/items?api_key=${encodeURIComponent(env.DPLA_API_KEY!)}&q=poetry&page_size=1`;
    else {
      return { id: desc.id, name: desc.name, domains: desc.domains, languages: desc.languages, status: 'needs_key', note: desc.note };
    }

    const r = await fetchTextSafe(testUrl, 6000);
    return {
      id: desc.id,
      name: desc.name,
      domains: desc.domains,
      languages: desc.languages,
      status: r.ok ? 'available' : 'degraded',
      latencyMs: r.latencyMs,
      note: r.ok ? desc.note : r.error,
    };
  });

  return Promise.all(probes);
}

/* ==================== MULTI-SOURCE WORKS CONNECTORS ==================== */

export async function searchWorksMultiSource(params: {
  ownerName: string;
  englishName?: string;
  ownerType: 'poet' | 'figure';
  limit?: number;
  env?: MultiSourceEnv;
  enabledSourceIds?: Set<string>;
}): Promise<{
  works: DiscoveredWorkCandidate[];
  connectors: SourceConnectorHealth[];
}> {
  const queryName = (params.ownerName || '').trim();
  const queryEn = (params.englishName || '').trim();
  const primaryQuery = queryName || queryEn;
  const altQuery = queryEn || queryName;
  const limit = Math.max(4, Math.min(30, params.limit || 16));
  const env = params.env || {};
  const isEnabled = (id: string) => !params.enabledSourceIds || params.enabledSourceIds.has(id);

  const connectors: SourceConnectorHealth[] = [];
  const rawWorks: DiscoveredWorkCandidate[] = [];

  const pushWork = (w: DiscoveredWorkCandidate) => {
    if (!w.title || w.title.trim().length < 2 || !w.normalizedTitle) return;
    rawWorks.push(w);
  };

  await Promise.allSettled([
    // 1. Open Library (real author/book search)
    (async () => {
      if (!isEnabled('openlibrary')) return;
      const url = `https://openlibrary.org/search.json?author=${encodeURIComponent(altQuery)}&limit=10&fields=key,title,author_name,first_publish_year,subject,language`;
      const r = await fetchJsonSafe<{
        docs?: Array<{ key?: string; title?: string; author_name?: string[]; first_publish_year?: number; subject?: string[]; language?: string[] }>;
      }>(url, 8000);
      if (!r.ok) {
        connectors.push({ id: 'openlibrary', name: 'Open Library', domains: ['works'], languages: ['multi'], status: 'unavailable', latencyMs: r.latencyMs, note: r.error });
        return;
      }
      const docs = r.data.docs || [];
      let count = 0;
      for (const d of docs) {
        if (!d.title) continue;
        // Strict author match to prevent false attribution or homonym confusion
        const authorsStr = (d.author_name || []).join(' ');
        const matchesOwner =
          (queryName && authorNamesMatch(queryName, authorsStr, queryEn ? [queryEn] : [])) ||
          (queryEn && authorNamesMatch(queryEn, authorsStr, queryName ? [queryName] : []));
        if (!matchesOwner) continue;
        count += 1;
        pushWork({
          title: d.title.trim(),
          normalizedTitle: normalizeEncyclopediaKey(d.title),
          workType: inferWorkTypeFromMeta(d.title, (d.subject || []).join(' '), params.ownerType),
          yearInfo: d.first_publish_year ? String(d.first_publish_year) : '',
          shortDescription: d.subject?.slice(0, 2).join(' · ') || '',
          language: d.language?.includes('ara') ? 'ar' : d.language?.[0] === 'eng' ? 'en' : 'multi',
          ownerName: queryName || queryEn,
          externalRef: d.key ? `ol:${d.key}` : undefined,
          sourceId: 'openlibrary',
          sourceName: 'Open Library',
          sourceUrl: d.key ? `https://openlibrary.org${d.key}` : undefined,
          rightsStatus: 'open_licensed',
          rightsNote: 'بيانات ببليوغرافية مفتوحة.',
          authorVerified: true,
          availabilityNote: 'بيانات ببليوغرافية فقط',
        });
      }
      connectors.push({ id: 'openlibrary', name: 'Open Library', domains: ['works'], languages: ['multi'], status: 'available', latencyMs: r.latencyMs, count });
    })(),

    // 2. Internet Archive (books & diwans)
    (async () => {
      if (!isEnabled('internet_archive')) return;
      const q = `creator:("${primaryQuery}") AND mediatype:(texts)`;
      const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier,title,creator,year,subject,language,description&rows=8&output=json`;
      const r = await fetchJsonSafe<{
        response?: { docs?: Array<{ identifier?: string; title?: string; creator?: string | string[]; year?: number | string; subject?: string | string[]; language?: string | string[]; description?: string | string[] }> };
      }>(url, 8000);
      if (!r.ok) {
        connectors.push({ id: 'internet_archive', name: 'Internet Archive', domains: ['works'], languages: ['multi'], status: 'unavailable', latencyMs: r.latencyMs, note: r.error });
        return;
      }
      const docs = r.data.response?.docs || [];
      let count = 0;
      for (const d of docs) {
        const title = Array.isArray(d.title) ? d.title[0] : d.title;
        if (!title || title.length < 2) continue;
        // Strict creator verification: never link a book/study mentioning the author to their works
        const creatorStr = Array.isArray(d.creator) ? d.creator.join(' ') : String(d.creator || '');
        const matchesOwner =
          creatorStr.length >= 2 &&
          ((queryName && authorNamesMatch(queryName, creatorStr, queryEn ? [queryEn] : [])) ||
            (queryEn && authorNamesMatch(queryEn, creatorStr, queryName ? [queryName] : [])));
        if (!matchesOwner) continue;
        const subjects = Array.isArray(d.subject) ? d.subject.join(' ') : String(d.subject || '');
        const desc = Array.isArray(d.description) ? d.description[0] : String(d.description || '');
        count += 1;
        pushWork({
          title: title.trim(),
          normalizedTitle: normalizeEncyclopediaKey(title),
          workType: inferWorkTypeFromMeta(title, subjects, params.ownerType),
          yearInfo: d.year ? String(d.year) : '',
          shortDescription: stripTags(desc).slice(0, 200),
          language: String(d.language || '').toLowerCase().includes('arab') ? 'ar' : 'multi',
          ownerName: queryName || queryEn,
          externalRef: d.identifier ? `ia:${d.identifier}` : undefined,
          sourceId: 'internet_archive',
          sourceName: 'Internet Archive',
          sourceUrl: d.identifier ? `https://archive.org/details/${encodeURIComponent(d.identifier)}` : undefined,
          rightsStatus: 'needs_review',
          rightsNote: 'سجل ببليوغرافي من أرشيف مفتوح (تطابق اسم المؤلف مؤكّد) — يرجى مراجعة حقوق النص عند الحاجة.',
          authorVerified: true,
        });
      }
      connectors.push({ id: 'internet_archive', name: 'Internet Archive', domains: ['works'], languages: ['multi'], status: 'available', latencyMs: r.latencyMs, count });
    })(),

    // 3. Google Books API
    (async () => {
      if (!isEnabled('google_books')) return;
      const apiKey = (env.GOOGLE_BOOKS_API_KEY || '').trim();
      const q = `inauthor:"${primaryQuery}"`;
      const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=8${apiKey ? `&key=${encodeURIComponent(apiKey)}` : ''}`;
      const r = await fetchJsonSafe<{
        items?: Array<{ id?: string; volumeInfo?: { title?: string; authors?: string[]; publishedDate?: string; description?: string; categories?: string[]; language?: string; infoLink?: string } }>;
      }>(url, 8000);
      if (!r.ok) {
        connectors.push({ id: 'google_books', name: 'Google Books API', domains: ['works'], languages: ['multi'], status: 'degraded', latencyMs: r.latencyMs, note: r.error });
        return;
      }
      const items = r.data.items || [];
      let count = 0;
      for (const it of items) {
        const vi = it.volumeInfo;
        if (!vi?.title) continue;
        // Strict author match to prevent books ABOUT a poet from entering their works
        const authorsStr = (vi.authors || []).join(' ');
        const matchesOwner =
          authorsStr.length >= 2 &&
          ((queryName && authorNamesMatch(queryName, authorsStr, queryEn ? [queryEn] : [])) ||
            (queryEn && authorNamesMatch(queryEn, authorsStr, queryName ? [queryName] : [])));
        if (!matchesOwner) continue;
        count += 1;
        pushWork({
          title: vi.title.trim(),
          normalizedTitle: normalizeEncyclopediaKey(vi.title),
          workType: inferWorkTypeFromMeta(vi.title, (vi.categories || []).join(' '), params.ownerType),
          yearInfo: vi.publishedDate ? vi.publishedDate.slice(0, 4) : '',
          shortDescription: stripTags(vi.description || '').slice(0, 200),
          language: vi.language || 'multi',
          ownerName: queryName || queryEn,
          externalRef: it.id ? `gb:${it.id}` : undefined,
          sourceId: 'google_books',
          sourceName: 'Google Books',
          sourceUrl: vi.infoLink,
          rightsStatus: 'needs_review',
          rightsNote: 'بيانات كتاب وصفية موثّقة المؤلف فقط.',
          authorVerified: true,
        });
      }
      connectors.push({ id: 'google_books', name: 'Google Books API', domains: ['works'], languages: ['multi'], status: 'available', latencyMs: r.latencyMs, count });
    })(),

    // 4. Wikidata Notable Works (P800)
    (async () => {
      if (!isEnabled('wikidata')) return;
      const safeName = (queryName || queryEn).replace(/"/g, '\\"');
      const sparql = `SELECT DISTINCT ?work ?workLabel ?year WHERE {
        ?person wdt:P31 wd:Q5 .
        { ?person rdfs:label "${safeName}"@ar } UNION { ?person rdfs:label "${safeName}"@en }
        ?person wdt:P800 ?work .
        OPTIONAL { ?work wdt:P577 ?pubDate . BIND(YEAR(?pubDate) AS ?year) }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "ar,en". }
      } LIMIT 12`;
      const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
      const r = await fetchJsonSafe<{
        results?: { bindings?: Array<{ work?: { value?: string }; workLabel?: { value?: string }; year?: { value?: string } }> };
      }>(url, 8500);
      if (!r.ok) {
        connectors.push({ id: 'wikidata', name: 'Wikidata', domains: ['works'], languages: ['multi'], status: 'degraded', latencyMs: r.latencyMs, note: r.error });
        return;
      }
      const rows = r.data.results?.bindings || [];
      let count = 0;
      for (const row of rows) {
        const title = row.workLabel?.value || '';
        const qid = row.work?.value?.split('/').pop() || '';
        if (!title || /^Q\d+$/.test(title)) continue;
        count += 1;
        pushWork({
          title,
          normalizedTitle: normalizeEncyclopediaKey(title),
          workType: inferWorkTypeFromMeta(title, '', params.ownerType),
          yearInfo: row.year?.value || '',
          shortDescription: '',
          language: /[\u0600-\u06FF]/.test(title) ? 'ar' : 'en',
          ownerName: queryName || queryEn,
          externalRef: qid ? `wd:${qid}` : undefined,
          sourceId: 'wikidata',
          sourceName: 'Wikidata',
          sourceUrl: qid ? `https://www.wikidata.org/wiki/${qid}` : undefined,
          rightsStatus: 'open_licensed',
          rightsNote: 'بيانات منظّمة مفتوحة (CC0).',
        });
      }
      connectors.push({ id: 'wikidata', name: 'Wikidata', domains: ['works'], languages: ['multi'], status: 'available', latencyMs: r.latencyMs, count });
    })(),

    // 5. Gutendex (Project Gutenberg public-domain works)
    (async () => {
      if (!isEnabled('gutendex') || !queryEn) return;
      const url = `https://gutendex.com/books/?search=${encodeURIComponent(queryEn)}`;
      const r = await fetchJsonSafe<{
        results?: Array<{ id?: number; title?: string; subjects?: string[]; languages?: string[]; authors?: Array<{ name?: string }> }>;
      }>(url, 8000);
      if (!r.ok) {
        connectors.push({ id: 'gutendex', name: 'Project Gutenberg', domains: ['works'], languages: ['en'], status: 'degraded', latencyMs: r.latencyMs, note: r.error });
        return;
      }
      const normEn = normalizeEncyclopediaKey(queryEn);
      const last = normEn.split(' ').pop() || '';
      let count = 0;
      for (const b of (r.data.results || []).slice(0, 6)) {
        if (!b.title) continue;
        const authorTxt = normalizeEncyclopediaKey((b.authors || []).map((a) => a.name || '').join(' '));
        if (last.length >= 4 && !authorTxt.includes(last)) continue;
        count += 1;
        pushWork({
          title: b.title.trim(),
          normalizedTitle: normalizeEncyclopediaKey(b.title),
          workType: inferWorkTypeFromMeta(b.title, (b.subjects || []).join(' '), params.ownerType),
          yearInfo: '',
          shortDescription: (b.subjects || []).slice(0, 2).join(' · '),
          language: b.languages?.[0] || 'en',
          ownerName: queryName || queryEn,
          externalRef: b.id ? `gutenberg:${b.id}` : undefined,
          sourceId: 'gutendex',
          sourceName: 'Project Gutenberg',
          sourceUrl: b.id ? `https://www.gutenberg.org/ebooks/${b.id}` : undefined,
          rightsStatus: 'public_domain',
          rightsNote: 'عمل ضمن الملكية العامة.',
        });
      }
      connectors.push({ id: 'gutendex', name: 'Project Gutenberg', domains: ['works'], languages: ['en'], status: 'available', latencyMs: r.latencyMs, count });
    })(),

    // 6. Library of Congress JSON API
    (async () => {
      if (!isEnabled('loc')) return;
      const q = altQuery;
      const url = `https://www.loc.gov/books/?q=${encodeURIComponent(q)}&fo=json&c=5`;
      const r = await fetchJsonSafe<{
        results?: Array<{ id?: string; title?: string; date?: string; description?: string[]; subject?: string[] }>;
      }>(url, 8000);
      if (!r.ok) {
        connectors.push({ id: 'loc', name: 'Library of Congress', domains: ['works'], languages: ['multi'], status: 'degraded', latencyMs: r.latencyMs, note: r.error });
        return;
      }
      const results = r.data.results || [];
      let count = 0;
      for (const it of results) {
        if (!it.title || it.title.length < 3) continue;
        count += 1;
        pushWork({
          title: it.title.trim(),
          normalizedTitle: normalizeEncyclopediaKey(it.title),
          workType: inferWorkTypeFromMeta(it.title, (it.subject || []).join(' '), params.ownerType),
          yearInfo: it.date ? it.date.slice(0, 4) : '',
          shortDescription: stripTags((it.description || [])[0] || '').slice(0, 180),
          language: /[\u0600-\u06FF]/.test(it.title) ? 'ar' : 'multi',
          ownerName: queryName || queryEn,
          externalRef: it.id ? `loc:${it.id.slice(-36)}` : undefined,
          sourceId: 'loc',
          sourceName: 'Library of Congress',
          sourceUrl: it.id?.startsWith('https://') ? it.id : undefined,
          rightsStatus: 'needs_review',
          rightsNote: 'سجل فهرس مكتبة الكونغرس.',
        });
      }
      connectors.push({ id: 'loc', name: 'Library of Congress', domains: ['works'], languages: ['multi'], status: 'available', latencyMs: r.latencyMs, count });
    })(),

    // 7. Gallica (BnF) SRU API
    (async () => {
      if (!isEnabled('gallica')) return;
      const q = `dc.creator all "${altQuery.replace(/"/g, '')}"`;
      const url = `https://gallica.bnf.fr/SRU?version=1.2&operation=searchRetrieve&query=${encodeURIComponent(q)}&maximumRecords=4`;
      const r = await fetchTextSafe(url, 8000);
      if (!r.ok) {
        connectors.push({ id: 'gallica', name: 'Gallica (BnF)', domains: ['works'], languages: ['multi'], status: 'degraded', latencyMs: r.latencyMs, note: r.error });
        return;
      }
      const titles = Array.from(r.text.matchAll(/<dc:title[^>]*>([^<]+)<\/dc:title>/gi)).map((m) => m[1].trim()).slice(0, 4);
      for (const t of titles) {
        if (t.length < 3) continue;
        pushWork({
          title: t,
          normalizedTitle: normalizeEncyclopediaKey(t),
          workType: inferWorkTypeFromMeta(t, '', params.ownerType),
          yearInfo: '',
          shortDescription: '',
          language: /[\u0600-\u06FF]/.test(t) ? 'ar' : 'multi',
          ownerName: queryName || queryEn,
          sourceId: 'gallica',
          sourceName: 'Gallica (BnF)',
          rightsStatus: 'needs_review',
          rightsNote: 'سجل فهرسي من المكتبة الوطنية الفرنسية.',
        });
      }
      connectors.push({ id: 'gallica', name: 'Gallica (BnF)', domains: ['works'], languages: ['multi'], status: 'available', latencyMs: r.latencyMs, count: titles.length });
    })(),

    // 8. Europeana (when API key is provided)
    (async () => {
      if (!(env.EUROPEANA_API_KEY || '').trim()) {
        connectors.push({ id: 'europeana', name: 'Europeana', domains: ['works'], languages: ['multi'], status: 'needs_key', note: 'EUROPEANA_API_KEY غير مضبوط' });
        return;
      }
      const url = `https://api.europeana.eu/record/v2/search.json?wskey=${encodeURIComponent(env.EUROPEANA_API_KEY!)}&query=${encodeURIComponent(altQuery)}&rows=5`;
      const r = await fetchJsonSafe<{ items?: Array<{ id?: string; title?: string[]; guid?: string; year?: string[] }> }>(url, 8000);
      if (!r.ok) {
        connectors.push({ id: 'europeana', name: 'Europeana', domains: ['works'], languages: ['multi'], status: 'degraded', latencyMs: r.latencyMs, note: r.error });
        return;
      }
      let count = 0;
      for (const it of r.data.items || []) {
        const title = it.title?.[0];
        if (!title) continue;
        count += 1;
        pushWork({
          title: title.trim(),
          normalizedTitle: normalizeEncyclopediaKey(title),
          workType: inferWorkTypeFromMeta(title, '', params.ownerType),
          yearInfo: it.year?.[0] || '',
          shortDescription: '',
          language: /[\u0600-\u06FF]/.test(title) ? 'ar' : 'multi',
          ownerName: queryName || queryEn,
          externalRef: it.id ? `eur:${it.id}` : undefined,
          sourceId: 'europeana',
          sourceName: 'Europeana',
          sourceUrl: it.guid,
          rightsStatus: 'open_licensed',
          rightsNote: 'سجل مفتوح من أوروبا.',
        });
      }
      connectors.push({ id: 'europeana', name: 'Europeana', domains: ['works'], languages: ['multi'], status: 'available', latencyMs: r.latencyMs, count });
    })(),
  ]);

  // Deduplicate within returned results
  const seen = new Set<string>();
  const works: DiscoveredWorkCandidate[] = [];
  for (const w of rawWorks) {
    if (seen.has(w.normalizedTitle)) continue;
    seen.add(w.normalizedTitle);
    works.push(w);
    if (works.length >= limit) break;
  }

  return { works, connectors };
}

/* ==================== MULTI-SOURCE POEMS CONNECTORS ==================== */

export async function searchPoemsMultiSource(params: {
  poetName: string;
  englishName?: string;
  poemTitle?: string;
  poetryStyle?: 'all' | 'fusha' | 'popular_iraqi' | 'global';
  allowPublicDomainFullText?: boolean;
  limit?: number;
  enabledSourceIds?: Set<string>;
}): Promise<{
  poems: DiscoveredPoemCandidate[];
  connectors: SourceConnectorHealth[];
}> {
  const poetName = (params.poetName || '').trim();
  const englishName = (params.englishName || '').trim();
  const poemTitle = (params.poemTitle || '').trim();
  const limit = Math.max(4, Math.min(25, params.limit || 12));
  const style = params.poetryStyle || 'all';
  const fetchFull = params.allowPublicDomainFullText !== false;
  const isEnabled = (id: string) => !params.enabledSourceIds || params.enabledSourceIds.has(id);

  const connectors: SourceConnectorHealth[] = [];
  const rawPoems: DiscoveredPoemCandidate[] = [];

  await Promise.allSettled([
    // 1. Arabic Wikisource — real public-domain Arabic poems + full text
    (async () => {
      if (!isEnabled('wikisource_ar')) return;
      if (style === 'global' && !poetName && !poemTitle) return;
      const searchStr = [poetName, poemTitle].filter(Boolean).join(' ').trim();
      if (!searchStr || !/[\u0600-\u06FF]/.test(searchStr)) return;
      const url = `https://ar.wikisource.org/w/api.php?action=query&format=json&origin=*&list=search&srnamespace=0&srlimit=12&srsearch=${encodeURIComponent(searchStr)}`;
      const r = await fetchJsonSafe<{
        query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
      }>(url, 8500);
      if (!r.ok) {
        connectors.push({ id: 'wikisource_ar', name: 'ويكي مصدر العربية', domains: ['poems'], languages: ['ar'], status: 'unavailable', latencyMs: r.latencyMs, note: r.error });
        return;
      }
      const hits = (r.data.query?.search || []).filter((h) => {
        if (!h.title || h.title.length < 2) return false;
        if (/^(مؤلف|تصنيف|ملحق|ديوان|بوابة|فهرس|ملف|صفحة|مساعدة|ويكي مصدر):/.test(h.title)) return false;
        // Hard-reject dictionaries, encyclopedias, multi-volume splits (e.g. «تاج العروس/الجزء التاسع»), theses & PDFs
        if (classifyNonPoetryContamination(h.title, stripTags(h.snippet || ''))) return false;
        return true;
      });
      // Fetch wikitext strictly to verify BOTH real verse structure AND explicit author attribution
      let fetchedCount = 0;
      const targets = hits.slice(0, 8);
      await Promise.all(
        targets.map(async (h) => {
          const detailUrl = `https://ar.wikisource.org/w/api.php?action=query&format=json&origin=*&prop=revisions&rvprop=content&rvslots=main&pageids=${h.pageid}`;
          const dr = await fetchJsonSafe<{
            query?: { pages?: Record<string, { revisions?: Array<{ slots?: { main?: { '*'?: string } } }> }> };
          }>(detailUrl, 7500);
          if (!dr.ok) return;
          const rawWiki = dr.data.query?.pages?.[String(h.pageid)]?.revisions?.[0]?.slots?.main?.['*'] || '';
          if (!rawWiki) return;

          // Extract structured author from Wikisource templates (`مؤلف = ...` or `[[مؤلف:...]]`)
          const hasPoemTag = /<poem\b/i.test(rawWiki);
          const authorTemplateMatch =
            rawWiki.match(/\|\s*(?:مؤلف|المؤلف|شاعر|الشاعر|author)\s*=\s*([^\n|}]+)/i) ||
            rawWiki.match(/\[\[(?:مؤلف|Author):([^\]|]+)(?:\|[^\]]+)?\]\]/i);
          const extractedAuthor = authorTemplateMatch
            ? stripTags(authorTemplateMatch[1].replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1').replace(/\[\[|\]\]/g, '')).trim()
            : '';

          // Require EITHER `<poem>` tag OR verified non-prose verse structure
          const cleaned = cleanWikiPoemText(rawWiki);
          if (cleaned.length < 30 || cleaned.length > 20000) return;
          const verseCheck = isLikelyArabicVerseText(cleaned);
          if (!hasPoemTag && !verseCheck.ok) return;

          const cleanTitle = h.title.replace(/\s*\([^)]*\)\s*$/, '').trim();
          const targetPoet = poetName || extractedAuthor || 'غير محدد';

          // STRICT ZERO-MIXING GATE: drop dictionaries, books, multi-volume parts, and non-poems
          const gate = evaluatePoemImportGate({
            title: cleanTitle,
            poetName: targetPoet,
            bodyText: cleaned,
            metaText: stripTags(h.snippet || ''),
            requireBody: true,
          });
          if (!gate.allowed) return;

          const attr = verifyPoemAttribution({
            title: cleanTitle,
            poetName: targetPoet,
            englishName,
            sourceTitle: h.title,
            sourceAuthor: extractedAuthor || undefined,
            sourceSnippet: stripTags(h.snippet || ''),
            fullText: cleaned,
            hasFullText: true,
            rightsStatus: 'public_domain',
            requireExplicitAuthorMatch: Boolean(poetName),
          });
          // Drop pages with mismatched authors OR no verified link to the queried poet
          if (attr.attributionMismatch) return;
          if (poetName && !attr.verified && !authorNamesMatch(poetName, `${extractedAuthor} ${h.title}`, englishName ? [englishName] : [])) {
            return;
          }
          // Skip unattributed entries without a `<poem>` tag when querying a specific poet
          if (poetName && !extractedAuthor && !authorNamesMatch(poetName, h.title, englishName ? [englishName] : [])) {
            return;
          }

          // Extract structured optional Arabic poetry metadata from templates (never guessed!)
          const meterMatch = rawWiki.match(/\|\s*(?:بحر|البحر|meter)\s*=\s*([^\n|}]+)/i);
          const rhymeMatch = rawWiki.match(/\|\s*(?:قافية|القافية|الروي|rhyme)\s*=\s*([^\n|}]+)/i);
          const purposeMatch = rawWiki.match(/\|\s*(?:غرض|الغرض|theme|purpose)\s*=\s*([^\n|}]+)/i);
          const extractedMeter = meterMatch ? stripTags(meterMatch[1].replace(/\[\[|\]\]/g, '')).trim().slice(0, 60) : '';
          const extractedRhyme = rhymeMatch ? stripTags(rhymeMatch[1].replace(/\[\[|\]\]/g, '')).trim().slice(0, 40) : '';
          const extractedPurpose = purposeMatch ? stripTags(purposeMatch[1].replace(/\[\[|\]\]/g, '')).trim().slice(0, 60) : '';

          fetchedCount += 1;
          const isPopular = style === 'popular_iraqi' || /شعبي|ابوذية|دارمي|حسجة|موال|زهيري/.test(`${h.title} ${h.snippet || ''}`);
          rawPoems.push({
            title: cleanTitle,
            normalizedTitle: normalizeEncyclopediaKey(cleanTitle),
            poetName: extractedAuthor || poetName,
            poemType: isPopular ? 'شعر شعبي عراقي' : 'قصيدة عمودية',
            poetryStyle: isPopular ? 'popular_iraqi' : 'fusha',
            language: 'ar',
            fullText: fetchFull ? cleaned : null,
            excerpt: cleaned.slice(0, 180),
            hasFullText: fetchFull,
            poemMeter: extractedMeter || undefined,
            poemRhyme: extractedRhyme || undefined,
            poemPurpose: extractedPurpose || undefined,
            sourceId: 'wikisource_ar',
            sourceName: 'ويكي مصدر العربية',
            sourceUrl: `https://ar.wikisource.org/wiki/${encodeURIComponent(h.title.replace(/\s+/g, '_'))}`,
            externalRef: `ws-ar:${h.pageid}`,
            rightsStatus: 'public_domain',
            rightsNote: 'نص شعري تراثي متحقّق البنية والنسبة من ويكي مصدر العربية (ملكية عامة — يُراجع تحريرياً قبل النشر).',
            suggestedStatus: attr.suggestedStatus,
            attributionConfidence: attr.confidence,
            attributionVerified: attr.verified,
            attributionMismatch: attr.attributionMismatch,
            verificationReasons: attr.reasons,
          });
        })
      );
      connectors.push({
        id: 'wikisource_ar',
        name: 'ويكي مصدر العربية',
        domains: ['poems'],
        languages: ['ar'],
        status: 'available',
        latencyMs: r.latencyMs,
        count: fetchedCount,
        note: fetchedCount === 0 ? 'لم يُعثر على قصائد مكتملة وموثّقة النسبة (تم استبعاد المعاجم والكتب والأجزاء).' : undefined,
      });
    })(),

    // 2. PoetryDB — real public-domain full-text global poems (structured author field)
    (async () => {
      if (!isEnabled('poetrydb')) return;
      const targetAuthor = englishName || (!/[\u0600-\u06FF]/.test(poetName) ? poetName : '');
      const targetTitle = !/[\u0600-\u06FF]/.test(poemTitle) ? poemTitle : '';
      if (!targetAuthor && !targetTitle) return;

      const url = targetAuthor && targetTitle
        ? `https://poetrydb.org/author,title/${encodeURIComponent(targetAuthor)};${encodeURIComponent(targetTitle)}`
        : targetAuthor
        ? `https://poetrydb.org/author/${encodeURIComponent(targetAuthor)}`
        : `https://poetrydb.org/title/${encodeURIComponent(targetTitle)}`;

      const r = await fetchJsonSafe<Array<{ title: string; author: string; lines: string[]; linecount?: string }> | { status?: number }>(url, 8000);
      if (!r.ok || !Array.isArray(r.data)) {
        connectors.push({ id: 'poetrydb', name: 'PoetryDB', domains: ['poems'], languages: ['en'], status: r.ok ? 'available' : 'degraded', latencyMs: r.latencyMs, count: 0 });
        return;
      }
      let accepted = 0;
      for (const p of r.data.slice(0, 10)) {
        if (!p.title || !p.author || !Array.isArray(p.lines) || p.lines.length < 2) continue;
        const fullText = p.lines.join('\n').trim();
        const gate = evaluatePoemImportGate({
          title: p.title.trim(),
          poetName: p.author.trim(),
          bodyText: fullText,
          requireBody: true,
        });
        if (!gate.allowed) continue;
        const attr = verifyPoemAttribution({
          title: p.title.trim(),
          poetName: targetAuthor || p.author,
          englishName,
          sourceAuthor: p.author,
          fullText: fetchFull ? fullText : null,
          hasFullText: fetchFull && fullText.length > 0,
          rightsStatus: 'public_domain',
        });
        if (attr.attributionMismatch) continue;
        accepted += 1;
        rawPoems.push({
          title: p.title.trim(),
          normalizedTitle: normalizeEncyclopediaKey(p.title),
          poetName: p.author.trim(),
          poemType: 'غير محدد',
          poetryStyle: 'global',
          language: 'en',
          fullText: fetchFull ? fullText : null,
          excerpt: fullText.slice(0, 180),
          hasFullText: fetchFull && fullText.length > 0,
          sourceId: 'poetrydb',
          sourceName: 'PoetryDB',
          externalRef: `poetrydb:${normalizeEncyclopediaKey(p.author)}::${normalizeEncyclopediaKey(p.title)}`,
          rightsStatus: 'public_domain',
          rightsNote: 'نص شعري عالمي ضمن الملكية العامة ومطابق لاسم الشاعر.',
          suggestedStatus: attr.suggestedStatus,
          attributionConfidence: attr.confidence,
          attributionVerified: attr.verified,
          attributionMismatch: attr.attributionMismatch,
          verificationReasons: attr.reasons,
        });
      }
      connectors.push({ id: 'poetrydb', name: 'PoetryDB', domains: ['poems'], languages: ['en'], status: 'available', latencyMs: r.latencyMs, count: accepted });
    })(),

    // 3. English Wikisource — strict verified full-text only (zero encyclopedia/dictionary stubs)
    (async () => {
      if (!isEnabled('wikisource_en')) return;
      if (style === 'fusha' || style === 'popular_iraqi') return;
      const searchStr = [englishName || (!/[\u0600-\u06FF]/.test(poetName) ? poetName : ''), !/[\u0600-\u06FF]/.test(poemTitle) ? poemTitle : '']
        .filter(Boolean)
        .join(' ')
        .trim();
      if (!searchStr) return;
      const url = `https://en.wikisource.org/w/api.php?action=query&format=json&origin=*&list=search&srnamespace=0&srlimit=6&srsearch=${encodeURIComponent(searchStr + ' poem')}`;
      const r = await fetchJsonSafe<{
        query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
      }>(url, 8000);
      if (!r.ok) {
        connectors.push({ id: 'wikisource_en', name: 'English Wikisource', domains: ['poems'], languages: ['en'], status: 'degraded', latencyMs: r.latencyMs, note: r.error });
        return;
      }
      const hits = (r.data.query?.search || []).filter(
        (h) =>
          !/^(Author|Category|Portal|Catholic Encyclopedia|Dictionary of National Biography|1911 Encyclopædia):?/i.test(h.title) &&
          !classifyNonPoetryContamination(h.title, stripTags(h.snippet || ''))
      );
      let accepted = 0;
      await Promise.all(
        hits.slice(0, 4).map(async (h) => {
          const detailUrl = `https://en.wikisource.org/w/api.php?action=query&format=json&origin=*&prop=revisions&rvprop=content&rvslots=main&pageids=${h.pageid}`;
          const dr = await fetchJsonSafe<{
            query?: { pages?: Record<string, { revisions?: Array<{ slots?: { main?: { '*'?: string } } }> }> };
          }>(detailUrl, 7500);
          if (!dr.ok) return;
          const rawWiki = dr.data.query?.pages?.[String(h.pageid)]?.revisions?.[0]?.slots?.main?.['*'] || '';
          const hasPoemTag = /<poem\b/i.test(rawWiki);
          const authorMatch = rawWiki.match(/\|\s*author\s*=\s*([^\n|}]+)/i);
          const extractedAuthor = authorMatch ? stripTags(authorMatch[1].replace(/\[\[|\]\]/g, '')).trim() : '';
          if (!hasPoemTag || !extractedAuthor) return;
          if ((englishName || poetName) && !authorNamesMatch(englishName || poetName, extractedAuthor, poetName ? [poetName] : [])) {
            return;
          }
          const cleaned = cleanWikiPoemText(rawWiki);
          if (cleaned.length < 30 || cleaned.length > 20000) return;
          const gate = evaluatePoemImportGate({
            title: h.title.trim(),
            poetName: extractedAuthor,
            bodyText: cleaned,
            requireBody: true,
          });
          if (!gate.allowed) return;
          accepted += 1;
          rawPoems.push({
            title: h.title.trim(),
            normalizedTitle: normalizeEncyclopediaKey(h.title),
            poetName: extractedAuthor,
            poemType: 'غير محدد',
            poetryStyle: 'global',
            language: 'en',
            fullText: fetchFull ? cleaned : null,
            excerpt: cleaned.slice(0, 180),
            hasFullText: fetchFull,
            sourceId: 'wikisource_en',
            sourceName: 'English Wikisource',
            sourceUrl: `https://en.wikisource.org/wiki/${encodeURIComponent(h.title.replace(/\s+/g, '_'))}`,
            externalRef: `ws-en:${h.pageid}`,
            rightsStatus: 'public_domain',
            rightsNote: 'نص شعري متحقّق من ويكي مصدر الإنجليزية (ملكية عامة).',
            suggestedStatus: 'draft',
            attributionConfidence: 'high',
            attributionVerified: true,
            attributionMismatch: false,
            verificationReasons: [],
          });
        })
      );
      connectors.push({ id: 'wikisource_en', name: 'English Wikisource', domains: ['poems'], languages: ['en'], status: 'available', latencyMs: r.latencyMs, count: accepted });
    })(),

    // 4. Internet Archive intentionally EXCLUDED from single-poem results (contains scanned PDFs/books/theses)
    (async () => {
      connectors.push({
        id: 'internet_archive',
        name: 'Internet Archive',
        domains: ['poems'],
        languages: ['multi'],
        status: 'catalog_only',
        count: 0,
        note: 'مستبعد من استيراد القصائد المفردة لمنع خلط الكتب وملفات PDF والدراسات بالقصائد (متاح في مسار الدواوين والأعمال).',
      });
    })(),
  ]);

  // Deduplicate by normalized poem title (preferring items WITH full text!)
  const byTitle = new Map<string, DiscoveredPoemCandidate>();
  for (const p of rawPoems) {
    if (!p.normalizedTitle) continue;
    const prev = byTitle.get(p.normalizedTitle);
    if (!prev || (!prev.hasFullText && p.hasFullText)) {
      byTitle.set(p.normalizedTitle, p);
    }
  }

  const sourceRank: Record<string, number> = {
    wikisource_ar: 0,
    poetrydb: 1,
    wikisource_en: 2,
    internet_archive: 3,
  };
  const ranked = Array.from(byTitle.values())
    .map((p) => ({
      ...p,
      poemTheme: p.poemTheme || classifyPoemTheme(p.title, p.fullText || p.excerpt),
    }))
    .sort((a, b) => {
      if (a.hasFullText !== b.hasFullText) return a.hasFullText ? -1 : 1;
      return (sourceRank[a.sourceId] ?? 9) - (sourceRank[b.sourceId] ?? 9);
    });

  return {
    poems: ranked.slice(0, limit),
    connectors,
  };
}
