/**
 * Structured & Legacy JSON parser/validator for ALMASAHA's Poetry Encyclopedia Importer.
 *
 * Supported formats:
 *   1) Legacy flat array:
 *        [{ title, poetName, era, poemType, theme, meter, rawText, sourceUrl, ... }]
 *   2) Telegram Bot & Structured poet + poems object:
 *        { format, type, poet: { name, slug, era, school, birthYear, deathYear, birthPlace,
 *          deathPlace, nationality, biography, status, media }, poems: [{ title, slug, type,
 *          era, text, rawText, lines, meter, style, sourceUrl, status, fromKnowledge }],
 *          media: [...], warning }
 *   3) Multi-poet object: { poets: [...] }
 *   4) Array of structured poet + poems objects:
 *        [{ poet: {...}, poems: [...] }, ...]
 *   5) Wrapped payloads: { payload: ... } / { data: ... } / { collection: ... }
 *
 * Strict Editorial Safety Rules:
 *   - NEVER auto-publishes: even if JSON includes `publication_status: "published"` or `status: "published"`,
 *     every imported poem is forced to `'draft'`.
 *   - `unknown` / `restricted` / `permission_required` / `needs_review` rights NEVER block saving metadata drafts.
 *   - Zero-mixing gate still blocks non-poetry contamination (dictionaries, books, PDFs, theses, encyclopedias).
 *   - Preserves verbatim poem text, diacritics, line breaks, punctuation, and Iraqi letters (گ چ ژ پ).
 *   - Detects duplicates within the JSON batch AND against existing poets/poems.
 */

import {
  detectDuplicatePoem,
  normalizeForSearchComparison,
  normalizeRightsStatus,
  parseImportedPoemText,
  RIGHTS_STATUS_META,
  type ExistingPoemRef,
  type RightsStatus,
} from './poetsConfig.ts';
import { evaluatePoemImportGate, findVerifiedPoetMatch } from './poemVerification.ts';

export interface JsonPoetMediaMeta {
  type?: string;
  url?: string | null;
  mediaId?: string | null;
  alt?: string;
}

export interface JsonPoetMeta {
  full_name: string;
  english_name?: string;
  slug?: string;
  era?: string;
  school?: string;
  country?: string;
  nationality?: string;
  birth_info?: string;
  death_info?: string;
  birth_place?: string;
  death_place?: string;
  short_bio?: string;
  biography?: string;
  status?: string;
  media?: JsonPoetMediaMeta | null;
  matchedPoetId?: string | null;
  matchedPoetName?: string | null;
  isDuplicateInBatch?: boolean;
}

export interface ExistingFigureRef {
  id: string;
  slug?: string;
  full_name: string;
  normalized_name?: string;
}

export interface ParsedJsonPoemItem {
  id: string;
  index: number;
  selected: boolean;
  title: string;
  slug?: string;
  poetName: string;
  matchedPoetId: string | null;
  matchedPoetName: string | null;
  requestedFigureRef?: { id?: string; slug?: string; name?: string } | null;
  matchedFigureId?: string | null;
  matchedFigureName?: string | null;
  matchedFigureSlug?: string | null;
  figureMissing?: boolean;
  era: string;
  poemType: string;
  style?: string;
  theme: string;
  meter: string;
  rhyme: string;
  purpose: string;
  rawText: string;
  lines?: string[];
  fromKnowledge?: boolean;
  sourceName: string;
  sourceUrl: string;
  rightsStatus: RightsStatus;
  rightsOwner: string;
  rightsEvidenceUrl: string;
  rightsNote: string;
  deathYearGregorian: number | null;
  /** Always forced to 'draft' or 'in_review' — never 'published'! */
  forcedStatus: 'draft' | 'in_review';
  /** True when the incoming JSON attempted to auto-publish */
  autoPublishBlocked: boolean;
  isDuplicate: boolean;
  duplicateReason?: string;
  isBlocked: boolean;
  validationErrors: string[];
  warnings: string[];
  /** Preserved original poet metadata for retry & linking */
  poetMeta?: JsonPoetMeta;
}

