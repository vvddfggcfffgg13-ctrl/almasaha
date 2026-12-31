/**
 * ALMASAHA — Strict Fact-Checking, Date Integrity, Classification & Poem Audit Engine
 *
 * Pure TypeScript module (browser + Node/Edge safe — zero network/DB side effects).
 *
 * Core Principles:
 * 1. Never invent, guess, or silently patch historical facts, dates, poems, or works.
 * 2. Emit one of the 7 explicit Arabic Verification Levels for every audited record.
 * 3. Keep internal provenance (sources, URLs, confidence, reasons) strictly for admin review.
 * 4. Flag conflicts, suspicious dates, singer/composer-as-poet misclassifications,
 *    contaminated/spliced/truncated poem bodies, duplicate records, and copyright limits.
 */

import { normalizeEncyclopediaKey, type EncyclopediaWorkRecord } from './encyclopediaConfig.ts';
import { classifyFigureTaxonomy } from './figuresTaxonomy.ts';
import { arePoemTextsDuplicate, normalizeVerseText, verifyPoemAttribution } from './poemVerification.ts';
import type { FigureRecord } from './figuresConfig.ts';
import type { PoetRecord } from './poetsConfig.ts';
import type { Article } from '../types/database.ts';

export type VerificationLevel =
  | 'verified'
  | 'partially_verified'
  | 'needs_completion'
  | 'conflicting'
  | 'needs_human_review'
  | 'unverified'
  | 'no_source';

