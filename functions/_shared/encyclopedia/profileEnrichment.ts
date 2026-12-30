/**
 * Multi-Stage Real-Data Profile Enrichment Engine for ALMASAHA's
 * strictly-separated Figures Encyclopedia & Poets Encyclopedia.
 *
 * Stages:
 *   1. Identity resolution (Wikidata wbsearchentities / existing QID)
 *   2. Structured Wikidata claims (P569/P570/P19/P20/P27/P106/P39/P69/P166/P800)
 *   3. Full Arabic Wikipedia (with English fallback) section parsing
 *   4. Strict rule-based taxonomy classification (11-category Figures; zero poets)
 *   5. Multi-source works discovery (Open Library, IA, Wikidata, Google Books, etc.)
 *   6. Multi-source poem discovery + theme tagging (Poets ONLY)
 *   7. Honest completeness scoring & missing-fields diff
 *
 * Zero AI fabrication: if a fact or verse isn't available from an open source,
 * it stays empty and is reported cleanly in `missingFields`.
 */

import {
  classifyFigureTaxonomy,
  type ClassificationResult,
} from '../../../src/lib/figuresTaxonomy.ts';
import {
  computeFigureCompleteness,
  computePoetCompleteness,
  type CompletenessReport,
  type PositionEntry,
  type TimelineEntry,
} from '../../../src/lib/profileCompleteness.ts';
import type {
  DiscoveredPoemCandidate,
  DiscoveredWorkCandidate,
  SourceConnectorHealth,
} from '../../../src/lib/encyclopediaConfig.ts';
import {
  searchPoemsMultiSource,
  searchWorksMultiSource,
  type MultiSourceEnv,
} from './multiSource.ts';

const UA = 'ALMASAHA-EnrichmentEngine/2.0 (cultural-magazine; editorial-research)';

export type EnrichMode = 'full' | 'missing_only' | 'bio' | 'works' | 'poems' | 'classification' | 'timeline';

interface WikidataClaim {
  mainsnak?: {
    datavalue?: {
      value?: {
        id?: string;
        time?: string;
        text?: string;
      } | string;
    };
  };
  qualifiers?: Record<string, Array<{ datavalue?: { value?: { time?: string } | string } }>>;
}

interface WikidataEntity {
  id: string;
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  aliases?: Record<string, Array<{ value: string }>>;
  claims?: Record<string, WikidataClaim[]>;
  sitelinks?: Record<string, { title: string }>;
}

async function fetchJson<T>(url: string, timeoutMs = 9000): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': UA },
      signal: ctrl.signal,
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

function parseWikidataYear(claim?: WikidataClaim): string {
  const val = claim?.mainsnak?.datavalue?.value;
  if (!val || typeof val !== 'object' || !('time' in val) || !val.time) return '';
  const m = String(val.time).match(/^[+-]?(\d{3,4})/);
  return m ? m[1].replace(/^0+/, '') : '';
}

function parseQualifierYear(claim: WikidataClaim, prop: string): string {
  const q = claim.qualifiers?.[prop]?.[0]?.datavalue?.value;
  if (!q || typeof q !== 'object' || !('time' in q) || !q.time) return '';
  const m = String(q.time).match(/^[+-]?(\d{3,4})/);
  return m ? m[1].replace(/^0+/, '') : '';
}

function getClaimEntityIds(claims: WikidataClaim[] | undefined, max = 12): string[] {
  const out: string[] = [];
  for (const c of claims || []) {
    const v = c.mainsnak?.datavalue?.value;
    if (v && typeof v === 'object' && 'id' in v && v.id && /^Q\d+$/.test(v.id)) {
      if (!out.includes(v.id)) out.push(v.id);
    }
    if (out.length >= max) break;
  }
  return out;
}

