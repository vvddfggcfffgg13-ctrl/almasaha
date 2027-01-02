import {
  FIGURE_NON_POET_CATEGORIES,
  FIGURE_ORIGIN_SCOPES,
  PORTRAIT_STATUS_META,
  matchUnifiedPerson,
  normalizeFigureName,
  type FigureCategoryId,
  type FigureOriginScope,
  type FigureRecord,
  type FigureReference,
  type FigureWorkItem,
  type PortraitStatus,
} from './figuresConfig';
import {
  RIGHTS_STATUS_META,
  matchPoetDuplicate,
  normalizePoetName,
  type PoetRecord,
  type PoetStatus,
  type RightsStatus,
} from './poetsConfig';
import type { SaveFigurePayload } from '../services/encyclopediaService';

export type JsonImportKind = 'figures' | 'poets';

export type PoetImportPayload = {
  full_name: string;
  english_name?: string;
  slug?: string;
  short_bio?: string;
  literary_biography?: string;
  era?: string;
  country?: string;
  birth_info?: string;
  death_info?: string;
  poetic_school?: string;
  notable_works?: string[];
  extra_info?: Record<string, string>;
  avatar_url?: string | null;
  status?: PoetStatus;
  source_name?: string | null;
  source_url?: string | null;
  source_ref?: string | null;
  rights_status?: RightsStatus;
  rights_note?: string | null;
  verified?: boolean;
};

export type ParsedRowStatus =
  | 'ready'
  | 'duplicate_existing'
  | 'duplicate_in_file'
  | 'invalid';

export interface ParsedImportRow<TPayload> {
  /** 1-based record index inside the JSON array */
  index: number;
  displayName: string;
  secondaryMeta: string;
  avatarUrl: string | null;
  status: ParsedRowStatus;
  payload: TPayload | null;
  errors: string[];
  warnings: string[];
  unknownKeys: string[];
  duplicateTarget?: {
    id?: string;
    name: string;
    reason: string;
    inFileIndex?: number;
  };
}

export interface BulkImportParseResult<TPayload> {
  ok: boolean;
  parseError?: string;
  totalCount: number;
  readyCount: number;
  duplicateExistingCount: number;
  duplicateInFileCount: number;
  invalidCount: number;
  unknownKeysSummary: string[];
  rows: ParsedImportRow<TPayload>[];
}

export const FIGURE_ALLOWED_KEYS = new Set<string>([
  'full_name',
  'english_name',
  'aliases',
  'slug',
  'origin_scope',
  'categories',
  'primary_role',
  'nationality',
  'birth_place',
  'birth_info',
  'death_info',
  'short_bio',
  'biography',
  'early_life',
  'career',
  'milestones',
  'achievements',
  'awards',
  'works',
  'references_list',
  'avatar_url',
  'portrait_status',
  'portrait_source_name',
  'portrait_source_url',
  'portrait_license',
  'portrait_library_id',
  'poet_id',
  'status',
  'source_name',
  'source_url',
  'source_ref',
  'rights_status',
  'rights_note',
  'confidence_score',
  'verified',
]);

export const POET_ALLOWED_KEYS = new Set<string>([
  'full_name',
  'english_name',
  'slug',
  'short_bio',
  'literary_biography',
  'era',
  'country',
  'birth_info',
  'death_info',
  'poetic_school',
  'notable_works',
  'extra_info',
  'avatar_url',
  'status',
  'source_name',
  'source_url',
  'source_ref',
  'rights_status',
  'rights_note',
  'verified',
]);

const VALID_STATUSES = new Set<PoetStatus>(['draft', 'in_review', 'published', 'archived']);
const VALID_SCOPES = new Set<FigureOriginScope>(FIGURE_ORIGIN_SCOPES.map((s) => s.id));
const VALID_FIGURE_CATEGORIES = new Set<FigureCategoryId>(FIGURE_NON_POET_CATEGORIES.map((c) => c.id));
const VALID_PORTRAIT_STATUSES = new Set<PortraitStatus>(Object.keys(PORTRAIT_STATUS_META) as PortraitStatus[]);
const VALID_RIGHTS_STATUSES = new Set<RightsStatus>(Object.keys(RIGHTS_STATUS_META) as RightsStatus[]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validateSafeHttpUrl(raw: unknown, fieldName: string, errors: string[]): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== 'string') {
    errors.push(`الحقل «${fieldName}» يجب أن يكون نص رابط صالحاً أو null.`);
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      errors.push(`الرابط في «${fieldName}» غير آمن (يُسمح فقط بروابط http أو https).`);
      return null;
    }
    return parsed.toString();
  } catch {
    errors.push(`الرابط في «${fieldName}» غير صالح.`);
    return null;
  }
}

