/**
 * Real Arabic Archive & Semantic Similarity Deduplication Engine
 * for ALMASAHA AI Editorial Production Studio.
 *
 * Compares candidate topics/titles/summaries against:
 *   - All existing Supabase `articles` (published, drafts, in_review, archived)
 *   - Existing batch items already produced in the studio
 *
 * Combines normalized Arabic token overlap (Jaccard), key-term containment,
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

export function computeSemanticSimilarity(
  a: { title: string; summary?: string },
  b: { title: string; summary?: string }
): number {
  const titleA = normalizeArabicForDedup(a.title);
  const titleB = normalizeArabicForDedup(b.title);
  if (!titleA || !titleB) return 0;
  if (titleA === titleB) return 100;

  const tokTitleA = extractMeaningfulTokens(a.title);
  const tokTitleB = extractMeaningfulTokens(b.title);
  let titleInter = 0;
  for (const t of tokTitleA) if (tokTitleB.has(t)) titleInter += 1;
  const titleUnion = new Set([...tokTitleA, ...tokTitleB]).size;
  const titleJaccard = titleUnion > 0 ? titleInter / titleUnion : 0;

  const bodyTokensA = extractMeaningfulTokens(`${a.title} ${a.summary || ''}`);
  const bodyTokensB = extractMeaningfulTokens(`${b.title} ${b.summary || ''}`);
  let bodyInter = 0;
  for (const t of bodyTokensA) if (bodyTokensB.has(t)) bodyInter += 1;
  const bodyUnion = new Set([...bodyTokensA, ...bodyTokensB]).size;
  const bodyJaccard = bodyUnion > 0 ? bodyInter / bodyUnion : 0;

  const bgSim = cosineSimilarity(
    buildBigramVector(`${a.title} ${(a.summary || '').slice(0, 200)}`),
    buildBigramVector(`${b.title} ${(b.summary || '').slice(0, 200)}`)
  );

  const score = Math.round((titleJaccard * 0.5 + bodyJaccard * 0.25 + bgSim * 0.25) * 100);
  return Math.max(0, Math.min(100, score));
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
  threshold = 62
): DuplicateCheckResult {
  const matches: DuplicateCheckMatch[] = [];

  for (const existing of archive) {
    const score = computeSemanticSimilarity(candidate, existing);
    if (score >= Math.max(30, threshold - 25)) {
      matches.push({
        id: existing.id,
        title: existing.title,
        status: existing.status,
        similarityScore: score,
        reason:
          score >= 85
            ? 'تطابق شبه كامل في العنوان أو الفكرة'
            : score >= threshold
            ? 'تشابه دلالي مرتفع — يُنصح بتغيير الموضوع أو توضيح زاوية مختلفة'
            : 'تشابه موضوعي جزئي مع مادة سابقة في الأرشيف',
      });
    }
  }

  matches.sort((a, b) => b.similarityScore - a.similarityScore);
  const highestScore = matches[0]?.similarityScore ?? 0;

  return {
    isDuplicate: highestScore >= threshold,
    highestScore,
    matches: matches.slice(0, 5),
    checkedArchiveCount: archive.length,
    checkedAt: new Date().toISOString(),
  };
}