async function resolveWikidataLabels(qids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const unique = Array.from(new Set(qids.filter((q) => /^Q\d+$/.test(q)))).slice(0, 45);
  if (unique.length === 0) return map;
  const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${unique.join('|')}&props=labels&languages=ar|en&format=json&origin=*`;
  const r = await fetchJson<{ entities?: Record<string, { labels?: Record<string, { value: string }> }> }>(url, 8000);
  if (!r.ok || !r.data.entities) return map;
  for (const [qid, ent] of Object.entries(r.data.entities)) {
    const lbl = ent.labels?.ar?.value || ent.labels?.en?.value;
    if (lbl) map.set(qid, lbl);
  }
  return map;
}

async function findWikidataEntity(nameAr: string, nameEn?: string, knownQid?: string | null): Promise<WikidataEntity | null> {
  let qid = (knownQid || '').match(/Q\d+/)?.[0] || '';

  if (!qid) {
    const queries = [
      nameAr ? { lang: 'ar', q: nameAr } : null,
      nameEn ? { lang: 'en', q: nameEn } : null,
      nameAr ? { lang: 'en', q: nameAr } : null,
    ].filter(Boolean) as Array<{ lang: string; q: string }>;

    for (const item of queries) {
      const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(item.q)}&language=${item.lang}&uselang=ar&type=item&limit=5&format=json&origin=*`;
      const r = await fetchJson<{ search?: Array<{ id: string; description?: string; label?: string }> }>(url, 7000);
      if (r.ok && Array.isArray(r.data.search) && r.data.search.length > 0) {
        // Prefer exact/non-disambiguation human entities to avoid homonym pollution
        const normTarget = item.q.trim().toLowerCase();
        const filtered = r.data.search.filter(
          (s) => !/disambiguation|صفحة توضيح|فيلم|رواية|كتاب|ألبوم|مسرحية|مسلسل|film|novel|album|song/i.test(s.description || '')
        );
        const exactLabel = filtered.find((s) => (s.label || '').trim().toLowerCase() === normTarget);
        const chosen = exactLabel || filtered[0] || r.data.search[0];
        if (chosen) {
          qid = chosen.id;
          break;
        }
      }
    }
  }

  if (!qid) return null;

  const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(qid)}&props=labels|descriptions|aliases|claims|sitelinks&languages=ar|en&format=json&origin=*`;
  const r = await fetchJson<{ entities?: Record<string, WikidataEntity> }>(url, 9000);
  if (!r.ok || !r.data.entities?.[qid]) return null;
  return r.data.entities[qid];
}

interface ParsedWikiSections {
  fullText: string;
  intro: string;
  earlyLife: string;
  education: string;
  career: string;
  achievements: string;
  ideas: string;
  style: string;
  poeticBeginnings: string;
  developmentStages: string;
  awardsText: string[];
  worksHints: string[];
  milestones: string[];
}

function splitWikiSections(rawExtract: string): ParsedWikiSections {
  const clean = (rawExtract || '').replace(/\r/g, '').trim();
  const result: ParsedWikiSections = {
    fullText: clean.slice(0, 6000),
    intro: '',
    earlyLife: '',
    education: '',
    career: '',
    achievements: '',
    ideas: '',
    style: '',
    poeticBeginnings: '',
    developmentStages: '',
    awardsText: [],
    worksHints: [],
    milestones: [],
  };
  if (!clean) return result;

  const parts = clean.split(/\n==+\s*([^=\n]+?)\s*==+\n/);
  result.intro = (parts[0] || '').trim().slice(0, 1800);

  for (let i = 1; i < parts.length; i += 2) {
    const heading = (parts[i] || '').trim().toLowerCase();
    const body = (parts[i + 1] || '').trim();
    if (!body || body.length < 20) continue;
    if (/مراجع|مصادر|وصلات|انظر أيضا|المصادر|المراجع|references|external links|see also|further reading|bibliography/.test(heading)) {
      continue;
    }

    const bodyLines = body
      .split('\n')
      .map((l) => l.replace(/^[•*\-–—]\s*/, '').trim())
      .filter((l) => l.length >= 6 && l.length <= 220);

    if (/نشأة|طفولة|حياته المبكرة|حياته|سيرته|early life|childhood|youth|personal life/.test(heading)) {
      result.earlyLife = [result.earlyLife, body.slice(0, 1400)].filter(Boolean).join('\n\n');
    } else if (/تعليم|دراست|التحصيل|education|academic/.test(heading)) {
      result.education = [result.education, body.slice(0, 1200)].filter(Boolean).join('\n\n');
    } else if (/مسيرة|المسيرة|عمله|مناصب|نشاط|حياته المهنية|حياته الأدبية|career|political career|literary career|work/.test(heading)) {
      result.career = [result.career, body.slice(0, 1800)].filter(Boolean).join('\n\n');
    } else if (/إنجاز|إسهام|مساهم|أثر|دوره|اكتشاف|اختراع|achievements|contributions|legacy|impact/.test(heading)) {
      result.achievements = [result.achievements, body.slice(0, 1500)].filter(Boolean).join('\n\n');
    } else if (/فكر|فلسف|نظرية|آراء|منهج|مذهب|أفكار|ideas|philosophy|theories|views|thought/.test(heading)) {
      result.ideas = [result.ideas, body.slice(0, 1400)].filter(Boolean).join('\n\n');
    } else if (/بداي|انطلاق|مطلع تجربت|أول قصائد|beginnings/.test(heading)) {
      result.poeticBeginnings = [result.poeticBeginnings, body.slice(0, 1200)].filter(Boolean).join('\n\n');
    } else if (/مراحل|تطور|تحول|تجربته الشعري|stages|evolution/.test(heading)) {
      result.developmentStages = [result.developmentStages, body.slice(0, 1200)].filter(Boolean).join('\n\n');
    } else if (/أسلوب|خصائص|سمات|شعره|تجربته|مدرسة|style|themes|poetics/.test(heading)) {
      result.style = [result.style, body.slice(0, 1400)].filter(Boolean).join('\n\n');
    } else if (/جوائز|تكريم|أوسمة|awards|honors|honours|prizes/.test(heading)) {
      result.awardsText.push(...bodyLines.slice(0, 10));
    } else if (/مؤلفات|أعمال|كتب|دواوين|روايات|مصنفات|الأعمال|publications|works|books|bibliography/.test(heading)) {
      result.worksHints.push(...bodyLines.slice(0, 15));
    } else if (/أحداث|محطات|مراحل|timeline|events/.test(heading)) {
      result.milestones.push(...bodyLines.slice(0, 10));
    }
  }

  return result;
}

async function fetchWikiFullArticle(lang: 'ar' | 'en', title: string): Promise<ParsedWikiSections | null> {
  if (!title.trim()) return null;
  const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=extracts&explaintext=1&redirects=1&titles=${encodeURIComponent(title)}`;
  const r = await fetchJson<{ query?: { pages?: Record<string, { missing?: string; extract?: string }> } }>(url, 9500);
  if (!r.ok || !r.data.query?.pages) return null;
  const page = Object.values(r.data.query.pages)[0];
  if (!page || page.missing !== undefined || !page.extract || page.extract.trim().length < 40) return null;
  return splitWikiSections(page.extract);
}

