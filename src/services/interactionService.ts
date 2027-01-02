import {
  formatSupabaseError,
  isSupabaseConfigured,
  requireSupabase,
  supabase,
} from '../lib/supabase';
import { normalizeEmailInput } from '../contexts/AuthContext';
import { hydrateArticles, isArticlePubliclyVisible } from './contentService';
import type {
  ApplicationType,
  Article,
  Author,
  CommentItem,
  NotificationItem,
  PodcastEpisode,
  ReactionSummary,
  ReactionType,
  ReportTargetType,
} from '../types/database';

/* ========================= التعليقات والردود ========================= */

export async function fetchComments(
  articleId: string,
  sort: 'newest' | 'oldest' = 'newest'
): Promise<CommentItem[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('comments')
    .select('*')
    .eq('article_id', articleId)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: sort === 'oldest' });

  if (error) throw error;
  const rows = (data ?? []) as CommentItem[];

  const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
  const profMap = new Map<string, CommentItem['profile']>();
  if (userIds.length > 0) {
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, full_name, avatar_url, username')
      .in('id', userIds);
    for (const p of profs ?? []) {
      profMap.set(p.id as string, p as CommentItem['profile']);
    }
  }

  const byId = new Map<string, CommentItem>();
  const roots: CommentItem[] = [];

  for (const row of rows) {
    byId.set(row.id, { ...row, profile: profMap.get(row.user_id) ?? null, replies: [] });
  }
  for (const row of rows) {
    const item = byId.get(row.id)!;
    if (row.parent_id && byId.has(row.parent_id)) {
      byId.get(row.parent_id)!.replies!.push(item);
    } else {
      roots.push(item);
    }
  }
  return roots;
}

export async function addComment(
  articleId: string,
  userId: string,
  body: string,
  parentId?: string | null
): Promise<CommentItem> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('comments')
    .insert({
      article_id: articleId,
      user_id: userId,
      parent_id: parentId ?? null,
      body: body.trim(),
    })
    .select('*')
    .single();
  if (error) throw error;
  const { data: prof } = await client
    .from('profiles')
    .select('id, full_name, avatar_url, username')
    .eq('id', userId)
    .maybeSingle();
  return { ...(data as CommentItem), profile: (prof as CommentItem['profile']) ?? null, replies: [] };
}

export async function updateComment(commentId: string, body: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('comments')
    .update({ body: body.trim(), is_edited: true })
    .eq('id', commentId);
  if (error) throw error;
}

export async function deleteComment(commentId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('comments').delete().eq('id', commentId);
  if (error) throw error;
}

/* ========================= التفاعلات ========================= */

export async function fetchReactions(
  articleId: string,
  userId?: string | null
): Promise<ReactionSummary> {
  const empty: ReactionSummary = {
    counts: { like: 0, inspiring: 0, surprising: 0, disagree: 0 },
    total: 0,
    userReaction: null,
  };
  if (!isSupabaseConfigured || !supabase) return empty;
  const { data, error } = await supabase
    .from('article_reactions')
    .select('reaction, user_id')
    .eq('article_id', articleId);
  if (error) throw error;

  for (const row of data ?? []) {
    const r = row.reaction as ReactionType;
    empty.counts[r] = (empty.counts[r] ?? 0) + 1;
    empty.total += 1;
    if (userId && row.user_id === userId) {
      empty.userReaction = r;
    }
  }
  return empty;
}

export async function toggleReaction(
  articleId: string,
  userId: string,
  reaction: ReactionType,
  currentReaction: ReactionType | null
): Promise<ReactionType | null> {
  const client = requireSupabase();
  if (currentReaction === reaction) {
    const { error } = await client
      .from('article_reactions')
      .delete()
      .eq('article_id', articleId)
      .eq('user_id', userId);
    if (error) throw error;
    return null;
  }
  const { error } = await client
    .from('article_reactions')
    .upsert(
      { article_id: articleId, user_id: userId, reaction },
      { onConflict: 'article_id,user_id' }
    );
  if (error) throw error;
  return reaction;
}

/* ========================= مكتبتي (Bookmarks) ========================= */

export async function isArticleBookmarked(articleId: string, userId?: string | null): Promise<boolean> {
  if (!userId || !isSupabaseConfigured || !supabase) return false;
  const { data } = await supabase
    .from('bookmarks')
    .select('id')
    .eq('article_id', articleId)
    .eq('user_id', userId)
    .maybeSingle();
  return Boolean(data);
}

export async function toggleBookmark(articleId: string, userId: string, bookmarked: boolean): Promise<boolean> {
  const client = requireSupabase();
  if (bookmarked) {
    const { error } = await client
      .from('bookmarks')
      .delete()
      .eq('article_id', articleId)
      .eq('user_id', userId);
    if (error) throw error;
    return false;
  }
  const { error } = await client
    .from('bookmarks')
    .insert({ article_id: articleId, user_id: userId });
  if (error) throw error;
  return true;
}

