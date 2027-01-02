import { supabase } from '../lib/supabase';

export type QuoteType =
  | 'single_verse'
  | 'short_verses'
  | 'poem_excerpt'
  | 'literary_quote'
  | 'figure_saying'
  | 'selected_text';

export type VerificationBadgeType =
  | 'none'
  | 'poet_classical'
  | 'poet_iraqi'
  | 'writer_editor'
  | 'figure_verified'
  | 'founder_dev';

export type FollowTargetType = 'poet' | 'figure' | 'author';
export type BadgeTargetType = 'poet' | 'figure' | 'author' | 'profile';
export type CorrectionTargetType = 'article' | 'poem' | 'poet' | 'figure' | 'author' | 'quote';

export interface QuoteItem {
  id: string;
  quote_type: QuoteType;
  body: string;
  owner_type: FollowTargetType;
  poet_id: string | null;
  figure_id: string | null;
  author_id: string | null;
  owner_name_cache: string | null;
  source_title: string | null;
  source_url: string | null;
  context_note: string | null;
  status: 'draft' | 'in_review' | 'published' | 'archived';
  is_featured: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VerificationBadgeRecord {
  id: string;
  target_type: BadgeTargetType;
  target_id: string;
  badge_type: VerificationBadgeType;
  note: string | null;
  granted_at: string;
  updated_at: string;
}

export interface CorrectionSuggestionItem {
  id: string;
  target_type: CorrectionTargetType;
  target_id: string;
  target_title: string | null;
  target_slug: string | null;
  field_name: string;
  current_text: string | null;
  suggested_text: string;
  reason: string | null;
  source_url: string | null;
  submitter_name: string | null;
  submitter_email: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by: string | null;
  reviewed_at: string | null;
  reviewer_note: string | null;
  applied_at: string | null;
  email_sent: boolean;
  created_at: string;
}

export interface MediaPostItem {
  id: string;
  title: string;
  caption: string | null;
  media_type: 'image' | 'video';
  media_url: string;
  thumbnail_url: string | null;
  alt_text: string | null;
  source_credit: string | null;
  display_order: number;
  article_id: string | null;
  poet_id: string | null;
  figure_id: string | null;
  author_id: string | null;
  status: 'draft' | 'published' | 'archived';
  is_featured: boolean;
  published_at: string | null;
  created_at: string;
}

export interface ProfileFollowItem {
  id: string;
  target_type: FollowTargetType;
  target_id: string;
  created_at: string;
}

export const QUOTE_TYPE_LABELS: Record<QuoteType, string> = {
  single_verse: 'بيت شعري',
  short_verses: 'أبيات مختارة',
  poem_excerpt: 'مقطع شعري قصير',
  literary_quote: 'اقتباس أدبي',
  figure_saying: 'مقولة شخصية',
  selected_text: 'نص مختار',
};

export const BADGE_LABELS: Record<VerificationBadgeType, string> = {
  none: 'بدون توثيق',
  poet_classical: 'شاعر فصيح موثّق',
  poet_iraqi: 'شاعر شعبي عراقي موثّق',
  writer_editor: 'كاتب أو محرر موثّق',
  figure_verified: 'شخصية موثّقة',
  founder_dev: 'مؤسس ومطوّر المجلة',
};

async function authHeaders(): Promise<Record<string, string>> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) h.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Public request
  }
  return h;
}

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('استجابة غير متوقعة من الخادم.');
  }
}

/* ==================== QUOTES ==================== */

export async function fetchQuotes(params: {
  includeAll?: boolean;
  ownerType?: FollowTargetType;
  poetId?: string;
  figureId?: string;
  authorId?: string;
  featured?: boolean;
  limit?: number;
} = {}): Promise<{ ok: boolean; schemaReady: boolean; items: QuoteItem[]; message?: string }> {
  const qs = new URLSearchParams();
  if (params.includeAll) qs.set('includeAll', 'true');
  if (params.ownerType) qs.set('ownerType', params.ownerType);
  if (params.poetId) qs.set('poetId', params.poetId);
  if (params.figureId) qs.set('figureId', params.figureId);
  if (params.authorId) qs.set('authorId', params.authorId);
  if (params.featured) qs.set('featured', 'true');
  if (params.limit) qs.set('limit', String(params.limit));

  const res = await fetch(`/api/quotes?${qs.toString()}`, {
    headers: params.includeAll ? await authHeaders() : undefined,
  });
  return parseJson(res);
}

