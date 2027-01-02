import type {
  AppRole,
  ApplicationType,
  ArticleStatus,
  ContentKind,
  EditorialDecision,
  ReactionType,
  SubmissionStatus,
  VolunteerRoleStatus,
} from '../types/database';
import { applyPageSeo } from './seo';

export function formatArabicDate(dateStr?: string | null): string {
  if (!dateStr) return 'قيد الإعداد';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return 'قيد الإعداد';
  return new Intl.DateTimeFormat('ar-IQ', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

export function slugify(text: string): string {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `item-${Date.now()}`;
}

export function sanitizeUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function getEmbedUrl(url: string, provider?: string | null): string | null {
  const safe = sanitizeUrl(url);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    if (provider === 'youtube' || parsed.hostname.includes('youtube.com') || parsed.hostname === 'youtu.be') {
      const id =
        parsed.hostname === 'youtu.be'
          ? parsed.pathname.slice(1)
          : parsed.searchParams.get('v') || parsed.pathname.split('/').pop();
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)
        ? `https://www.youtube-nocookie.com/embed/${id}`
        : null;
    }
    if (provider === 'vimeo' || parsed.hostname.includes('vimeo.com')) {
      const id = parsed.pathname.split('/').filter(Boolean).pop();
      return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function roleLabel(role?: AppRole): string {
  switch (role) {
    case 'founder':
      return 'المؤسس / المدير الأعلى';
    case 'editor_in_chief':
      return 'رئيس التحرير';
    case 'editor':
      return 'محرر';
    case 'contributor':
      return 'كاتب مساهم';
    default:
      return 'قارئ / عضو';
  }
}

export function canAccessAdmin(role?: AppRole): boolean {
  return (
    role === 'founder' ||
    role === 'editor_in_chief' ||
    role === 'editor' ||
    role === 'contributor'
  );
}

export function isEditorOrHigher(role?: AppRole): boolean {
  return role === 'founder' || role === 'editor_in_chief' || role === 'editor';
}

export function isAdminOrFounder(role?: AppRole): boolean {
  return role === 'founder' || role === 'editor_in_chief';
}

export function statusLabel(status: ArticleStatus): string {
  switch (status) {
    case 'published':
      return 'منشور';
    case 'in_review':
      return 'قيد المراجعة';
    case 'archived':
      return 'مؤرشف';
    default:
      return 'مسودة';
  }
}

export function applicationTypeLabel(type?: ApplicationType): string {
  switch (type) {
    case 'poet':
      return 'شاعر';
    case 'editor':
      return 'محرر';
    case 'volunteer':
      return 'متطوع';
    default:
      return 'كاتب';
  }
}

export function submissionStatusLabel(status: SubmissionStatus): string {
  switch (status) {
    case 'under_review':
      return 'قيد المراجعة';
    case 'needs_info':
      return 'بحاجة إلى معلومات إضافية';
    case 'approved':
      return 'مقبول';
    case 'rejected':
      return 'مرفوض';
    case 'archived':
      return 'مؤرشف';
    default:
      return 'جديد';
  }
}

export function submissionEmailStatusLabel(status?: 'pending' | 'sent' | 'failed' | null): string {
  switch (status) {
    case 'sent':
      return 'أُرسلت الرسالة';
    case 'failed':
      return 'فشل الإرسال';
    case 'pending':
      return 'بانتظار الإرسال';
    default:
      return 'لم تُرسل بعد';
  }
}

export function volunteerStatusLabel(status?: VolunteerRoleStatus): string {
  switch (status) {
    case 'active':
      return 'متطوع نشط';
    case 'inactive':
      return 'متطوع غير نشط';
    default:
      return 'غير مفعّل';
  }
}

export function editorialDecisionLabel(decision: EditorialDecision): string {
  switch (decision) {
    case 'approved':
      return 'موافقة للنشر';
    case 'changes_requested':
      return 'طلب تعديلات';
    default:
      return 'مرفوض تحريرياً';
  }
}

export function auditActionLabel(action: string): string {
  const map: Record<string, string> = {
    bootstrap_first_founder: 'تفعيل حساب المؤسس الأول',
    create_article: 'إنشاء مادة جديدة',
    update_article: 'تحديث مادة',
    change_article_status: 'تغيير حالة مادة',
    delete_article: 'حذف مادة',
    create_editorial_review: 'إضافة مراجعة تحريرية',
    save_category: 'حفظ قسم تحريري',
    delete_category: 'حذف قسم تحريري',
    ensure_core_categories: 'تجهيز الأقسام التحريرية الأساسية',
    update_user_role: 'تحديث دور مستخدم',
    revoke_role_and_verification: 'سحب الدور والتوثيق',
    update_user_restriction: 'تحديث حالة تقييد/حظر',
    moderate_comment: 'إجراء إشرافي على تعليق',
    delete_comment: 'حذف تعليق',
    resolve_report: 'معالجة بلاغ',
    review_submission: 'مراجعة طلب انضمام',
    submission_status_changed: 'تغيير حالة طلب انضمام',
    grant_writer_from_submission: 'ربط طلب كاتب ومنح صلاحية مساهم',
    grant_editor_from_submission: 'منح دور محرر من طلب انضمام',
    update_volunteer_status: 'تحديث حالة المتطوع',
    create_author: 'إضافة ملف كاتب',
    update_author: 'تحديث ملف كاتب',
    delete_author: 'حذف ملف كاتب',
    delete_media: 'حذف وسائط',
    save_podcast_show: 'حفظ برنامج بودكاست',
    delete_podcast_show: 'حذف برنامج بودكاست',
    save_podcast_episode: 'حفظ حلقة بودكاست',
    delete_podcast_episode: 'حذف حلقة بودكاست',
    toggle_podcast_episode: 'تغيير حالة نشر حلقة بودكاست',
    save_audio_work: 'حفظ عمل في الأغاني والشعر الصوتي',
    delete_audio_work: 'حذف عمل من الأغاني والشعر الصوتي',
    toggle_audio_work: 'تغيير حالة نشر عمل صوتي',
    save_video: 'حفظ مادة مرئية',
    delete_video: 'حذف مادة مرئية',
    toggle_video: 'تغيير حالة نشر مادة مرئية',
    update_site_settings: 'تحديث إعدادات الموقع',
  };
  return map[action] || action;
}

export function kindLabel(kind: ContentKind): string {
  switch (kind) {
    case 'poem':
      return 'قصيدة';
    case 'dialogue':
      return 'حوار';
    case 'investigation':
      return 'تحقيق ودراسة';
    case 'dossier':
      return 'ملف خاص';
    default:
      return 'مقال';
  }
}

export const REACTION_META: Array<{ key: ReactionType; label: string }> = [
  { key: 'like', label: 'أعجبني' },
  { key: 'inspiring', label: 'ملهم' },
  { key: 'surprising', label: 'مدهش' },
  { key: 'disagree', label: 'أختلف' },
];

export function estimateReadingTime(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

export function updateDocumentSeo(title: string, description?: string) {
  applyPageSeo({ title, description });
}

export async function shareContent(title: string, text: string, path: string): Promise<'shared' | 'copied'> {
  const url = `${window.location.origin}${path}`;
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch {
      // fallback to clipboard
    }
  }
  await navigator.clipboard.writeText(url);
  return 'copied';
}