export async function fetchUserBookmarks(userId: string): Promise<Array<{ id: string; note: string; article: Article }>> {
  const client = requireSupabase();
  const { data: bms, error } = await client
    .from('bookmarks')
    .select('id, note, article_id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  if (!bms || bms.length === 0) return [];

  const articleIds = bms.map((b) => b.article_id as string);
  const { data: rawArts, error: artErr } = await client
    .from('articles')
    .select('*')
    .in('id', articleIds);
  if (artErr) throw artErr;
  const hydrated = await hydrateArticles((rawArts ?? []) as Article[]);
  const artMap = new Map<string, Article>();
  for (const a of hydrated) artMap.set(a.id, a);

  return bms
    .map((b) => {
      const art = artMap.get(b.article_id as string);
      if (!art) return null;
      return { id: b.id as string, note: (b.note as string) ?? '', article: art };
    })
    .filter(Boolean) as Array<{ id: string; note: string; article: Article }>;
}

/* ========================= متابعة الكتّاب ========================= */

export async function isFollowingAuthor(authorId: string, userId?: string | null): Promise<boolean> {
  if (!userId || !isSupabaseConfigured || !supabase) return false;
  const { data } = await supabase
    .from('author_follows')
    .select('id')
    .eq('author_id', authorId)
    .eq('user_id', userId)
    .maybeSingle();
  return Boolean(data);
}

export async function toggleFollowAuthor(authorId: string, userId: string, following: boolean): Promise<boolean> {
  const client = requireSupabase();
  if (following) {
    const { error } = await client
      .from('author_follows')
      .delete()
      .eq('author_id', authorId)
      .eq('user_id', userId);
    if (error) throw error;
    return false;
  }
  const { error } = await client
    .from('author_follows')
    .insert({ author_id: authorId, user_id: userId });
  if (error) throw error;
  return true;
}

export async function fetchFollowedAuthors(userId: string): Promise<Author[]> {
  const client = requireSupabase();
  const { data: rows, error } = await client
    .from('author_follows')
    .select('author_id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  if (!rows || rows.length === 0) return [];
  const { data: authors, error: aErr } = await client
    .from('authors')
    .select('*')
    .in('id', rows.map((r) => r.author_id as string));
  if (aErr) throw aErr;
  return (authors ?? []) as Author[];
}

export async function fetchFollowingFeed(userId: string): Promise<Article[]> {
  const authors = await fetchFollowedAuthors(userId);
  if (authors.length === 0) return [];
  const client = requireSupabase();
  const { data, error } = await client
    .from('articles')
    .select('*')
    .in('author_id', authors.map((a) => a.id))
    .eq('status', 'published')
    .eq('is_visible', true)
    .order('published_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  const visible = ((data ?? []) as Article[]).filter(isArticlePubliclyVisible);
  return hydrateArticles(visible);
}

/* ========================= البودكاست المحفوظ والمتابَع ========================= */

export async function toggleFollowPodcast(showId: string, userId: string, following: boolean): Promise<boolean> {
  const client = requireSupabase();
  if (following) {
    const { error } = await client
      .from('podcast_follows')
      .delete()
      .eq('show_id', showId)
      .eq('user_id', userId);
    if (error) throw error;
    return false;
  }
  const { error } = await client
    .from('podcast_follows')
    .insert({ show_id: showId, user_id: userId });
  if (error) throw error;
  return true;
}

export async function toggleSaveEpisode(episodeId: string, userId: string, saved: boolean): Promise<boolean> {
  const client = requireSupabase();
  if (saved) {
    const { error } = await client
      .from('saved_episodes')
      .delete()
      .eq('episode_id', episodeId)
      .eq('user_id', userId);
    if (error) throw error;
    return false;
  }
  const { error } = await client
    .from('saved_episodes')
    .insert({ episode_id: episodeId, user_id: userId });
  if (error) throw error;
  return true;
}

export async function fetchUserPodcastState(userId: string): Promise<{
  followedShowIds: string[];
  savedEpisodeIds: string[];
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { followedShowIds: [], savedEpisodeIds: [] };
  }
  const [fRes, sRes] = await Promise.all([
    supabase.from('podcast_follows').select('show_id').eq('user_id', userId),
    supabase.from('saved_episodes').select('episode_id').eq('user_id', userId),
  ]);
  return {
    followedShowIds: (fRes.data ?? []).map((r) => r.show_id as string),
    savedEpisodeIds: (sRes.data ?? []).map((r) => r.episode_id as string),
  };
}

export async function fetchUserSavedEpisodes(
  userId: string
): Promise<Array<{ id: string; episode: PodcastEpisode }>> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('saved_episodes')
    .select('id, episode_id, episode:podcast_episodes(*, show:podcast_shows(*))')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? [])
    .map((row) => ({
      id: row.id as string,
      episode: (Array.isArray(row.episode) ? row.episode[0] : row.episode) as PodcastEpisode,
    }))
    .filter((item) => Boolean(item.episode && item.episode.id));
}

