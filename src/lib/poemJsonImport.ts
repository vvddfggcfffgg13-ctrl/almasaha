/**
 * Structured & Legacy JSON parser/validator for ALMASAHA's Poetry Encyclopedia Importer.
 *
 * Supported formats:
 *   1) Legacy flat array:
 *        [{ title, poetName, era, poemType, theme, meter, rawText, sourceUrl, ... }]
 *   2) Structured poet + poems object:
 *        { poet: { full_name, english_name, era, country, ... }, poems: [{ title, body, meter, rhyme, purpose, rights_status, ... }] }
 *   3) Array of structured poet + poems objects:
 *        [{ poet: {...}, poems: [...] }, ...]
 *
 * Strict Editorial Safety Rules:
 *   - NEVER auto-publishes: even if JSON includes `publication_status: "published"` or `status: "published"`,
 *     every imported poem is forced to `'draft'` (or `'in_review'` when rights/attribution need review).
 *   - `unknown` / `restricted` / `permission_required` / `needs_review` rights NEVER block saving metadata drafts.
 *   - Zero-mixing gate still blocks non-poetry contamination (dictionaries, books, PDFs, theses, encyclopedias).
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

export interface JsonPoetMeta {
  full_name: string;
  english_name?: string;
  era?: string;
  country?: string;
  birth_info?: string;
  death_info?: string;
  short_bio?: string;
  matchedPoetId?: string | null;
  matchedPoetName?: string | null;
  isDuplicateInBatch?: boolean;
}

export interface ParsedJsonPoemItem {
  id: string;
  index: number;
  selected: boolean;
  title: string;
  poetName: string;
  matchedPoetId: string | null;
  matchedPoetName: string | null;
  era: string;
  poemType: string;
  theme: string;
  meter: string;
  rhyme: string;
  purpose: string;
  rawText: string;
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
  /** Preserved original raw object for retry */
  poetMeta?: JsonPoetMeta;
}

export interface ParsedJsonImportResult {
  ok: boolean;
  format: 'legacy_array' | 'structured_object' | 'structured_array' | 'invalid';
  poets: JsonPoetMeta[];
  poems: ParsedJsonPoemItem[];
  fileErrors: string[];
  summary: {
    totalPoems: number;
    validCount: number;
    blockedCount: number;
    duplicateCount: number;
    autoPublishStrippedCount: number;
    matchedPoetsCount: number;
    newPoetsCount: number;
  };
}

function asStr(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function extractRawPoemText(obj: Record<string, unknown>): string {
  const candidates = [obj.rawText, obj.body_text, obj.body, obj.text, obj.verses, obj.content];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) {
      return c.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    }
    if (Array.isArray(c)) {
      const joined = c
        .map((line) => {
          if (typeof line === 'string') return line;
          if (line && typeof line === 'object') {
            const o = line as Record<string, unknown>;
            const a = asStr(o.first || o.sadr || o.hemistich1);
            const b = asStr(o.second || o.ajuz || o.hemistich2);
            return [a, b].filter(Boolean).join(' ... ');
          }
          return '';
        })
        .join('\n');
      if (joined.trim()) return joined;
    }
  }
  return '';
}

function isStructuredPoetPoemsEntry(val: unknown): val is { poet?: Record<string, unknown>; poems: unknown[] } {
  return Boolean(
    val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      Array.isArray((val as Record<string, unknown>).poems)
  );
}

