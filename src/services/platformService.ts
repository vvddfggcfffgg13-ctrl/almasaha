import { supabase } from '../lib/supabase';
import { invalidatePublicContentCache } from './contentService';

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
  | 'editorial_board'
  | 'figure_verified'
  | 'founder_dev'
  | 'member_verified';

export type FollowTargetType = 'poet' | 'figure' | 'author' | 'profile';
export type BadgeTargetType = 'poet' | 'figure' | 'author' | 'profile';
export type CorrectionTargetType = 'article' | 'poem' | 'poet' | 'figure' | 'author' | 'quote';

export interface QuoteItem {
  id: string;
  quote_type: QuoteType;
  body: string;
  owner_type: 'poet' | 'figure' | 'author';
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

export type MediaPostType = 'image' | 'video' | 'audio' | 'document';

export interface MediaPostItem {
  id: string;
  title: string;
  caption: string | null;
  media_type: MediaPostType;
  media_subtype?: string | null;
  media_url: string;
  thumbnail_url: string | null;
  alt_text: string | null;
  source_credit: string | null;
  creator_credit?: string | null;
  media_date?: string | null;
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

export const MEDIA_TYPE_LABELS: Record<MediaPostType, string> = {
  image: 'صورة',
  video: 'فيديو',
  audio: 'تسجيل صوتي',
  document: 'وثيقة / ملف',
};

export const MEDIA_SUBTYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'بدون تصنيف فرعي' },
  { value: 'personal_photo', label: 'صورة شخصية' },
  { value: 'historical_photo', label: 'صورة تاريخية' },
  { value: 'rare_photo', label: 'صورة نادرة' },
  { value: 'video_interview', label: 'مقابلة مرئية' },
  { value: 'tv_interview', label: 'لقاء تلفزيوني' },
  { value: 'documentary', label: 'وثائقي' },
  { value: 'audio_recording', label: 'تسجيل صوتي / إلقاء' },
  { value: 'press_material', label: 'مادة صحفية وإعلامية' },
  { value: 'historical_document', label: 'وثيقة تاريخية أو مخطوطة' },
];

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
  poet_classical: 'شاعر موثّق',
  poet_iraqi: 'شاعر شعبي عراقي موثّق',
  writer_editor: 'كاتب معتمد في المساحة',
  editorial_board: 'عضو هيئة التحرير',
  figure_verified: 'شخصية موثّقة',
  founder_dev: 'المؤسس والمطوّر الرئيسي',
  member_verified: 'عضو موثّق',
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

function isMissingRelationError(err: unknown): boolean {
  const msg = String((err as { message?: string; code?: string } | null)?.message || '').toLowerCase();
  const code = String((err as { code?: string } | null)?.code || '').toUpperCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

async function fetchFollowSummaryFromSupabase(
  targetType: FollowTargetType,
  ids: string[]
): Promise<{ ok: boolean; schemaReady: boolean; counts: Record<string, number>; following: string[] }> {
  if (!supabase) return { ok: true, schemaReady: false, counts: {}, following: [] };
  const counts: Record<string, number> = {};
  const following: string[] = [];

  const [{ data: countRows, error: rpcErr }, { data: authData }] = await Promise.all([
    supabase.rpc('get_profile_follower_counts', {
      p_target_type: targetType,
      p_target_ids: ids,
    }),
    supabase.auth.getUser(),
  ]);

  if (rpcErr && isMissingRelationError(rpcErr)) {
    // Graceful fallback to legacy author_follows only when profile_follows is absent
    if (targetType === 'author') {
      const [{ data: rows, error: rowsErr }, { data: authLegacy }] = await Promise.all([
        supabase.from('author_follows').select('author_id, user_id').in('author_id', ids),
        supabase.auth.getUser(),
      ]);
      if (rowsErr) {
        return { ok: true, schemaReady: !isMissingRelationError(rowsErr), counts: {}, following: [] };
      }
      const uid = authLegacy?.user?.id || null;
      for (const r of (rows || []) as Array<{ author_id: string; user_id: string }>) {
        counts[r.author_id] = (counts[r.author_id] || 0) + 1;
        if (uid && r.user_id === uid && !following.includes(r.author_id)) {
          following.push(r.author_id);
        }
      }
      return { ok: true, schemaReady: true, counts, following };
    }
    return { ok: true, schemaReady: false, counts: {}, following: [] };
  }

  for (const r of (countRows || []) as Array<{ target_id: string; follower_count: number }>) {
    counts[r.target_id] = Number(r.follower_count) || 0;
  }

  const uid = authData?.user?.id || null;
  if (uid) {
    const { data: myRows, error: myErr } = await supabase
      .from('profile_follows')
      .select('target_id')
      .eq('user_id', uid)
      .eq('target_type', targetType)
      .in('target_id', ids);
    if (!myErr) {
      for (const r of (myRows || []) as Array<{ target_id: string }>) {
        if (!following.includes(r.target_id)) following.push(r.target_id);
      }
    }
  }
  return { ok: true, schemaReady: true, counts, following };
}

export async function fetchFollowSummary(
  targetType: FollowTargetType,
  ids: string[]
): Promise<{ ok: boolean; schemaReady: boolean; counts: Record<string, number>; following: string[] }> {
  if (ids.length === 0) return { ok: true, schemaReady: true, counts: {}, following: [] };
  try {
    const qs = new URLSearchParams({ targetType, ids: ids.join(',') });
    const res = await fetch(`/api/follows/summary?${qs.toString()}`, {
      headers: await authHeaders(),
    });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const parsed = (await res.json()) as {
        ok: boolean;
        schemaReady: boolean;
        counts: Record<string, number>;
        following: string[];
      };
      if (parsed.ok) return parsed;
    }
  } catch {
    // Fall through to direct Supabase client query
  }
  return fetchFollowSummaryFromSupabase(targetType, ids);
}