/* ========================= البلاغات ========================= */

export async function submitReport(payload: {
  reporterId: string;
  targetType: ReportTargetType;
  commentId?: string;
  reportedUserId?: string;
  reportedArticleId?: string;
  reason: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('comment_reports').insert({
    reporter_id: payload.reporterId,
    target_type: payload.targetType,
    comment_id: payload.commentId ?? null,
    reported_user_id: payload.reportedUserId ?? null,
    reported_article_id: payload.reportedArticleId ?? null,
    reason: payload.reason.trim(),
  });
  if (error) throw error;
}

/* ========================= طلبات الانضمام (كاتب / محرر / متطوع) ========================= */

export interface SubmitApplicationPayload {
  applicationType: ApplicationType;
  applicantUserId?: string | null;
  fullName: string;
  email: string;
  phone?: string;
  specialty: string;
  bio?: string;
  experience?: string;
  skills?: string;
  availability?: string;
  writingSamples?: string;
  portfolioLinks?: string;
  messageToEditors?: string;
  applicationMeta?: Record<string, unknown>;
  volunteerAck: boolean;
  publishingPolicyAck?: boolean;
  websiteHp?: string;
  requireAuthSession?: boolean;
}

export interface SubmitApplicationResult {
  saved: boolean;
  reason?: 'honeypot';
}

export async function fetchActiveSubmissionByType(
  userId: string,
  applicationType: 'writer' | 'poet'
): Promise<{ id: string; status: string; created_at: string } | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('submissions')
      .select('id, status, created_at')
      .eq('applicant_user_id', userId)
      .eq('application_type', applicationType)
      .in('status', ['pending', 'under_review', 'needs_info'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return data as { id: string; status: string; created_at: string };
  } catch {
    return null;
  }
}

export async function fetchActiveWriterSubmission(
  userId: string
): Promise<{ id: string; status: string; created_at: string } | null> {
  return fetchActiveSubmissionByType(userId, 'writer');
}

export async function fetchActivePoetSubmission(
  userId: string
): Promise<{ id: string; status: string; created_at: string } | null> {
  return fetchActiveSubmissionByType(userId, 'poet');
}

export async function submitApplication(
  payload: SubmitApplicationPayload
): Promise<SubmitApplicationResult> {
  // Never report fake success when honeypot is populated (e.g. aggressive browser autofill)
  if (payload.websiteHp && payload.websiteHp.trim().length > 0) {
    return { saved: false, reason: 'honeypot' };
  }

  const client = requireSupabase();
  let verifiedUserId: string | null = payload.applicantUserId ?? null;
  let verifiedEmail = normalizeEmailInput(payload.email);

  const mustBeAuthenticated = payload.requireAuthSession || payload.applicationType === 'poet';

  if (mustBeAuthenticated) {
    const { data: sessionData, error: sessionErr } = await client.auth.getSession();
    const sessionUser = sessionData?.session?.user;
    if (sessionErr || !sessionUser?.id) {
      throw new Error(
        payload.applicationType === 'poet'
          ? 'يجب تسجيل الدخول أو إنشاء حساب أولاً قبل التقديم كشاعر.'
          : 'يجب تسجيل الدخول أو إنشاء حساب أولاً قبل إرسال طلب الانضمام ككاتب.'
      );
    }
    verifiedUserId = sessionUser.id;
    // Always trust the verified authenticated session email over manually entered input
    if (sessionUser.email) {
      verifiedEmail = normalizeEmailInput(sessionUser.email);
    }

    if (payload.applicationType === 'writer') {
      const existing = await fetchActiveWriterSubmission(sessionUser.id);
      if (existing) {
        throw new Error('لديك طلب انضمام ككاتب قيد المراجعة بالفعل. يرجى انتظار قرار هيئة التحرير قبل إرسال طلب جديد.');
      }
    } else if (payload.applicationType === 'poet') {
      const existing = await fetchActivePoetSubmission(sessionUser.id);
      if (existing) {
        throw new Error('لديك طلب انضمام كشاعر قيد المراجعة بالفعل. يرجى انتظار قرار إدارة المجلة قبل إرسال طلب جديد.');
      }
    }
  }

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(verifiedEmail)) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
  }
  if (!payload.volunteerAck) {
    throw new Error('يجب الإقرار بطبيعة المشاركة التطوعية قبل إرسال الطلب.');
  }
  if (
    (payload.applicationType === 'writer' || payload.applicationType === 'poet') &&
    !payload.publishingPolicyAck
  ) {
    throw new Error('يجب الموافقة على سياسة النشر قبل إرسال الطلب.');
  }

  const baseInsert: Record<string, unknown> = {
    application_type: payload.applicationType,
    applicant_user_id: verifiedUserId,
    full_name: payload.fullName.trim().slice(0, 120),
    email: verifiedEmail.slice(0, 254),
    phone: (payload.phone ?? '').trim().slice(0, 40),
    specialty: payload.specialty.trim().slice(0, 160),
    bio: (payload.bio ?? '').trim().slice(0, 4000),
    experience: (payload.experience ?? '').trim().slice(0, 4000),
    skills: (payload.skills ?? '').trim().slice(0, 3000),
    availability: (payload.availability ?? '').trim().slice(0, 200),
    writing_samples: (payload.writingSamples ?? '').trim().slice(0, 12000),
    portfolio_links: (payload.portfolioLinks ?? '').trim().slice(0, 2000),
    message_to_editors: (payload.messageToEditors ?? '').trim().slice(0, 4000),
    volunteer_ack: true,
    publishing_policy_ack: Boolean(payload.publishingPolicyAck),
    status: 'pending',
  };

  if (payload.applicationMeta && Object.keys(payload.applicationMeta).length > 0) {
    baseInsert.application_meta = payload.applicationMeta;
  }

  let { error } = await client.from('submissions').insert(baseInsert);

  // Graceful fallback if migration 021 (application_meta column) is not yet applied
  if (
    error &&
    'application_meta' in baseInsert &&
    ((error.code ?? '').trim() === 'PGRST204' ||
      (error.code ?? '').trim() === '42703' ||
      (error.message ?? '').toLowerCase().includes('application_meta'))
  ) {
    const withoutMeta = { ...baseInsert };
    delete withoutMeta.application_meta;
    const retry = await client.from('submissions').insert(withoutMeta);
    error = retry.error;
  }

  if (error) {
    // Log diagnostic code/message only — never log applicant email, phone, or content
    console.error('[submitApplication]', { code: error.code, message: error.message });

    const code = (error.code ?? '').trim();
    const msg = (error.message ?? '').toLowerCase();

    if (code === '23514' && payload.applicationType === 'poet') {
      throw new Error(
        'يتطلب مسار التقديم كشاعر تطبيق تحديث قاعدة البيانات (الهجرة 021) في Supabase أولاً.'
      );
    }

    if (
      code === 'PGRST204' ||
      code === 'PGRST205' ||
      code === '42703' ||
      msg.includes('could not find') ||
      (msg.includes('column') && msg.includes('does not exist'))
    ) {
      throw new Error(
        "يتطلب حفظ الطلبات الجديدة تطبيق الهجرة 007 / 021 (ثم تحديث ذاكرة المخطط عبر notify pgrst, 'reload schema';) في Supabase أولاً."
      );
    }

    if (code === '42501') {
      throw new Error(
        'تعذّر حفظ الطلب بسبب رفض الصلاحية في سياسة الأمان (RLS). يرجى التواصل مع إدارة المجلة.'
      );
    }

    throw new Error(formatSupabaseError(error, 'تعذّر حفظ الطلب حالياً. حاول لاحقاً.'));
  }

  return { saved: true };
}