export interface ParsedJsonImportResult {
  ok: boolean;
  format: 'legacy_array' | 'structured_object' | 'structured_array' | 'invalid';
  formatLabel?: string;
  collectionType?: string;
  warning?: string;
  media?: JsonPoetMediaMeta[];
  poets: JsonPoetMeta[];
  poems: ParsedJsonPoemItem[];
  fileErrors: string[];
  summary: {
    totalPoems: number;
    validCount: number;
    blockedCount: number;
    duplicateCount: number;
    fromKnowledgeCount: number;
    autoPublishStrippedCount: number;
    matchedPoetsCount: number;
    newPoetsCount: number;
  };
}

function asStr(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function asYearNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const m = v.match(/\b(1\d{3}|20\d{2})\b/);
    if (m) return Number(m[1]);
  }
  return null;
}

function asBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes';
  }
  return v === 1;
}

function mapStyleLabel(raw: string): string {
  const s = (raw || '').trim().toLowerCase();
  if (!s || s === 'poem' || s === 'vertical' || s === 'classical' || s === 'amoodi') return 'عمودي';
  if (s === 'free' || s === 'free_verse' || s === 'tafila') return 'التفعيلة';
  if (s === 'prose' || s === 'prose_poem' || s === 'nathr') return 'قصيدة نثر';
  if (s === 'iraqi_popular' || s === 'popular' || s === 'folk') return 'الشعر الشعبي العمودي';
  return raw.trim();
}

function extractRawPoemText(obj: Record<string, unknown>): string {
  // Check rawText, text, body_text, body, verses, content, AND lines — picking the first non-empty!
  const candidates = [
    obj.rawText,
    obj.text,
    obj.body_text,
    obj.body,
    obj.verses,
    obj.content,
    obj.lines,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) {
      return c.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    }
    if (Array.isArray(c)) {
      const joined = c
        .map((line) => {
          if (typeof line === 'string') return line;
          if (line && typeof line === 'object' && !Array.isArray(line)) {
            const o = line as Record<string, unknown>;
            const a = asStr(o.first || o.sadr || o.hemistich1);
            const b = asStr(o.second || o.ajuz || o.hemistich2);
            return [a, b].filter(Boolean).join(' ... ');
          }
          return '';
        })
        .join('\n');
      if (joined.trim().length > 0) return joined;
    }
  }
  return '';
}

function extractMediaMeta(raw: unknown): JsonPoetMediaMeta | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const m = extractMediaMeta(item);
      if (m) return m;
    }
    return null;
  }
  if (typeof raw === 'string') {
    const url = raw.trim();
    return url && /^https?:\/\//i.test(url) ? { type: 'image', url } : null;
  }
  if (typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const url = asStr(o.url);
    const mediaId = asStr(o.mediaId || o.media_id || o.id) || null;
    const alt = asStr(o.alt) || undefined;
    const type = asStr(o.type) || 'image';
    if (!url && !mediaId) return null;
    return {
      type,
      url: url && /^https?:\/\//i.test(url) ? url : null,
      mediaId,
      alt,
    };
  }
  return null;
}

function isStructuredPoetPoemsEntry(
  val: unknown
): val is { poet?: Record<string, unknown>; poems?: unknown[] | null; media?: unknown; warning?: unknown; format?: unknown; type?: unknown } {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const o = val as Record<string, unknown>;
  return Array.isArray(o.poems) || (Boolean(o.poet) && typeof o.poet === 'object' && !Array.isArray(o.poet));
}