/* ==================== FIGURES ENRICHMENT ==================== */

export interface EnrichedFigurePayload {
  ok: boolean;
  fullName: string;
  englishName: string;
  originalName: string;
  aliases: string[];
  birthInfo: string;
  birthPlace: string;
  deathInfo: string;
  deathPlace: string;
  nationality: string;
  primaryRole: string;
  shortBio: string;
  biography: string;
  earlyLife: string;
  education: string;
  career: string;
  milestones: string[];
  positions: PositionEntry[];
  achievements: string[];
  awards: string[];
  ideasTheories: string[];
  notableEvents: string[];
  timeline: TimelineEntry[];
  classification: ClassificationResult;
  discoveredWorks: DiscoveredWorkCandidate[];
  completeness: CompletenessReport;
  connectors: SourceConnectorHealth[];
  wikidataId?: string;
  sourceUrl?: string;
  rejectedAsPrimaryPoet: boolean;
  warnings: string[];
}

export async function enrichFigureProfile(params: {
  fullName: string;
  englishName?: string;
  knownSourceRef?: string | null;
  mode?: EnrichMode;
  env?: MultiSourceEnv;
  existingRecord?: Record<string, unknown>;
}): Promise<EnrichedFigurePayload> {
  const mode = params.mode || 'full';
  const connectors: SourceConnectorHealth[] = [];
  const warnings: string[] = [];

  const needWiki = mode === 'full' || mode === 'missing_only' || mode === 'bio' || mode === 'classification' || mode === 'timeline';
  const needWorks = mode === 'full' || mode === 'missing_only' || mode === 'works';

  let entity: WikidataEntity | null = null;
  if (needWiki) {
    const started = Date.now();
    entity = await findWikidataEntity(params.fullName, params.englishName, params.knownSourceRef);
    connectors.push({
      id: 'wikidata',
      name: 'Wikidata',
      domains: ['figures', 'works'],
      languages: ['ar', 'en'],
      status: entity ? 'available' : 'degraded',
      latencyMs: Date.now() - started,
      count: entity ? 1 : 0,
    });
  }

  const claims = entity?.claims || {};
  const occQids = getClaimEntityIds(claims.P106, 8);
  const posQids = getClaimEntityIds(claims.P39, 10);
  const eduQids = getClaimEntityIds(claims.P69, 6);
  const awardQids = getClaimEntityIds(claims.P166, 10);
  const workQids = getClaimEntityIds(claims.P800, 12);
  const natQids = getClaimEntityIds(claims.P27, 3);
  const birthPlaceQids = getClaimEntityIds(claims.P19, 1);
  const deathPlaceQids = getClaimEntityIds(claims.P20, 1);

  const labelMap = entity
    ? await resolveWikidataLabels([
        ...occQids,
        ...posQids,
        ...eduQids,
        ...awardQids,
        ...workQids,
        ...natQids,
        ...birthPlaceQids,
        ...deathPlaceQids,
      ])
    : new Map<string, string>();

  const arWikiTitle = entity?.sitelinks?.arwiki?.title || params.fullName;
  const enWikiTitle = entity?.sitelinks?.enwiki?.title || params.englishName || '';

  let wikiAr: ParsedWikiSections | null = null;
  let wikiEn: ParsedWikiSections | null = null;

  if (needWiki) {
    const [arRes, enRes] = await Promise.all([
      (async () => {
        const st = Date.now();
        const res = await fetchWikiFullArticle('ar', arWikiTitle);
        connectors.push({
          id: 'wikipedia_ar',
          name: 'ويكيبيديا العربية',
          domains: ['figures'],
          languages: ['ar'],
          status: res ? 'available' : 'degraded',
          latencyMs: Date.now() - st,
          count: res ? 1 : 0,
        });
        return res;
      })(),
      enWikiTitle
        ? (async () => {
            const st = Date.now();
            const res = await fetchWikiFullArticle('en', enWikiTitle);
            connectors.push({
              id: 'wikipedia_en',
              name: 'English Wikipedia',
              domains: ['figures'],
              languages: ['en'],
              status: res ? 'available' : 'degraded',
              latencyMs: Date.now() - st,
              count: res ? 1 : 0,
            });
            return res;
          })()
        : Promise.resolve(null),
    ]);
    wikiAr = arRes;
    wikiEn = enRes;
  }

  const birthInfo = parseWikidataYear(claims.P569?.[0]);
  const deathInfo = parseWikidataYear(claims.P570?.[0]);
  const birthPlace = birthPlaceQids[0] ? labelMap.get(birthPlaceQids[0]) || '' : '';
  const deathPlace = deathPlaceQids[0] ? labelMap.get(deathPlaceQids[0]) || '' : '';
  const nationality = natQids.map((q) => labelMap.get(q)).filter(Boolean).join('، ');
  const primaryRole =
    entity?.descriptions?.ar?.value ||
    occQids.map((q) => labelMap.get(q)).filter(Boolean).slice(0, 3).join('، ') ||
    entity?.descriptions?.en?.value ||
    '';

  const aliases = Array.from(
    new Set([
      ...(entity?.aliases?.ar || []).map((a) => a.value),
      ...(entity?.aliases?.en || []).map((a) => a.value),
    ])
  ).slice(0, 12);

  const positions: PositionEntry[] = (claims.P39 || []).slice(0, 12).map((c) => {
    const q = c.mainsnak?.datavalue?.value;
    const id = q && typeof q === 'object' && 'id' in q ? q.id : '';
    const title = id ? labelMap.get(id) || '' : '';
    const start = parseQualifierYear(c, 'P580');
    const end = parseQualifierYear(c, 'P582');
    const period = start || end ? `${start || '؟'}–${end || 'الحاضر'}` : '';
    return { title, ...(period ? { period } : {}) };
  }).filter((p) => Boolean(p.title));

  const education = eduQids.map((q) => labelMap.get(q)).filter(Boolean).join('، ') || wikiAr?.education || wikiEn?.education || '';

  const awards = Array.from(
    new Set([
      ...awardQids.map((q) => labelMap.get(q) || '').filter(Boolean),
      ...(wikiAr?.awardsText || []),
    ])
  ).slice(0, 16);

  const timeline: TimelineEntry[] = [];
  if (birthInfo) {
    timeline.push({ year: birthInfo, title: 'الميلاد', ...(birthPlace ? { description: birthPlace } : {}) });
  }
  for (const pos of positions) {
    const yr = (pos.period || '').match(/\d{3,4}/)?.[0] || '';
    if (yr) timeline.push({ year: yr, title: pos.title });
  }
  for (const c of (claims.P166 || []).slice(0, 8)) {
    const q = c.mainsnak?.datavalue?.value;
    const id = q && typeof q === 'object' && 'id' in q ? q.id : '';
    const title = id ? labelMap.get(id) || '' : '';
    const yr = parseQualifierYear(c, 'P585');
    if (title && yr) timeline.push({ year: yr, title: `جائزة/تكريم: ${title}` });
  }
  for (const c of (claims.P800 || []).slice(0, 8)) {
    const q = c.mainsnak?.datavalue?.value;
    const id = q && typeof q === 'object' && 'id' in q ? q.id : '';
    const title = id ? labelMap.get(id) || '' : '';
    const yr = parseQualifierYear(c, 'P577');
    if (title && yr) timeline.push({ year: yr, title: `صدور عمل: ${title}` });
  }
  if (deathInfo) {
    timeline.push({ year: deathInfo, title: 'الوفاة', ...(deathPlace ? { description: deathPlace } : {}) });
  }
  timeline.sort((a, b) => Number(a.year || 9999) - Number(b.year || 9999));

  const shortBio =
    wikiAr?.intro.slice(0, 320) ||
    entity?.descriptions?.ar?.value ||
    wikiEn?.intro.slice(0, 320) ||
    '';

  const biography = wikiAr?.intro || wikiEn?.intro || '';
  const earlyLife = wikiAr?.earlyLife || wikiEn?.earlyLife || '';
  const career = wikiAr?.career || wikiEn?.career || '';
  const achievements = [
    ...(wikiAr?.achievements ? [wikiAr.achievements.slice(0, 420)] : []),
    ...awards.slice(0, 4).map((a) => `حصل على: ${a}`),
  ].slice(0, 12);
  const ideasTheories = wikiAr?.ideas ? [wikiAr.ideas.slice(0, 450)] : [];
  const milestones = wikiAr?.milestones || [];

  const classification = classifyFigureTaxonomy({
    roleText: primaryRole,
    shortBio: `${shortBio} ${biography.slice(0, 180)}`,
    occupationQids: occQids,
    englishName: entity?.labels?.en?.value || params.englishName,
    fullName: entity?.labels?.ar?.value || params.fullName,
  });

  if (classification.rejectedAsPrimaryPoet) {
    warnings.push('رُصد أن الشخصية صفتها الأساسية شاعر؛ لا تُستورد داخل موسوعة الشخصيات حفاظاً على الفصل الكامل.');
  }

  // Multi-source works discovery
  let discoveredWorks: DiscoveredWorkCandidate[] = [];
  if (needWorks && !classification.rejectedAsPrimaryPoet) {
    const wkRes = await searchWorksMultiSource({
      ownerName: entity?.labels?.ar?.value || params.fullName,
      englishName: entity?.labels?.en?.value || params.englishName,
      ownerType: 'figure',
      limit: 18,
      env: params.env,
    });
    discoveredWorks = wkRes.works;
    connectors.push(...wkRes.connectors);
  }

  // Include Wikidata P800 works if missing from discoveredWorks
  const seenWorkTitles = new Set(discoveredWorks.map((w) => w.title.toLowerCase()));
  for (const qid of workQids) {
    const title = labelMap.get(qid);
    if (!title || seenWorkTitles.has(title.toLowerCase())) continue;
    seenWorkTitles.add(title.toLowerCase());
    discoveredWorks.push({
      title,
      normalizedTitle: title.toLowerCase().trim(),
      workType: classification.primaryCategory === 'literature' ? 'novel' : classification.primaryCategory === 'arts' ? 'artwork' : 'book',
      yearInfo: '',
      shortDescription: '',
      language: /[\u0600-\u06FF]/.test(title) ? 'ar' : 'en',
      ownerName: params.fullName,
      externalRef: `wd-work:${qid}`,
      sourceId: 'wikidata',
      sourceName: 'Wikidata',
      sourceUrl: `https://www.wikidata.org/wiki/${qid}`,
      rightsStatus: 'open_licensed',
      rightsNote: 'بيانات عمل مسجّل في Wikidata (ملكية عامة للميتاداتا).',
    });
  }

  const candidateForScore: Record<string, unknown> = {
    ...(params.existingRecord || {}),
    full_name: params.fullName,
    english_name: entity?.labels?.en?.value || params.englishName || (params.existingRecord?.english_name as string) || '',
    original_name: entity?.labels?.en?.value || '',
    aliases: aliases.length ? aliases : params.existingRecord?.aliases,
    birth_info: birthInfo || params.existingRecord?.birth_info,
    birth_place: birthPlace || params.existingRecord?.birth_place,
    death_info: deathInfo || params.existingRecord?.death_info,
    death_place: deathPlace || params.existingRecord?.death_place,
    nationality: nationality || params.existingRecord?.nationality,
    primary_role: primaryRole || params.existingRecord?.primary_role,
    primary_category: classification.primaryCategory,
    short_bio: shortBio || params.existingRecord?.short_bio,
    biography: biography || params.existingRecord?.biography,
    early_life: earlyLife || params.existingRecord?.early_life,
    education: education || params.existingRecord?.education,
    career: career || params.existingRecord?.career,
    milestones: milestones.length ? milestones : params.existingRecord?.milestones,
    positions: positions.length ? positions : params.existingRecord?.positions,
    achievements: achievements.length ? achievements : params.existingRecord?.achievements,
    awards: awards.length ? awards : params.existingRecord?.awards,
    ideas_theories: ideasTheories.length ? ideasTheories : params.existingRecord?.ideas_theories,
    timeline: timeline.length ? timeline : params.existingRecord?.timeline,
  };

  const completeness = computeFigureCompleteness(candidateForScore, discoveredWorks.length);

  return {
    ok: Boolean(entity || wikiAr || wikiEn || discoveredWorks.length > 0),
    fullName: entity?.labels?.ar?.value || params.fullName,
    englishName: entity?.labels?.en?.value || params.englishName || '',
    originalName: entity?.labels?.en?.value || '',
    aliases,
    birthInfo,
    birthPlace,
    deathInfo,
    deathPlace,
    nationality,
    primaryRole,
    shortBio,
    biography,
    earlyLife,
    education,
    career,
    milestones,
    positions,
    achievements,
    awards,
    ideasTheories,
    notableEvents: milestones.slice(0, 8),
    timeline,
    classification,
    discoveredWorks,
    completeness,
    connectors,
    wikidataId: entity?.id,
    sourceUrl: entity ? `https://www.wikidata.org/wiki/${entity.id}` : undefined,
    rejectedAsPrimaryPoet: classification.rejectedAsPrimaryPoet,
    warnings,
  };
}