function readOptionalString(
  obj: Record<string, unknown>,
  key: string,
  errors: string[]
): string | undefined {
  const val = obj[key];
  if (val === undefined || val === null) return undefined;
  if (typeof val !== 'string') {
    errors.push(`الحقل «${key}» يجب أن يكون نصاً.`);
    return undefined;
  }
  return val.trim();
}

function readOptionalNullableString(
  obj: Record<string, unknown>,
  key: string,
  errors: string[]
): string | null | undefined {
  const val = obj[key];
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val !== 'string') {
    errors.push(`الحقل «${key}» يجب أن يكون نصاً أو null.`);
    return undefined;
  }
  const trimmed = val.trim();
  return trimmed || null;
}

function readStringArray(
  obj: Record<string, unknown>,
  key: string,
  errors: string[]
): string[] | undefined {
  const val = obj[key];
  if (val === undefined || val === null) return undefined;
  if (!Array.isArray(val)) {
    errors.push(`الحقل «${key}» يجب أن يكون مصفوفة نصوص (Array).`);
    return undefined;
  }
  const items: string[] = [];
  for (let i = 0; i < val.length; i++) {
    const item = val[i];
    if (typeof item !== 'string') {
      errors.push(`العنصر رقم ${i + 1} في «${key}» يجب أن يكون نصاً.`);
      continue;
    }
    const trimmed = item.trim();
    if (trimmed) items.push(trimmed);
  }
  return items;
}

function extractRecordsArray(
  parsed: unknown,
  kind: JsonImportKind
): { ok: true; items: unknown[] } | { ok: false; error: string } {
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { ok: false, error: 'ملف JSON يحتوي على مصفوفة فارغة دون أي سجلات.' };
    }
    return { ok: true, items: parsed };
  }
  if (isPlainObject(parsed)) {
    const preferredKeys =
      kind === 'figures'
        ? ['figures', 'items', 'data', 'records']
        : ['poets', 'items', 'data', 'records'];
    for (const key of preferredKeys) {
      if (Array.isArray(parsed[key])) {
        const arr = parsed[key] as unknown[];
        if (arr.length === 0) {
          return { ok: false, error: `الحقل «${key}» داخل ملف JSON فارغ ولا يحتوي على سجلات.` };
        }
        return { ok: true, items: arr };
      }
    }
    return {
      ok: false,
      error:
        kind === 'figures'
          ? 'صيغة الملف غير مدعومة. يجب أن يكون الجذر مصفوفة [...] أو كائناً يحتوي على الحقل "figures".'
          : 'صيغة الملف غير مدعومة. يجب أن يكون الجذر مصفوفة [...] أو كائناً يحتوي على الحقل "poets".',
    };
  }
  return {
    ok: false,
    error: 'صيغة JSON غير صالحة. يجب أن يحتوي الملف على قائمة سجلات.',
  };
}

function parseRawJsonText(rawText: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const cleanText = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    return { ok: false, error: 'الملف المرفوع فارغ.' };
  }
  try {
    return { ok: true, value: JSON.parse(cleanText) };
  } catch (err) {
    const detail = err instanceof Error ? err.message : '';
    return {
      ok: false,
      error: `تعذّر قراءة ملف JSON بسبب خطأ في التنسيق${detail ? `: ${detail}` : '.'}`,
    };
  }
}

