/**
 * Real Arabic Archive & Semantic Similarity Deduplication Engine
 * for ALMASAHA AI Editorial Production Studio.
 *
 * Compares candidate topics/titles/summaries against:
 *   - All existing Supabase `articles` (published, drafts, in_review, archived)
 *   - Existing batch items already produced in the studio
 *
 * Combines normalized Arabic token overlap (title & full idea/summary),
 * and character bigram cosine similarity for a transparent 0..100 score.
 */

import type { DuplicateCheckMatch, DuplicateCheckResult } from '../../../src/lib/mediaStudioTypes.ts';

const AR_STOPWORDS = new Set([
  'في', 'من', 'على', 'إلى', 'الى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'الذي',
  'التي', 'الذين', 'كان', 'كانت', 'يكون', 'تكون', 'قد', 'لقد', 'بين', 'حول', 'عند',
  'بعد', 'قبل', 'حتى', 'منذ', 'خلال', 'ضد', 'نحو', 'فوق', 'تحت', 'او', 'أو', 'ثم',
  'لكن', 'بل', 'كما', 'لان', 'لأن', 'إن', 'أن', 'ما', 'لا', 'لم', 'لن', 'هل', 'كل',
  'بعض', 'غير', 'دون', 'نحن', 'أنت', 'هو', 'هي', 'هم', 'هن', 'يا', 'مقال', 'دراسة',
  'قراءة', 'تحليل', 'حوار', 'ملف', 'تأملات', 'حكاية', 'قصة',
]);