export const VERIFICATION_LEVEL_META: Record<
  VerificationLevel,
  { label: string; tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral'; priority: number }
> = {
  conflicting: { label: 'توجد معلومات متعارضة', tone: 'danger', priority: 1 },
  needs_human_review: { label: 'يحتاج إلى مراجعة بشرية', tone: 'danger', priority: 2 },
  unverified: { label: 'غير موثّق', tone: 'warning', priority: 3 },
  no_source: { label: 'تعذّر العثور على مصدر كافٍ', tone: 'warning', priority: 4 },
  needs_completion: { label: 'يحتاج إلى استكمال', tone: 'warning', priority: 5 },
  partially_verified: { label: 'موثّق جزئياً', tone: 'info', priority: 6 },
  verified: { label: 'موثّق', tone: 'success', priority: 7 },
};

export type AuditIssueCategory =
  | 'dates'
  | 'attribution'
  | 'contamination'
  | 'classification'
  | 'duplicate'
  | 'missing_source'
  | 'completeness'
  | 'rights'
  | 'identity';

export type AuditIssueSeverity = 'critical' | 'warning' | 'info';

export interface AuditIssue {
  category: AuditIssueCategory;
  severity: AuditIssueSeverity;
  code: string;
  message: string;
  field?: string;
}

export type AuditEntityDomain = 'poet' | 'figure' | 'poem' | 'work' | 'article';

export interface AuditRecordResult {
  id: string;
  domain: AuditEntityDomain;
  title: string;
  subtitle: string;
  status: string;
  level: VerificationLevel;
  issues: AuditIssue[];
  sources: string[];
  confidenceLabel: 'مرتفعة' | 'متوسطة' | 'منخفضة' | 'غير محددة';
  lastVerifiedAt: string | null;
  rightsStatus?: string | null;
  slug?: string;
}

export interface AuditSummary {
  total: number;
  byLevel: Record<VerificationLevel, number>;
  byCategory: Record<AuditIssueCategory, number>;
  criticalCount: number;
  warningCount: number;
  readyCount: number;
}

/* ========================= Date Anomaly Checker ========================= */

const CURRENT_YEAR = new Date().getFullYear();

const UNCERTAIN_DATE_RE =
  /(قيل|حوالي|تقريباً|تقريبا|نحو|ربما|غير مؤكد|محتمل|مختلف فيه|تقديراً|؟|\?|~|\bcirca\b|\bca\.\b|\bc\.\b|\bapprox\b|\bpossibly\b)/i;

const PLACEHOLDER_TITLE_RE =
  /^(بدون عنوان|عنوان غير محدد|غير محدد|غير معروف|مسودة جديدة|اختبار|تجربة|test|untitled|n\/a|unknown|placeholder)$/i;

const CONTAMINATION_PHRASES: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /البداية والنهاية/i, label: 'عبارة دخيلة أو عنوان كتاب ملتصق بالنص («البداية والنهاية»)' },
  { pattern: /\[غير مكتمل\]|\(غير مكتمل\)|\[مقتطع\]|\(مقتطع\)|يتبع\.{0,3}$/i, label: 'علامة عدم اكتمال أو اقتطاع داخل النص' },
  { pattern: /بصفتي\s+(?:نموذج|ذكاء اصطناعي|مساعد)|as an ai\b|cannot provide the full/i, label: 'عبارة صادرة عن ذكاء اصطناعي غير موثقة داخل النص' },
  { pattern: /```|^#{1,4}\s|<\/?(?:script|iframe|div|span|p|br|table)\b/im, label: 'تسرب وسوم Markdown أو HTML داخل نص القصيدة' },
  { pattern: /wikipedia|ويكيبيديا|المصدر:|اضغط هنا|اقرأ المزيد|جميع الحقوق محفوظة/i, label: 'بقايا نسخ من صفحة خارجية أو تذييل غير تحريري' },
  { pattern: /(?:\.{3}|…)\s*(?:\.{3}|…)|\s\.{4,}/, label: 'علامات حذف/اقتطاع متكررة توحي بأن النص غير كامل' },
];

/** Non-poetry materials that must NOT pollute the poetry or diwans sections */
export const NON_POETRY_CONTAMINATION_RULES: ReadonlyArray<{
  code: string;
  pattern: RegExp;
  label: string;
  kind: 'unrelated' | 'book_or_study';
}> = [
  {
    code: 'dictionary_encyclopedia',
    pattern: /(?:تاج العروس|لسان العرب|القاموس المحيط|المعجم الوسيط|مختار الصحاح|الصحاح في اللغة|مقاييس اللغة|معجم البلدان|معجم الأدباء|معجم المؤلفين|معجم الشعراء|الموسوعة العربية|دائرة المعارف|الموسوعة الحرة|موسوعة|قاموس|معجم|enc(?:y|i)clop(?:ae|e)dia|dictionary of|lexicon|catholic encyclopedia|britannica|wiktionary)/i,
    label: 'معجم أو موسوعة أو دائرة معارف (وليس قصيدة أو ديواناً)',
    kind: 'book_or_study',
  },
  {
    code: 'multi_volume_book_part',
    pattern: /(?:[/\\]\s*(?:الجزء|المجلد|القسم|الكتاب|باب|فصل|صفحة|ص\s*\d)|(?:^|\s)(?:الجزء|المجلد)\s+(?:الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادي|الثاني|\d+)|\bvol(?:ume)?\.?\s*\d+|\bpart\s+\d+\b|\bchapter\s+\d+\b)/i,
    label: 'جزء أو مجلد من كتاب أو موسوعة متعددة الأجزاء (وليس قصيدة مفردة)',
    kind: 'book_or_study',
  },
  {
    code: 'quran_tafsir_religious',
    pattern: /(?:المصحف|تفسير القرآن|تفسير ابن كثير|تفسير الطبري|تفسير القرطبي|صحيح البخاري|صحيح مسلم|سنن أبي داود|سنن الترمذي|مسند أحمد|فقه السنة|كتاب الفقه|الحديث الشريف|أصول الفقه|أحكام التلاوة|القرآن الكريم|سورة\s+\S+)/i,
    label: 'مادة دينية غير شعرية (مصحف / قرآن وتفسير / حديث / فقه)',
    kind: 'unrelated',
  },
  {
    code: 'academic_thesis_study',
    pattern: /(?:رسالة ماجستير|أطروحة دكتوراه|رسالة دكتوراه|رسالة جامعية|دراسة نقدية|دراسة تحليلية|دراسة أسلوبية|دراسة في شعر|دراسة عن|بحث أكاديمي|بحث محكم|قراءة نقدية|قراءة في شعر|توظيف .* في شعر|الصورة الفنية في شعر|الصورة الشعرية في|البنية الفنية في|دلالات .* في شعر|master'?s thesis|ph\.?d\.? dissertation)/i,
    label: 'رسالة جامعية أو دراسة نقدية أو بحث عن الشاعر (وليس قصيدة/ديواناً)',
    kind: 'book_or_study',
  },
  {
    code: 'library_index_download',
    pattern: /(?:فهرس المكتبة|فهرس المخطوطات|تحميل كتاب|نسخة pdf|ملف pdf|\.pdf\b|ملف تحميل|فهرس عام|دليل المطبوعات|كشاف الدوريات|ببليوغرافيا|قائمة الكتب|library catalog|download pdf|full text pdf)/i,
    label: 'فهرس مكتبة أو ملف PDF/تحميل عام غير مناسب لقسم الشعر',
    kind: 'unrelated',
  },
  {
    code: 'general_history_heritage',
    pattern: /(?:تاريخ الطبري|تاريخ ابن خلدون|تاريخ بغداد|تاريخ دمشق|البداية والنهاية|موسوعة التاريخ العام|مقدمة ابن خلدون|وفيات الأعيان|سير أعلام النبلاء|الأعلام للزركلي|كتاب الأغاني للأصفهاني|صبح الأعشى|نهاية الأرب)/i,
    label: 'كتاب تاريخ عام أو تراث عام (ليس ديواناً ولا قصيدة)',
    kind: 'book_or_study',
  },
  {
    code: 'anonymous_incidental',
    pattern: /(?:مجهول المؤلف|بدون مؤلف|غير منسوب لأحد|مؤلف مجهول|anonymous author|unknown author)/i,
    label: 'مادة مجهولة المؤلف أو غير قابلة للنسبة التحريرية',
    kind: 'unrelated',
  },
];

export type PoetryRecordClassification =
  | 'valid_poem'
  | 'incomplete_poem'
  | 'excerpt'
  | 'real_diwan'
  | 'book_or_study'
  | 'unrelated'
  | 'wrong_attribution'
  | 'duplicate'
  | 'unverifiable';

export const POETRY_CLASSIFICATION_META: Record<
  PoetryRecordClassification,
  { label: string; tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral' }
> = {
  valid_poem: { label: 'قصيدة صحيحة', tone: 'success' },
  real_diwan: { label: 'ديوان حقيقي', tone: 'info' },
  incomplete_poem: { label: 'قصيدة ناقصة', tone: 'warning' },
  excerpt: { label: 'مقتطف شعري', tone: 'warning' },
  book_or_study: { label: 'كتاب أو دراسة', tone: 'warning' },
  unrelated: { label: 'محتوى غير مرتبط', tone: 'danger' },
  wrong_attribution: { label: 'نسبة خاطئة', tone: 'danger' },
  duplicate: { label: 'سجل مكرر', tone: 'warning' },
  unverifiable: { label: 'سجل غير قابل للتحقق', tone: 'neutral' },
};

export interface ClassifiedPoetryRecord {
  id: string;
  domain: 'poem' | 'work';
  title: string;
  ownerLabel: string;
  status: string;
  classification: PoetryRecordClassification;
  reason: string;
  auditLevel: VerificationLevel;
}

export function classifyNonPoetryContamination(
  title: string,
  body = ''
): { code: string; label: string; kind: 'unrelated' | 'book_or_study' } | null {
  const cleanTitle = (title || '').trim();
  const sampleBody = (body || '').slice(0, 800);
  // Check title first (strict — catches dictionary titles like «تاج العروس/الجزء التاسع» even with empty body)
  for (const rule of NON_POETRY_CONTAMINATION_RULES) {
    if (rule.pattern.test(cleanTitle)) {
      return { code: rule.code, label: rule.label, kind: rule.kind };
    }
  }
  if (sampleBody) {
    for (const rule of NON_POETRY_CONTAMINATION_RULES) {
      if (rule.code === 'multi_volume_book_part') continue; // avoid false positives on verse text mentioning «الجزء»
      if (rule.pattern.test(sampleBody)) {
        return { code: rule.code, label: rule.label, kind: rule.kind };
      }
    }
  }
  return null;
}

export type ImportedContentType =
  | 'poem'
  | 'diwan'
  | 'book'
  | 'novel'
  | 'short_story'
  | 'play'
  | 'study'
  | 'thesis'
  | 'history'
  | 'dictionary_encyclopedia'
  | 'pdf_document'
  | 'article_about'
  | 'unknown';

export const IMPORTED_CONTENT_TYPE_LABELS: Record<ImportedContentType, string> = {
  poem: 'قصيدة',
  diwan: 'ديوان شعري',
  book: 'كتاب',
  novel: 'رواية',
  short_story: 'قصة قصيرة',
  play: 'مسرحية',
  study: 'دراسة نقدية',
  thesis: 'رسالة جامعية / بحث أكاديمي',
  history: 'كتاب تاريخ أو تراث',
  dictionary_encyclopedia: 'معجم أو موسوعة',
  pdf_document: 'ملف PDF أو مستند',
  article_about: 'مقال يتناول شاعراً/شخصية',
  unknown: 'نوع غير متحقق',
};

/**
 * Classifies an imported title/snippet into its true canonical material type
 * so books, dictionaries, theses, PDFs, and studies are NEVER mistaken for poems.
 */
export function classifyImportedContentType(
  title: string,
  meta = '',
  ownerName = ''
): ImportedContentType {
  const t = (title || '').trim();
  const combined = `${t} ${meta || ''}`.trim();
  if (/\.pdf\b|ملف\s*pdf|نسخة\s*pdf|download pdf|فهرس المكتبة|فهرس المخطوطات/i.test(combined)) {
    return 'pdf_document';
  }
  if (/(?:تاج العروس|لسان العرب|القاموس المحيط|المعجم الوسيط|مختار الصحاح|الصحاح|مقاييس اللغة|معجم|قاموس|موسوعة|دائرة المعارف|encyclop(?:ae|e)dia|dictionary|lexicon)/i.test(t)) {
    return 'dictionary_encyclopedia';
  }
  if (/(?:رسالة ماجستير|أطروحة دكتوراه|رسالة دكتوراه|رسالة جامعية|بحث أكاديمي|master'?s thesis|dissertation)/i.test(combined)) {
    return 'thesis';
  }
  if (/(?:دراسة نقدية|دراسة تحليلية|دراسة أسلوبية|قراءة نقدية|الصورة الفنية في شعر|الصورة الشعرية في|دراسة في شعر|دراسة عن)/i.test(combined)) {
    return 'study';
  }
  if (/(?:تاريخ الطبري|تاريخ ابن خلدون|تاريخ بغداد|تاريخ دمشق|البداية والنهاية|وفيات الأعيان|سير أعلام النبلاء|الأعلام للزركلي|تاريخ عام)/i.test(t)) {
    return 'history';
  }
  if (/(?:مسرحية|أوبريت|\bplay\b|\bdrama\b)/i.test(t)) {
    return 'play';
  }
  if (/(?:رواية|\bnovel\b)/i.test(t)) {
    return 'novel';
  }
  if (/(?:قصة قصيرة|مجموعة قصصية|قصص قصيرة|\bshort story\b|\bshort stories\b)/i.test(t)) {
    return 'short_story';
  }
  if (/(?:^|\s)(?:ديوان|دواوين|الأعمال الشعرية الكاملة|مجموعة شعرية|\bdiwan\b|\bcollected poems\b)/i.test(t)) {
    return 'diwan';
  }
  if (
    ownerName &&
    /(?:حياة|سيرة|شعر\s|أدب\s|دراسة حول|حوار مع|مقال عن|قراءة في)/.test(t) &&
    t.includes(ownerName.split(' ').slice(-1)[0] || ownerName)
  ) {
    return 'article_about';
  }
  if (/(?:[/\\]\s*(?:الجزء|المجلد|القسم|الكتاب)|الجزء\s+(?:الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|\d+)|المجلد\s+\d+|كتاب\s+)/i.test(t)) {
    return 'book';
  }
  if (/(?:قصيدة|\bpoem\b|\bode\b|\bsonnet\b|\belegy\b)/i.test(t)) {
    return 'poem';
  }
  return 'unknown';
}

/**
 * Checks whether retrieved text genuinely resembles poetry (short balanced lines / verses)
 * rather than encyclopedia prose, dictionary entries, footnotes, or scanned tables.
 */
export function isLikelyArabicVerseText(rawText: string): { ok: boolean; reason: string | null } {
  const lines = (rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const compactChars = (rawText || '').replace(/\s+/g, '').length;

  if (lines.length < 2 || compactChars < 24) {
    return {
      ok: false,
      reason: 'النص قصير جداً أو مقتطف من سطر واحد — يُمنع تسجيله كقصيدة مكتملة.',
    };
  }

  // Reject dense prose paragraphs (average line length > 155 chars or single giant block)
  const totalLen = lines.reduce((sum, l) => sum + l.length, 0);
  const avgLen = totalLen / lines.length;
  const maxLen = Math.max(...lines.map((l) => l.length));
  if (avgLen > 155 || (lines.length <= 4 && maxLen > 320)) {
    return {
      ok: false,
      reason: 'بنية النص نثرية طويلة (مقال/معجم/دراسة) وليست أبياتاً أو أسطراً شعرية.',
    };
  }

  // Reject encyclopedia/dictionary markers such as ISBN, «المجلد», excessive bracketed citations
  const citationMatches = (rawText.match(/\[\d{1,3}\]/g) || []).length;
  if (citationMatches >= 4) {
    return {
      ok: false,
      reason: 'النص يحتوي هوامش ومراجع موسوعية متكررة ولا يطابق بنية قصيدة.',
    };
  }
  if (/\bISBN\b|ردمك|دار النشر|الطبعة الأولى|حقوق الطبع محفوظة|رقم الإيداع/i.test(rawText)) {
    return {
      ok: false,
      reason: 'النص يحتوي بيانات نشر كتاب (ردمك / دار نشر / طبعة) وليس نص قصيدة.',
    };
  }

  return { ok: true, reason: null };
}

const NON_POET_ROLE_RE =
  /(مغن[ٍي]|مغنية|مطرب|مطربة|منشد|ملحن|موسيقي|عازف|فنان|فنانة|ممثل|ممثلة|مخرج|مخرجة|لاعب|مدرب|سياسي|رئيس|وزير|طبيب|مهندس|فيزيائي|كيميائي|\bsinger\b|\bvocalist\b|\bcomposer\b|\bmusician\b|\bactor\b|\bdirector\b)/i;

const PERFORMED_POETRY_RE =
  /(?:غن[ّي]ى|تغن[ّي]ى|أد[ّي]ى|لح[ّ]ن|غناء|تلحين|أداء)\s+(?:ال)?(?:قصائد|شعر|أشعار|أغاني|كلمات)/i;

function normalizeDigits(raw: string): string {
  return raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export interface ParsedDateInfo {
  year: number | null;
  isHijri: boolean;
  isUncertain: boolean;
  hasInvalidSlashDate: boolean;
  hasSwappedMonthDay: boolean;
  isFuture: boolean;
  isImpossibleYear: boolean;
}

export function parseHistoricalDate(raw: string | null | undefined): ParsedDateInfo {
  const empty: ParsedDateInfo = {
    year: null,
    isHijri: false,
    isUncertain: false,
    hasInvalidSlashDate: false,
    hasSwappedMonthDay: false,
    isFuture: false,
    isImpossibleYear: false,
  };
  if (!raw || !raw.trim()) return empty;
  const text = normalizeDigits(raw.trim());

  const isHijri = /(?:هـ|\bهـ\b|\bAH\b|\bهجر[يية]\b|\d{3,4}\s*ه(?:\s|$))/i.test(text);
  const isBCE = /(?:ق\.?\s*م|\bBCE\b|\bBC\b|قبل الميلاد)/i.test(text);
  const isUncertain = UNCERTAIN_DATE_RE.test(text);

  let hasInvalidSlashDate = false;
  let hasSwappedMonthDay = false;
  let extractedYear: number | null = null;

  // Check ISO YYYY-MM-DD
  const isoMatch = text.match(/\b(\d{3,4})-(\d{1,2})-(\d{1,2})\b/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    extractedYear = isBCE ? -y : y;
    if (m < 1 || m > 12 || d < 1 || d > 31) {
      hasInvalidSlashDate = true;
      if (m > 12 && d >= 1 && d <= 12 && m <= 31) {
        hasSwappedMonthDay = true;
      }
    }
  } else {
    // Check DD/MM/YYYY or MM/DD/YYYY
    const slashMatch = text.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{3,4})\b/);
    if (slashMatch) {
      const a = Number(slashMatch[1]);
      const b = Number(slashMatch[2]);
      const y = Number(slashMatch[3]);
      extractedYear = isBCE ? -y : y;
      if (a < 1 || a > 31 || b < 1 || b > 31) {
        hasInvalidSlashDate = true;
      } else if (a > 12 && b > 12) {
        hasInvalidSlashDate = true;
      } else if (a <= 12 && b > 12) {
        // Likely MM/DD/YYYY swapped in Arabic DD/MM/YYYY context
        hasSwappedMonthDay = true;
      } else if (a > 12 && b <= 12) {
        // Standard DD/MM/YYYY — fine
      }
    }
  }

  if (extractedYear === null) {
    const yearMatch = text.match(/(?:^|[^\d])(\d{3,4})(?:[^\d]|$)/);
    if (yearMatch) {
      const y = Number(yearMatch[1]);
      extractedYear = isBCE ? -y : y;
    }
  }

  const maxAllowedYear = isHijri ? CURRENT_YEAR - 570 : CURRENT_YEAR;
  const isFuture = extractedYear !== null && !isBCE && extractedYear > maxAllowedYear;
  const isImpossibleYear =
    extractedYear !== null && (extractedYear < -4000 || (!isBCE && extractedYear > CURRENT_YEAR + 200));

  return {
    year: extractedYear,
    isHijri,
    isUncertain,
    hasInvalidSlashDate,
    hasSwappedMonthDay,
    isFuture,
    isImpossibleYear,
  };
}

export function auditHistoricalDates(
  birthInfo: string | null | undefined,
  deathInfo: string | null | undefined
): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const birth = parseHistoricalDate(birthInfo);
  const death = parseHistoricalDate(deathInfo);

  const checkSingle = (info: ParsedDateInfo, field: 'birth_info' | 'death_info', label: string) => {
    if (info.hasSwappedMonthDay) {
      issues.push({
        category: 'dates',
        severity: 'critical',
        code: `${field}_swapped`,
        field,
        message: `احتمال تبديل اليوم والشهر في ${label} — يلزم التحقق من المصدر الأصلي.`,
      });
    } else if (info.hasInvalidSlashDate) {
      issues.push({
        category: 'dates',
        severity: 'critical',
        code: `${field}_invalid`,
        field,
        message: `صيغة ${label} غير صالحة رقمياً.`,
      });
    }
    if (info.isImpossibleYear) {
      issues.push({
        category: 'dates',
        severity: 'critical',
        code: `${field}_impossible`,
        field,
        message: `سنة ${label} (${info.year}) غير منطقية تاريخياً.`,
      });
    } else if (info.isFuture) {
      issues.push({
        category: 'dates',
        severity: 'critical',
        code: `${field}_future`,
        field,
        message: `سنة ${label} (${info.year}) تقع في المستقبل.`,
      });
    }
    if (info.isUncertain) {
      issues.push({
        category: 'dates',
        severity: 'warning',
        code: `${field}_uncertain`,
        field,
        message: `${label} يحتوي صياغة تقريبية أو غير حاسمة — يوصى بتأكيده من مرجع ثانٍ.`,
      });
    }
  };

  checkSingle(birth, 'birth_info', 'تاريخ الميلاد');
  checkSingle(death, 'death_info', 'تاريخ الوفاة');

  // Compare birth vs death only when both share the same calendar (both Hijri or both Gregorian)
  if (birth.year !== null && death.year !== null && birth.isHijri === death.isHijri) {
    if (death.year < birth.year) {
      issues.push({
        category: 'dates',
        severity: 'critical',
        code: 'death_before_birth',
        field: 'death_info',
        message: `تعارض زمني خطير: سنة الوفاة (${death.year}) أقدم من سنة الميلاد (${birth.year}).`,
      });
    } else if (death.year - birth.year > 125) {
      issues.push({
        category: 'dates',
        severity: 'warning',
        code: 'implausible_lifespan',
        field: 'death_info',
        message: `فارق العمر (${death.year - birth.year} سنة) يتجاوز 125 عاماً — يُرجى التحقق من الميلاد والوفاة.`,
      });
    }
  } else if (birth.year !== null && death.year !== null && birth.isHijri !== death.isHijri) {
    issues.push({
      category: 'dates',
      severity: 'warning',
      code: 'mixed_calendars',
      field: 'death_info',
      message: 'تاريخ الميلاد والوفاة يستخدمان تقويمين مختلفين (هجري/ميلادي) — يُفضّل التوحيد للمقارنة الدقيقة.',
    });
  }

  return issues;
}

/* ========================= Helper: Resolve Verification Level ========================= */

function resolveVerificationLevel(params: {
  issues: AuditIssue[];
  hasSource: boolean;
  isVerifiedFlag: boolean;
  hasSufficientContent: boolean;
  completenessScore?: number;
}): VerificationLevel {
  const { issues, hasSource, isVerifiedFlag, hasSufficientContent, completenessScore } = params;

  const hasConflict = issues.some(
    (i) => i.code === 'death_before_birth' || i.code === 'attribution_mismatch' || i.code.endsWith('_swapped') || i.code === 'mixed_calendars'
  );
  if (hasConflict) return 'conflicting';

  const hasCritical = issues.some((i) => i.severity === 'critical');
  if (hasCritical) return 'needs_human_review';

  const hasClassificationIssue = issues.some((i) => i.category === 'classification');
  if (hasClassificationIssue) return 'needs_human_review';

  if (!hasSource && !isVerifiedFlag) return 'no_source';

  if (!hasSufficientContent || (completenessScore !== undefined && completenessScore < 50)) {
    return 'needs_completion';
  }

  const hasWarnings = issues.some((i) => i.severity === 'warning');
  if (!isVerifiedFlag && !hasWarnings) return 'unverified';
  if (hasWarnings || (completenessScore !== undefined && completenessScore < 75)) {
    return 'partially_verified';
  }

  return isVerifiedFlag && hasSource ? 'verified' : 'partially_verified';
}

/* ========================= Poem Integrity Audit ========================= */

export function auditPoemRecord(
  poem: Article,
  poets: PoetRecord[],
  allPoems: Article[]
): AuditRecordResult {
  const issues: AuditIssue[] = [];
  const title = (poem.title || '').trim();
  const body = (poem.body_text || '').trim();
  const normalizedBody = normalizeVerseText(body);

  if (!title || PLACEHOLDER_TITLE_RE.test(title)) {
    issues.push({
      category: 'identity',
      severity: 'critical',
      code: 'placeholder_title',
      field: 'title',
      message: 'عنوان القصيدة فارغ أو غير صالح.',
    });
  }

  // Contamination & filler detection
  for (const rule of CONTAMINATION_PHRASES) {
    if (rule.pattern.test(body) || rule.pattern.test(title)) {
      issues.push({
        category: 'contamination',
        severity: 'critical',
        code: 'contaminated_text',
        field: 'body_text',
        message: rule.label,
      });
    }
  }

  // Length / completeness check (never invent missing verses)
  const words = normalizedBody.split(' ').filter(Boolean);
  if (!body || words.length === 0) {
    issues.push({
      category: 'completeness',
      severity: 'critical',
      code: 'empty_poem_body',
      field: 'body_text',
      message: 'نص القصيدة فارغ تماماً — لا يجوز نشره أو اختلاق أبياته.',
    });
  } else if (words.length < 14) {
    issues.push({
      category: 'completeness',
      severity: 'warning',
      code: 'short_or_truncated_poem',
      field: 'body_text',
      message: `نص القصيدة قصير جداً (${words.length} كلمة) وقد يكون مقتطعاً أو غير مكتمل.`,
    });
  }

  // Attribution & poet linking check
  const linkedPoet = poem.poet_id ? poets.find((p) => p.id === poem.poet_id) : undefined;
  const poetName = linkedPoet?.full_name || poem.author?.display_name || '';
  if (!poem.poet_id || !linkedPoet) {
    issues.push({
      category: 'attribution',
      severity: 'warning',
      code: 'missing_poet_link',
      field: 'poet_id',
      message: poetName
        ? `القصيدة تذكر «${poetName}» لكنها غير مرتبطة بملف شاعر موثّق في الموسوعة.`
        : 'القصيدة غير مرتبطة بأي شاعر موثّق.',
    });
  } else {
    const attrCheck = verifyPoemAttribution({
      title,
      poetName: linkedPoet.full_name,
      englishName: linkedPoet.english_name,
      aliases: linkedPoet.aliases,
      sourceTitle: poem.source_ref || undefined,
      fullText: body,
      hasFullText: words.length >= 10,
      rightsStatus: poem.rights_status || undefined,
    });
    if (attrCheck.attributionMismatch) {
      issues.push({
        category: 'attribution',
        severity: 'critical',
        code: 'attribution_mismatch',
        field: 'poet_id',
        message: attrCheck.reasons[0] || 'تعارض محتمل في نسبة القصيدة إلى الشاعر.',
      });
    }
  }

  // Duplicate body detection against other poems
  if (normalizedBody.length >= 40) {
    const dupPoem = allPoems.find(
      (other) => other.id !== poem.id && arePoemTextsDuplicate(body, other.body_text)
    );
    if (dupPoem) {
      issues.push({
        category: 'duplicate',
        severity: 'warning',
        code: 'duplicate_poem_body',
        field: 'body_text',
        message: `تشابه مرتفع في متن القصيدة مع قصيدة أخرى («${dupPoem.title}»).`,
      });
    }
  }

  // Rights check
  const rights = poem.rights_status || '';
  if (rights === 'copyrighted' || rights === 'restricted') {
    issues.push({
      category: 'rights',
      severity: 'critical',
      code: 'restricted_rights',
      field: 'rights_status',
      message: 'حقوق النشر مقيدة — يتطلب مراجعة قانونية قبل النشر.',
    });
  } else if (!rights || rights === 'unknown') {
    issues.push({
      category: 'rights',
      severity: 'warning',
      code: 'unknown_rights',
      field: 'rights_status',
      message: 'حالة حقوق النشر غير محددة.',
    });
  }

  // Source provenance check (internal admin only)
  const sources: string[] = [];
  if (poem.source_ref) sources.push(poem.source_ref);
  if (poem.internal_source_url) sources.push(poem.internal_source_url);
  if (sources.length === 0) {
    issues.push({
      category: 'missing_source',
      severity: 'warning',
      code: 'no_source_ref',
      message: 'لا يوجد مرجع أو رابط مصدر داخلي للقصيدة.',
    });
  }

  const level = resolveVerificationLevel({
    issues,
    hasSource: sources.length > 0,
    isVerifiedFlag: Boolean(linkedPoet && sources.length > 0 && words.length >= 14 && rights === 'public_domain'),
    hasSufficientContent: words.length >= 14,
  });

  const confidenceLabel =
    level === 'verified'
      ? 'مرتفعة'
      : level === 'partially_verified'
      ? 'متوسطة'
      : level === 'conflicting' || level === 'needs_human_review'
      ? 'منخفضة'
      : 'غير محددة';

  return {
    id: poem.id,
    domain: 'poem',
    title: title || 'قصيدة بدون عنوان',
    subtitle: linkedPoet?.full_name || poem.author?.display_name || 'شاعر غير مرتبط',
    status: poem.status,
    level,
    issues,
    sources,
    confidenceLabel,
    lastVerifiedAt: poem.updated_at || poem.created_at || null,
    rightsStatus: poem.rights_status,
    slug: poem.slug,
  };
}

/* ========================= Poet Record Audit ========================= */

export function auditPoetRecord(
  poet: PoetRecord,
  allPoets: PoetRecord[],
  works: EncyclopediaWorkRecord[],
  poems: Article[]
): AuditRecordResult {
  const issues: AuditIssue[] = [];
  const nameKey = normalizeEncyclopediaKey(poet.full_name || '');

  if (!poet.full_name || poet.full_name.trim().length < 2 || PLACEHOLDER_TITLE_RE.test(poet.full_name.trim())) {
    issues.push({
      category: 'identity',
      severity: 'critical',
      code: 'invalid_name',
      field: 'full_name',
      message: 'اسم الشاعر غير مكتمل أو غير صالح.',
    });
  }

  // Dates audit
  issues.push(...auditHistoricalDates(poet.birth_info, poet.death_info));

  // Duplicate poet detection
  if (nameKey.length >= 3) {
    const dup = allPoets.find(
      (other) => other.id !== poet.id && normalizeEncyclopediaKey(other.full_name || '') === nameKey
    );
    if (dup) {
      issues.push({
        category: 'duplicate',
        severity: 'warning',
        code: 'duplicate_poet_name',
        field: 'full_name',
        message: `يوجد ملف شاعر آخر بالاسم نفسه أو مطابق له («${dup.full_name}»).`,
      });
    }
  }

  // Singer/performer accidentally inside Poets encyclopedia?
  const opening = `${poet.short_bio || ''} ${(poet.literary_biography || '').slice(0, 200)}`;
  const looksLikePerformer =
    NON_POET_ROLE_RE.test(opening.slice(0, 140)) && !/شاعر|شاعرة|\bpoet\b/i.test(opening.slice(0, 60));
  if (looksLikePerformer || PERFORMED_POETRY_RE.test(opening.slice(0, 160))) {
    issues.push({
      category: 'classification',
      severity: 'critical',
      code: 'non_poet_in_poets_table',
      field: 'short_bio',
      message: 'قد يكون هذا الشخص مغنياً أو ملحناً أو فناناً يؤدّي القصائد وليس شاعراً رئيسياً — يُرجى مراجعة تصنيفه.',
    });
  }

  // Bio completeness
  const bioLen = (poet.literary_biography || poet.short_bio || '').trim().length;
  if (bioLen < 80) {
    issues.push({
      category: 'completeness',
      severity: 'warning',
      code: 'thin_biography',
      field: 'literary_biography',
      message: 'السيرة الأدبية مختصرة جداً وتحتاج إلى استكمال من مصادر موثوقة.',
    });
  }

  if (!poet.avatar_url) {
    issues.push({
      category: 'completeness',
      severity: 'info',
      code: 'missing_portrait',
      field: 'avatar_url',
      message: 'لا توجد صورة شخصية موثقة حتى الآن.',
    });
  }

  const poetWorksCount = works.filter((w) => w.owner_type === 'poet' && w.owner_id === poet.id).length;
  const poetPoemsCount = poems.filter((p) => p.poet_id === poet.id).length;
  if (poetWorksCount === 0 && (!poet.notable_works || poet.notable_works.length === 0) && poetPoemsCount === 0) {
    issues.push({
      category: 'completeness',
      severity: 'info',
      code: 'no_works_or_poems',
      message: 'لا توجد دواوين أو أعمال أو قصائد مرتبطة بملف الشاعر بعد.',
    });
  }

  const sources: string[] = [];
  if (poet.source_name) sources.push(poet.source_name);
  if (poet.source_url) sources.push(poet.source_url);
  if (sources.length === 0) {
    issues.push({
      category: 'missing_source',
      severity: 'warning',
      code: 'no_source_ref',
      message: 'لا يوجد مصدر داخلي موثق لهذا الشاعر.',
    });
  }

  if (!poet.identity_reviewed) {
    issues.push({
      category: 'identity',
      severity: 'info',
      code: 'identity_not_reviewed',
      message: 'الهوية لم تُؤكَّد بشرياً بعد للتمييز عن تشابه الأسماء.',
    });
  }

  const level = resolveVerificationLevel({
    issues,
    hasSource: sources.length > 0,
    isVerifiedFlag: Boolean(poet.verified),
    hasSufficientContent: bioLen >= 100,
    completenessScore: poet.completeness_score,
  });

  return {
    id: poet.id,
    domain: 'poet',
    title: poet.full_name || 'شاعر بدون اسم',
    subtitle: [poet.country, poet.era].filter(Boolean).join(' · ') || 'شاعر',
    status: poet.status,
    level,
    issues,
    sources,
    confidenceLabel: poet.verified && sources.length > 0 ? 'مرتفعة' : sources.length > 0 ? 'متوسطة' : 'منخفضة',
    lastVerifiedAt: poet.last_enriched_at || poet.last_synced_at || poet.updated_at || null,
    rightsStatus: poet.rights_status,
    slug: poet.slug,
  };
}

/* ========================= Figure Record Audit ========================= */

export function auditFigureRecord(
  figure: FigureRecord,
  allFigures: FigureRecord[],
  works: EncyclopediaWorkRecord[]
): AuditRecordResult {
  const issues: AuditIssue[] = [];
  const nameKey = normalizeEncyclopediaKey(figure.full_name || '');

  if (!figure.full_name || figure.full_name.trim().length < 2 || PLACEHOLDER_TITLE_RE.test(figure.full_name.trim())) {
    issues.push({
      category: 'identity',
      severity: 'critical',
      code: 'invalid_name',
      field: 'full_name',
      message: 'اسم الشخصية غير مكتمل أو غير صالح.',
    });
  }

  // Dates audit
  issues.push(...auditHistoricalDates(figure.birth_info, figure.death_info));

  // Duplicate check
  if (nameKey.length >= 3) {
    const dup = allFigures.find(
      (other) => other.id !== figure.id && normalizeEncyclopediaKey(other.full_name || '') === nameKey
    );
    if (dup) {
      issues.push({
        category: 'duplicate',
        severity: 'warning',
        code: 'duplicate_figure_name',
        field: 'full_name',
        message: `يوجد ملف شخصية آخر بالاسم نفسه («${dup.full_name}»).`,
      });
    }
  }

  // Classification audit — especially prevent singers/composers (e.g. كاظم الساهر) from being tagged as poets
  const roleCombined = `${figure.primary_role || ''} ${figure.short_bio || ''}`;
  const isTaggedAsPoet =
    Boolean(figure.poet_id) ||
    /شاعر|شاعرة|\bpoet\b/i.test(figure.primary_role || '') ||
    (figure.categories || []).includes('literature' as never);

  const tax = classifyFigureTaxonomy({
    roleText: figure.primary_role,
    shortBio: figure.short_bio,
    englishName: figure.english_name,
    fullName: figure.full_name,
  });

  if (
    isTaggedAsPoet &&
    (NON_POET_ROLE_RE.test(roleCombined.slice(0, 140)) || PERFORMED_POETRY_RE.test(roleCombined.slice(0, 180))) &&
    !tax.rejectedAsPrimaryPoet &&
    tax.primaryCategory === 'arts'
  ) {
    issues.push({
      category: 'classification',
      severity: 'critical',
      code: 'performer_misclassified_as_poet',
      field: 'primary_role',
      message:
        'تنبيه تصنيف: الشخصية مغنٍ أو ملحن أو فنان يؤدّي القصائد — لا يجوز تصنيفها كشاعر رئيسي لمجرد غنائها للشعر.',
    });
  }

  if (figure.classification_status === 'needs_review' || figure.classification_status === 'misc_fallback') {
    issues.push({
      category: 'classification',
      severity: 'warning',
      code: 'classification_needs_review',
      field: 'primary_category',
      message: figure.classification_reason || 'تصنيف الشخصية يحتاج إلى مراجعة تحريرية.',
    });
  }

  // Bio & role completeness
  if (!figure.primary_role || figure.primary_role.trim().length < 3) {
    issues.push({
      category: 'completeness',
      severity: 'warning',
      code: 'missing_primary_role',
      field: 'primary_role',
      message: 'الاختصاص أو الصفة الرئيسية للشخصية غير محددة.',
    });
  }

  const bioLen = (figure.biography || figure.short_bio || '').trim().length;
  if (bioLen < 80) {
    issues.push({
      category: 'completeness',
      severity: 'warning',
      code: 'thin_biography',
      field: 'biography',
      message: 'السيرة التفصيلية للشخصية مختصرة وتحتاج إلى استكمال موثق.',
    });
  }

  const figureWorksCount = works.filter((w) => w.owner_type === 'figure' && w.owner_id === figure.id).length;
  if (figureWorksCount === 0 && (!figure.works || figure.works.length === 0)) {
    issues.push({
      category: 'completeness',
      severity: 'info',
      code: 'no_works',
      message: 'لا توجد أعمال أو مؤلفات مسجلة للشخصية بعد.',
    });
  }

  const sources: string[] = [];
  if (figure.source_name) sources.push(figure.source_name);
  if (figure.source_url) sources.push(figure.source_url);
  for (const r of figure.references_list || []) {
    if (r?.title) sources.push(r.title);
  }
  if (sources.length === 0) {
    issues.push({
      category: 'missing_source',
      severity: 'warning',
      code: 'no_source_ref',
      message: 'لا توجد مصادر أو مراجع داخلية موثقة لهذه الشخصية.',
    });
  }

  const level = resolveVerificationLevel({
    issues,
    hasSource: sources.length > 0,
    isVerifiedFlag: Boolean(figure.verified),
    hasSufficientContent: bioLen >= 100 && Boolean(figure.primary_role),
    completenessScore: figure.completeness_score,
  });

  return {
    id: figure.id,
    domain: 'figure',
    title: figure.full_name || 'شخصية بدون اسم',
    subtitle: [figure.primary_role, figure.nationality].filter(Boolean).join(' · ') || 'شخصية',
    status: figure.status,
    level,
    issues,
    sources: Array.from(new Set(sources)).slice(0, 5),
    confidenceLabel:
      figure.confidence_score >= 0.8
        ? 'مرتفعة'
        : figure.confidence_score >= 0.5
        ? 'متوسطة'
        : figure.confidence_score > 0
        ? 'منخفضة'
        : 'غير محددة',
    lastVerifiedAt: figure.last_enriched_at || figure.last_synced_at || figure.updated_at || null,
    rightsStatus: figure.rights_status,
    slug: figure.slug,
  };
}

/* ========================= Work Record Audit ========================= */

export function auditWorkRecord(
  work: EncyclopediaWorkRecord,
  allWorks: EncyclopediaWorkRecord[],
  poets: PoetRecord[],
  figures: FigureRecord[]
): AuditRecordResult {
  const issues: AuditIssue[] = [];
  const title = (work.title || '').trim();

  if (!title || title.length < 2 || PLACEHOLDER_TITLE_RE.test(title)) {
    issues.push({
      category: 'identity',
      severity: 'critical',
      code: 'invalid_work_title',
      field: 'title',
      message: 'عنوان العمل أو المؤلف غير صالح أو عام.',
    });
  }

  const owner =
    work.owner_type === 'poet'
      ? poets.find((p) => p.id === work.owner_id)
      : figures.find((f) => f.id === work.owner_id);
  if (!owner) {
    issues.push({
      category: 'attribution',
      severity: 'critical',
      code: 'orphan_work',
      field: 'owner_id',
      message: 'العمل غير مرتبط بملف شاعر أو شخصية موجود في الموسوعة.',
    });
  }

  const key = normalizeEncyclopediaKey(title);
  if (key.length >= 2) {
    const dup = allWorks.find(
      (other) =>
        other.id !== work.id &&
        other.owner_type === work.owner_type &&
        other.owner_id === work.owner_id &&
        normalizeEncyclopediaKey(other.title || '') === key
    );
    if (dup) {
      issues.push({
        category: 'duplicate',
        severity: 'warning',
        code: 'duplicate_work',
        field: 'title',
        message: `عمل مكرر لنفس صاحب الملف («${dup.title}»).`,
      });
    }
  }

  if (work.year_info) {
    const d = parseHistoricalDate(work.year_info);
    if (d.isFuture || d.isImpossibleYear || d.hasInvalidSlashDate) {
      issues.push({
        category: 'dates',
        severity: 'critical',
        code: 'invalid_work_year',
        field: 'year_info',
        message: `سنة صدور العمل (${work.year_info}) غير صالحة أو مستقبلية.`,
      });
    }
  }

  const sources: string[] = [];
  if (work.source_name) sources.push(work.source_name);
  if (work.source_url) sources.push(work.source_url);
  if (sources.length === 0) {
    issues.push({
      category: 'missing_source',
      severity: 'warning',
      code: 'no_source_ref',
      message: 'لا يوجد مصدر داخلي موثق لهذا العمل.',
    });
  }

  if (work.rights_status === 'permission_required' || work.rights_status === 'needs_review') {
    issues.push({
      category: 'rights',
      severity: 'warning',
      code: 'restricted_rights',
      field: 'rights_status',
      message: 'العمل يحتاج إلى إذن أو مراجعة قانونية للحقوق — يُكتفى ببياناته الببليوغرافية دون نشر النص الكامل.',
    });
  }

  const level = resolveVerificationLevel({
    issues,
    hasSource: sources.length > 0,
    isVerifiedFlag: Boolean(work.verified),
    hasSufficientContent: Boolean(title.length >= 2 && owner),
  });

  return {
    id: work.id,
    domain: 'work',
    title: title || 'عمل بدون عنوان',
    subtitle: owner ? owner.full_name : work.owner_type === 'poet' ? 'شاعر غير موجود' : 'شخصية غير موجودة',
    status: work.status,
    level,
    issues,
    sources,
    confidenceLabel: work.verified && sources.length > 0 ? 'مرتفعة' : sources.length > 0 ? 'متوسطة' : 'منخفضة',
    lastVerifiedAt: work.updated_at || work.created_at || null,
    rightsStatus: work.rights_status,
  };
}

/* ========================= Editorial Article Audit ========================= */

export function auditArticleRecord(article: Article, allArticles: Article[]): AuditRecordResult {
  const issues: AuditIssue[] = [];
  const title = (article.title || '').trim();
  const body = (article.body_text || '').trim();

  if (!title || PLACEHOLDER_TITLE_RE.test(title)) {
    issues.push({
      category: 'identity',
      severity: 'critical',
      code: 'placeholder_title',
      field: 'title',
      message: 'عنوان المقال فارغ أو غير صالح.',
    });
  }

  for (const rule of CONTAMINATION_PHRASES) {
    if (rule.pattern.test(body)) {
      issues.push({
        category: 'contamination',
        severity: 'warning',
        code: 'contaminated_text',
        field: 'body_text',
        message: rule.label,
      });
    }
  }

  const key = normalizeEncyclopediaKey(title);
  if (key.length >= 5) {
    const dup = allArticles.find(
      (other) =>
        other.id !== article.id &&
        other.kind !== 'poem' &&
        normalizeEncyclopediaKey(other.title || '') === key
    );
    if (dup) {
      issues.push({
        category: 'duplicate',
        severity: 'warning',
        code: 'duplicate_article_title',
        field: 'title',
        message: `عنوان مطابق لمادة أخرى (${dup.status === 'published' ? 'منشورة' : 'مسودة/مراجعة'}).`,
      });
    }
  }

  const sources: string[] = [];
  if (article.source_ref) sources.push(article.source_ref);
  if (article.internal_source_url) sources.push(article.internal_source_url);
  if (sources.length === 0) {
    issues.push({
      category: 'missing_source',
      severity: 'info',
      code: 'no_source_ref',
      message: 'لا يوجد مرجع داخلي مرفق (مطلوب خصوصاً للمواد التاريخية والأخبار).',
    });
  }

  const level = resolveVerificationLevel({
    issues,
    hasSource: sources.length > 0,
    isVerifiedFlag: article.status === 'published' && sources.length > 0,
    hasSufficientContent: title.length >= 5 && (body.length >= 120 || (article.excerpt || '').length >= 40),
  });

  return {
    id: article.id,
    domain: 'article',
    title: title || 'مقال بدون عنوان',
    subtitle: article.category?.name_ar || article.kind,
    status: article.status,
    level,
    issues,
    sources,
    confidenceLabel: sources.length > 0 ? 'متوسطة' : 'غير محددة',
    lastVerifiedAt: article.updated_at || article.published_at || article.created_at || null,
    rightsStatus: article.rights_status,
    slug: article.slug,
  };
}

/* ========================= Summary Builder ========================= */

export function buildAuditSummary(results: AuditRecordResult[]): AuditSummary {
  const byLevel: Record<VerificationLevel, number> = {
    verified: 0,
    partially_verified: 0,
    needs_completion: 0,
    conflicting: 0,
    needs_human_review: 0,
    unverified: 0,
    no_source: 0,
  };
  const byCategory: Record<AuditIssueCategory, number> = {
    dates: 0,
    attribution: 0,
    contamination: 0,
    classification: 0,
    duplicate: 0,
    missing_source: 0,
    completeness: 0,
    rights: 0,
    identity: 0,
  };
  let criticalCount = 0;
  let warningCount = 0;
  let readyCount = 0;

  for (const r of results) {
    byLevel[r.level] += 1;
    if (r.level === 'verified' || r.level === 'partially_verified') readyCount += 1;
    for (const issue of r.issues) {
      byCategory[issue.category] += 1;
      if (issue.severity === 'critical') criticalCount += 1;
      if (issue.severity === 'warning') warningCount += 1;
    }
  }

  return {
    total: results.length,
    byLevel,
    byCategory,
    criticalCount,
    warningCount,
    readyCount,
  };
}

/* ==================== Non-Destructive 9-Bucket Poetry & Diwan Classifier ==================== */

export function classifyPoetryOrWorkRecord(
  item: AuditRecordResult,
  bodyText = '',
  workType?: string
): ClassifiedPoetryRecord {
  const title = item.title || '';
  const issues = item.issues || [];
  const lineCount = bodyText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0).length;

  const hasDuplicate = issues.some((i) => i.category === 'duplicate');
  const hasAttributionError = issues.some(
    (i) => i.category === 'attribution' || i.code === 'poet_looks_like_performer'
  );
  const nonPoetryHit = classifyNonPoetryContamination(title, bodyText);
  const hasContamination = issues.some((i) => i.category === 'contamination');
  const hasTruncated = issues.some((i) => /truncat|short_poem|incomplete|empty_poem/i.test(i.code));

  let classification: PoetryRecordClassification = 'valid_poem';
  let reason = 'مستوفٍ لمعايير التوثيق والاتساق الأولي.';

  if (hasDuplicate) {
    classification = 'duplicate';
    reason = issues.find((i) => i.category === 'duplicate')?.message || 'تم رصد تطابق مع سجل آخر.';
  } else if (hasAttributionError) {
    classification = 'wrong_attribution';
    reason =
      issues.find((i) => i.category === 'attribution')?.message ||
      'تعارض أو ضعف في نسبة النص إلى الشاعر الصحيح.';
  } else if (nonPoetryHit) {
    classification = nonPoetryHit.kind;
    reason = nonPoetryHit.label;
  } else if (item.domain === 'work') {
    if (workType === 'diwan' || workType === 'poetry_collection') {
      classification = item.sources.length > 0 ? 'real_diwan' : 'unverifiable';
      reason =
        item.sources.length > 0
          ? 'ديوان/مجموعة شعرية مرتبطة بصاحبها مع مصدر مرجعي.'
          : 'ديوان بحاجة لمصدر توثيقي لإثبات صحته.';
    } else if (workType === 'book' || workType === 'study' || workType === 'essay' || workType === 'historical_work') {
      classification = 'book_or_study';
      reason = 'مصنّف ككتاب أو دراسة أو عمل تاريخي (ليس قصيدة).';
    } else {
      classification = item.level === 'verified' || item.level === 'partially_verified' ? 'real_diwan' : 'unverifiable';
      reason = item.sources.length > 0 ? 'عمل موثّق جزئياً ضمن سجل الأعمال.' : 'لا يتوفر مصدر كافٍ للتحقق.';
    }
  } else {
    // domain === 'poem'
    if (hasContamination) {
      classification = 'unrelated';
      reason =
        issues.find((i) => i.category === 'contamination')?.message ||
        'يحتوي نص القصيدة على عبارات أو وسوم دخيلة.';
    } else if (lineCount > 0 && lineCount <= 2) {
      classification = 'excerpt';
      reason = `مقتطف قصير جداً (${lineCount} ${lineCount === 1 ? 'سطر' : 'سطران'}) — لا يُعامل كقصيدة مكتملة تلقائياً.`;
    } else if (lineCount === 0 || hasTruncated) {
      classification = 'incomplete_poem';
      reason =
        lineCount === 0
          ? 'النص فارغ أو لم يُحفظ متن القصيدة.'
          : issues.find((i) => /truncat|short_poem|incomplete|empty_poem/i.test(i.code))?.message ||
            'القصيدة تبدو ناقصة أو مقتطعة.';
    } else if (item.level === 'no_source' || item.level === 'unverified') {
      classification = 'unverifiable';
      reason = 'لا يتوفر مصدر خارجي موثّق للتحقق الكامل من القصيدة.';
    }
  }

  return {
    id: item.id,
    domain: item.domain === 'work' ? 'work' : 'poem',
    title: item.title,
    ownerLabel: item.subtitle,
    status: item.status,
    classification,
    reason,
    auditLevel: item.level,
  };
}

export function buildPoetryAuditReport(records: ClassifiedPoetryRecord[]): Record<PoetryRecordClassification, number> {
  const counts: Record<PoetryRecordClassification, number> = {
    valid_poem: 0,
    incomplete_poem: 0,
    excerpt: 0,
    real_diwan: 0,
    book_or_study: 0,
    unrelated: 0,
    wrong_attribution: 0,
    duplicate: 0,
    unverifiable: 0,
  };
  for (const r of records) {
    counts[r.classification] += 1;
  }
  return counts;
}