export function parseFiguresJsonImport(
  rawText: string,
  existingFigures: FigureRecord[]
): BulkImportParseResult<SaveFigurePayload> {
  const emptyResult = (parseError: string): BulkImportParseResult<SaveFigurePayload> => ({
    ok: false,
    parseError,
    totalCount: 0,
    readyCount: 0,
    duplicateExistingCount: 0,
    duplicateInFileCount: 0,
    invalidCount: 0,
    unknownKeysSummary: [],
    rows: [],
  });

  const jsonRes = parseRawJsonText(rawText);
  if (!jsonRes.ok) return emptyResult(jsonRes.error);

  const arrayRes = extractRecordsArray(jsonRes.value, 'figures');
  if (!arrayRes.ok) return emptyResult(arrayRes.error);

  const rows: ParsedImportRow<SaveFigurePayload>[] = [];
  const unknownSet = new Set<string>();
  const seenInFile: Array<{ index: number; normName: string; fullName: string; englishNorm: string; birthInfo?: string; deathInfo?: string }> = [];

  for (let idx = 0; idx < arrayRes.items.length; idx++) {
    const raw = arrayRes.items[idx];
    const rowIndex = idx + 1;
    const errors: string[] = [];
    const warnings: string[] = [];
    const unknownKeys: string[] = [];

    if (!isPlainObject(raw)) {
      rows.push({
        index: rowIndex,
        displayName: `سجل #${rowIndex}`,
        secondaryMeta: '',
        avatarUrl: null,
        status: 'invalid',
        payload: null,
        errors: ['يجب أن يكون كل سجل كائن JSON صالحاً ({ ... }).'],
        warnings: [],
        unknownKeys: [],
      });
      continue;
    }

    for (const key of Object.keys(raw)) {
      if (!FIGURE_ALLOWED_KEYS.has(key)) {
        unknownKeys.push(key);
        unknownSet.add(key);
      }
    }
    if (unknownKeys.length > 0) {
      warnings.push(`حقول غير معروفة تم تجاهلها: ${unknownKeys.join('، ')}`);
    }

    const fullName = readOptionalString(raw, 'full_name', errors) || '';
    if (!fullName) {
      errors.push('الحقل المطلوب «full_name» مفقود أو فارغ.');
    }

    const englishName = readOptionalString(raw, 'english_name', errors);
    const slug = readOptionalString(raw, 'slug', errors);
    const aliases = readStringArray(raw, 'aliases', errors);

    let originScope: FigureOriginScope = 'iraqi';
    if (raw.origin_scope !== undefined && raw.origin_scope !== null && raw.origin_scope !== '') {
      if (typeof raw.origin_scope === 'string' && VALID_SCOPES.has(raw.origin_scope.trim() as FigureOriginScope)) {
        originScope = raw.origin_scope.trim() as FigureOriginScope;
      } else {
        errors.push(`قيمة «origin_scope» غير صالحة (المسموح: iraqi, arab, global).`);
      }
    }

    let categories: FigureCategoryId[] = ['other'];
    if (raw.categories !== undefined && raw.categories !== null) {
      if (!Array.isArray(raw.categories)) {
        errors.push('الحقل «categories» يجب أن يكون مصفوفة.');
      } else {
        const cleanedCats: FigureCategoryId[] = [];
        for (const cat of raw.categories) {
          if (typeof cat !== 'string') {
            errors.push('كل عنصر في «categories» يجب أن يكون نصاً.');
            continue;
          }
          const c = cat.trim() as FigureCategoryId;
          if (!c) continue;
          if (c === 'poetry') {
            warnings.push('تم استبعاد التصنيف «poetry» لأنه مخصص لقسم الشعراء فقط.');
            continue;
          }
          if (!VALID_FIGURE_CATEGORIES.has(c)) {
            errors.push(`تصنيف غير صالح في «categories»: ${c}`);
            continue;
          }
          if (!cleanedCats.includes(c)) cleanedCats.push(c);
        }
        categories = cleanedCats.length > 0 ? cleanedCats : ['other'];
      }
    }

    const primaryRole = readOptionalString(raw, 'primary_role', errors) ?? '';
    const nationality = readOptionalString(raw, 'nationality', errors) ?? '';
    const birthPlace = readOptionalString(raw, 'birth_place', errors) ?? '';
    const birthInfo = readOptionalString(raw, 'birth_info', errors) ?? '';
    const deathInfo = readOptionalString(raw, 'death_info', errors) ?? '';
    const shortBio = readOptionalString(raw, 'short_bio', errors) ?? '';
    const biography = readOptionalString(raw, 'biography', errors) ?? '';
    const earlyLife = readOptionalString(raw, 'early_life', errors) ?? '';
    const career = readOptionalString(raw, 'career', errors) ?? '';
    const milestones = readStringArray(raw, 'milestones', errors) ?? [];
    const achievements = readStringArray(raw, 'achievements', errors) ?? [];
    const awards = readStringArray(raw, 'awards', errors) ?? [];

    let works: FigureWorkItem[] = [];
    if (raw.works !== undefined && raw.works !== null) {
      if (!Array.isArray(raw.works)) {
        errors.push('الحقل «works» يجب أن يكون مصفوفة كائنات ({ title, year?, type?, note? }).');
      } else {
        works = raw.works.flatMap((item, wIdx) => {
          if (isPlainObject(item)) {
            const title = typeof item.title === 'string' ? item.title.trim() : '';
            if (!title) {
              errors.push(`العنصر رقم ${wIdx + 1} في «works» يفتقد الحقل «title».`);
              return [];
            }
            const work: FigureWorkItem = { title };
            if (typeof item.year === 'string' && item.year.trim()) work.year = item.year.trim();
            if (typeof item.type === 'string' && item.type.trim()) work.type = item.type.trim();
            if (typeof item.note === 'string' && item.note.trim()) work.note = item.note.trim();
            return [work];
          }
          if (typeof item === 'string' && item.trim()) {
            return [{ title: item.trim() }];
          }
          errors.push(`العنصر رقم ${wIdx + 1} في «works» غير صالح.`);
          return [];
        });
      }
    }

    let referencesList: FigureReference[] | undefined;
    if (raw.references_list !== undefined && raw.references_list !== null) {
      if (!Array.isArray(raw.references_list)) {
        errors.push('الحقل «references_list» يجب أن يكون مصفوفة مراجع.');
      } else {
        const refs: FigureReference[] = [];
        for (let rIdx = 0; rIdx < raw.references_list.length; rIdx++) {
          const item = raw.references_list[rIdx];
          if (!isPlainObject(item)) {
            errors.push(`المرجع رقم ${rIdx + 1} في «references_list» يجب أن يكون كائناً.`);
            continue;
          }
          const title = typeof item.title === 'string' ? item.title.trim() : '';
          const sourceName = typeof item.sourceName === 'string' ? item.sourceName.trim() : '';
          if (!title || !sourceName) {
            errors.push(`المرجع رقم ${rIdx + 1} في «references_list» يتطلب title و sourceName.`);
            continue;
          }
          const ref: FigureReference = { title, sourceName };
          if (item.url !== undefined && item.url !== null && item.url !== '') {
            const safeRefUrl = validateSafeHttpUrl(item.url, `references_list[${rIdx}].url`, errors);
            if (safeRefUrl) ref.url = safeRefUrl;
          }
          if (typeof item.license === 'string' && item.license.trim()) {
            ref.license = item.license.trim();
          }
          refs.push(ref);
        }
        referencesList = refs;
      }
    }

    const avatarUrl = validateSafeHttpUrl(raw.avatar_url, 'avatar_url', errors) ?? null;
    const portraitSourceUrl =
      validateSafeHttpUrl(raw.portrait_source_url, 'portrait_source_url', errors) ?? null;
    const sourceUrl = validateSafeHttpUrl(raw.source_url, 'source_url', errors) ?? null;

    let portraitStatus: PortraitStatus = avatarUrl ? 'existing' : 'not_found';
    if (raw.portrait_status !== undefined && raw.portrait_status !== null && raw.portrait_status !== '') {
      if (
        typeof raw.portrait_status === 'string' &&
        VALID_PORTRAIT_STATUSES.has(raw.portrait_status.trim() as PortraitStatus)
      ) {
        portraitStatus = raw.portrait_status.trim() as PortraitStatus;
      } else {
        errors.push('قيمة «portrait_status» غير صالحة.');
      }
    }

    const portraitSourceName = readOptionalNullableString(raw, 'portrait_source_name', errors) ?? null;
    const portraitLicense = readOptionalNullableString(raw, 'portrait_license', errors) ?? null;
    const portraitLibraryId = readOptionalNullableString(raw, 'portrait_library_id', errors) ?? null;

    if (raw.poet_id !== undefined && raw.poet_id !== null && String(raw.poet_id).trim() !== '') {
      warnings.push('الحقل «poet_id» يُعيّن تلقائياً إلى null داخل موسوعة الشخصيات المستقلة.');
    }

    let status: PoetStatus = 'draft';
    if (raw.status !== undefined && raw.status !== null && raw.status !== '') {
      if (typeof raw.status === 'string' && VALID_STATUSES.has(raw.status.trim() as PoetStatus)) {
        status = raw.status.trim() as PoetStatus;
      } else {
        errors.push('قيمة «status» غير صالحة (المسموح: draft, in_review, published, archived).');
      }
    }

    let rightsStatus: RightsStatus = 'open_licensed';
    if (raw.rights_status !== undefined && raw.rights_status !== null && raw.rights_status !== '') {
      if (
        typeof raw.rights_status === 'string' &&
        VALID_RIGHTS_STATUSES.has(raw.rights_status.trim() as RightsStatus)
      ) {
        rightsStatus = raw.rights_status.trim() as RightsStatus;
      } else {
        errors.push('قيمة «rights_status» غير صالحة.');
      }
    }

    const sourceName = readOptionalNullableString(raw, 'source_name', errors) ?? null;
    const sourceRef = readOptionalNullableString(raw, 'source_ref', errors) ?? null;
    const rightsNote = readOptionalNullableString(raw, 'rights_note', errors) ?? null;

    let confidenceScore: number | undefined;
    if (raw.confidence_score !== undefined && raw.confidence_score !== null) {
      if (typeof raw.confidence_score !== 'number' || Number.isNaN(raw.confidence_score)) {
        errors.push('الحقل «confidence_score» يجب أن يكون رقماً.');
      } else {
        confidenceScore = raw.confidence_score;
      }
    }

    let verified: boolean | undefined;
    if (raw.verified !== undefined && raw.verified !== null) {
      if (typeof raw.verified !== 'boolean') {
        errors.push('الحقل «verified» يجب أن يكون قيمة منطقية (true / false).');
      } else {
        verified = raw.verified;
      }
    }

    const metaParts = [primaryRole, nationality, originScope].filter(Boolean);
    const secondaryMeta = metaParts.join(' · ');

    if (errors.length > 0) {
      rows.push({
        index: rowIndex,
        displayName: fullName || `سجل #${rowIndex}`,
        secondaryMeta,
        avatarUrl,
        status: 'invalid',
        payload: null,
        errors,
        warnings,
        unknownKeys,
      });
      continue;
    }

    const payload: SaveFigurePayload = {
      full_name: fullName,
      ...(englishName ? { english_name: englishName } : {}),
      ...(aliases ? { aliases } : {}),
      ...(slug ? { slug } : {}),
      origin_scope: originScope,
      categories,
      primary_role: primaryRole,
      nationality,
      birth_place: birthPlace,
      birth_info: birthInfo,
      death_info: deathInfo,
      short_bio: shortBio,
      biography,
      early_life: earlyLife,
      career,
      milestones,
      achievements,
      awards,
      works,
      ...(referencesList ? { references_list: referencesList } : {}),
      avatar_url: avatarUrl,
      portrait_status: portraitStatus,
      portrait_source_name: portraitSourceName,
      portrait_source_url: portraitSourceUrl,
      portrait_license: portraitLicense,
      portrait_library_id: portraitLibraryId,
      poet_id: null,
      status,
      source_name: sourceName,
      source_url: sourceUrl,
      source_ref: sourceRef,
      rights_status: rightsStatus,
      rights_note: rightsNote,
      ...(confidenceScore !== undefined ? { confidence_score: confidenceScore } : {}),
      ...(verified !== undefined ? { verified } : {}),
    };

    // 1) Duplicate check against existing DB figures
    const existingDup = matchUnifiedPerson(
      {
        fullName,
        englishName,
        aliases,
        birthInfo,
        deathInfo,
      },
      existingFigures
    );
    if (existingDup.matched && (existingDup.exact || existingDup.score >= 0.88)) {
      rows.push({
        index: rowIndex,
        displayName: fullName,
        secondaryMeta,
        avatarUrl,
        status: 'duplicate_existing',
        payload,
        errors: [],
        warnings,
        unknownKeys,
        duplicateTarget: {
          id: existingDup.matched.id,
          name: existingDup.matched.full_name,
          reason: existingDup.exact
            ? `مطابق تماماً لشخصية مسجّلة مسبقاً: «${existingDup.matched.full_name}».`
            : `تشابه عالٍ (${Math.round(existingDup.score * 100)}%) مع «${existingDup.matched.full_name}».`,
        },
      });
      continue;
    }

    // 2) Duplicate check inside the same uploaded JSON file
    const normName = normalizeFigureName(fullName);
    const englishNorm = englishName ? englishName.trim().toLowerCase() : '';
    const fileDup = seenInFile.find(
      (prev) =>
        (normName && prev.normName === normName) ||
        (englishNorm && prev.englishNorm && prev.englishNorm === englishNorm)
    );
    if (fileDup) {
      rows.push({
        index: rowIndex,
        displayName: fullName,
        secondaryMeta,
        avatarUrl,
        status: 'duplicate_in_file',
        payload,
        errors: [],
        warnings,
        unknownKeys,
        duplicateTarget: {
          name: fileDup.fullName,
          inFileIndex: fileDup.index,
          reason: `مكرر داخل نفس الملف مع السجل #${fileDup.index} («${fileDup.fullName}»).`,
        },
      });
      continue;
    }

    seenInFile.push({ index: rowIndex, normName, fullName, englishNorm, birthInfo, deathInfo });
    rows.push({
      index: rowIndex,
      displayName: fullName,
      secondaryMeta,
      avatarUrl,
      status: 'ready',
      payload,
      errors: [],
      warnings,
      unknownKeys,
    });
  }

  return {
    ok: true,
    totalCount: rows.length,
    readyCount: rows.filter((r) => r.status === 'ready').length,
    duplicateExistingCount: rows.filter((r) => r.status === 'duplicate_existing').length,
    duplicateInFileCount: rows.filter((r) => r.status === 'duplicate_in_file').length,
    invalidCount: rows.filter((r) => r.status === 'invalid').length,
    unknownKeysSummary: Array.from(unknownSet),
    rows,
  };
}

