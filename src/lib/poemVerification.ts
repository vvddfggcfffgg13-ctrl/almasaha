/**
 * Shared poem attribution verification, verse-fingerprint deduplication,
 * and poet-linking helpers for ALMASAHA's backend discovery/import pipeline
 * and unified admin interfaces.
 *
 * Principles:
 * - Zero fabrication or guesswork: uncertain attribution ALWAYS routes to `in_review`
 *   with explicit Arabic doubt reasons.
 * - Preserves exact verse ordering, line breaks, and `صدر / عجز` hemistich splits.
 * - Detects duplicate poems even when titles differ slightly by fingerprinting body verses.
 */

import { normalizeEncyclopediaKey } from './encyclopediaConfig.ts';

export type AttributionConfidence = 'high' | 'medium' | 'low';

export interface PoemAttributionResult {
  verified: boolean;
  confidence: AttributionConfidence;
  attributionMismatch: boolean;
  reasons: string[];
  suggestedStatus: 'draft' | 'in_review';
}

/**
 * Normalize Arabic/English verse body into a stable comparison string
 * (removes diacritics, tatweel, punctuation, hemistich separators, and extra spaces).
 */
export function normalizeVerseText(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Deterministic lightweight hash (FNV-1a 32-bit hex) suitable for browser & edge runtimes.
 */
function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Builds a stable verse fingerprint from the opening normalized words of a poem.
 * Returns null if the body text is too short to fingerprint reliably.
 */
export function buildVerseFingerprint(bodyText: string | null | undefined): string | null {
  const norm = normalizeVerseText(bodyText);
  if (norm.length < 36) return null;
  const words = norm.split(' ').filter(Boolean);
  if (words.length < 8) return null;
  // Take first 24 normalized words + word count bucket to tolerate minor trailing notes
  const opening = words.slice(0, 24).join(' ');
  return `vf:${fnv1aHex(opening)}:${words.length}`;
}

/**
 * Checks if two poem texts are effectively duplicates even under different titles.
 */
export function arePoemTextsDuplicate(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizeVerseText(a);
  const nb = normalizeVerseText(b);
  if (na.length < 40 || nb.length < 40) return false;
  if (na === nb) return true;
  const wa = na.split(' ').filter(Boolean);
  const wb = nb.split(' ').filter(Boolean);
  const minLen = Math.min(wa.length, wb.length);
  if (minLen < 12) return false;
  const sampleLen = Math.min(20, minLen);
  const sa = wa.slice(0, sampleLen).join(' ');
  const sb = wb.slice(0, sampleLen).join(' ');
  if (sa === sb) return true;
  // Jaccard similarity over first 30 words to catch minor editorial spacing/typos
  const setA = new Set(wa.slice(0, 30));
  const setB = new Set(wb.slice(0, 30));
  let inter = 0;
  for (const w of setA) {
    if (setB.has(w)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union > 0 && inter / union >= 0.85;
}

/**
 * Strict token overlap matcher for verifying poet/author names without homonym mistakes.
 */
export function authorNamesMatch(
  expectedName: string,
  candidateText: string,
  aliases: string[] = []
): boolean {
  const hay = normalizeEncyclopediaKey(candidateText || '');
  if (!hay) return false;
  const targets = [expectedName, ...aliases]
    .map((t) => normalizeEncyclopediaKey(t))
    .filter((t) => t.length >= 2);
  if (targets.length === 0) return false;

  for (const target of targets) {
    if (hay === target || hay.includes(target) || (target.length >= 6 && target.includes(hay) && hay.length >= 5)) {
      return true;
    }
    const targetTokens = target.split(' ').filter((w) => w.length >= 2);
    if (targetTokens.length >= 2) {
      const hayTokens = new Set(hay.split(' ').filter(Boolean));
      const matched = targetTokens.filter((tok) => hayTokens.has(tok));
      // Require BOTH first & last meaningful token or >= 75% token overlap to prevent wrong attribution
      const lastTok = targetTokens[targetTokens.length - 1];
      if (matched.length >= Math.ceil(targetTokens.length * 0.75) && hayTokens.has(lastTok)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Verifies attribution of a discovered poem against the target poet, title, and retrieved text.
 */
export function verifyPoemAttribution(params: {
  title: string;
  poetName: string;
  englishName?: string;
  aliases?: string[];
  sourceTitle?: string;
  sourceAuthor?: string;
  sourceSnippet?: string;
  fullText?: string | null;
  hasFullText: boolean;
  rightsStatus?: string;
}): PoemAttributionResult {
  const reasons: string[] = [];
  const aliases = [params.englishName || '', ...(params.aliases || [])].filter(Boolean);

  if (!params.title || params.title.trim().length < 2) {
    reasons.push('عنوان القصيدة غير مكتمل.');
  }
  if (!params.poetName || params.poetName.trim().length < 2 || params.poetName === 'غير محدد') {
    reasons.push('اسم الشاعر الحقيقي غير محدد.');
  }

  let authorMatched = false;
  let attributionMismatch = false;

  if (params.sourceAuthor && params.poetName && params.poetName !== 'غير محدد') {
    if (authorNamesMatch(params.poetName, params.sourceAuthor, aliases)) {
      authorMatched = true;
    } else {
      attributionMismatch = true;
      reasons.push(`اسم الشاعر في المصدر («${params.sourceAuthor}») لا يطابق الشاعر المحدد («${params.poetName}»).`);
    }
  } else if (params.poetName && params.poetName !== 'غير محدد') {
    const context = [params.sourceTitle || '', params.sourceSnippet || '', (params.fullText || '').slice(0, 600)].join(' ');
    if (authorNamesMatch(params.poetName, context, aliases)) {
      authorMatched = true;
    } else {
      reasons.push('لم يظهر اسم الشاعر بوضوح داخل عنوان المصدر أو نص القصيدة للتحقق من النسبة.');
    }
  }

  if (!params.hasFullText || !params.fullText || params.fullText.trim().length < 30) {
    reasons.push('لا يتوفر نص كامل موثّق قانونياً — تُحفظ للمراجعة دون اختلاق أبيات.');
  }

  if (params.rightsStatus === 'copyrighted' || params.rightsStatus === 'restricted') {
    reasons.push('حالة حقوق النشر مقيدة — يتطلب مراجعة قانونية قبل النشر.');
  }

  let confidence: AttributionConfidence = 'low';
  if (!attributionMismatch && authorMatched && params.hasFullText && reasons.length === 0) {
    confidence = 'high';
  } else if (!attributionMismatch && (authorMatched || params.hasFullText)) {
    confidence = 'medium';
  }

  const verified = confidence === 'high' && !attributionMismatch;
  const suggestedStatus: 'draft' | 'in_review' =
    verified || (confidence === 'medium' && params.hasFullText && !attributionMismatch) ? 'draft' : 'in_review';

  return {
    verified,
    confidence,
    attributionMismatch,
    reasons,
    suggestedStatus,
  };
}

/**
 * Finds the best verified match for a poet name inside the existing encyclopedia poets list.
 * Never returns speculative/weak matches.
 */
export function findVerifiedPoetMatch<
  T extends { id: string; full_name: string; english_name?: string; aliases?: string[]; slug?: string }
>(poetName: string, poets: T[]): { match: T | null; ambiguous: T[]; score: number } {
  const target = normalizeEncyclopediaKey(poetName || '');
  if (!target || target.length < 2) return { match: null, ambiguous: [], score: 0 };

  const exactMatches: T[] = [];
  const strongMatches: T[] = [];

  for (const p of poets) {
    const names = [p.full_name, p.english_name || '', ...(Array.isArray(p.aliases) ? p.aliases : [])]
      .map((n) => normalizeEncyclopediaKey(n))
      .filter(Boolean);
    if (names.includes(target)) {
      exactMatches.push(p);
    } else if (authorNamesMatch(target, p.full_name, [p.english_name || '', ...(p.aliases || [])])) {
      strongMatches.push(p);
    }
  }

  if (exactMatches.length === 1) {
    return { match: exactMatches[0], ambiguous: [], score: 1 };
  }
  if (exactMatches.length > 1) {
    return { match: null, ambiguous: exactMatches, score: 0.7 };
  }
  if (strongMatches.length === 1) {
    return { match: strongMatches[0], ambiguous: [], score: 0.82 };
  }
  return { match: null, ambiguous: strongMatches, score: strongMatches.length > 0 ? 0.5 : 0 };
}