export async function fetchMyProfileFollows(): Promise<{ ok: boolean; schemaReady: boolean; items: ProfileFollowItem[] }> {
  try {
    const res = await fetch('/api/follows/mine', {
      headers: await authHeaders(),
    });
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const parsed = (await res.json()) as { ok: boolean; schemaReady: boolean; items: ProfileFollowItem[] };
      if (parsed.ok) return parsed;
    }
  } catch {
    // Fall through to direct Supabase client query
  }
  if (!supabase) return { ok: true, schemaReady: false, items: [] };
  const { data: authData } = await supabase.auth.getUser();
  const uid = authData?.user?.id;
  if (!uid) return { ok: true, schemaReady: true, items: [] };
  const { data, error } = await supabase
    .from('profile_follows')
    .select('id,target_type,target_id,created_at')
    .eq('user_id', uid)
    .order('created_at', { ascending: false });
  if (error) {
    return { ok: true, schemaReady: !isMissingRelationError(error), items: [] };
  }
  return { ok: true, schemaReady: true, items: (data || []) as ProfileFollowItem[] };
}

async function toggleProfileFollowDirect(
  targetType: FollowTargetType,
  targetId: string
): Promise<{ ok: boolean; following?: boolean; followerCount?: number; error?: string }> {
  if (!supabase) return { ok: false, error: 'تعذّر الاتصال بقاعدة البيانات.' };
  const { data: authData } = await supabase.auth.getUser();
  const uid = authData?.user?.id;
  if (!uid) return { ok: false, error: 'يرجى تسجيل الدخول أولاً لمتابعة هذا الملف.' };
  if (targetType === 'profile' && targetId === uid) {
    return { ok: false, error: 'لا يمكنك متابعة حسابك الشخصي.' };
  }

  const { data: existing, error: chkErr } = await supabase
    .from('profile_follows')
    .select('id')
    .eq('user_id', uid)
    .eq('target_type', targetType)
    .eq('target_id', targetId)
    .maybeSingle();

  if (chkErr) {
    if (isMissingRelationError(chkErr)) {
      if (targetType === 'author') {
        const { data: legacyExisting, error: legErr } = await supabase
          .from('author_follows')
          .select('id')
          .eq('user_id', uid)
          .eq('author_id', targetId)
          .maybeSingle();
        if (legErr) return { ok: false, error: 'تعذّر التحقق من حالة المتابعة حالياً.' };
        let following = false;
        if (legacyExisting?.id) {
          const { error: delErr } = await supabase.from('author_follows').delete().eq('id', legacyExisting.id);
          if (delErr) return { ok: false, error: 'تعذّر إلغاء المتابعة حالياً.' };
        } else {
          const { error: insErr } = await supabase
            .from('author_follows')
            .insert({ user_id: uid, author_id: targetId });
          if (insErr && insErr.code !== '23505') return { ok: false, error: 'تعذّر تسجيل المتابعة حالياً.' };
          following = true;
        }
        const { count } = await supabase
          .from('author_follows')
          .select('id', { count: 'exact', head: true })
          .eq('author_id', targetId);
        return { ok: true, following, followerCount: Number(count || 0) };
      }
      return {
        ok: false,
        error: 'ميزة المتابعة بانتظار تطبيق تحديث قاعدة البيانات (019 / 021).',
      };
    }
    return { ok: false, error: 'تعذّر التحقق من حالة المتابعة حالياً.' };
  }

  let following = false;
  if (existing?.id) {
    const { error: delErr } = await supabase.from('profile_follows').delete().eq('id', existing.id);
    if (delErr) return { ok: false, error: 'تعذّر إلغاء المتابعة حالياً.' };
    following = false;
  } else {
    const { error: insErr } = await supabase
      .from('profile_follows')
      .insert({ user_id: uid, target_type: targetType, target_id: targetId });
    if (insErr && insErr.code !== '23505') {
      if (isMissingRelationError(insErr)) {
        return {
          ok: false,
          error: 'ميزة المتابعة بانتظار تطبيق تحديث قاعدة البيانات (019 / 021).',
        };
      }
      return { ok: false, error: 'تعذّر تسجيل المتابعة حالياً.' };
    }
    following = true;
  }

  let followerCount = 0;
  const { data: countRows } = await supabase.rpc('get_profile_follower_counts', {
    p_target_type: targetType,
    p_target_ids: [targetId],
  });
  if (Array.isArray(countRows) && countRows[0]) {
    followerCount = Number((countRows[0] as { follower_count?: number }).follower_count || 0);
  }
  return { ok: true, following, followerCount };
}