export function parsePoetsJsonImport(
  rawText: string,
  existingPoets: PoetRecord[]
): BulkImportParseResult<PoetImportPayload> {
  const emptyResult = (parseError: string): BulkImportParseResult<PoetImportPayload> => ({
    ok: false,
    parseError,
    totalCount: 0,
    readyCount: 0,
    duplicateExistingCount: 0,
    duplicateInFileCount: 0,
    invalidCount: 0,
    unknownKeysSummary: [],
    rows: [],
  });

  const jsonRes = parseRawJsonText(rawText);
  if (!jsonRes.ok) return emptyResult(jsonRes.error);

  const arrayRes = extractRecordsArray(jsonRes.value, 'poets');
  if (!arrayRes.ok) return emptyResult(arrayRes.error);

  const rows: ParsedImportRow<PoetImportPayload>[] = [];
  const unknownSet = new Set<string>();
  const seenInFile: Array<{ index: number; normName: string; fullName: string; slug: string }> = [];

  for (let idx = 0; idx < arrayRes.items.length; idx++) {
    const raw = arrayRes.items[idx];
    const rowIndex = idx + 1;
    const errors: string[] = [];
    const warnings: string[] = [];
    const unknownKeys: string[] = [];

    if (!isPlainObject(raw)) {
      rows.push({
        index: rowIndex,
        displayName: `سجل #${rowIndex}`,
        secondaryMeta: '',
        avatarUrl: null,
        status: 'invalid',
        payload: null,
        errors: ['يجب أن يكون كل سجل كائن JSON صالحاً ({ ... }).'],
        warnings: [],
        unknownKeys: [],
      });
      continue;
    }

    for (const key of Object.keys(raw)) {
      if (!POET_ALLOWED_KEYS.has(key)) {
        unknownKeys.push(key);
        unknownSet.add(key);
      }
    }
    if (unknownKeys.length > 0) {
      warnings.push(`حقول غير معروفة تم تجاهلها: ${unknownKeys.join('، ')}`);
    }

    const fullName = readOptionalString(raw, 'full_name', errors) || '';
    if (!fullName) {
      errors.push('الحقل المطلوب «full_name» مفقود أو فارغ.');
    }

    const englishName = readOptionalString(raw, 'english_name', errors);
    const slug = readOptionalString(raw, 'slug', errors);
    const shortBio = readOptionalString(raw, 'short_bio', errors) ?? '';
    const literaryBiography = readOptionalString(raw, 'literary_biography', errors) ?? '';
    const era = readOptionalString(raw, 'era', errors) || 'غير محدد';
    const country = readOptionalString(raw, 'country', errors) || 'غير محدد';
    const birthInfo = readOptionalString(raw, 'birth_info', errors) ?? '';
    const deathInfo = readOptionalString(raw, 'death_info', errors) ?? '';
    const poeticSchool = readOptionalString(raw, 'poetic_school', errors) ?? '';
    const notableWorks = readStringArray(raw, 'notable_works', errors) ?? [];

    let extraInfo: Record<string, string> | undefined;
    if (raw.extra_info !== undefined && raw.extra_info !== null) {
      if (!isPlainObject(raw.extra_info)) {
        errors.push('الحقل «extra_info» يجب أن يكون كائناً من نوع key-value نصي.');
      } else {
        const cleaned: Record<string, string> = {};
        for (const [ek, ev] of Object.entries(raw.extra_info)) {
          if (ev === undefined || ev === null) continue;
          if (typeof ev !== 'string') {
            errors.push(`قيمة «extra_info.${ek}» يجب أن تكون نصاً.`);
            continue;
          }
          const t = ev.trim();
          if (t) cleaned[ek] = t;
        }
        extraInfo = cleaned;
      }
    }

    const avatarUrl = validateSafeHttpUrl(raw.avatar_url, 'avatar_url', errors) ?? null;
    const sourceUrl = validateSafeHttpUrl(raw.source_url, 'source_url', errors) ?? null;
    const sourceName = readOptionalNullableString(raw, 'source_name', errors) ?? 'manual';
    const sourceRef = readOptionalNullableString(raw, 'source_ref', errors) ?? null;
    const rightsNote = readOptionalNullableString(raw, 'rights_note', errors) ?? null;

    let status: PoetStatus = 'draft';
    if (raw.status !== undefined && raw.status !== null && raw.status !== '') {
      if (typeof raw.status === 'string' && VALID_STATUSES.has(raw.status.trim() as PoetStatus)) {
        status = raw.status.trim() as PoetStatus;
      } else {
        errors.push('قيمة «status» غير صالحة (المسموح: draft, in_review, published, archived).');
      }
    }

    let rightsStatus: RightsStatus = 'user_supplied';
    if (raw.rights_status !== undefined && raw.rights_status !== null && raw.rights_status !== '') {
      if (
        typeof raw.rights_status === 'string' &&
        VALID_RIGHTS_STATUSES.has(raw.rights_status.trim() as RightsStatus)
      ) {
        rightsStatus = raw.rights_status.trim() as RightsStatus;
      } else {
        errors.push('قيمة «rights_status» غير صالحة.');
      }
    }

    let verified: boolean | undefined;
    if (raw.verified !== undefined && raw.verified !== null) {
      if (typeof raw.verified !== 'boolean') {
        errors.push('الحقل «verified» يجب أن يكون قيمة منطقية (true / false).');
      } else {
        verified = raw.verified;
      }
    }

    const secondaryMeta = [era, country, poeticSchool].filter((x) => x && x !== 'غير محدد').join(' · ');

    if (errors.length > 0) {
      rows.push({
        index: rowIndex,
        displayName: fullName || `سجل #${rowIndex}`,
        secondaryMeta,
        avatarUrl,
        status: 'invalid',
        payload: null,
        errors,
        warnings,
        unknownKeys,
      });
      continue;
    }

    const payload: PoetImportPayload = {
      full_name: fullName,
      ...(englishName ? { english_name: englishName } : {}),
      ...(slug ? { slug } : {}),
      short_bio: shortBio,
      literary_biography: literaryBiography,
      era,
      country,
      birth_info: birthInfo,
      death_info: deathInfo,
      poetic_school: poeticSchool,
      notable_works: notableWorks,
      ...(extraInfo ? { extra_info: extraInfo } : {}),
      avatar_url: avatarUrl,
      status,
      source_name: sourceName,
      source_url: sourceUrl,
      source_ref: sourceRef,
      rights_status: rightsStatus,
      rights_note: rightsNote,
      ...(verified !== undefined ? { verified } : {}),
    };

    // 1) Duplicate check against existing DB poets
    const slugDup = slug ? existingPoets.find((p) => p.slug === slug) : undefined;
    const nameDup = matchPoetDuplicate(fullName, existingPoets);
    if (slugDup) {
      rows.push({
        index: rowIndex,
        displayName: fullName,
        secondaryMeta,
        avatarUrl,
        status: 'duplicate_existing',
        payload,
        errors: [],
        warnings,
        unknownKeys,
        duplicateTarget: {
          id: slugDup.id,
          name: slugDup.full_name,
          reason: `يوجد شاعر مسجّل مسبقاً بنفس المعرّف (slug): «${slugDup.full_name}».`,
        },
      });
      continue;
    }
    if (nameDup.matched && (nameDup.exact || nameDup.score >= 0.85)) {
      rows.push({
        index: rowIndex,
        displayName: fullName,
        secondaryMeta,
        avatarUrl,
        status: 'duplicate_existing',
        payload,
        errors: [],
        warnings,
        unknownKeys,
        duplicateTarget: {
          id: nameDup.matched.id,
          name: nameDup.matched.full_name,
          reason: nameDup.exact
            ? `مطابق تماماً لشاعر مسجّل مسبقاً: «${nameDup.matched.full_name}».`
            : `تشابه عالٍ (${Math.round(nameDup.score * 100)}%) مع «${nameDup.matched.full_name}».`,
        },
      });
      continue;
    }

    // 2) Duplicate check inside the same JSON file
    const normName = normalizePoetName(fullName);
    const normSlug = (slug || '').trim().toLowerCase();
    const fileDup = seenInFile.find(
      (prev) =>
        (normName && prev.normName === normName) ||
        (normSlug && prev.slug && prev.slug === normSlug)
    );
    if (fileDup) {
      rows.push({
        index: rowIndex,
        displayName: fullName,
        secondaryMeta,
        avatarUrl,
        status: 'duplicate_in_file',
        payload,
        errors: [],
        warnings,
        unknownKeys,
        duplicateTarget: {
          name: fileDup.fullName,
          inFileIndex: fileDup.index,
          reason: `مكرر داخل نفس الملف مع السجل #${fileDup.index} («${fileDup.fullName}»).`,
        },
      });
      continue;
    }

    seenInFile.push({ index: rowIndex, normName, fullName, slug: normSlug });
    rows.push({
      index: rowIndex,
      displayName: fullName,
      secondaryMeta,
      avatarUrl,
      status: 'ready',
      payload,
      errors: [],
      warnings,
      unknownKeys,
    });
  }

  return {
    ok: true,
    totalCount: rows.length,
    readyCount: rows.filter((r) => r.status === 'ready').length,
    duplicateExistingCount: rows.filter((r) => r.status === 'duplicate_existing').length,
    duplicateInFileCount: rows.filter((r) => r.status === 'duplicate_in_file').length,
    invalidCount: rows.filter((r) => r.status === 'invalid').length,
    unknownKeysSummary: Array.from(unknownSet),
    rows,
  };
}

