/**
 * Shared types & constants for ALMASAHA's Manual Sources Management System.
 * Allows editors/admins to manually add, manage, verify, and link external
 * sources from ANY valid http/https website URL (no closed allowlist).
 */

export const MANUAL_SOURCES_SITE_SETTINGS_KEY = 'manual_sources_v1';

export type ManualSourceType =
  | 'website'
  | 'archive'
  | 'book'
  | 'journal'
  | 'encyclopedia'
  | 'newspaper'
  | 'academic'
  | 'diwan'
  | 'official'
  | 'other';

export type ManualSourceStatus =
  | 'pending'
  | 'active'
  | 'blocked'
  | 'unreachable'
  | 'archived';

export type ManualSourceEntityType =
  | 'poet'
  | 'poem'
  | 'figure'
  | 'article'
  | 'news';

export interface ManualSourceLink {
  entityType: ManualSourceEntityType;
  entityId: string;
  entityLabel: string;
  isPrimary: boolean;
}

export interface ManualSourceRecord {
  id: string;
  name: string;
  siteUrl: string;
  pageUrl: string;
  itemTitle: string;
  author: string;
  sourceType: ManualSourceType;
  notes: string;
  accessedAt: string;
  status: ManualSourceStatus;
  isPrimary: boolean;
  httpStatus: number | null;
  lastCheckedAt: string | null;
  checkNote: string;
  links: ManualSourceLink[];
  createdAt: string;
  updatedAt: string;
}

export interface ManualSourceInput {
  name: string;
  siteUrl?: string;
  pageUrl: string;
  itemTitle?: string;
  author?: string;
  sourceType?: ManualSourceType;
  notes?: string;
  accessedAt?: string;
  status?: ManualSourceStatus;
  isPrimary?: boolean;
  links?: ManualSourceLink[];
}

export const MANUAL_SOURCE_TYPE_LABELS: Record<ManualSourceType, string> = {
  website: 'موقع إلكتروني',
  archive: 'أرشيف رقمي',
  book: 'كتاب / مرجع مطبوع',
  journal: 'مجلة / دورية',
  encyclopedia: 'موسوعة',
  newspaper: 'صحيفة',
  academic: 'بحث أكاديمي / جامعة',
  diwan: 'ديوان شعري',
  official: 'مؤسسة رسمية / اتحاد',
  other: 'مصدر آخر',
};

export const MANUAL_SOURCE_STATUS_LABELS: Record<ManualSourceStatus, string> = {
  pending: 'بانتظار التحقق',
  active: 'متاح ومؤكّد',
  blocked: 'محمي (حظر فحص آلي / 403)',
  unreachable: 'تعذّر الوصول حالياً',
  archived: 'مؤرشف',
};

export const MANUAL_SOURCE_ENTITY_LABELS: Record<ManualSourceEntityType, string> = {
  poet: 'شاعر',
  poem: 'قصيدة',
  figure: 'شخصية',
  article: 'مقال',
  news: 'خبر',
};

export function extractSiteOrigin(rawUrl: string): string {
  try {
    const parsed = new URL((rawUrl || '').trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed URLs
  }
  return '';
}

export function isValidClientHttpUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