export function normalizeArabicForDedup(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0600-\u06FFa-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractMeaningfulTokens(raw: string): Set<string> {
  const norm = normalizeArabicForDedup(raw);
  const out = new Set<string>();
  for (const w of norm.split(' ')) {
    const stripped = w.startsWith('ال') && w.length > 4 ? w.slice(2) : w;
    if (stripped.length >= 3 && !AR_STOPWORDS.has(w) && !AR_STOPWORDS.has(stripped)) {
      out.add(stripped);
    }
  }
  return out;
}

function buildBigramVector(raw: string): Map<string, number> {
  const norm = normalizeArabicForDedup(raw).replace(/\s+/g, ' ');
  const map = new Map<string, number>();
  for (let i = 0; i < norm.length - 1; i += 1) {
    const bg = norm.slice(i, i + 2);
    if (bg.trim().length === 2) {
      map.set(bg, (map.get(bg) || 0) + 1);
    }
  }
  return map;
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const [k, v] of a) {
    magA += v * v;
    const bv = b.get(k);
    if (bv) dot += v * bv;
  }
  for (const v of b.values()) magB += v * v;
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

function detailedSimilarity(
  a: { title: string; summary?: string },
  b: { title: string; summary?: string }
): { score: number; titleJaccard: number; ideaJaccard: number; sharedTerms: string[] } {
  const titleA = normalizeArabicForDedup(a.title);
  const titleB = normalizeArabicForDedup(b.title);
  if (!titleA || !titleB) return { score: 0, titleJaccard: 0, ideaJaccard: 0, sharedTerms: [] };
  if (titleA === titleB) {
    return {
      score: 100,
      titleJaccard: 1,
      ideaJaccard: 1,
      sharedTerms: Array.from(extractMeaningfulTokens(a.title)).slice(0, 6),
    };
  }

  const tokTitleA = extractMeaningfulTokens(a.title);
  const tokTitleB = extractMeaningfulTokens(b.title);
  let titleInter = 0;
  for (const t of tokTitleA) if (tokTitleB.has(t)) titleInter += 1;
  const titleUnion = new Set([...tokTitleA, ...tokTitleB]).size;
  const titleJaccard = titleUnion > 0 ? titleInter / titleUnion : 0;

  const bodyTokensA = extractMeaningfulTokens(`${a.title} ${a.summary || ''}`);
  const bodyTokensB = extractMeaningfulTokens(`${b.title} ${b.summary || ''}`);
  const sharedTerms: string[] = [];
  for (const t of bodyTokensA) {
    if (bodyTokensB.has(t)) sharedTerms.push(t);
  }
  const bodyUnion = new Set([...bodyTokensA, ...bodyTokensB]).size;
  const ideaJaccard = bodyUnion > 0 ? sharedTerms.length / bodyUnion : 0;

  const bgSim = cosineSimilarity(
    buildBigramVector(`${a.title} ${(a.summary || '').slice(0, 260)}`),
    buildBigramVector(`${b.title} ${(b.summary || '').slice(0, 260)}`)
  );

  // Give higher weight to idea/summary similarity when the user supplies a summary
  const hasSummary = Boolean((a.summary || '').trim());
  const score = hasSummary
    ? Math.round((titleJaccard * 0.35 + ideaJaccard * 0.4 + bgSim * 0.25) * 100)
    : Math.round((titleJaccard * 0.5 + ideaJaccard * 0.25 + bgSim * 0.25) * 100);

  return {
    score: Math.max(0, Math.min(100, score)),
    titleJaccard,
    ideaJaccard,
    sharedTerms: sharedTerms.slice(0, 5),
  };
}

export function computeSemanticSimilarity(
  a: { title: string; summary?: string },
  b: { title: string; summary?: string }
): number {
  return detailedSimilarity(a, b).score;
}

export interface ArchiveReferenceItem {
  id: string;
  title: string;
  summary?: string;
  status: string;
}

export function checkTopicAgainstArchive(
  candidate: { title: string; summary?: string },
  archive: ArchiveReferenceItem[],
  threshold = 62,
  opts?: { archiveWarning?: string | null }
): DuplicateCheckResult {
  const checkedAt = new Date().toISOString();
  const archiveWarning = opts?.archiveWarning || null;

  if (!Array.isArray(archive) || archive.length === 0) {
    return {
      isDuplicate: false,
      highestScore: 0,
      matches: [],
      checkedArchiveCount: 0,
      checkedAt,
      archiveEmpty: true,
      archiveWarning,
      message: archiveWarning
        ? `تعذّر الوصول إلى أرشيف قاعدة البيانات حالياً (${archiveWarning}). يمكنك متابعة التخطيط أو إعادة المحاولة.`
        : 'لا توجد مقالات سابقة في الأرشيف للمقارنة حالياً — يمكنك متابعة الإنتاج بأمان.',
    };
  }

  const matches: DuplicateCheckMatch[] = [];
  const minDisplayScore = Math.max(28, threshold - 28);

  for (const existing of archive) {
    const sim = detailedSimilarity(candidate, existing);
    if (sim.score >= minDisplayScore) {
      const termsHint =
        sim.sharedTerms.length > 0 ? ` (محاور مشتركة: ${sim.sharedTerms.slice(0, 4).join('، ')})` : '';
      let reason: string;
      if (sim.score >= 85) {
        reason = `تطابق شبه كامل في العنوان أو الفكرة${termsHint}`;
      } else if (sim.score >= threshold) {
        reason =
          sim.ideaJaccard > sim.titleJaccard
            ? `تشابه دلالي مرتفع في الفكرة والزاوية التحريرية${termsHint}`
            : `تشابه مرتفع في العنوان والمحور الموضوعي${termsHint}`;
      } else {
        reason = `تشابه موضوعي جزئي مع مادة سابقة${termsHint}`;
      }
      matches.push({
        id: existing.id,
        title: existing.title,
        status: existing.status,
        similarityScore: sim.score,
        reason,
      });
    }
  }

  matches.sort((a, b) => b.similarityScore - a.similarityScore);
  const highestScore = matches[0]?.similarityScore ?? 0;
  const isDuplicate = highestScore >= threshold;

  return {
    isDuplicate,
    highestScore,
    matches: matches.slice(0, 6),
    checkedArchiveCount: archive.length,
    checkedAt,
    archiveEmpty: false,
    archiveWarning,
    message: isDuplicate
      ? `تم رصد تشابه مرتفع (${highestScore}%) مع مواد سابقة — يُنصح بتعديل الزاوية أو العنوان قبل التوليد.`
      : matches.length > 0
      ? `لا يوجد تكرار جوهري (أعلى تشابه ${highestScore}%) — يمكنك متابعة الإنتاج مع مراعاة التمايز في الزاوية.`
      : 'موضوع جديد ومتميز ولا يشبه أي مادة في الأرشيف — يمكنك متابعة الإنتاج.',
  };
}