export function getExactJsonTemplate(kind: JsonImportKind): string {
  if (kind === 'figures') {
    return JSON.stringify(
      [
        {
          full_name: 'اسم الشخصية بالعربية',
          english_name: 'Figure Name in English',
          aliases: ['لقب أو اسم بديل'],
          origin_scope: 'iraqi',
          categories: ['literature', 'history'],
          primary_role: 'مؤرخ ومفكر',
          nationality: 'عراقي',
          birth_place: 'بغداد',
          birth_info: '1918 — بغداد',
          death_info: '1995 — بغداد',
          short_bio: 'تعريف موجز بالشخصية.',
          biography: 'السيرة الكاملة للشخصية.',
          early_life: '',
          career: '',
          milestones: ['محطة بارزة'],
          achievements: ['إنجاز بارز'],
          awards: [],
          works: [
            { title: 'عنوان الكتاب أو العمل', year: '1960', type: 'كتاب', note: '' },
          ],
          references_list: [],
          avatar_url: null,
          portrait_status: 'not_found',
          portrait_source_name: null,
          portrait_source_url: null,
          portrait_license: null,
          portrait_library_id: null,
          status: 'draft',
          source_name: null,
          source_url: null,
          rights_status: 'open_licensed',
          rights_note: null,
        },
      ],
      null,
      2
    );
  }

  return JSON.stringify(
    [
      {
        full_name: 'اسم الشاعر بالعربية',
        english_name: 'Poet Name in English',
        short_bio: 'نبذة مختصرة عن الشاعر.',
        literary_biography: 'السيرة الأدبية الكاملة للشاعر.',
        era: 'العصر الحديث',
        country: 'العراق',
        birth_info: '1926 — جيكور، البصرة',
        death_info: '1964 — الكويت',
        poetic_school: 'الشعر الحر / التفعيلة',
        notable_works: ['عنوان الديوان الأول', 'عنوان الديوان الثاني'],
        avatar_url: null,
        extra_info: {
          mediaAlt: 'صورة الشاعر',
        },
        status: 'draft',
        source_name: 'manual',
        source_url: null,
        rights_status: 'user_supplied',
        rights_note: null,
      },
    ],
    null,
    2
  );
}