function unwrapPayload(raw: unknown): unknown {
  let cur: unknown = raw;
  for (let i = 0; i < 3; i++) {
    if (typeof cur === 'string') {
      try {
        cur = JSON.parse(cur);
        continue;
      } catch {
        break;
      }
    }
    if (cur && typeof cur === 'object' && !Array.isArray(cur)) {
      const o = cur as Record<string, unknown>;
      if (!('poet' in o) && !('poems' in o) && !('poets' in o)) {
        for (const k of ['payload', 'data', 'collection', 'result']) {
          if (k in o && o[k] !== undefined && o[k] !== null) {
            cur = o[k];
            break;
          }
        }
        if (cur !== o) continue;
      }
    }
    break;
  }
  return cur;
}

export function findExactFigureMatch(
  ref: { id?: string; slug?: string; name?: string },
  existingFigures: ExistingFigureRef[]
): ExistingFigureRef | null {
  if (!existingFigures.length) return null;
  const wantId = (ref.id || '').trim();
  if (wantId) {
    const byId = existingFigures.find((f) => f.id === wantId);
    if (byId) return byId;
  }
  const wantSlug = (ref.slug || '').trim().toLowerCase();
  if (wantSlug) {
    const bySlug = existingFigures.find((f) => (f.slug || '').trim().toLowerCase() === wantSlug);
    if (bySlug) return bySlug;
  }
  const wantName = normalizeForSearchComparison(ref.name || '');
  if (wantName) {
    // Strictly exact normalized full-name match ONLY — never fuzzy similarity!
    const exactMatches = existingFigures.filter((f) => {
      const fNorm = f.normalized_name
        ? normalizeForSearchComparison(f.normalized_name)
        : normalizeForSearchComparison(f.full_name);
      return fNorm === wantName;
    });
    if (exactMatches.length === 1) return exactMatches[0];
  }
  return null;
}