export async function createQuote(payload: Partial<QuoteItem>): Promise<{ ok: boolean; item?: QuoteItem; error?: string }> {
  const res = await fetch('/api/quotes', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export async function updateQuote(id: string, payload: Partial<QuoteItem>): Promise<{ ok: boolean; item?: QuoteItem; error?: string }> {
  const res = await fetch(`/api/quotes/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export async function deleteQuote(id: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`/api/quotes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  return parseJson(res);
}

/* ==================== PROFILE FOLLOWS ==================== */

export async function fetchFollowSummary(
  targetType: FollowTargetType,
  ids: string[]
): Promise<{ ok: boolean; schemaReady: boolean; counts: Record<string, number>; following: string[] }> {
  if (ids.length === 0) return { ok: true, schemaReady: true, counts: {}, following: [] };
  const qs = new URLSearchParams({ targetType, ids: ids.join(',') });
  const res = await fetch(`/api/follows/summary?${qs.toString()}`, {
    headers: await authHeaders(),
  });
  return parseJson(res);
}

export async function fetchMyProfileFollows(): Promise<{ ok: boolean; schemaReady: boolean; items: ProfileFollowItem[] }> {
  const res = await fetch('/api/follows/mine', {
    headers: await authHeaders(),
  });
  return parseJson(res);
}

export async function toggleProfileFollow(
  targetType: FollowTargetType,
  targetId: string
): Promise<{ ok: boolean; following?: boolean; followerCount?: number; error?: string }> {
  const res = await fetch('/api/follows/toggle', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ targetType, targetId }),
  });
  return parseJson(res);
}

/* ==================== VERIFICATION BADGES ==================== */

export async function fetchVerificationBadges(
  targetType?: BadgeTargetType,
  ids?: string[]
): Promise<{ ok: boolean; schemaReady: boolean; items: VerificationBadgeRecord[] }> {
  const qs = new URLSearchParams();
  if (targetType) qs.set('targetType', targetType);
  if (ids && ids.length > 0) qs.set('ids', ids.join(','));
  const res = await fetch(`/api/verification?${qs.toString()}`);
  return parseJson(res);
}

export async function setVerificationBadge(payload: {
  targetType: BadgeTargetType;
  targetId: string;
  badgeType: VerificationBadgeType;
  note?: string;
}): Promise<{ ok: boolean; item?: VerificationBadgeRecord; error?: string }> {
  const res = await fetch('/api/verification/set', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

/* ==================== CORRECTION SUGGESTIONS ==================== */

export async function submitCorrectionSuggestion(payload: {
  target_type: CorrectionTargetType;
  target_id: string;
  target_title?: string;
  target_slug?: string;
  field_name: string;
  current_text?: string;
  suggested_text: string;
  reason?: string;
  source_url?: string;
  submitter_name?: string;
  submitter_email?: string;
}): Promise<{ ok: boolean; id?: string; emailSent?: boolean; message?: string; error?: string }> {
  const res = await fetch('/api/corrections', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export async function fetchCorrectionSuggestions(
  status?: 'pending' | 'approved' | 'rejected'
): Promise<{ ok: boolean; schemaReady: boolean; items: CorrectionSuggestionItem[]; message?: string }> {
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  const res = await fetch(`/api/corrections?${qs.toString()}`, {
    headers: await authHeaders(),
  });
  return parseJson(res);
}

export async function reviewCorrectionSuggestion(
  id: string,
  payload: { decision: 'approved' | 'rejected'; reviewerNote?: string; applyToTarget?: boolean }
): Promise<{ ok: boolean; item?: CorrectionSuggestionItem; applied?: boolean; notice?: string | null; error?: string }> {
  const res = await fetch(`/api/corrections/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

/* ==================== CURATED MEDIA POSTS ==================== */

export async function fetchMediaPosts(params: {
  includeAll?: boolean;
  articleId?: string;
  poetId?: string;
  figureId?: string;
  authorId?: string;
  limit?: number;
} = {}): Promise<{ ok: boolean; schemaReady: boolean; items: MediaPostItem[]; message?: string }> {
  const qs = new URLSearchParams();
  if (params.includeAll) qs.set('includeAll', 'true');
  if (params.articleId) qs.set('articleId', params.articleId);
  if (params.poetId) qs.set('poetId', params.poetId);
  if (params.figureId) qs.set('figureId', params.figureId);
  if (params.authorId) qs.set('authorId', params.authorId);
  if (params.limit) qs.set('limit', String(params.limit));
  const res = await fetch(`/api/media-posts?${qs.toString()}`, {
    headers: params.includeAll ? await authHeaders() : undefined,
  });
  return parseJson(res);
}

export async function createMediaPost(payload: Partial<MediaPostItem>): Promise<{ ok: boolean; item?: MediaPostItem; error?: string }> {
  const res = await fetch('/api/media-posts', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export async function updateMediaPost(id: string, payload: Partial<MediaPostItem>): Promise<{ ok: boolean; item?: MediaPostItem; error?: string }> {
  const res = await fetch(`/api/media-posts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: await authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJson(res);
}

export async function deleteMediaPost(id: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`/api/media-posts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  return parseJson(res);
}

export async function reorderMediaPosts(orderedIds: string[]): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('/api/media-posts/reorder', {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ orderedIds }),
  });
  return parseJson(res);
}