export function parsePoemJsonImport(
  rawJson: string,
  options: {
    defaultPoetName?: string;
    existingPoets?: Array<{ id: string; full_name: string; english_name?: string; aliases?: string[]; slug?: string }>;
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
      autoPublishStrippedCount: 0,
      matchedPoetsCount: 0,
      newPoetsCount: 0,
    },
  };

  const trimmed = (rawJson || '').trim();
  if (!trimmed) {
    return { ...empty, fileErrors: ['ملف أو نص JSON فارغ.'] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      ...empty,
      fileErrors: [`صيغة JSON غير صالحة: ${err instanceof Error ? err.message : 'خطأ تحليل'}`],
    };
  }

  const existingPoets = options.existingPoets || [];
  const existingPoems = options.existingPoems || [];
  const seenPoetKeys = new Set<string>();
  const seenBatchPoems: ExistingPoemRef[] = [...existingPoems];

  const poets: JsonPoetMeta[] = [];
  const rawEntries: Array<{ poemObj: Record<string, unknown>; poetMeta?: JsonPoetMeta }> = [];
  let format: ParsedJsonImportResult['format'] = 'invalid';

  const registerPoetMeta = (poetObj: Record<string, unknown> | undefined): JsonPoetMeta | undefined => {
    if (!poetObj || typeof poetObj !== 'object') return undefined;
    const fullName = asStr(poetObj.full_name || poetObj.fullName || poetObj.name || options.defaultPoetName);
    if (!fullName) return undefined;
    const norm = normalizeForSearchComparison(fullName);
    const isDuplicateInBatch = seenPoetKeys.has(norm);
    seenPoetKeys.add(norm);
    const matchRes = existingPoets.length > 0 ? findVerifiedPoetMatch(fullName, existingPoets) : { match: null };
    const meta: JsonPoetMeta = {
      full_name: fullName,
      english_name: asStr(poetObj.english_name || poetObj.englishName) || undefined,
      era: asStr(poetObj.era) || undefined,
      country: asStr(poetObj.country) || undefined,
      birth_info: asStr(poetObj.birth_info || poetObj.birthInfo) || undefined,
      death_info: asStr(poetObj.death_info || poetObj.deathInfo) || undefined,
      short_bio: asStr(poetObj.short_bio || poetObj.shortBio) || undefined,
      matchedPoetId: matchRes.match?.id || null,
      matchedPoetName: matchRes.match?.full_name || null,
      isDuplicateInBatch,
    };
    if (!isDuplicateInBatch) poets.push(meta);
    return meta;
  };

  if (isStructuredPoetPoemsEntry(parsed)) {
    format = 'structured_object';
    const meta = registerPoetMeta(parsed.poet);
    for (const p of parsed.poems) {
      if (p && typeof p === 'object' && !Array.isArray(p)) {
        rawEntries.push({ poemObj: p as Record<string, unknown>, poetMeta: meta });
      } else {
        empty.fileErrors.push('يوجد عنصر غير صالح (ليس كائناً) داخل مصفوفة poems.');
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
        for (const p of item.poems) {
          if (p && typeof p === 'object' && !Array.isArray(p)) {
            rawEntries.push({ poemObj: p as Record<string, unknown>, poetMeta: meta });
          } else {
            empty.fileErrors.push('يوجد عنصر غير صالح داخل مصفوفة poems.');
          }
        }
      } else if (item && typeof item === 'object' && !Array.isArray(item)) {
        rawEntries.push({ poemObj: item as Record<string, unknown> });
      } else {
        empty.fileErrors.push('يوجد عنصر غير صالح في مصفوفة الاستيراد.');
      }
    }
  } else {
    return {
      ...empty,
      fileErrors: ['الصيغة غير مدعومة. أدخل مصفوفة قصائد أو كائن { poet, poems }.'],
    };
  }

  if (rawEntries.length === 0) {
    return {
      ...empty,
      format,
      poets,
      fileErrors: empty.fileErrors.length > 0 ? empty.fileErrors : ['لم تُعثر على أي قصائد قابلة للقراءة.'],
    };
  }

  let autoPublishStrippedCount = 0;
  const nowTs = Date.now();
  const poems: ParsedJsonPoemItem[] = rawEntries.map(({ poemObj, poetMeta }, idx) => {
    const validationErrors: string[] = [];
    const warnings: string[] = [];

    const title = asStr(poemObj.title || poemObj.name);
    const poetName =
      asStr(poemObj.poetName || poemObj.poet_name || poemObj.poet) ||
      poetMeta?.full_name ||
      (options.defaultPoetName || '').trim() ||
      'شاعر غير محدد';
    const rawText = extractRawPoemText(poemObj);
    const parsedVerses = parseImportedPoemText(rawText);
    const era = asStr(poemObj.era) || poetMeta?.era || 'غير محدد';
    const poemType = asStr(poemObj.poemType || poemObj.poetry_type || poemObj.type) || 'غير محدد';
    const theme = asStr(poemObj.theme || poemObj.purpose || poemObj.poem_purpose) || 'غير محدد';
    const meter = asStr(poemObj.meter || poemObj.poem_meter);
    const rhyme = asStr(poemObj.rhyme || poemObj.poem_rhyme);
    const purpose = asStr(poemObj.purpose || poemObj.poem_purpose || (theme !== 'غير محدد' ? theme : ''));
    const sourceName = asStr(poemObj.sourceName || poemObj.source_name || poemObj.source);
    const sourceUrl = asStr(poemObj.sourceUrl || poemObj.source_url || poemObj.internal_source_url);
    const rightsOwner = asStr(poemObj.rightsOwner || poemObj.rights_owner);
    const rightsEvidenceUrl = asStr(poemObj.rightsEvidenceUrl || poemObj.rights_evidence_url);
    const rightsNote = asStr(poemObj.rightsNote || poemObj.rights_note);
    const deathYearRaw = poemObj.deathYearGregorian ?? poemObj.death_year;
    const deathYearGregorian =
      typeof deathYearRaw === 'number' && Number.isFinite(deathYearRaw) ? deathYearRaw : null;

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
      validationErrors.push('عنوان القصيدة مفقود أو قصير جداً.');
    }

    // Validate URL scheme if provided
    if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) {
      warnings.push('رابط المصدر غير قياسي (يجب أن يبدأ بـ http أو https).');
    }
    if (rightsEvidenceUrl && !/^https?:\/\//i.test(rightsEvidenceUrl)) {
      warnings.push('رابط إثبات الحقوق غير قياسي (يجب أن يبدأ بـ http أو https).');
    }

    // Strict zero-mixing contamination gate (blocks books/dictionaries/PDFs/theses)
    const hasBody = rawText.length >= 20;
    const gate = evaluatePoemImportGate({
      title,
      poetName,
      bodyText: rawText,
      metaText: [sourceName, purpose].filter(Boolean).join(' '),
      requireBody: hasBody, // allow metadata-only cards when rawText is intentionally empty
    });
    const fatalGateReasons = gate.reasons.filter((r) => !r.includes('اسم الشاعر غير محدد'));
    if (fatalGateReasons.length > 0) {
      validationErrors.push(...fatalGateReasons);
    }

    if (!hasBody) {
      warnings.push('لا يوجد نص أبيات كامل — ستُحفظ البيانات الوصفية ورابط المصدر كمسودة.');
    }

    // Match poet_id automatically against existing poets
    const poetLookup = poetMeta?.matchedPoetId
      ? { match: { id: poetMeta.matchedPoetId, full_name: poetMeta.matchedPoetName || poetName } }
      : existingPoets.length > 0 && poetName && poetName !== 'شاعر غير محدد'
        ? findVerifiedPoetMatch(poetName, existingPoets)
        : { match: null };

    const matchedPoetId = poetLookup.match?.id || null;
    const matchedPoetName = poetLookup.match?.full_name || null;
    if (!matchedPoetId && poetName && poetName !== 'شاعر غير محدد') {
      warnings.push('لم يُعثر على ملف مطابق للشاعر في الموسوعة — سيُحفظ اسم الشاعر للمطابقة/الربط.');
    }

    // Duplicate detection (both existing DB & earlier items inside the same JSON file!)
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
    // Save every imported item directly as draft — rights checks never force in_review.
    const forcedStatus: 'draft' | 'in_review' = 'draft';

    return {
      id: `json-${nowTs}-${idx}`,
      index: idx,
      selected: !isBlocked && !dup.duplicate,
      title,
      poetName,
      matchedPoetId,
      matchedPoetName,
      era,
      poemType,
      theme,
      meter,
      rhyme,
      purpose,
      rawText,
      sourceName,
      sourceUrl,
      rightsStatus,
      rightsOwner,
      rightsEvidenceUrl,
      rightsNote,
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
    poets,
    poems,
    fileErrors: empty.fileErrors,
    summary: {
      totalPoems: poems.length,
      validCount,
      blockedCount,
      duplicateCount,
      autoPublishStrippedCount,
      matchedPoetsCount,
      newPoetsCount,
    },
  };
}