export async function reviewPoetApplication(
  submissionId: string,
  decision: 'approved' | 'rejected',
  note?: string
): Promise<{
  ok: boolean;
  status?: 'approved' | 'rejected';
  linkedPoetId?: string | null;
  badgeType?: VerificationBadgeType;
  error?: string;
}> {
  const res = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/review-poet`, {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ decision, note: note || '' }),
  });
  return parseJson(res);
}

export interface OneClickApprovalResult {
  ok: boolean;
  already_approved?: boolean;
  status?: string;
  assigned_role?: string | null;
  badge_type?: VerificationBadgeType | null;
  linked_author_id?: string | null;
  linked_poet_id?: string | null;
  error?: string;
}

/**
 * Executes the atomic server-side RPC `public.approve_submission_one_click`.
 * Approves submission, upgrades role strictly by application type, creates/links
 * author or poet profile without duplicates, activates verification badge, writes
 * audit log, and notifies applicant in a single DB transaction.
 */
export async function approveSubmissionOneClick(
  submissionId: string,
  options: {
    targetRole?: string | null;
    badgeType?: VerificationBadgeType | null;
    note?: string | null;
  } = {}
): Promise<OneClickApprovalResult> {
  if (!supabase) {
    return { ok: false, error: 'تعذّر الاتصال بقاعدة البيانات حالياً.' };
  }
  const { data, error } = await supabase.rpc('approve_submission_one_click', {
    p_submission_id: submissionId,
    p_target_role: options.targetRole || null,
    p_badge_type: options.badgeType || null,
    p_note: options.note?.trim() || null,
  });
  if (error) {
    const rawMsg = String(error.message || '');
    const lower = rawMsg.toLowerCase();
    if (lower.includes('approve_submission_one_click') && (lower.includes('does not exist') || lower.includes('could not find'))) {
      return {
        ok: false,
        error: 'دالة الموافقة الفورية غير مفعّلة في قاعدة البيانات بعد. يرجى تطبيق الترحيل 023 أولاً.',
      };
    }
    return { ok: false, error: rawMsg || 'تعذّرت الموافقة على الطلب.' };
  }
  invalidatePublicContentCache();
  const payload = (data || {}) as OneClickApprovalResult;
  return {
    ok: payload.ok !== false,
    already_approved: Boolean(payload.already_approved),
    status: payload.status || 'approved',
    assigned_role: payload.assigned_role ?? null,
    badge_type: payload.badge_type ?? null,
    linked_author_id: payload.linked_author_id ?? null,
    linked_poet_id: payload.linked_poet_id ?? null,
  };
}

export async function toggleProfileFollow(
  targetType: FollowTargetType,
  targetId: string
): Promise<{ ok: boolean; following?: boolean; followerCount?: number; error?: string }> {
  try {
    const res = await fetch('/api/follows/toggle', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ targetType, targetId }),
    });
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const parsed = (await res.json()) as {
        ok: boolean;
        schemaReady?: boolean;
        following?: boolean;
        followerCount?: number;
        error?: string;
      };
      // If API explicitly succeeded or returned an auth/validation error, return it directly
      if (parsed.ok || res.status === 400 || res.status === 401 || res.status === 403 || parsed.schemaReady === false) {
        return parsed;
      }
    }
  } catch {
    // Fall through to direct Supabase fallback
  }
  return toggleProfileFollowDirect(targetType, targetId);
}

/* ==================== VERIFICATION BADGES ==================== */

export async function fetchVerificationBadges(
  targetType?: BadgeTargetType,
  ids?: string[]
): Promise<{ ok: boolean; schemaReady: boolean; items: VerificationBadgeRecord[] }> {
  try {
    const qs = new URLSearchParams();
    if (targetType) qs.set('targetType', targetType);
    if (ids && ids.length > 0) qs.set('ids', ids.join(','));
    const res = await fetch(`/api/verification?${qs.toString()}`);
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const parsed = (await res.json()) as {
        ok: boolean;
        schemaReady: boolean;
        items: VerificationBadgeRecord[];
      };
      if (parsed.ok) return parsed;
    }
  } catch {
    // Fall through to direct Supabase client query
  }
  if (!supabase) return { ok: true, schemaReady: false, items: [] };
  let q = supabase
    .from('verification_badges')
    .select('id,target_type,target_id,badge_type,note,granted_at,updated_at')
    .limit(500);
  if (targetType) q = q.eq('target_type', targetType);
  if (ids && ids.length > 0) q = q.in('target_id', ids);
  const { data, error } = await q;
  if (error) {
    return { ok: true, schemaReady: !isMissingRelationError(error), items: [] };
  }
  return { ok: true, schemaReady: true, items: (data || []) as VerificationBadgeRecord[] };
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
