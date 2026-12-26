import type { AppRole, ArticleStatus, ContentKind, ReactionType } from '../types/database';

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
  document.title = title.includes('المساحة') ? title : `${title} | المساحة`;
  if (description) {
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute('content', description);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', description);
  }
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', document.title);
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