/* ==================== POETS ENRICHMENT ==================== */

export interface EnrichedPoetPayload {
  ok: boolean;
  fullName: string;
  englishName: string;
  literaryName: string;
  aliases: string[];
  birthInfo: string;
  birthPlace: string;
  deathInfo: string;
  deathPlace: string;
  country: string;
  shortBio: string;
  literaryBiography: string;
  earlyLife: string;
  education: string;
  socialLiteraryLife: string;
  poeticBeginnings: string;
  developmentStages: string;
  styleCharacteristics: string;
  themesCovered: string[];
  literaryStatus: string;
  eraContext: string;
  milestones: string[];
  awards: string[];
  timeline: TimelineEntry[];
  discoveredWorks: DiscoveredWorkCandidate[];
  discoveredPoems: DiscoveredPoemCandidate[];
  completeness: CompletenessReport;
  connectors: SourceConnectorHealth[];
  wikidataId?: string;
  warnings: string[];
}

export async function enrichPoetProfile(params: {
  fullName: string;
  englishName?: string;
  knownSourceRef?: string | null;
  poetryStyle?: 'all' | 'fusha' | 'popular_iraqi' | 'global';
  mode?: EnrichMode;
  env?: MultiSourceEnv;
  existingRecord?: Record<string, unknown>;
}): Promise<EnrichedPoetPayload> {
  const mode = params.mode || 'full';
  const connectors: SourceConnectorHealth[] = [];
  const warnings: string[] = [];

  const needWiki = mode === 'full' || mode === 'missing_only' || mode === 'bio' || mode === 'timeline';
  const needWorks = mode === 'full' || mode === 'missing_only' || mode === 'works';
  const needPoems = mode === 'full' || mode === 'missing_only' || mode === 'poems';

  let entity: WikidataEntity | null = null;
  if (needWiki) {
    const started = Date.now();
    entity = await findWikidataEntity(params.fullName, params.englishName, params.knownSourceRef);
    connectors.push({
      id: 'wikidata',
      name: 'Wikidata',
      domains: ['poets', 'works'],
      languages: ['ar', 'en'],
      status: entity ? 'available' : 'degraded',
      latencyMs: Date.now() - started,
      count: entity ? 1 : 0,
    });
  }

  const claims = entity?.claims || {};
  const awardQids = getClaimEntityIds(claims.P166, 10);
  const workQids = getClaimEntityIds(claims.P800, 15);
  const eduQids = getClaimEntityIds(claims.P69, 6);
  const natQids = getClaimEntityIds(claims.P27, 3);
  const bpQids = getClaimEntityIds(claims.P19, 1);
  const dpQids = getClaimEntityIds(claims.P20, 1);

  const labelMap = entity
    ? await resolveWikidataLabels([...awardQids, ...workQids, ...eduQids, ...natQids, ...bpQids, ...dpQids])
    : new Map<string, string>();

  let wikiAr: ParsedWikiSections | null = null;
  if (needWiki) {
    const st = Date.now();
    wikiAr = await fetchWikiFullArticle('ar', entity?.sitelinks?.arwiki?.title || params.fullName);
    connectors.push({
      id: 'wikipedia_ar',
      name: 'ويكيبيديا العربية',
      domains: ['poets'],
      languages: ['ar'],
      status: wikiAr ? 'available' : 'degraded',
      latencyMs: Date.now() - st,
      count: wikiAr ? 1 : 0,
    });
  }

  const birthInfo = parseWikidataYear(claims.P569?.[0]);
  const deathInfo = parseWikidataYear(claims.P570?.[0]);
  const birthPlace = bpQids[0] ? labelMap.get(bpQids[0]) || '' : '';
  const deathPlace = dpQids[0] ? labelMap.get(dpQids[0]) || '' : '';
  const country = natQids.map((q) => labelMap.get(q)).filter(Boolean).join('، ');
  const education = eduQids.map((q) => labelMap.get(q)).filter(Boolean).join('، ') || wikiAr?.education || '';
  const aliases = Array.from(
    new Set([
      ...(entity?.aliases?.ar || []).map((a) => a.value),
      ...(entity?.aliases?.en || []).map((a) => a.value),
    ])
  ).slice(0, 12);
  const awards = Array.from(
    new Set([
      ...awardQids.map((q) => labelMap.get(q) || '').filter(Boolean),
      ...(wikiAr?.awardsText || []),
    ])
  ).slice(0, 16);

  const timeline: TimelineEntry[] = [];
  if (birthInfo) timeline.push({ year: birthInfo, title: 'الميلاد', ...(birthPlace ? { description: birthPlace } : {}) });
  for (const c of (claims.P800 || []).slice(0, 10)) {
    const q = c.mainsnak?.datavalue?.value;
    const id = q && typeof q === 'object' && 'id' in q ? q.id : '';
    const title = id ? labelMap.get(id) || '' : '';
    const yr = parseQualifierYear(c, 'P577');
    if (title && yr) timeline.push({ year: yr, title: `صدور ديوان/عمل: ${title}` });
  }
  for (const c of (claims.P166 || []).slice(0, 8)) {
    const q = c.mainsnak?.datavalue?.value;
    const id = q && typeof q === 'object' && 'id' in q ? q.id : '';
    const title = id ? labelMap.get(id) || '' : '';
    const yr = parseQualifierYear(c, 'P585');
    if (title && yr) timeline.push({ year: yr, title: `جائزة/تكريم: ${title}` });
  }
  if (deathInfo) timeline.push({ year: deathInfo, title: 'الوفاة', ...(deathPlace ? { description: deathPlace } : {}) });
  timeline.sort((a, b) => Number(a.year || 9999) - Number(b.year || 9999));

  let discoveredWorks: DiscoveredWorkCandidate[] = [];
  if (needWorks) {
    const wkRes = await searchWorksMultiSource({
      ownerName: entity?.labels?.ar?.value || params.fullName,
      englishName: entity?.labels?.en?.value || params.englishName,
      ownerType: 'poet',
      limit: 18,
      env: params.env,
    });
    discoveredWorks = wkRes.works;
    connectors.push(...wkRes.connectors);
  }

  let discoveredPoems: DiscoveredPoemCandidate[] = [];
  if (needPoems) {
    const pmRes = await searchPoemsMultiSource({
      poetName: entity?.labels?.ar?.value || params.fullName,
      englishName: entity?.labels?.en?.value || params.englishName,
      poetryStyle: params.poetryStyle || 'all',
      allowPublicDomainFullText: true,
      limit: 12,
    });
    discoveredPoems = pmRes.poems;
    connectors.push(...pmRes.connectors);
  }

  const themesCovered = Array.from(
    new Set(
      discoveredPoems
        .map((p) => p.poemTheme || '')
        .filter((t) => t && t !== 'غير مصنفة')
    )
  );

  const candidateForScore: Record<string, unknown> = {
    ...(params.existingRecord || {}),
    full_name: params.fullName,
    literary_name: aliases[0] || params.existingRecord?.literary_name || '',
    aliases: aliases.length ? aliases : params.existingRecord?.aliases,
    country: country || params.existingRecord?.country,
    birth_info: birthInfo || params.existingRecord?.birth_info,
    birth_place: birthPlace || params.existingRecord?.birth_place,
    death_info: deathInfo || params.existingRecord?.death_info,
    death_place: deathPlace || params.existingRecord?.death_place,
    short_bio: wikiAr?.intro.slice(0, 320) || params.existingRecord?.short_bio,
    literary_biography: wikiAr?.intro || params.existingRecord?.literary_biography,
    early_life: wikiAr?.earlyLife || params.existingRecord?.early_life,
    education: education || params.existingRecord?.education,
    style_characteristics: wikiAr?.style || params.existingRecord?.style_characteristics,
    themes_covered: themesCovered.length ? themesCovered : params.existingRecord?.themes_covered,
    awards: awards.length ? awards : params.existingRecord?.awards,
    timeline: timeline.length ? timeline : params.existingRecord?.timeline,
    milestones: wikiAr?.milestones?.length ? wikiAr.milestones : params.existingRecord?.milestones,
  };

  const completeness = computePoetCompleteness(
    candidateForScore,
    discoveredWorks.length,
    discoveredPoems.length
  );

  return {
    ok: Boolean(entity || wikiAr || discoveredWorks.length > 0 || discoveredPoems.length > 0),
    fullName: entity?.labels?.ar?.value || params.fullName,
    englishName: entity?.labels?.en?.value || params.englishName || '',
    literaryName: aliases[0] || '',
    aliases,
    birthInfo,
    birthPlace,
    deathInfo,
    deathPlace,
    country,
    shortBio: wikiAr?.intro.slice(0, 320) || entity?.descriptions?.ar?.value || '',
    literaryBiography: wikiAr?.intro || '',
    earlyLife: wikiAr?.earlyLife || '',
    education,
    socialLiteraryLife: wikiAr?.career || '',
    poeticBeginnings: wikiAr?.poeticBeginnings || '',
    developmentStages: wikiAr?.developmentStages || (wikiAr?.career ? wikiAr.career.slice(0, 700) : ''),
    styleCharacteristics: wikiAr?.style || '',
    themesCovered,
    literaryStatus: '',
    eraContext: wikiAr?.achievements ? wikiAr.achievements.slice(0, 600) : '',
    milestones: wikiAr?.milestones || [],
    awards,
    timeline,
    discoveredWorks,
    discoveredPoems,
    completeness,
    connectors,
    wikidataId: entity?.id,
    warnings,
  };
}
