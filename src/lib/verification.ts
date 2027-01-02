import type {
  BadgeTargetType,
  VerificationBadgeRecord,
  VerificationBadgeType,
} from '../services/platformService';

export interface ResolveBadgeInput {
  explicitBadge?: VerificationBadgeType | null;
  targetType: BadgeTargetType;
  isFounder?: boolean;
  isEditorialBoard?: boolean;
  isIraqiPoet?: boolean;
  poetSchoolOrCountry?: string | null;
  isPublishedAuthor?: boolean;
}

/**
 * Resolves the effective verification badge for a profile.
 *
 * Priority:
 * 1. Explicit record in `verification_badges` (including `'none'` when revoked by admin).
 * 2. Safe eligibility defaults for authorized legacy & new magazine entities:
 *    - Founder / main developer -> `founder_dev`
 *    - Poets Encyclopedia entries -> `poet_iraqi` or `poet_classical`
 *    - Figures Encyclopedia entries -> `figure_verified`
 *    - Editorial Board members (`authors.is_editorial_board`) -> `editorial_board`
 *    - Approved Magazine Writers (`authors` table) -> `writer_editor`
 * 3. Ordinary reader accounts (`profile`) NEVER receive an automatic badge.
 */
export function resolveVerificationBadge(
  input: ResolveBadgeInput
): VerificationBadgeType | null {
  if (input.explicitBadge === 'none') return null;
  if (input.explicitBadge) return input.explicitBadge;

  if (input.isFounder) return 'founder_dev';

  if (input.targetType === 'poet') {
    const hint = (input.poetSchoolOrCountry || '').toLowerCase();
    if (
      input.isIraqiPoet ||
      hint.includes('شعبي') ||
      hint.includes('أبوذية') ||
      hint.includes('ابوذية') ||
      hint.includes('دارمي') ||
      hint.includes('زهيري')
    ) {
      return 'poet_iraqi';
    }
    return 'poet_classical';
  }

  if (input.targetType === 'figure') {
    return 'figure_verified';
  }

  if (input.targetType === 'author') {
    if (input.isEditorialBoard) return 'editorial_board';
    if (input.isPublishedAuthor !== false) return 'writer_editor';
  }

  // Ordinary profiles never receive automatic verification
  return null;
}

export function buildBadgeLookup(
  items: VerificationBadgeRecord[] | null | undefined
): Record<string, VerificationBadgeType> {
  const map: Record<string, VerificationBadgeType> = {};
  if (!Array.isArray(items)) return map;
  for (const b of items) {
    if (b?.target_type && b?.target_id && b?.badge_type) {
      map[`${b.target_type}:${b.target_id}`] = b.badge_type;
    }
  }
  return map;
}