export async function submitWriterApplication(payload: {
  applicantUserId?: string | null;
  fullName: string;
  email: string;
  specialty: string;
  bio: string;
  writingSamples: string;
  portfolioLinks?: string;
}): Promise<void> {
  const result = await submitApplication({
    applicationType: 'writer',
    ...payload,
    volunteerAck: true,
    publishingPolicyAck: true,
  });
  if (!result.saved) {
    throw new Error('تعذّر إرسال الطلب. حدّث الصفحة وحاول مرة أخرى.');
  }
}

/* ========================= النشرة البريدية ========================= */

export async function subscribeNewsletter(
  email: string,
  options?: { websiteHp?: string }
): Promise<'accepted'> {
  if (options?.websiteHp && options.websiteHp.trim().length > 0) {
    return 'accepted';
  }
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
  }

  const client = requireSupabase();

  // Prefer neutral RPC (migration 007) to prevent email enumeration
  const { error: rpcError } = await client.rpc('subscribe_newsletter_safe', {
    target_email: normalized,
  });
  if (!rpcError) return 'accepted';

  // Fallback before migration 007 is applied — still return neutral result!
  const { error } = await client
    .from('newsletter_subscribers')
    .insert({ email: normalized, status: 'active' });
  if (error && error.code !== '23505') {
    throw error;
  }
  return 'accepted';
}

/* ========================= الإشعارات ========================= */

export async function fetchNotifications(userId: string): Promise<NotificationItem[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as NotificationItem[];
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  if (error) throw error;
}

export async function deleteNotification(notificationId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('notifications').delete().eq('id', notificationId);
  if (error) throw error;
}