export function extractFigureReference(
  obj: Record<string, unknown>,
  fallbackObj?: Record<string, unknown>
): { id?: string; slug?: string; name?: string } | null {
  const sources = [obj, fallbackObj].filter(
    (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object')
  );
  for (const src of sources) {
    const nested =
      src.figure && typeof src.figure === 'object' && !Array.isArray(src.figure)
        ? (src.figure as Record<string, unknown>)
        : null;
    const id = asStr(src.figure_id || src.figureId || nested?.id);
    const slug = asStr(src.figure_slug || src.figureSlug || nested?.slug);
    const name = asStr(
      src.figure_name ||
        src.figureName ||
        nested?.full_name ||
        nested?.name ||
        (typeof src.figure === 'string' ? src.figure : '')
    );
    if (id || slug || name) {
      return {
        ...(id ? { id } : {}),
        ...(slug ? { slug } : {}),
        ...(name ? { name } : {}),
      };
    }
  }
  return null;
}

export function parsePoemJsonImport(
  rawJson: string,
  options: {
    defaultPoetName?: string;
    existingPoets?: Array<{ id: string; full_name: string; english_name?: string; aliases?: string[]; slug?: string }>;
    existingFigures?: ExistingFigureRef[];
    existingPoems?: ExistingPoemRef[];
  } = {}
): ParsedJsonImportResult {
  const empty: ParsedJsonImportResult = {
    ok: false,
    format: 'invalid',
    poets: [],
    poems: [],
    fileErrors: [],
    summary: {
      totalPoems: 0,
      validCount: 0,
      blockedCount: 0,
      duplicateCount: 0,
      fromKnowledgeCount: 0,
      autoPublishStrippedCount: 0,
      matchedPoetsCount: 0,
      newPoetsCount: 0,
    },
  };

  const trimmed = (rawJson || '').trim();
  if (!trimmed) {
    return { ...empty, fileErrors: ['ملف أو نص JSON فارغ.'] };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(trimmed);
  } catch (err) {
    return {
      ...empty,
      fileErrors: [`صيغة JSON غير صالحة: ${err instanceof Error ? err.message : 'خطأ تحليل'}`],
    };
  }
  const parsed = unwrapPayload(parsedRaw);

  const existingPoets = options.existingPoets || [];
  const existingFigures = options.existingFigures || [];
  const existingPoems = options.existingPoems || [];
  const rootFigureRef =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? extractFigureReference(parsed as Record<string, unknown>)
      : null;
  const seenPoetKeys = new Set<string>();
  const seenBatchPoems: ExistingPoemRef[] = [...existingPoems];

  const poets: JsonPoetMeta[] = [];
  const mediaList: JsonPoetMediaMeta[] = [];
  const rawEntries: Array<{ poemObj: Record<string, unknown>; poetMeta?: JsonPoetMeta }> = [];
  let format: ParsedJsonImportResult['format'] = 'invalid';
  let formatLabel: string | undefined;
  let collectionType: string | undefined;
  let rootWarning: string | undefined;

  const registerPoetMeta = (poetObj: Record<string, unknown> | undefined): JsonPoetMeta | undefined => {
    if (!poetObj || typeof poetObj !== 'object') return undefined;
    const fullName = asStr(poetObj.full_name || poetObj.fullName || poetObj.name || options.defaultPoetName);
    if (!fullName) return undefined;
    const norm = normalizeForSearchComparison(fullName);
    const isDuplicateInBatch = seenPoetKeys.has(norm);
    seenPoetKeys.add(norm);
    const matchRes = existingPoets.length > 0 ? findVerifiedPoetMatch(fullName, existingPoets) : { match: null };
    const biography = asStr(poetObj.biography || poetObj.literary_biography || poetObj.bio) || undefined;
    const shortBio =
      asStr(poetObj.short_bio || poetObj.shortBio) || (biography ? biography.slice(0, 240) : undefined);
    const nationality = asStr(poetObj.nationality) || undefined;
    const meta: JsonPoetMeta = {
      full_name: fullName,
      english_name: asStr(poetObj.english_name || poetObj.englishName) || undefined,
      slug: asStr(poetObj.slug) || undefined,
      era: asStr(poetObj.era) || undefined,
      school: asStr(poetObj.school || poetObj.poetic_school) || undefined,
      country: asStr(poetObj.country) || nationality || undefined,
      nationality,
      birth_info: asStr(poetObj.birthYear ?? poetObj.birth_year ?? poetObj.birth_info ?? poetObj.birthInfo) || undefined,
      death_info: asStr(poetObj.deathYear ?? poetObj.death_year ?? poetObj.death_info ?? poetObj.deathInfo) || undefined,
      birth_place: asStr(poetObj.birthPlace ?? poetObj.birth_place) || undefined,
      death_place: asStr(poetObj.deathPlace ?? poetObj.death_place) || undefined,
      short_bio: shortBio,
      biography,
      status: asStr(poetObj.status) || undefined,
      media: extractMediaMeta(poetObj.media ?? poetObj.image ?? poetObj.avatar_url),
      matchedPoetId: matchRes.match?.id || null,
      matchedPoetName: matchRes.match?.full_name || null,
      isDuplicateInBatch,
    };
    if (!isDuplicateInBatch) poets.push(meta);
    return meta;
  };

  const collectMedia = (rawMedia: unknown) => {
    const arr = Array.isArray(rawMedia) ? rawMedia : rawMedia ? [rawMedia] : [];
    for (const item of arr) {
      const m = extractMediaMeta(item);
      if (m) mediaList.push(m);
    }
  };

  if (
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    Array.isArray((parsed as Record<string, unknown>).poets)
  ) {
    format = 'structured_array';
    const root = parsed as Record<string, unknown>;
    formatLabel = asStr(root.format) || undefined;
    collectionType = asStr(root.type) || undefined;
    rootWarning = asStr(root.warning) || undefined;
    collectMedia(root.media);
    for (const item of root.poets as unknown[]) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const o = item as Record<string, unknown>;
      const poetObj = o.poet && typeof o.poet === 'object' ? (o.poet as Record<string, unknown>) : o;
      const meta = registerPoetMeta(poetObj);
      collectMedia(o.media);
      const poemArr = Array.isArray(o.poems) ? o.poems : [];
      for (const p of poemArr) {
        if (p && typeof p === 'object' && !Array.isArray(p)) {
          rawEntries.push({ poemObj: p as Record<string, unknown>, poetMeta: meta });
        }
      }
    }
  } else if (isStructuredPoetPoemsEntry(parsed)) {
    format = 'structured_object';
    formatLabel = asStr(parsed.format) || undefined;
    collectionType = asStr(parsed.type) || undefined;
    rootWarning = asStr(parsed.warning) || undefined;
    collectMedia(parsed.media);
    const meta = registerPoetMeta(parsed.poet);
    const poemArr = Array.isArray(parsed.poems) ? parsed.poems : [];
    for (const p of poemArr) {
      if (p && typeof p === 'object' && !Array.isArray(p)) {
        rawEntries.push({ poemObj: p as Record<string, unknown>, poetMeta: meta });
      } else {
        empty.fileErrors.push('يوجد عنصر غير صالح (ليس كائناً) داخل مصفوفة poems — تم تخطيه.');
      }
    }
  } else if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { ...empty, fileErrors: ['المصفوفة فارغة — لا توجد قصائد للاستيراد.'] };
    }
    const hasStructured = parsed.some((item) => isStructuredPoetPoemsEntry(item));
    format = hasStructured ? 'structured_array' : 'legacy_array';

    for (const item of parsed) {
      if (isStructuredPoetPoemsEntry(item)) {
        const meta = registerPoetMeta(item.poet);
        collectMedia(item.media);
        const poemArr = Array.isArray(item.poems) ? item.poems : [];
        for (const p of poemArr) {
          if (p && typeof p === 'object' && !Array.isArray(p)) {
            rawEntries.push({ poemObj: p as Record<string, unknown>, poetMeta: meta });
          } else {
            empty.fileErrors.push('يوجد عنصر غير صالح داخل مصفوفة poems — تم تخطيه.');
          }
        }
      } else if (item && typeof item === 'object' && !Array.isArray(item)) {
        rawEntries.push({ poemObj: item as Record<string, unknown> });
      } else {
        empty.fileErrors.push('يوجد عنصر غير صالح في مصفوفة الاستيراد — تم تخطيه.');
      }
    }
  } else {
    return {
      ...empty,
      fileErrors: ['الصيغة غير مدعومة. أدخل مصفوفة قصائد أو كائن { format, type, poet, poems } أو { poets: [...] }.'],
    };
  }

  if (rawEntries.length === 0) {
    return {
      ...empty,
      format,
      formatLabel,
      collectionType,
      warning: rootWarning,
      media: mediaList,
      poets,
      fileErrors: empty.fileErrors.length > 0 ? empty.fileErrors : ['لم تُعثر على أي قصائد قابلة للقراءة.'],
    };
  }

  let autoPublishStrippedCount = 0;
  let fromKnowledgeCount = 0;
  const nowTs = Date.now();
  const poems: ParsedJsonPoemItem[] = rawEntries.map(({ poemObj, poetMeta }, idx) => {
    const validationErrors: string[] = [];
    const warnings: string[] = [];

    if (rootWarning) {
      warnings.push(`تنبيه من ملف البوت: ${rootWarning}`);
    }

    const title = asStr(poemObj.title || poemObj.name);
    const poetName =
      asStr(poemObj.poetName || poemObj.poet_name || poemObj.poet) ||
      poetMeta?.full_name ||
      (options.defaultPoetName || '').trim() ||
      'شاعر غير محدد';
    const rawText = extractRawPoemText(poemObj);
    const lines = Array.isArray(poemObj.lines)
      ? poemObj.lines.filter((x): x is string => typeof x === 'string')
      : undefined;
    const fromKnowledge = asBool(poemObj.fromKnowledge ?? poemObj.from_knowledge);
    if (fromKnowledge) fromKnowledgeCount += 1;

    const parsedVerses = parseImportedPoemText(rawText);
    const era = asStr(poemObj.era) || poetMeta?.era || 'غير محدد';
    const rawTypeOrStyle = asStr(poemObj.style || poemObj.poemType || poemObj.poetry_type || poemObj.type);
    const poemType = rawTypeOrStyle ? mapStyleLabel(rawTypeOrStyle) : 'غير محدد';
    const theme = asStr(poemObj.theme || poemObj.purpose || poemObj.poem_purpose) || 'غير محدد';
    const meter = asStr(poemObj.meter || poemObj.poem_meter);
    const rhyme = asStr(poemObj.rhyme || poemObj.poem_rhyme);
    const purpose = asStr(poemObj.purpose || poemObj.poem_purpose || (theme !== 'غير محدد' ? theme : ''));
    const sourceName = asStr(poemObj.sourceName || poemObj.source_name || poemObj.source);
    const sourceUrl = asStr(poemObj.sourceUrl || poemObj.source_url || poemObj.internal_source_url);
    const rightsOwner = asStr(poemObj.rightsOwner || poemObj.rights_owner);
    const rightsEvidenceUrl = asStr(poemObj.rightsEvidenceUrl || poemObj.rights_evidence_url);
    const rightsNote = asStr(poemObj.rightsNote || poemObj.rights_note);
    const deathYearGregorian = asYearNum(
      poemObj.deathYearGregorian ?? poemObj.death_year ?? poetMeta?.death_info
    );

    // Normalize rights status — default to user_supplied and NEVER override with unknown / restricted.
    const rawRightsInput = asStr(poemObj.rights_status || poemObj.rightsStatus || poemObj.explicitLicense);
    const normalizedInputRights: RightsStatus = rawRightsInput
      ? normalizeRightsStatus(rawRightsInput)
      : 'user_supplied';
    const rightsStatus: RightsStatus =
      normalizedInputRights === 'unknown' || normalizedInputRights === 'restricted'
        ? 'user_supplied'
        : normalizedInputRights;
    const _rightsMeta = RIGHTS_STATUS_META[rightsStatus];
    void _rightsMeta;

    // NEVER auto-publish!
    const requestedPubStatus = asStr(poemObj.publication_status || poemObj.status).toLowerCase();
    const autoPublishBlocked = requestedPubStatus === 'published' || poemObj.is_visible === true;
    if (autoPublishBlocked) {
      autoPublishStrippedCount += 1;
      warnings.push('تم تحويل الحالة قسراً إلى «مسودة» — يمنع الاستيراد التلقائي النشر المباشر.');
    }

    if (!title || title.length < 2) {
      validationErrors.push(`عنوان القصيدة رقم ${idx + 1} مفقود أو قصير جداً.`);
    }

    if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) {
      warnings.push('رابط المصدر غير قياسي (يجب أن يبدأ بـ http أو https).');
    }
    if (rightsEvidenceUrl && !/^https?:\/\//i.test(rightsEvidenceUrl)) {
      warnings.push('رابط إثبات الحقوق غير قياسي (يجب أن يبدأ بـ http أو https).');
    }

    const hasBody = rawText.length >= 20;
    const gate = evaluatePoemImportGate({
      title,
      poetName,
      bodyText: rawText,
      metaText: [sourceName, purpose].filter(Boolean).join(' '),
      requireBody: hasBody,
    });
    const fatalGateReasons = gate.reasons.filter((r) => !r.includes('اسم الشاعر غير محدد'));
    if (fatalGateReasons.length > 0) {
      validationErrors.push(...fatalGateReasons);
    }

    if (!hasBody) {
      warnings.push('لا يوجد نص أبيات كامل — ستُحفظ البيانات الوصفية ورابط المصدر كمسودة.');
    }

    const requestedFigureRef = extractFigureReference(poemObj) || rootFigureRef;
    const matchedFigure = requestedFigureRef
      ? findExactFigureMatch(requestedFigureRef, existingFigures)
      : null;
    const figureMissing = Boolean(requestedFigureRef && !matchedFigure);

    const poetLookup = matchedFigure
      ? { match: null }
      : poetMeta?.matchedPoetId
        ? { match: { id: poetMeta.matchedPoetId, full_name: poetMeta.matchedPoetName || poetName } }
        : existingPoets.length > 0 && poetName && poetName !== 'شاعر غير محدد'
          ? findVerifiedPoetMatch(poetName, existingPoets)
          : { match: null };

    const matchedPoetId = poetLookup.match?.id || null;
    const matchedPoetName = poetLookup.match?.full_name || null;

    if (figureMissing && requestedFigureRef) {
      const refLabel = requestedFigureRef.name || requestedFigureRef.slug || requestedFigureRef.id || 'شخصية غير محددة';
      warnings.push(
        `الشخصية «${refLabel}» غير موجودة في موسوعة الشخصيات — لن يتم إنشاؤها تلقائياً؛ اختر شخصية موجودة أو أنشئها من موسوعة الشخصيات.`
      );
    } else if (!matchedFigure && !matchedPoetId && poetName && poetName !== 'شاعر غير محدد') {
      warnings.push('لم يُعثر على ملف مطابق للشاعر في الموسوعة — سيُحفظ اسم الشاعر للمطابقة/الربط.');
    }

    const dup = title
      ? detectDuplicatePoem(title, poetName, parsedVerses.versesRaw || rawText, seenBatchPoems)
      : { duplicate: false };
    if (dup.duplicate) {
      warnings.push(dup.reason || 'قصيدة مكررة.');
    } else if (title) {
      seenBatchPoems.push({
        id: `batch-tmp-${idx}`,
        title,
        poet_name: poetName,
        body_text: parsedVerses.versesRaw || rawText,
      });
    }

    const isBlocked = validationErrors.length > 0;
    const forcedStatus: 'draft' | 'in_review' = 'draft';

    return {
      id: `json-${nowTs}-${idx}`,
      index: idx,
      selected: !isBlocked && !dup.duplicate,
      title,
      slug: asStr(poemObj.slug) || undefined,
      poetName: matchedFigure ? matchedFigure.full_name : poetName,
      matchedPoetId,
      matchedPoetName,
      requestedFigureRef,
      matchedFigureId: matchedFigure?.id || null,
      matchedFigureName: matchedFigure?.full_name || null,
      matchedFigureSlug: matchedFigure?.slug || null,
      figureMissing,
      era,
      poemType,
      style: poemType !== 'غير محدد' ? poemType : undefined,
      theme,
      meter,
      rhyme,
      purpose,
      rawText,
      lines,
      fromKnowledge,
      sourceName,
      sourceUrl,
      rightsStatus,
      rightsOwner,
      rightsEvidenceUrl,
      rightsNote: [rightsNote, fromKnowledge ? 'أصل النص: من المعرفة (fromKnowledge)' : '']
        .filter(Boolean)
        .join(' · '),
      deathYearGregorian,
      forcedStatus,
      autoPublishBlocked,
      isDuplicate: dup.duplicate,
      duplicateReason: dup.reason,
      isBlocked,
      validationErrors,
      warnings,
      poetMeta,
    };
  });

  const validCount = poems.filter((p) => !p.isBlocked).length;
  const blockedCount = poems.filter((p) => p.isBlocked).length;
  const duplicateCount = poems.filter((p) => p.isDuplicate).length;
  const matchedPoetsCount = poets.filter((p) => Boolean(p.matchedPoetId)).length;
  const newPoetsCount = poets.filter((p) => !p.matchedPoetId).length;

  return {
    ok: validCount > 0,
    format,
    formatLabel,
    collectionType,
    warning: rootWarning,
    media: mediaList,
    poets,
    poems,
    fileErrors: empty.fileErrors,
    summary: {
      totalPoems: poems.length,
      validCount,
      blockedCount,
      duplicateCount,
      fromKnowledgeCount,
      autoPublishStrippedCount,
      matchedPoetsCount,
      newPoetsCount,
    },
  };
}
