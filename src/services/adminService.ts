import { normalizeEmailInput } from '../contexts/AuthContext';
import { isSupabaseConfigured, requireSupabase, supabase } from '../lib/supabase';
import { EDITORIAL_CATEGORIES } from '../lib/editorialCategories';
import { estimateReadingTime, slugify } from '../lib/utils';
import { invalidateCachePrefix } from '../lib/dataCache';
import { hydrateArticles, invalidatePublicContentCache } from './contentService';

export function invalidateAdminCache(): void {
  invalidateCachePrefix('priv:admin:');
}
import {
  AUDIO_WORKS_SHOW_SLUG,
  episodeToAudioWork,
  serializeAudioWorkDescription,
  type AudioWork,
  type AudioWorkType,
} from '../lib/audioWorksConfig';
import { hydratePodcastEpisode, serializePodcastDescription } from '../lib/podcastMeta';
import { normalizePlayerLogoId } from '../lib/playerLogos';
import {
  normalizeAudioMime,
  normalizeCoverMime,
  normalizeVideoMime,
  validateAudioFile,
  validateCoverImageFile,
  validateVideoFile,
  type AudioSourceKind,
} from '../lib/mediaMeta';
import type {
  AppRole,
  Article,
  ArticleBlock,
  ArticleStatus,
  AuditLog,
  Author,
  Category,
  CommentItem,
  ContentKind,
  EditorialDecision,
  EditorialReview,
  MediaAsset,
  NewsletterSubscriber,
  PodcastEpisode,
  PodcastShow,
  Profile,
  ReportItem,
  ReportStatus,
  SiteSettingsMap,
  Submission,
  SubmissionEmailLog,
  SubmissionEmailStatus,
  SubmissionStatus,
  HomepageVideosConfig,
  VideoItem,
  VideoSection,
  VideoStatus,
  VolunteerRoleStatus,
} from '../types/database';

export interface DashboardStats {
  articlesCount: number;
  publishedCount: number;
  draftCount: number;
  inReviewCount: number;
  usersCount: number;
  commentsCount: number;
  submissionsPendingCount: number;
  openReportsCount: number;
  totalViews: number;
  authorsCount: number;
  editorialBoardCount: number;
  categoriesCount: number;
}

export const CORE_EDITORIAL_CATEGORIES = EDITORIAL_CATEGORIES.map((c) => ({
  slug: c.slug,
  name_ar: c.name_ar,
  name_en: c.name_en,
  description: c.description,
  display_order: c.display_order,
}));

export async function checkHasFounder(): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) return true;
  const { data, error } = await supabase.rpc('has_founder_account');
  if (error) return true;
  return Boolean(data);
}

export async function bootstrapFirstFounder(): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('bootstrap_first_founder');
  if (error) throw error;
}

export async function logAuditAction(
  actorId: string,
  action: string,
  entityType: string,
  entityId?: string,
  details: Record<string, unknown> = {}
): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('audit_logs').insert({
      actor_id: actorId,
      action,
      entity_type: entityType,
      entity_id: entityId ?? null,
      details,
    });
  } catch {
    // Non-blocking audit log write
  }
}

export async function fetchDashboardStats(): Promise<DashboardStats> {
  const client = requireSupabase();
  const [
    articlesRes,
    publishedRes,
    draftRes,
    reviewRes,
    usersRes,
    commentsRes,
    subsRes,
    reportsRes,
    viewsRes,
    authorsRes,
    boardRes,
    catsRes,
  ] = await Promise.allSettled([
    client.from('articles').select('id', { count: 'exact', head: true }),
    client.from('articles').select('id', { count: 'exact', head: true }).eq('status', 'published'),
    client.from('articles').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
    client.from('articles').select('id', { count: 'exact', head: true }).eq('status', 'in_review'),
    client.from('profiles').select('id', { count: 'exact', head: true }),
    client.from('comments').select('id', { count: 'exact', head: true }),
    client.from('submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    client.from('comment_reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    client.from('articles').select('views_count'),
    client.from('authors').select('id', { count: 'exact', head: true }),
    client.from('authors').select('id', { count: 'exact', head: true }).eq('is_editorial_board', true),
    client.from('categories').select('id', { count: 'exact', head: true }),
  ]);

  const countOf = (res: PromiseSettledResult<{ count: number | null; error: unknown }>): number =>
    res.status === 'fulfilled' && !res.value.error ? (res.value.count ?? 0) : 0;

  const totalViews =
    viewsRes.status === 'fulfilled' && !viewsRes.value.error
      ? (viewsRes.value.data ?? []).reduce((sum, r) => sum + ((r.views_count as number) ?? 0), 0)
      : 0;

  return {
    articlesCount: countOf(articlesRes),
    publishedCount: countOf(publishedRes),
    draftCount: countOf(draftRes),
    inReviewCount: countOf(reviewRes),
    usersCount: countOf(usersRes),
    commentsCount: countOf(commentsRes),
    submissionsPendingCount: countOf(subsRes),
    openReportsCount: countOf(reportsRes),
    totalViews,
    authorsCount: countOf(authorsRes),
    editorialBoardCount: countOf(boardRes),
    categoriesCount: countOf(catsRes),
  };
}

/* ========================= المقالات ========================= */

let inFlightAdminArticles: Promise<Article[]> | null = null;

export async function fetchAdminArticles(): Promise<Article[]> {
  if (inFlightAdminArticles) return inFlightAdminArticles;
  const task = (async () => {
    const client = requireSupabase();
    const { data, error } = await client
      .from('articles')
      .select('*')
      .order('updated_at', { ascending: false });
    if (error) throw error;
    return hydrateArticles((data ?? []) as Article[]);
  })().finally(() => {
    inFlightAdminArticles = null;
  });
  inFlightAdminArticles = task;
  return task;
}

export interface SaveArticleInput {
  id?: string;
  existingPublishedAt?: string | null;
  title: string;
  subtitle: string;
  excerpt: string;
  cover_image_url: string | null;
  cover_caption?: string;
  author_id: string | null;
  category_id: string | null;
  kind: ContentKind;
  poetry_type?: string | null;
  poet_id?: string | null;
  figure_id?: string | null;
  source_ref?: string | null;
  rights_status?: string | null;
  rights_note?: string | null;
  internal_source_url?: string | null;
  body_text?: string;
  status: ArticleStatus;
  is_featured: boolean;
  is_editors_pick: boolean;
  is_visible: boolean;
  allow_comments: boolean;
  scheduled_at?: string | null;
  seo_title?: string;
  seo_description?: string;
  blocks: ArticleBlock[];
  actorId: string;
  slug?: string;
  /** Optional metadata recorded only in audit_logs.details (no schema change) */
  creationSource?: 'smart_editor' | 'manual';
}

export async function saveArticle(input: SaveArticleInput): Promise<Article> {
  const client = requireSupabase();

  const normalizedBlocks =
    input.kind === 'poem'
      ? []
      : input.blocks.filter((b) => {
          if (b.block_type === 'divider') return true;
          if (b.block_type === 'list') return (b.content.items ?? []).some((i) => i.trim().length > 0);
          if (b.block_type === 'image' || b.block_type === 'audio' || b.block_type === 'video') {
            return Boolean(b.content.url?.trim());
          }
          if (b.block_type === 'callout' && Array.isArray(b.content.sources) && b.content.sources.length > 0) {
            return true;
          }
          return Boolean(b.content.text?.trim());
        });

  const blocksPlainText = normalizedBlocks
    .map((b) => b.content.text ?? (b.content.items ?? []).join('\n'))
    .filter(Boolean)
    .join('\n\n');

  const resolvedBodyText =
    input.kind === 'poem' ? (input.body_text ?? '') : blocksPlainText || (input.body_text ?? '').trim();

  const combinedText = [input.excerpt, resolvedBodyText].join(' ');
  const reading_time_minutes = estimateReadingTime(combinedText);

  const safeBaseSlug = slugify(input.title).replace(/[^\x00-\x7F]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const slug =
    input.slug?.trim() ||
    `${safeBaseSlug || 'article'}-${Date.now().toString(36).slice(-5)}-${Math.random().toString(36).slice(2, 5)}`;

  // Preserve original publish date on edits; clear only when unpublished to draft
  const published_at =
    input.status === 'published'
      ? input.existingPublishedAt || new Date().toISOString()
      : input.status === 'draft'
      ? null
      : input.existingPublishedAt ?? null;

  const basePayload = {
    title: input.title.trim(),
    subtitle: input.subtitle.trim(),
    excerpt: input.excerpt.trim(),
    cover_image_url: input.cover_image_url ? input.cover_image_url.trim() : null,
    cover_caption: (input.cover_caption ?? '').trim(),
    author_id: input.author_id || null,
    category_id: input.category_id || null,
    kind: input.kind,
    poetry_type: input.kind === 'poem' ? input.poetry_type || 'قصيدة نثر' : null,
    body_text: resolvedBodyText,
    status: input.status,
    is_featured: input.is_featured,
    is_editors_pick: input.is_editors_pick,
    is_visible: input.is_visible,
    allow_comments: input.allow_comments,
    reading_time_minutes,
    scheduled_at: input.scheduled_at ? new Date(input.scheduled_at).toISOString() : null,
    published_at,
    seo_title: input.seo_title?.trim() || null,
    seo_description: input.seo_description?.trim() || null,
  };

  const hasPoetMeta =
    input.poet_id !== undefined ||
    input.figure_id !== undefined ||
    input.source_ref !== undefined ||
    input.rights_status !== undefined ||
    input.rights_note !== undefined ||
    input.internal_source_url !== undefined;

  const payloadWithPoetMeta = hasPoetMeta
    ? {
        ...basePayload,
        ...(input.poet_id !== undefined ? { poet_id: input.poet_id || null } : {}),
        ...(input.figure_id !== undefined ? { figure_id: input.figure_id || null } : {}),
        ...(input.source_ref !== undefined ? { source_ref: input.source_ref || null } : {}),
        ...(input.rights_status !== undefined ? { rights_status: input.rights_status || null } : {}),
        ...(input.rights_note !== undefined ? { rights_note: input.rights_note || null } : {}),
        ...(input.internal_source_url !== undefined
          ? { internal_source_url: input.internal_source_url || null }
          : {}),
      }
    : basePayload;

  const isMissingPoetColumn = (err: { code?: string; message?: string } | null | undefined) => {
    if (!err) return false;
    const msg = String(err.message || '').toLowerCase();
    return (
      err.code === '42703' ||
      err.code === 'PGRST204' ||
      msg.includes('poet_id') ||
      msg.includes('figure_id') ||
      msg.includes('rights_status') ||
      msg.includes('source_ref') ||
      msg.includes('internal_source_url')
    );
  };

  const isUpdate = Boolean(input.id);
  let saved: Article;
  if (isUpdate) {
    let { data, error } = await client
      .from('articles')
      .update(payloadWithPoetMeta)
      .eq('id', input.id as string)
      .select('*')
      .single();
    if (error && hasPoetMeta && isMissingPoetColumn(error)) {
      const retry = await client
        .from('articles')
        .update(basePayload)
        .eq('id', input.id as string)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    saved = data as Article;
  } else {
    let { data, error } = await client
      .from('articles')
      .insert({ ...payloadWithPoetMeta, slug, created_by: input.actorId })
      .select('*')
      .single();
    if (error && hasPoetMeta && isMissingPoetColumn(error)) {
      const retry = await client
        .from('articles')
        .insert({ ...basePayload, slug, created_by: input.actorId })
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;
    saved = data as Article;
  }

  if (!saved?.id) {
    throw new Error('لم يُرجع الخادم تأكيداً صالحاً لحفظ المادة.');
  }
  if (saved.status !== input.status) {
    throw new Error(`لم يتم تحديث حالة المادة كما هو متوقع (الحالة الحالية: ${saved.status}).`);
  }

  // Safely replace article_blocks (skip redundant SELECT/DELETE on brand-new inserts)
  if (input.kind !== 'poem') {
    let oldBlocks: Array<{ block_order: number; block_type: string; content: unknown }> | null = null;
    if (isUpdate) {
      const { data: fetchedOld } = await client
        .from('article_blocks')
        .select('block_order, block_type, content')
        .eq('article_id', saved.id);
      oldBlocks = fetchedOld ?? null;

      const { error: delErr } = await client.from('article_blocks').delete().eq('article_id', saved.id);
      if (delErr) {
        throw new Error(`حُفظت بيانات المقال لكن تعذّر تحديث الكتل النصية: ${delErr.message}`);
      }
    }

    if (normalizedBlocks.length > 0) {
      const blockRows = normalizedBlocks.map((b, idx) => ({
        article_id: saved.id,
        block_order: idx,
        block_type: b.block_type,
        content: b.content,
      }));
      const { error: blockError } = await client.from('article_blocks').insert(blockRows);
      if (blockError) {
        // Restore previous blocks to avoid data loss on updates
        if (isUpdate && oldBlocks && oldBlocks.length > 0) {
          await client.from('article_blocks').insert(
            oldBlocks.map((ob) => ({
              article_id: saved.id,
              block_order: ob.block_order,
              block_type: ob.block_type,
              content: ob.content,
            }))
          );
        }
        throw new Error(
          isUpdate
            ? `تعذّر حفظ محتوى المقال، وتمت استعادة النسخة السابقة: ${blockError.message}`
            : `حُفظت بيانات المسودة الأساسية لكن تعذّر حفظ الكتل النصية: ${blockError.message}`
        );
      }
    }
  }

  invalidatePublicContentCache();
  invalidateAdminCache();

  // Fire-and-forget audit log so a slow/stalled audit write never hangs save or publish
  void logAuditAction(
    input.actorId,
    isUpdate ? 'update_article' : 'create_article',
    'articles',
    saved.id,
    {
      title: saved.title,
      status: saved.status,
      ...(input.creationSource ? { source: input.creationSource } : {}),
    }
  );

  return saved;
}

export async function updateArticleStatus(
  article: Article,
  status: ArticleStatus,
  actorId: string
): Promise<Article> {
  const client = requireSupabase();
  const patch: Record<string, unknown> = { status };
  if (status === 'published') {
    patch.is_visible = true;
    if (!article.published_at) {
      patch.published_at = new Date().toISOString();
    }
  } else if (status === 'draft') {
    patch.published_at = null;
  }

  const { data, error } = await client
    .from('articles')
    .update(patch)
    .eq('id', article.id)
    .select('*')
    .single();
  if (error) throw error;

  const updated = data as Article;
  if (!updated?.id || updated.status !== status) {
    throw new Error('لم يؤكّد الخادم تغيير حالة المادة.');
  }

  invalidatePublicContentCache();
  invalidateAdminCache();
  void logAuditAction(actorId, 'change_article_status', 'articles', article.id, { status });
  return updated;
}

export async function deleteArticle(articleId: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('articles').delete().eq('id', articleId);
  if (error) throw error;
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'delete_article', 'articles', articleId);
}

/* ========================= الأقسام ========================= */

function normalizeAsciiSlug(input: string, fallbackPrefix = 'cat'): string {
  const ascii = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return ascii || `${fallbackPrefix}-${Date.now().toString(36).slice(-4)}`;
}

export async function saveCategory(
  input: Partial<Category> & { name_ar: string; slug: string },
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const cleanSlug = normalizeAsciiSlug(input.slug, 'section');
  const payload = {
    name_ar: input.name_ar.trim(),
    name_en: input.name_en?.trim() ?? '',
    slug: cleanSlug,
    description: input.description?.trim() ?? '',
    display_order: Number(input.display_order ?? 0),
    is_active: input.is_active ?? true,
  };

  if (input.id) {
    const { error } = await client.from('categories').update(payload).eq('id', input.id);
    if (error) {
      if (error.code === '23505') throw new Error('يوجد قسم آخر بنفس المعرّف (slug). اختر معرّفاً مختلفاً.');
      throw error;
    }
  } else {
    const { error } = await client.from('categories').insert(payload);
    if (error) {
      if (error.code === '23505') throw new Error('هذا القسم موجود بالفعل.');
      throw error;
    }
  }
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'save_category', 'categories', input.id, { name: input.name_ar });
}

export async function countArticlesInCategory(categoryId: string): Promise<number> {
  const client = requireSupabase();
  const { count } = await client
    .from('articles')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', categoryId);
  return count ?? 0;
}

export async function deleteCategory(categoryId: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  // Unlink articles safely first so FK constraints never block deletion
  await client.from('articles').update({ category_id: null }).eq('category_id', categoryId);
  const { error } = await client.from('categories').delete().eq('id', categoryId);
  if (error) throw error;
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'delete_category', 'categories', categoryId);
}

export async function ensureCoreCategories(actorId: string): Promise<{ added: number; skipped: number }> {
  const client = requireSupabase();
  const { data: existing, error } = await client.from('categories').select('slug, name_ar');
  if (error) throw error;

  const existingSlugs = new Set((existing ?? []).map((c) => String(c.slug).toLowerCase()));
  const existingNames = new Set((existing ?? []).map((c) => String(c.name_ar).trim()));

  let added = 0;
  let skipped = 0;
  for (const cat of CORE_EDITORIAL_CATEGORIES) {
    if (existingSlugs.has(cat.slug) || existingNames.has(cat.name_ar)) {
      skipped += 1;
      continue;
    }
    const { error: insErr } = await client.from('categories').insert({
      slug: cat.slug,
      name_ar: cat.name_ar,
      name_en: cat.name_en,
      description: cat.description,
      display_order: cat.display_order,
      is_active: true,
    });
    if (insErr) {
      if (insErr.code === '23505') {
        skipped += 1;
      } else {
        throw insErr;
      }
    } else {
      added += 1;
    }
  }

  if (added > 0) {
    invalidatePublicContentCache();
    invalidateAdminCache();
    await logAuditAction(actorId, 'ensure_core_categories', 'categories', undefined, { added, skipped });
  }
  return { added, skipped };
}

/* ========================= المستخدمون والأدوار ========================= */

export async function fetchAdminUsers(): Promise<Profile[]> {
  const client = requireSupabase();
  const [profilesRes, rolesRes] = await Promise.all([
    client.from('profiles').select('*').order('created_at', { ascending: false }),
    client.from('user_roles').select('user_id, role'),
  ]);
  if (profilesRes.error) throw profilesRes.error;
  if (rolesRes.error) throw rolesRes.error;

  const roleMap = new Map<string, AppRole>();
  for (const r of rolesRes.data ?? []) {
    roleMap.set(r.user_id as string, r.role as AppRole);
  }
  return (profilesRes.data ?? []).map((p) => ({
    ...(p as Profile),
    role: roleMap.get(p.id as string) ?? 'reader',
  }));
}

export interface VerifiedRoleUpdateResult {
  userId: string;
  fromRole: AppRole;
  toRole: AppRole;
}

export async function updateUserRole(
  targetUserId: string,
  nextRole: AppRole,
  actorId: string,
  currentTargetRole?: AppRole
): Promise<VerifiedRoleUpdateResult> {
  if (!targetUserId?.trim()) {
    throw new Error('معرّف المستخدم غير صالح.');
  }
  if (targetUserId === actorId) {
    throw new Error('لا يمكنك تغيير دور حسابك الشخصي من هذه الشاشة.');
  }
  if (currentTargetRole === 'founder') {
    throw new Error('لا يمكن إزالة دور المؤسس أو تغييره من هذه الشاشة.');
  }
  if (nextRole === 'founder') {
    throw new Error('لا يمكن منح دور المؤسس أو نقل ملكية التأسيس من هذه الشاشة.');
  }

  const client = requireSupabase();

  // Strictly use the founder-verified server-side RPC (no direct user_roles writes from frontend)
  const { data: rpcData, error: rpcError } = await client.rpc('set_user_role_safe', {
    target_user_id: targetUserId,
    new_role: nextRole,
  });

  if (rpcError) {
    const code = (rpcError.code ?? '').trim();
    const msg = (rpcError.message ?? '').toLowerCase();
    if (
      code === 'PGRST202' ||
      code === '42883' ||
      msg.includes('could not find the function') ||
      (msg.includes('function') && msg.includes('does not exist'))
    ) {
      throw new Error(
        'الدالة الآمنة set_user_role_safe غير متاحة حالياً في قاعدة البيانات. يُمنع تعديل الأدوار مباشرة من الواجهة.'
      );
    }
    if (code === '42501' || msg.includes('permission denied') || msg.includes('not authorized')) {
      throw new Error('ليست لديك صلاحية تغيير أدوار المستخدمين. هذا الإجراء محصور بالمؤسس فقط.');
    }
    throw rpcError;
  }

  const payload = (rpcData ?? null) as {
    ok?: boolean;
    user_id?: string;
    from_role?: AppRole;
    to_role?: AppRole;
  } | null;

  if (!payload || payload.ok !== true || payload.user_id !== targetUserId || payload.to_role !== nextRole) {
    throw new Error('لم تؤكد قاعدة البيانات حفظ الدور الجديد بشكل مطابق. يرجى تحديث القائمة والتحقق يدوياً.');
  }

  // Re-read the target user's actual persisted row from public.user_roles before reporting success
  const { data: verifiedRow, error: verifyErr } = await client
    .from('user_roles')
    .select('user_id, role')
    .eq('user_id', targetUserId)
    .maybeSingle();

  if (verifyErr) {
    throw new Error(`تم استدعاء حفظ الدور لكن تعذّر التحقق من قراءته في قاعدة البيانات: ${verifyErr.message}`);
  }
  if (!verifiedRow || verifiedRow.role !== nextRole) {
    throw new Error('لم ينعكس الدور الجديد في جدول user_roles بعد الحفظ. تحقّق من حالة قاعدة البيانات وسياسات الحماية.');
  }

  invalidateAdminCache();
  return {
    userId: targetUserId,
    fromRole: (payload.from_role ?? currentTargetRole ?? 'reader') as AppRole,
    toRole: verifiedRow.role as AppRole,
  };
}

export interface RevokeRoleVerificationResult {
  userId: string;
  fromRole: AppRole;
  toRole: 'reader';
  revokedBadges: number;
  revokedSessions: number;
}

export async function revokeUserRoleAndVerification(
  targetUserId: string,
  actorId: string,
  currentTargetRole?: AppRole,
  reason?: string
): Promise<RevokeRoleVerificationResult> {
  if (!targetUserId?.trim()) {
    throw new Error('معرّف المستخدم غير صالح.');
  }
  if (targetUserId === actorId) {
    throw new Error('لا يمكن سحب الدور أو التوثيق من حساب المسؤول الأعلى الشخصي.');
  }
  if (currentTargetRole === 'founder') {
    throw new Error('دور المؤسس محمي ولا يمكن سحبه من هذه الشاشة.');
  }

  const client = requireSupabase();
  const trimmedReason = reason?.trim() || null;

  type RevokeRpcPayload = {
    ok?: boolean;
    user_id?: string;
    from_role?: AppRole;
    to_role?: AppRole;
    revoked_badges?: number;
    revoked_sessions?: number;
  };

  // Prefer the founder-verified server endpoint; fall back directly to the founder-guarded SQL RPC
  let rpcPayload: RevokeRpcPayload | null = null;

  const { data: sessionData } = await client.auth.getSession();
  const token = sessionData?.session?.access_token;

  if (token) {
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(targetUserId)}/revoke-role-verification`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: trimmedReason ?? undefined }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        result?: RevokeRpcPayload;
      } | null;

      if (res.ok && json?.ok && json?.result) {
        rpcPayload = json.result;
      } else if (res.status !== 404 && res.status !== 503 && json?.error) {
        throw new Error(json.error);
      }
    } catch (err) {
      if (err instanceof Error && !err.message.includes('Failed to fetch')) {
        throw err;
      }
    }
  }

  if (!rpcPayload) {
    const { data: rpcData, error: rpcError } = await client.rpc('revoke_user_role_and_verification', {
      target_user_id: targetUserId,
      p_reason: trimmedReason,
    });

    if (rpcError) {
      const code = (rpcError.code ?? '').trim();
      const msg = (rpcError.message ?? '').toLowerCase();
      if (
        code === 'PGRST202' ||
        code === '42883' ||
        msg.includes('could not find the function') ||
        (msg.includes('function') && msg.includes('does not exist'))
      ) {
        throw new Error(
          'الدالة الآمنة revoke_user_role_and_verification غير متاحة بعد في قاعدة البيانات. يرجى تطبيق ترحيل 024_rbac_editor_ownership_revoke_role.sql.'
        );
      }
      if (code === '42501' || msg.includes('permission denied') || msg.includes('not authorized')) {
        throw new Error('صلاحية سحب الدور والتوثيق محصورة بالمسؤول الأعلى فقط.');
      }
      throw rpcError;
    }

    rpcPayload = (rpcData ?? null) as RevokeRpcPayload | null;
  }

  const confirmed = rpcPayload as RevokeRpcPayload | null;
  if (!confirmed || confirmed.ok !== true || confirmed.user_id !== targetUserId || confirmed.to_role !== 'reader') {
    throw new Error('لم تؤكد قاعدة البيانات سحب الدور والتوثيق بشكل كامل. يرجى تحديث القائمة والتحقق.');
  }

  // Re-verify persisted role in public.user_roles
  const { data: verifiedRow, error: verifyErr } = await client
    .from('user_roles')
    .select('user_id, role')
    .eq('user_id', targetUserId)
    .maybeSingle();

  if (verifyErr) {
    throw new Error(`تم سحب الدور لكن تعذّر التحقق من الحالة المحدثة: ${verifyErr.message}`);
  }
  if (!verifiedRow || verifiedRow.role !== 'reader') {
    throw new Error('لم ينعكس الدور «قارئ» في جدول user_roles بعد السحب.');
  }

  invalidateAdminCache();
  return {
    userId: targetUserId,
    fromRole: (confirmed.from_role ?? currentTargetRole ?? 'reader') as AppRole,
    toRole: 'reader',
    revokedBadges: Number(confirmed.revoked_badges ?? 0),
    revokedSessions: Number(confirmed.revoked_sessions ?? 0),
  };
}

export async function updateUserRestriction(
  targetUserId: string,
  patch: { is_restricted?: boolean; is_banned?: boolean },
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('profiles').update(patch).eq('id', targetUserId);
  if (error) throw error;
  invalidateAdminCache();
  await logAuditAction(actorId, 'update_user_restriction', 'profiles', targetUserId, patch);
}

/* ========================= التعليقات والبلاغات ========================= */

export async function fetchAdminComments(): Promise<CommentItem[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('comments')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;

  const rows = (data ?? []) as CommentItem[];
  const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
  if (userIds.length === 0) return rows;

  const { data: profs } = await client
    .from('profiles')
    .select('id, full_name, avatar_url, username')
    .in('id', userIds);

  const profMap = new Map<string, CommentItem['profile']>();
  for (const p of profs ?? []) {
    profMap.set(p.id as string, p as CommentItem['profile']);
  }

  return rows.map((r) => ({ ...r, profile: profMap.get(r.user_id) ?? null }));
}

export async function moderateComment(
  commentId: string,
  patch: { is_pinned?: boolean; is_hidden?: boolean },
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('comments').update(patch).eq('id', commentId);
  if (error) throw error;
  invalidateAdminCache();
  await logAuditAction(actorId, 'moderate_comment', 'comments', commentId, patch);
}

export async function deleteAdminComment(commentId: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('comments').delete().eq('id', commentId);
  if (error) throw error;
  invalidateAdminCache();
  await logAuditAction(actorId, 'delete_comment', 'comments', commentId);
}

export async function fetchAdminReports(): Promise<ReportItem[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('comment_reports')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ReportItem[];
}

export async function resolveReport(
  reportId: string,
  status: ReportStatus,
  adminNote: string,
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('comment_reports')
    .update({ status, admin_note: adminNote, resolved_by: actorId })
    .eq('id', reportId);
  if (error) throw error;
  invalidateAdminCache();
  await logAuditAction(actorId, 'resolve_report', 'comment_reports', reportId, { status });
}

/* ========================= طلبات الانضمام والكتّاب وهيئة التحرير ========================= */

export async function fetchAdminSubmissions(): Promise<Submission[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('submissions')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Submission[];
}

export interface SubmissionEmailResult {
  ok: boolean;
  skipped?: boolean;
  reason?:
    | 'status_unchanged'
    | 'archive_email_disabled'
    | 'already_sent'
    | 'duplicate_prevented'
    | 'unsupported_status';
  status?: SubmissionEmailStatus;
  error?: string;
  log?: SubmissionEmailLog;
}

export async function fetchSubmissionEmailLogs(
  submissionId?: string
): Promise<{ logs: SubmissionEmailLog[]; migrationMissing: boolean }> {
  const client = requireSupabase();
  let query = client
    .from('submission_email_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500);

  if (submissionId) {
    query = query.eq('submission_id', submissionId);
  }

  const { data, error } = await query;
  if (error) {
    const code = (error.code ?? '').trim();
    const msg = (error.message ?? '').toLowerCase();
    if (
      code === '42P01' ||
      code === 'PGRST205' ||
      (msg.includes('relation') && msg.includes('does not exist')) ||
      msg.includes('could not find the table')
    ) {
      return { logs: [], migrationMissing: true };
    }
    throw error;
  }

  return { logs: (data ?? []) as SubmissionEmailLog[], migrationMissing: false };
}

export async function fetchArchiveEmailSetting(): Promise<boolean> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('site_settings')
    .select('value')
    .eq('key', 'email')
    .maybeSingle();
  if (error || !data?.value) return false;
  return Boolean((data.value as Record<string, unknown>).send_email_on_archive);
}

export async function updateArchiveEmailSetting(
  enabled: boolean,
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('site_settings').upsert(
    {
      key: 'email',
      value: { send_email_on_archive: enabled },
      updated_by: actorId,
    },
    { onConflict: 'key' }
  );
  if (error) throw error;
  await logAuditAction(actorId, 'update_site_settings', 'site_settings', 'email', {
    send_email_on_archive: enabled,
  });
}

export async function triggerSubmissionEmail(params: {
  submissionId: string;
  newStatus: SubmissionStatus;
  previousStatus?: SubmissionStatus;
  applicantMessage?: string;
  isRetry?: boolean;
}): Promise<SubmissionEmailResult> {
  const client = requireSupabase();
  try {
    const { data, error } = await client.functions.invoke('send-submission-email', {
      body: {
        submissionId: params.submissionId,
        newStatus: params.newStatus,
        previousStatus: params.previousStatus,
        applicantMessage: (params.applicantMessage ?? '').trim(),
        isRetry: Boolean(params.isRetry),
      },
    });

    if (error) {
      // FunctionsHttpError may include a JSON response payload in context
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        const parsed = (await ctx.json().catch(() => null)) as SubmissionEmailResult | null;
        if (parsed && typeof parsed.ok === 'boolean') {
          return parsed;
        }
      }
      return {
        ok: false,
        status: 'failed',
        error:
          error.message?.includes('Failed to send a request')
            ? 'خدمة إرسال البريد (Edge Function: send-submission-email) غير منشورة أو غير متاحة حالياً.'
            : error.message || 'تعذّر الاتصال بخدمة إرسال البريد الإلكتروني.',
      };
    }

    if (data && typeof data === 'object') {
      return data as SubmissionEmailResult;
    }

    return {
      ok: false,
      status: 'failed',
      error: 'استجابة غير متوقعة من خدمة إرسال البريد.',
    };
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      error:
        err instanceof Error
          ? err.message
          : 'تعذّر الاتصال بخدمة إرسال البريد الإلكتروني.',
    };
  }
}

export async function reviewSubmission(
  submission: Submission,
  status: SubmissionStatus,
  internalNote: string,
  actorId: string,
  options?: {
    notifyApplicant?: boolean;
    sendEmail?: boolean;
    applicantMessage?: string;
  }
): Promise<{ statusChanged: boolean; emailResult: SubmissionEmailResult | null }> {
  const client = requireSupabase();
  const statusChanged = submission.status !== status;

  const { error } = await client
    .from('submissions')
    .update({
      status,
      internal_note: internalNote,
      reviewed_by: actorId,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', submission.id);
  if (error) throw error;

  // Optionally notify applicant via in-app notifications ONLY (never exposing internal_note)
  if (statusChanged && options?.notifyApplicant && submission.applicant_user_id) {
    const titleMap: Partial<Record<SubmissionStatus, string>> = {
      under_review: 'طلبك قيد المراجعة في المساحة',
      needs_info: 'نحتاج معلومات إضافية حول طلبك',
      approved: 'تم قبول طلب انضمامك إلى المساحة',
      rejected: 'تحديث حول طلب انضمامك إلى المساحة',
    };
    const bodyMap: Partial<Record<SubmissionStatus, string>> = {
      under_review: 'بدأت هيئة التحرير بمراجعة طلبك وسنتواصل معك عند اتخاذ القرار.',
      needs_info: 'يرجى التواصل عبر البريد الرسمي للمجلة (fdm42143@gmail.com) لاستكمال بعض التفاصيل.',
      approved:
        'تم قبول طلبك مبدئياً. ستتواصل معك الإدارة لإتمام الخطوات التالية؛ علماً أن صلاحيات التحرير تُمنح بقرار مستقل.',
      rejected:
        'نشكر لك اهتمامك بمجلة المساحة، ونعتذر عن عدم إمكانية قبول الطلب في المرحلة الحالية.',
    };
    const title = titleMap[status];
    const body = bodyMap[status];
    if (title && body) {
      try {
        await client.from('notifications').insert({
          user_id: submission.applicant_user_id,
          type: 'editorial_notice',
          title,
          body,
          link_url: '/notifications',
        });
      } catch {
        // Non-blocking notification insert
      }
    }
  }

  await logAuditAction(actorId, 'review_submission', 'submissions', submission.id, {
    application_type: submission.application_type ?? 'writer',
    from_status: submission.status,
    to_status: status,
  });

  // Trigger transactional email ONLY when status actually changed
  let emailResult: SubmissionEmailResult | null = null;
  if (statusChanged && options?.sendEmail !== false && status !== 'pending') {
    emailResult = await triggerSubmissionEmail({
      submissionId: submission.id,
      newStatus: status,
      previousStatus: submission.status,
      applicantMessage: options?.applicantMessage ?? '',
      isRetry: false,
    });
  }

  invalidateAdminCache();
  return { statusChanged, emailResult };
}

export async function updateSubmissionVolunteerStatus(
  submissionId: string,
  volunteerRoleStatus: VolunteerRoleStatus,
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('submissions')
    .update({ volunteer_role_status: volunteerRoleStatus })
    .eq('id', submissionId);
  if (error) throw error;
  invalidateAdminCache();
  await logAuditAction(actorId, 'update_volunteer_status', 'submissions', submissionId, {
    volunteer_role_status: volunteerRoleStatus,
  });
}

export async function lookupProfileByEmail(
  email: string
): Promise<{ user_id: string; full_name: string; current_role: AppRole } | null> {
  const cleaned = normalizeEmailInput(email);
  if (!cleaned) return null;
  const client = requireSupabase();
  const { data, error } = await client.rpc('lookup_profile_by_email', {
    target_email: cleaned,
  });
  if (error) throw error;
  const rows = (data ?? []) as Array<{ user_id: string; full_name: string; current_role: AppRole }>;
  return rows[0] ?? null;
}

export interface VerifiedSubmissionAccount {
  found: boolean;
  mismatch: boolean;
  user_id?: string;
  full_name?: string;
  current_role?: AppRole;
  linked_on_submission?: boolean;
  message?: string;
}

/**
 * Verifies the exact user account linked to a join submission by normalized email
 * and checks consistency with submission.applicant_user_id (refuses conflicting identities).
 */
export async function resolveVerifiedAccountForSubmission(
  submission: Submission
): Promise<VerifiedSubmissionAccount> {
  const cleanedEmail = normalizeEmailInput(submission.email || '');
  if (!cleanedEmail) {
    return {
      found: false,
      mismatch: false,
      message: 'لا يحتوي هذا الطلب على بريد إلكتروني صالح للتحقق من الحساب.',
    };
  }

  const byEmail = await lookupProfileByEmail(cleanedEmail);
  const subUid = submission.applicant_user_id?.trim() || null;

  if (!byEmail) {
    return {
      found: false,
      mismatch: Boolean(subUid),
      message: subUid
        ? 'تنبيه أمني: هذا الطلب مرتبط بمعرّف مستخدم لكن البريد الإلكتروني المسجل في الطلب لا يطابق أي حساب حالي. لن يُمنح أي دور تلقائياً.'
        : 'لا يوجد حساب مسجّل بهذا البريد الإلكتروني حتى الآن. يجب أن يسجّل المتقدم حساباً بنفس البريد قبل منحه دور المحرر.',
    };
  }

  if (subUid && byEmail.user_id !== subUid) {
    return {
      found: false,
      mismatch: true,
      message:
        'تعارض في هوية الحساب: معرّف المستخدم المرتبط بالطلب يختلف عن صاحب البريد الإلكتروني. أُلغيت عملية منح الدور منعاً للخطأ.',
    };
  }

  return {
    found: true,
    mismatch: false,
    user_id: byEmail.user_id,
    full_name: byEmail.full_name,
    current_role: byEmail.current_role,
    linked_on_submission: subUid === byEmail.user_id,
  };
}

export interface GrantEditorResult {
  granted: boolean;
  alreadyHadHigherOrEqual: boolean;
  account: VerifiedSubmissionAccount;
  message: string;
}

/**
 * Founder-only verified assignment of the 'editor' role to the account matching a join submission.
 * Uses public.set_user_role_safe exclusively and verifies DB persistence before reporting success.
 */
export async function grantEditorRoleForSubmission(
  submission: Submission,
  actorId: string,
  actorRole: AppRole
): Promise<GrantEditorResult> {
  if (actorRole !== 'founder') {
    throw new Error('منح دور المحرر يقتصر حصراً على حساب المؤسس.');
  }

  const account = await resolveVerifiedAccountForSubmission(submission);
  if (!account.found || !account.user_id) {
    return {
      granted: false,
      alreadyHadHigherOrEqual: false,
      account,
      message:
        account.message ||
        'لا يوجد حساب مطابق مرتبط بهذا الطلب؛ لم يُمنح دور المحرر.',
    };
  }

  if (account.user_id === actorId) {
    throw new Error('لا يمكنك تغيير دور حسابك الشخصي من طلب انضمام.');
  }
  if (account.current_role === 'founder') {
    throw new Error('لا يمكن تعديل دور حساب المؤسس.');
  }
  if (account.current_role === 'editor_in_chief' || account.current_role === 'editor') {
    // Still ensure submission.applicant_user_id is cleanly linked if previously null
    if (!submission.applicant_user_id) {
      const client = requireSupabase();
      await client
        .from('submissions')
        .update({ applicant_user_id: account.user_id })
        .eq('id', submission.id)
        .is('applicant_user_id', null);
    }
    return {
      granted: false,
      alreadyHadHigherOrEqual: true,
      account,
      message:
        account.current_role === 'editor'
          ? 'هذا الحساب يملك دور «محرر» بالفعل في قاعدة البيانات وتم التحقق من ربطه بالطلب.'
          : 'هذا الحساب يملك صلاحية أعلى من المحرر بالفعل (رئيس تحرير)؛ لم يُخفَّض دوره.',
    };
  }

  const verified = await updateUserRole(
    account.user_id,
    'editor',
    actorId,
    account.current_role
  );

  // Safely link submission.applicant_user_id if it wasn't linked yet
  const client = requireSupabase();
  if (!submission.applicant_user_id) {
    await client
      .from('submissions')
      .update({ applicant_user_id: verified.userId })
      .eq('id', submission.id)
      .is('applicant_user_id', null);
  }

  try {
    await logAuditAction(actorId, 'grant_editor_from_submission', 'submissions', submission.id, {
      target_user_id: verified.userId,
      from_role: verified.fromRole,
      to_role: verified.toRole,
    });
  } catch {
    // Role is already verified in user_roles; non-blocking audit log
  }

  invalidateAdminCache();
  return {
    granted: true,
    alreadyHadHigherOrEqual: false,
    account: {
      ...account,
      current_role: verified.toRole,
      linked_on_submission: true,
    },
    message: `تم التحقق من حفظ دور «محرر» (editor) في قاعدة البيانات للحساب المرتبط (${account.full_name || submission.email}).`,
  };
}

export interface GrantWriterResult {
  account_found: boolean;
  user_id?: string;
  role_granted: boolean;
  author_id?: string;
  author_name?: string;
  author_created: boolean;
  current_role?: AppRole;
  message?: string;
}

export interface GrantWriterOptions {
  previousLinkedAuthorId?: string | null;
  previousRole?: AppRole;
  email?: string;
}

/**
 * Calls the confirmed live 1-argument RPC:
 *   public.grant_writer_from_submission(target_submission_id uuid) -> uuid
 * Also remains forward-compatible if the DB is later upgraded to return jsonb.
 */
export async function grantWriterFromSubmission(
  submissionId: string,
  options?: GrantWriterOptions
): Promise<GrantWriterResult> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('grant_writer_from_submission', {
    target_submission_id: submissionId,
  });
  if (error) throw error;

  // Forward-compatible handling if a future migration returns jsonb metadata
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Partial<GrantWriterResult>;
    return {
      account_found: Boolean(obj.account_found),
      user_id: obj.user_id,
      role_granted: Boolean(obj.role_granted),
      author_id: obj.author_id,
      author_name: obj.author_name,
      author_created: Boolean(obj.author_created),
      current_role: obj.current_role,
      message: obj.message,
    };
  }

  // Confirmed live return type: uuid (author_id) or null
  const returnedAuthorId = typeof data === 'string' ? data.trim() : '';
  if (!returnedAuthorId) {
    return {
      account_found: false,
      role_granted: false,
      author_created: false,
      message:
        'لم تُرجع قاعدة البيانات معرّف ملف كاتب مرتبط. تأكد من تسجيل حساب مطابق بنفس البريد الإلكتروني ثم أعد المحاولة.',
    };
  }

  // Verify persisted links in submissions & authors (read-only follow-up)
  let linkedUserId: string | undefined;
  let authorName: string | undefined;
  let currentRole: AppRole | undefined;
  let subEmail = options?.email?.trim() || '';

  try {
    const [subRes, authorRes] = await Promise.allSettled([
      client
        .from('submissions')
        .select('applicant_user_id, linked_author_id, email')
        .eq('id', submissionId)
        .maybeSingle(),
      client
        .from('authors')
        .select('id, user_id, display_name')
        .eq('id', returnedAuthorId)
        .maybeSingle(),
    ]);

    if (subRes.status === 'fulfilled' && subRes.value.data) {
      const s = subRes.value.data as {
        applicant_user_id?: string | null;
        linked_author_id?: string | null;
        email?: string | null;
      };
      if (s.applicant_user_id) linkedUserId = s.applicant_user_id;
      if (!subEmail && s.email) subEmail = s.email;
    }

    if (authorRes.status === 'fulfilled' && authorRes.value.data) {
      const a = authorRes.value.data as {
        id: string;
        user_id?: string | null;
        display_name?: string | null;
      };
      if (!linkedUserId && a.user_id) linkedUserId = a.user_id;
      if (a.display_name) authorName = a.display_name;
    }

    if (subEmail) {
      const lookedUp = await lookupProfileByEmail(subEmail);
      if (lookedUp) {
        currentRole = lookedUp.current_role;
        if (!linkedUserId) linkedUserId = lookedUp.user_id;
      }
    }
  } catch {
    // RPC already committed atomically; follow-up metadata lookup is best-effort
  }

  const prevRole = options?.previousRole;
  const roleGranted =
    prevRole === undefined
      ? currentRole === 'contributor'
      : prevRole === 'reader' && (currentRole === undefined || currentRole === 'contributor');
  // Note: the live 1-arg RPC returns only the author uuid (not a created/reused flag),
  // so this indicates whether the submission became newly linked to that author record.
  const authorCreated =
    !options?.previousLinkedAuthorId || options.previousLinkedAuthorId !== returnedAuthorId;

  invalidatePublicContentCache();
  invalidateAdminCache();
  return {
    account_found: true,
    user_id: linkedUserId,
    role_granted: roleGranted,
    author_id: returnedAuthorId,
    author_name: authorName,
    author_created: authorCreated,
    current_role: currentRole,
  };
}

export async function rollbackSubmissionStatus(
  submission: Submission,
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('submissions')
    .update({
      status: submission.status,
      internal_note: submission.internal_note ?? '',
      reviewed_by: submission.reviewed_by ?? null,
      reviewed_at: submission.reviewed_at ?? null,
    })
    .eq('id', submission.id);
  if (error) throw error;
  invalidateAdminCache();
  try {
    await logAuditAction(actorId, 'submission_status_changed', 'submissions', submission.id, {
      reason: 'rollback_after_grant_writer_failure',
      reverted_to_status: submission.status,
    });
  } catch {
    // Status rollback already succeeded
  }
}

export async function fetchEditorialReviews(articleId: string): Promise<EditorialReview[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('editorial_reviews')
    .select('*')
    .eq('article_id', articleId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as EditorialReview[];
}

export async function createEditorialReview(
  articleId: string,
  reviewerId: string,
  decision: EditorialDecision,
  note: string
): Promise<EditorialReview> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('editorial_reviews')
    .insert({
      article_id: articleId,
      reviewer_id: reviewerId,
      decision,
      note: note.trim(),
    })
    .select('*')
    .single();
  if (error) throw error;
  await logAuditAction(reviewerId, 'create_editorial_review', 'editorial_reviews', (data as EditorialReview).id, {
    article_id: articleId,
    decision,
  });
  return data as EditorialReview;
}

export async function saveAuthor(
  input: Partial<Author> & { display_name: string; editorial_order?: number },
  actorId: string
): Promise<Author> {
  const client = requireSupabase();
  const socialLinks: Record<string, string> = { ...(input.social_links ?? {}) };
  if (input.editorial_order !== undefined && Number.isFinite(input.editorial_order)) {
    socialLinks.editorial_order = String(input.editorial_order);
  }

  const slug = input.slug
    ? normalizeAsciiSlug(input.slug, 'author')
    : normalizeAsciiSlug(input.display_name, 'author');

  const payload = {
    display_name: input.display_name.trim(),
    slug,
    title: input.title?.trim() || 'كاتب مساهم',
    bio: input.bio?.trim() ?? '',
    literary_biography: input.literary_biography?.trim() ?? '',
    avatar_url: input.avatar_url?.trim() || null,
    is_poet: Boolean(input.is_poet),
    is_editorial_board: Boolean(input.is_editorial_board),
    is_featured: Boolean(input.is_featured),
    website_url: input.website_url?.trim() || null,
    social_links: socialLinks,
  };

  let saved: Author;
  if (input.id) {
    const { data, error } = await client
      .from('authors')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') throw new Error('يوجد كاتب آخر بنفس المعرّف (slug).');
      throw error;
    }
    saved = data as Author;
  } else {
    const { data, error } = await client
      .from('authors')
      .insert(payload)
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') throw new Error('يوجد كاتب آخر بنفس المعرّف (slug).');
      throw error;
    }
    saved = data as Author;
  }
  await logAuditAction(actorId, input.id ? 'update_author' : 'create_author', 'authors', saved.id, {
    name: saved.display_name,
  });
  invalidatePublicContentCache();
  invalidateAdminCache();
  return saved;
}

export async function deleteAuthor(authorId: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  await client.from('articles').update({ author_id: null }).eq('author_id', authorId);
  const { error } = await client.from('authors').delete().eq('id', authorId);
  if (error) throw error;
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'delete_author', 'authors', authorId);
}

/* ========================= الوسائط والصور (Supabase Storage) ========================= */

const ALLOWED_SIZE_LIMITS: Record<string, number> = {
  'article-covers': 10 * 1024 * 1024,
  'article-images': 10 * 1024 * 1024,
  'author-avatars': 5 * 1024 * 1024,
  'podcast-covers': 10 * 1024 * 1024,
  'podcast-audio': 100 * 1024 * 1024,
  'video-covers': 10 * 1024 * 1024,
  videos: 200 * 1024 * 1024,
};

function normalizeImageMime(file: File): string {
  const t = (file.type || '').toLowerCase();
  if (t === 'image/jpg') return 'image/jpeg';
  if (t) return t;
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'avif') return 'image/avif';
  return 'application/octet-stream';
}

function validateImageFile(file: File, maxBytes: number): void {
  const mime = normalizeImageMime(file);
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(mime)) {
    throw new Error('صيغة الصورة غير مدعومة. الصيغ المسموحة: JPG، PNG، WebP، AVIF.');
  }
  if (file.size > maxBytes) {
    throw new Error(`حجم الصورة يتجاوز الحد المسموح (${Math.round(maxBytes / (1024 * 1024))}MB).`);
  }
}

/**
 * رفع صورة الملف الشخصي بأمان لأي عضو (قارئ، كاتب، محرر، مؤسس)
 * يتفادى مشكلة فشل insert في جدول media للأعضاء غير الإداريين.
 */
export async function uploadUserAvatar(file: File, userId: string): Promise<string> {
  const client = requireSupabase();
  validateImageFile(file, 5 * 1024 * 1024);

  const mime = normalizeImageMime(file);
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'image/avif' ? 'avif' : 'jpg';
  const safePath = `${userId}/avatar-${Date.now()}.${ext}`;

  const { error: uploadError } = await client.storage
    .from('author-avatars')
    .upload(safePath, file, {
      contentType: mime,
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`تعذّر رفع الصورة الشخصية إلى التخزين: ${uploadError.message}`);
  }

  const { data: urlData } = client.storage.from('author-avatars').getPublicUrl(safePath);
  const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`;

  // Attempt media metadata insert silently without breaking avatar update if RLS restricts readers
  try {
    await client.from('media').insert({
      uploaded_by: userId,
      bucket: 'author-avatars',
      storage_path: safePath,
      public_url: urlData.publicUrl,
      file_name: file.name,
      mime_type: mime,
      size_bytes: file.size,
      alt_text: 'صورة شخصية',
      folder: 'avatars',
    });
  } catch {
    // Non-fatal metadata record
  }

  return publicUrl;
}

export async function uploadMediaFile(
  bucket: string,
  file: File,
  actorId: string,
  folder = 'general',
  altText = ''
): Promise<MediaAsset> {
  const client = requireSupabase();
  const maxBytes = ALLOWED_SIZE_LIMITS[bucket] ?? 10 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`حجم الملف يتجاوز الحد المسموح (${Math.round(maxBytes / (1024 * 1024))}MB).`);
  }

  const mime = normalizeImageMime(file);
  if (['article-covers', 'article-images', 'podcast-covers', 'video-covers', 'author-avatars'].includes(bucket)) {
    validateImageFile(file, maxBytes);
  }

  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const safePath =
    bucket === 'author-avatars'
      ? `${actorId}/${Date.now()}.${ext}`
      : `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadError } = await client.storage.from(bucket).upload(safePath, file, {
    contentType: mime,
    cacheControl: '3600',
    upsert: false,
  });
  if (uploadError) {
    throw new Error(`تعذّر رفع الملف إلى الحاوية (${bucket}): ${uploadError.message}`);
  }

  const { data: urlData } = client.storage.from(bucket).getPublicUrl(safePath);

  const { data: mediaRow, error: dbError } = await client
    .from('media')
    .insert({
      uploaded_by: actorId,
      bucket,
      storage_path: safePath,
      public_url: urlData.publicUrl,
      file_name: file.name,
      mime_type: mime,
      size_bytes: file.size,
      alt_text: altText,
      folder,
    })
    .select('*')
    .single();

  if (dbError) {
    // Return synthesized URL object so cover uploads aren't blocked by media metadata RLS
    return {
      id: safePath,
      uploaded_by: actorId,
      bucket,
      storage_path: safePath,
      public_url: urlData.publicUrl,
      file_name: file.name,
      mime_type: mime,
      size_bytes: file.size,
      alt_text: altText,
      folder,
      created_at: new Date().toISOString(),
    };
  }

  return mediaRow as MediaAsset;
}

export async function fetchMediaLibrary(): Promise<MediaAsset[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('media')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(120);
  if (error) throw error;
  return (data ?? []) as MediaAsset[];
}

function escapePostgrestLikeValue(input: string): string {
  return input.replace(/[%_,()"'\\]/g, (ch) => `\\${ch}`);
}

export async function findMediaAssetReferences(asset: MediaAsset): Promise<string[]> {
  const url = (asset.public_url || '').trim();
  if (!url) return [];
  const client = requireSupabase();
  const refs: string[] = [];

  // 1) Articles cover image or embedded in body_text
  const { data: artCovers, error: artCoverErr } = await client
    .from('articles')
    .select('id, title')
    .eq('cover_image_url', url)
    .limit(5);
  if (artCoverErr) {
    throw new Error(`تعذّر التحقق من ارتباط الملف بالمقالات: ${artCoverErr.message}`);
  }
  for (const row of artCovers ?? []) {
    refs.push(`مقال/قصيدة (غلاف): ${row.title}`);
  }

  const safePattern = `%${escapePostgrestLikeValue(url)}%`;
  const { data: artBodies, error: artBodyErr } = await client
    .from('articles')
    .select('id, title')
    .ilike('body_text', safePattern)
    .limit(5);
  if (artBodyErr) {
    throw new Error(`تعذّر التحقق من ارتباط الملف بنصوص المقالات: ${artBodyErr.message}`);
  }
  for (const row of artBodies ?? []) {
    const label = `مقال/قصيدة (داخل النص): ${row.title}`;
    if (!refs.some((r) => r.endsWith(`: ${row.title}`))) {
      refs.push(label);
    }
  }

  // 2) Authors avatars
  const { data: authorRows, error: authorErr } = await client
    .from('authors')
    .select('id, full_name')
    .eq('avatar_url', url)
    .limit(5);
  if (!authorErr) {
    for (const row of authorRows ?? []) {
      refs.push(`كاتب: ${row.full_name}`);
    }
  }

  // 3) Videos cover images
  const { data: videoRows, error: videoErr } = await client
    .from('videos')
    .select('id, title')
    .eq('cover_image_url', url)
    .limit(5);
  if (!videoErr) {
    for (const row of videoRows ?? []) {
      refs.push(`فيديو: ${row.title}`);
    }
  }

  // 4) Poets portraits (optional encyclopedia table)
  const { data: poetRows, error: poetErr } = await client
    .from('poets')
    .select('id, full_name')
    .eq('avatar_url', url)
    .limit(5);
  if (!poetErr) {
    for (const row of poetRows ?? []) {
      refs.push(`شاعر: ${row.full_name}`);
    }
  }

  // 5) Figures portraits (optional encyclopedia table)
  const { data: figureRows, error: figureErr } = await client
    .from('figures')
    .select('id, full_name')
    .eq('avatar_url', url)
    .limit(5);
  if (!figureErr) {
    for (const row of figureRows ?? []) {
      refs.push(`شخصية: ${row.full_name}`);
    }
  }

  return refs;
}

export async function deleteMediaAsset(asset: MediaAsset, actorId: string): Promise<void> {
  const client = requireSupabase();
  const refs = await findMediaAssetReferences(asset);
  if (refs.length > 0) {
    const preview = refs.slice(0, 3).join('، ');
    const more = refs.length > 3 ? ` و+${refs.length - 3} عناصر أخرى` : '';
    throw new Error(
      `لا يمكن حذف «${asset.file_name}» لأنه ما يزال مستخدماً في: ${preview}${more}. أزل ارتباطه أولاً حمايةً للمحتوى المنشور.`
    );
  }
  const { error: storageErr } = await client.storage.from(asset.bucket).remove([asset.storage_path]);
  if (storageErr) {
    throw new Error(`تعذّر حذف الملف من التخزين: ${storageErr.message}`);
  }
  const { error } = await client.from('media').delete().eq('id', asset.id);
  if (error) throw error;
  invalidateAdminCache();
  await logAuditAction(actorId, 'delete_media', 'media', asset.id, { file: asset.file_name });
}

/* ========================= المشتركين، الإعدادات، والسجل ========================= */

export async function fetchNewsletterSubscribers(): Promise<NewsletterSubscriber[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('newsletter_subscribers')
    .select('id, email, status, subscribed_at')
    .order('subscribed_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as NewsletterSubscriber[];
}

export async function updateSiteSettings(
  key: keyof SiteSettingsMap,
  value: Record<string, unknown>,
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('site_settings')
    .upsert({ key, value, updated_by: actorId }, { onConflict: 'key' });
  if (error) throw error;
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'update_site_settings', 'site_settings', key);
}

export const INTERNAL_AUDIT_EXCLUDED_ENTITY_TYPES = [
  'ai_vault_snapshot',
  'ai_editor_job',
  'news_draft_queue',
  'news_ai_vault_snapshot',
  'news_archive_restore_state',
  'news_schedulers_state',
] as const;

export interface FetchAuditLogsOptions {
  limit?: number;
  offset?: number;
}

export async function fetchAuditLogs(opts: FetchAuditLogsOptions = {}): Promise<AuditLog[]> {
  const client = requireSupabase();
  const limit = Math.max(10, Math.min(200, Math.floor(opts.limit ?? 50)));
  const offset = Math.max(0, Math.floor(opts.offset ?? 0));
  const excludedCsv = `(${INTERNAL_AUDIT_EXCLUDED_ENTITY_TYPES.map((t) => `"${t}"`).join(',')})`;

  const primary = await client
    .from('audit_logs')
    .select('id, actor_id, action, entity_type, entity_id, details, created_at')
    .not('entity_type', 'in', excludedCsv)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (!primary.error) {
    return (primary.data ?? []) as AuditLog[];
  }

  const errCode = (primary.error as { code?: string }).code;
  const errMsg = String(primary.error.message || '').toLowerCase();
  const isTimeout = errCode === '57014' || errMsg.includes('statement timeout');

  if (isTimeout) {
    // Fallback projection omitting heavy JSONB details column while keeping the exact same RLS & exclusions
    const fallback = await client
      .from('audit_logs')
      .select('id, actor_id, action, entity_type, entity_id, created_at')
      .not('entity_type', 'in', excludedCsv)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (!fallback.error) {
      return (fallback.data ?? []).map((row) => ({
        id: String(row.id ?? ''),
        actor_id: row.actor_id ?? null,
        action: String(row.action ?? ''),
        entity_type: String(row.entity_type ?? ''),
        entity_id: row.entity_id ?? null,
        details: {},
        created_at: String(row.created_at ?? ''),
      })) as AuditLog[];
    }
    throw fallback.error;
  }

  throw primary.error;
}

export async function fetchSmartEditorArticleIds(): Promise<Set<string>> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('audit_logs')
    .select('entity_id')
    .eq('entity_type', 'articles')
    .eq('action', 'create_article')
    .contains('details', { source: 'smart_editor' })
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) return new Set();
  const ids = new Set<string>();
  for (const row of data ?? []) {
    const id = (row as { entity_id?: string | null }).entity_id;
    if (typeof id === 'string' && id.trim()) ids.add(id);
  }
  return ids;
}

/* ========================= رفع الملفات مع شريط تقدم وتحقق فعلي ========================= */

export function extractStoragePathFromPublicUrl(url: string | null | undefined, bucket: string): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${bucket}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const raw = url.slice(idx + marker.length).split('?')[0].split('#')[0];
  try {
    return decodeURIComponent(raw) || null;
  } catch {
    return raw || null;
  }
}

function validateBucketFileAndMime(bucket: string, file: File): string {
  if (bucket === 'podcast-audio') {
    const err = validateAudioFile(file);
    if (err) throw new Error(err);
    return normalizeAudioMime(file);
  }
  if (bucket === 'videos') {
    const err = validateVideoFile(file);
    if (err) throw new Error(err);
    return normalizeVideoMime(file);
  }
  if (bucket === 'podcast-covers' || bucket === 'video-covers') {
    const err = validateCoverImageFile(file);
    if (err) throw new Error(err);
    return normalizeCoverMime(file);
  }
  const maxBytes = ALLOWED_SIZE_LIMITS[bucket] ?? 10 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`حجم الملف يتجاوز الحد المسموح (${Math.round(maxBytes / (1024 * 1024))}MB).`);
  }
  return normalizeCoverMime(file);
}

async function verifyUploadedPublicUrl(publicUrl: string): Promise<boolean> {
  try {
    const res = await fetch(publicUrl, { method: 'HEAD', cache: 'no-store' });
    if (res.ok) return true;
    // Some CDNs block HEAD; verify via tiny ranged GET
    const getRes = await fetch(publicUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      cache: 'no-store',
    });
    return getRes.ok || getRes.status === 206;
  } catch {
    return false;
  }
}

export async function uploadMediaFileWithProgress(
  bucket: string,
  file: File,
  actorId: string,
  folder = 'general',
  altText = '',
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<MediaAsset> {
  const client = requireSupabase();
  const mime = validateBucketFileAndMime(bucket, file);

  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const safePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData.session?.access_token;

  onProgress?.(2);

  let uploadedViaXhr = false;
  if (supabaseUrl && supabaseAnonKey && accessToken && typeof XMLHttpRequest !== 'undefined') {
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const encodedPath = safePath
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      const endpoint = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;

      const handleAbort = () => {
        xhr.abort();
      };
      if (signal) {
        if (signal.aborted) {
          reject(new Error('تم إلغاء عملية الرفع.'));
          return;
        }
        signal.addEventListener('abort', handleAbort, { once: true });
      }

      xhr.open('POST', endpoint, true);
      xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
      xhr.setRequestHeader('apikey', supabaseAnonKey);
      xhr.setRequestHeader('Content-Type', mime);
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.setRequestHeader('Cache-Control', '3600');

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) {
          const pct = Math.min(96, Math.max(5, Math.round((e.loaded / e.total) * 96)));
          onProgress?.(pct);
        }
      };

      xhr.onload = () => {
        signal?.removeEventListener('abort', handleAbort);
        if (xhr.status >= 200 && xhr.status < 300) {
          uploadedViaXhr = true;
          resolve();
        } else {
          let detail = `رمز الاستجابة ${xhr.status}`;
          try {
            const parsed = JSON.parse(xhr.responseText || '{}') as {
              message?: string;
              error?: string;
            };
            detail = parsed.message || parsed.error || detail;
          } catch {
            // keep default detail
          }
          reject(new Error(`تعذّر رفع الملف إلى التخزين (${bucket}): ${detail}`));
        }
      };

      xhr.onerror = () => {
        signal?.removeEventListener('abort', handleAbort);
        reject(new Error('انقطع الاتصال أثناء رفع الملف. تحقق من الشبكة ثم أعد المحاولة.'));
      };

      xhr.onabort = () => {
        signal?.removeEventListener('abort', handleAbort);
        reject(new Error('تم إلغاء عملية الرفع.'));
      };

      xhr.send(file);
    });
  }

  if (!uploadedViaXhr) {
    const { error: uploadError } = await client.storage.from(bucket).upload(safePath, file, {
      contentType: mime,
      cacheControl: '3600',
      upsert: false,
    });
    if (uploadError) {
      throw new Error(`تعذّر رفع الملف إلى الحاوية (${bucket}): ${uploadError.message}`);
    }
    onProgress?.(92);
  }

  const { data: urlData } = client.storage.from(bucket).getPublicUrl(safePath);
  const publicUrl = urlData.publicUrl;

  // Verify the file is actually reachable in storage before claiming success
  const verified = await verifyUploadedPublicUrl(publicUrl);
  if (!verified) {
    const folderPart = safePath.includes('/') ? safePath.slice(0, safePath.lastIndexOf('/')) : '';
    const filePart = safePath.includes('/') ? safePath.slice(safePath.lastIndexOf('/') + 1) : safePath;
    const { data: listRows, error: listErr } = await client.storage
      .from(bucket)
      .list(folderPart, { limit: 100, search: filePart });
    const existsInBucket = !listErr && Array.isArray(listRows) && listRows.some((r) => r.name === filePart);
    if (!existsInBucket) {
      throw new Error(
        `تم إرسال الملف لكن تعذّر التحقق من وجوده الفعلي داخل الحاوية (${bucket}). تحقق من إعدادات التخزين أو أعد المحاولة.`
      );
    }
  }

  onProgress?.(100);

  const { data: mediaRow, error: dbError } = await client
    .from('media')
    .insert({
      uploaded_by: actorId,
      bucket,
      storage_path: safePath,
      public_url: publicUrl,
      file_name: file.name,
      mime_type: mime,
      size_bytes: file.size,
      alt_text: altText,
      folder,
    })
    .select('*')
    .single();

  if (dbError) {
    return {
      id: safePath,
      uploaded_by: actorId,
      bucket,
      storage_path: safePath,
      public_url: publicUrl,
      file_name: file.name,
      mime_type: mime,
      size_bytes: file.size,
      alt_text: altText,
      folder,
      created_at: new Date().toISOString(),
    };
  }

  return mediaRow as MediaAsset;
}

export async function deleteStorageObjectByPath(
  bucket: string,
  storagePath: string,
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error: storageErr } = await client.storage.from(bucket).remove([storagePath]);
  if (storageErr) {
    throw new Error(`تعذّر حذف الملف من التخزين: ${storageErr.message}`);
  }
  // Best-effort metadata cleanup
  await client.from('media').delete().eq('bucket', bucket).eq('storage_path', storagePath);
  await logAuditAction(actorId, 'delete_media', 'media', storagePath, { bucket });
}

/* ========================= إدارة البرامج والحلقات الصوتية (البودكاست) ========================= */

export interface SavePodcastShowInput {
  id?: string;
  title: string;
  slug?: string;
  description?: string;
  host_name: string;
  cover_image_url?: string | null;
  category_id?: string | null;
  is_active?: boolean;
}

export async function fetchAdminPodcastShows(): Promise<PodcastShow[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('podcast_shows')
    .select('*')
    .neq('slug', AUDIO_WORKS_SHOW_SLUG)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as PodcastShow[];
}

export async function savePodcastShow(
  input: SavePodcastShowInput,
  actorId: string
): Promise<PodcastShow> {
  const client = requireSupabase();
  const cleanTitle = input.title.trim();
  const cleanHost = input.host_name.trim();
  if (!cleanTitle) throw new Error('عنوان البرنامج الصوتي مطلوب.');
  if (!cleanHost) throw new Error('اسم مقدم البرنامج مطلوب.');

  const baseSlug = slugify(input.slug?.trim() || cleanTitle);
  const payload = {
    title: cleanTitle,
    slug: baseSlug,
    description: (input.description ?? '').trim(),
    host_name: cleanHost,
    cover_image_url: input.cover_image_url || null,
    category_id: input.category_id || null,
    is_active: input.is_active ?? true,
  };

  let row: PodcastShow;
  if (input.id) {
    const { data, error } = await client
      .from('podcast_shows')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) throw error;
    row = data as PodcastShow;
  } else {
    const { data, error } = await client
      .from('podcast_shows')
      .insert(payload)
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') {
        const retryPayload = { ...payload, slug: `${baseSlug}-${Date.now().toString(36).slice(-4)}` };
        const { data: retryData, error: retryErr } = await client
          .from('podcast_shows')
          .insert(retryPayload)
          .select('*')
          .single();
        if (retryErr) throw retryErr;
        row = retryData as PodcastShow;
      } else {
        throw error;
      }
    } else {
      row = data as PodcastShow;
    }
  }

  await logAuditAction(actorId, 'save_podcast_show', 'podcast_shows', row.id, {
    title: row.title,
  });
  invalidatePublicContentCache();
  invalidateAdminCache();
  return row;
}

export async function deletePodcastShow(showId: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('podcast_shows').delete().eq('id', showId);
  if (error) throw error;
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'delete_podcast_show', 'podcast_shows', showId);
}

export interface SavePodcastEpisodeInput {
  id?: string;
  show_id: string;
  title: string;
  slug?: string;
  description?: string;
  audio_url: string;
  cover_image_url?: string | null;
  video_url?: string | null;
  show_video?: boolean;
  player_logo_id?: number;
  allow_official_embed?: boolean;
  show_source_link?: boolean;
  duration_seconds?: number;
  episode_number?: number | null;
  published_at?: string;
  is_published: boolean;
}

export async function fetchAdminPodcastEpisodes(): Promise<PodcastEpisode[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('podcast_episodes')
    .select('*, show:podcast_shows(*)')
    .order('published_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as PodcastEpisode[])
    .filter((ep) => ep.show?.slug !== AUDIO_WORKS_SHOW_SLUG)
    .map(hydratePodcastEpisode);
}

export async function savePodcastEpisode(
  input: SavePodcastEpisodeInput,
  actorId: string
): Promise<PodcastEpisode> {
  const client = requireSupabase();
  const cleanTitle = input.title.trim();
  const cleanAudioUrl = input.audio_url.trim();
  if (!cleanTitle) throw new Error('عنوان الحلقة مطلوب.');
  if (!input.show_id) throw new Error('يرجى اختيار برنامج بودكاست أو إنشاء برنامج أولاً.');
  if (!cleanAudioUrl) throw new Error('يرجى رفع ملف صوتي أو إدخال رابط صوتي / YouTube صالح.');

  const baseSlug = slugify(input.slug?.trim() || cleanTitle);
  const serializedDescription = serializePodcastDescription(input.description ?? '', {
    video_url: input.video_url?.trim() || undefined,
    show_video: input.show_video === true,
    player_logo_id: normalizePlayerLogoId(input.player_logo_id),
    allow_official_embed: input.allow_official_embed !== false,
    show_source_link: input.show_source_link !== false,
  });
  const payload = {
    show_id: input.show_id,
    title: cleanTitle,
    slug: baseSlug,
    description: serializedDescription,
    audio_url: cleanAudioUrl,
    cover_image_url: input.cover_image_url || null,
    duration_seconds: Math.max(0, Math.round(Number(input.duration_seconds) || 0)),
    episode_number:
      input.episode_number !== undefined && input.episode_number !== null && Number.isFinite(input.episode_number)
        ? Math.max(1, Math.round(input.episode_number))
        : null,
    published_at: input.published_at || new Date().toISOString(),
    is_published: Boolean(input.is_published),
  };

  let row: PodcastEpisode;
  if (input.id) {
    const { data, error } = await client
      .from('podcast_episodes')
      .update(payload)
      .eq('id', input.id)
      .select('*, show:podcast_shows(*)')
      .single();
    if (error) throw error;
    row = data as PodcastEpisode;
  } else {
    const { data, error } = await client
      .from('podcast_episodes')
      .insert(payload)
      .select('*, show:podcast_shows(*)')
      .single();
    if (error) {
      if (error.code === '23505') {
        const retryPayload = { ...payload, slug: `${baseSlug}-${Date.now().toString(36).slice(-4)}` };
        const { data: retryData, error: retryErr } = await client
          .from('podcast_episodes')
          .insert(retryPayload)
          .select('*, show:podcast_shows(*)')
          .single();
        if (retryErr) throw retryErr;
        row = retryData as PodcastEpisode;
      } else {
        throw error;
      }
    } else {
      row = data as PodcastEpisode;
    }
  }

  await logAuditAction(actorId, 'save_podcast_episode', 'podcast_episodes', row.id, {
    title: row.title,
    is_published: row.is_published,
    show_video: input.show_video === true,
  });
  invalidatePublicContentCache();
  invalidateAdminCache();
  return hydratePodcastEpisode(row);
}

export async function setPodcastEpisodePublished(
  id: string,
  isPublished: boolean,
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('podcast_episodes')
    .update({ is_published: isPublished })
    .eq('id', id);
  if (error) throw error;
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'toggle_podcast_episode', 'podcast_episodes', id, {
    is_published: isPublished,
  });
}

export async function deletePodcastEpisode(id: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('podcast_episodes').delete().eq('id', id);
  if (error) throw error;
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'delete_podcast_episode', 'podcast_episodes', id);
}

/* ========================= إدارة الأغاني والشعر الصوتي ========================= */

export interface SaveAudioWorkInput {
  id?: string;
  title: string;
  slug?: string;
  description?: string;
  audio_url: string;
  cover_image_url?: string | null;
  duration_seconds?: number;
  published_at?: string;
  is_published: boolean;
  work_type: AudioWorkType;
  poet_name?: string;
  performer_name?: string;
  composer_name?: string;
  guest_name?: string;
  production_year?: string;
  lyrics?: string;
  source_kind: AudioSourceKind;
  source_file_name?: string;
  source_file_size?: number;
  source_name?: string;
  source_url?: string;
  video_url?: string;
  show_video?: boolean;
  player_logo_id?: number;
  allow_official_embed?: boolean;
  show_source_link?: boolean;
}

export async function ensureAudioWorksShow(): Promise<PodcastShow> {
  const client = requireSupabase();
  const { data: existing, error: findErr } = await client
    .from('podcast_shows')
    .select('*')
    .eq('slug', AUDIO_WORKS_SHOW_SLUG)
    .maybeSingle();
  if (findErr) throw findErr;
  if (existing) return existing as PodcastShow;

  const { data: created, error: insertErr } = await client
    .from('podcast_shows')
    .insert({
      slug: AUDIO_WORKS_SHOW_SLUG,
      title: 'الأغاني والشعر الصوتي',
      description: 'مكتبة مستقلة للأغاني والقصائد الصوتية والإلقاء الشعري في مجلة المساحة.',
      host_name: 'مجلة المساحة',
      is_active: true,
    })
    .select('*')
    .single();
  if (insertErr) {
    if (insertErr.code === '23505') {
      const { data: retry, error: retryErr } = await client
        .from('podcast_shows')
        .select('*')
        .eq('slug', AUDIO_WORKS_SHOW_SLUG)
        .single();
      if (retryErr) throw retryErr;
      return retry as PodcastShow;
    }
    throw insertErr;
  }
  return created as PodcastShow;
}

export async function fetchAdminAudioWorks(): Promise<AudioWork[]> {
  const client = requireSupabase();
  const { data: showRow, error: showErr } = await client
    .from('podcast_shows')
    .select('id')
    .eq('slug', AUDIO_WORKS_SHOW_SLUG)
    .maybeSingle();
  if (showErr) throw showErr;
  if (!showRow?.id) return [];

  const { data, error } = await client
    .from('podcast_episodes')
    .select('*, show:podcast_shows(*)')
    .eq('show_id', showRow.id)
    .order('published_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as PodcastEpisode[]).map(episodeToAudioWork);
}

export async function saveAudioWork(
  input: SaveAudioWorkInput,
  actorId: string
): Promise<AudioWork> {
  const client = requireSupabase();
  const cleanTitle = input.title.trim();
  const cleanAudioUrl = input.audio_url.trim();
  if (!cleanTitle) throw new Error('عنوان العمل الصوتي مطلوب.');
  if (!cleanAudioUrl) throw new Error('يرجى رفع ملف صوتي أو إدخال رابط صوتي / YouTube صالح.');

  const show = await ensureAudioWorksShow();
  const baseSlug = slugify(input.slug?.trim() || cleanTitle);
  const serializedDescription = serializeAudioWorkDescription(input.description ?? '', {
    work_type: input.work_type,
    poet_name: (input.poet_name ?? '').trim(),
    performer_name: (input.performer_name ?? '').trim(),
    composer_name: input.composer_name?.trim() || undefined,
    guest_name: input.guest_name?.trim() || undefined,
    production_year: input.production_year?.trim() || undefined,
    lyrics: input.lyrics?.trim() || undefined,
    source_kind: input.source_kind,
    source_file_name: input.source_file_name,
    source_file_size: input.source_file_size,
    source_name: input.source_name?.trim() || undefined,
    source_url: input.source_url?.trim() || undefined,
    video_url: input.video_url?.trim() || undefined,
    show_video: input.show_video === true,
    player_logo_id: normalizePlayerLogoId(input.player_logo_id),
    allow_official_embed: input.allow_official_embed !== false,
    show_source_link: input.show_source_link !== false,
  });

  const payload = {
    show_id: show.id,
    title: cleanTitle,
    slug: baseSlug,
    description: serializedDescription,
    audio_url: cleanAudioUrl,
    cover_image_url: input.cover_image_url || null,
    duration_seconds: Math.max(0, Math.round(Number(input.duration_seconds) || 0)),
    episode_number: null,
    published_at: input.published_at || new Date().toISOString(),
    is_published: Boolean(input.is_published),
  };

  let row: PodcastEpisode;
  if (input.id) {
    const { data, error } = await client
      .from('podcast_episodes')
      .update(payload)
      .eq('id', input.id)
      .select('*, show:podcast_shows(*)')
      .single();
    if (error) throw error;
    row = data as PodcastEpisode;
  } else {
    const { data, error } = await client
      .from('podcast_episodes')
      .insert(payload)
      .select('*, show:podcast_shows(*)')
      .single();
    if (error) {
      if (error.code === '23505') {
        const retryPayload = { ...payload, slug: `${baseSlug}-${Date.now().toString(36).slice(-4)}` };
        const { data: retryData, error: retryErr } = await client
          .from('podcast_episodes')
          .insert(retryPayload)
          .select('*, show:podcast_shows(*)')
          .single();
        if (retryErr) throw retryErr;
        row = retryData as PodcastEpisode;
      } else {
        throw error;
      }
    } else {
      row = data as PodcastEpisode;
    }
  }

  await logAuditAction(actorId, 'save_audio_work', 'podcast_episodes', row.id, {
    title: row.title,
    work_type: input.work_type,
    is_published: row.is_published,
  });
  invalidatePublicContentCache();
  invalidateAdminCache();
  return episodeToAudioWork(row);
}

export async function setAudioWorkPublished(
  id: string,
  isPublished: boolean,
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('podcast_episodes')
    .update({ is_published: isPublished })
    .eq('id', id);
  if (error) throw error;
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'toggle_audio_work', 'podcast_episodes', id, {
    is_published: isPublished,
  });
}

export async function deleteAudioWork(id: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('podcast_episodes').delete().eq('id', id);
  if (error) throw error;
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'delete_audio_work', 'podcast_episodes', id);
}

/* ========================= إدارة المرئيات والفيديو ========================= */

function isMissingVideoColumnOrTable(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code ?? '');
  const msg = String((err as { message?: unknown }).message ?? '').toLowerCase();
  return (
    code === '42703' ||
    code === '42P01' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    code === 'PGRST200' ||
    msg.includes('video_sections') ||
    msg.includes('video_section_id') ||
    msg.includes('title_en') ||
    msg.includes('show_on_homepage') ||
    msg.includes('is_featured_home') ||
    msg.includes('home_sort_order') ||
    msg.includes('seo_title_ar')
  );
}

export interface SaveVideoSectionInput {
  id?: string;
  name_ar: string;
  name_en?: string;
  slug?: string;
  description?: string;
  display_order?: number;
  is_active?: boolean;
}

export async function fetchVideoSectionsAdmin(): Promise<{
  items: VideoSection[];
  schemaReady: boolean;
}> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('video_sections')
    .select('*')
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) {
    if (isMissingVideoColumnOrTable(error)) {
      return { items: [], schemaReady: false };
    }
    throw error;
  }
  return { items: (data ?? []) as VideoSection[], schemaReady: true };
}

export async function saveVideoSection(
  input: SaveVideoSectionInput,
  actorId: string
): Promise<VideoSection> {
  const client = requireSupabase();
  const cleanName = input.name_ar.trim();
  if (!cleanName) throw new Error('اسم قسم المرئيات مطلوب.');
  const baseSlug =
    slugify(input.slug?.trim() || input.name_en?.trim() || cleanName) ||
    `section-${Date.now().toString(36)}`;

  const payload = {
    name_ar: cleanName,
    name_en: (input.name_en ?? '').trim(),
    slug: baseSlug,
    description: (input.description ?? '').trim(),
    display_order: Math.max(0, Math.round(Number(input.display_order) || 0)),
    is_active: input.is_active !== false,
    updated_at: new Date().toISOString(),
  };

  let row: VideoSection;
  if (input.id) {
    const { data, error } = await client
      .from('video_sections')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) {
      if (isMissingVideoColumnOrTable(error)) {
        throw new Error('يرجى تشغيل ترحيل قاعدة البيانات (025_videos_sections_homepage_seo.sql) أولاً لتفعيل أقسام المرئيات المستقلة.');
      }
      throw error;
    }
    row = data as VideoSection;
  } else {
    const { data, error } = await client
      .from('video_sections')
      .insert(payload)
      .select('*')
      .single();
    if (error) {
      if (isMissingVideoColumnOrTable(error)) {
        throw new Error('يرجى تشغيل ترحيل قاعدة البيانات (025_videos_sections_homepage_seo.sql) أولاً لتفعيل أقسام المرئيات المستقلة.');
      }
      if (error.code === '23505') {
        const { data: retryData, error: retryErr } = await client
          .from('video_sections')
          .insert({ ...payload, slug: `${baseSlug}-${Date.now().toString(36).slice(-4)}` })
          .select('*')
          .single();
        if (retryErr) throw retryErr;
        row = retryData as VideoSection;
      } else {
        throw error;
      }
    } else {
      row = data as VideoSection;
    }
  }

  await logAuditAction(actorId, 'save_video_section', 'video_sections', row.id, {
    name_ar: row.name_ar,
    slug: row.slug,
  });
  invalidatePublicContentCache();
  invalidateAdminCache();
  return row;
}

export async function deleteVideoSection(id: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('video_sections').delete().eq('id', id);
  if (error) throw error;
  await logAuditAction(actorId, 'delete_video_section', 'video_sections', id);
  invalidatePublicContentCache();
  invalidateAdminCache();
}

export async function saveHomepageVideosConfig(
  config: HomepageVideosConfig,
  actorId: string
): Promise<HomepageVideosConfig> {
  const client = requireSupabase();
  const normalized: HomepageVideosConfig = {
    enabled: Boolean(config.enabled),
    limit: Math.max(1, Math.min(24, Math.round(Number(config.limit) || 8))),
  };
  const { error } = await client
    .from('site_settings')
    .upsert(
      {
        key: 'homepage_videos_config',
        value: normalized,
        updated_by: actorId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
  if (error) throw error;
  await logAuditAction(actorId, 'update_homepage_videos_config', 'site_settings', 'homepage_videos_config', {
    enabled: normalized.enabled,
    limit: normalized.limit,
  });
  invalidatePublicContentCache();
  invalidateAdminCache();
  return normalized;
}

export interface SaveVideoInput {
  id?: string;
  title: string;
  title_en?: string;
  slug?: string;
  description?: string;
  cover_image_url?: string | null;
  home_cover_url?: string | null;
  video_url: string;
  embed_provider: 'storage' | 'youtube' | 'vimeo' | 'direct';
  category_id?: string | null;
  video_section_id?: string | null;
  production_year?: number | null;
  duration_seconds?: number;
  published_at?: string;
  status?: VideoStatus;
  is_published: boolean;
  show_on_homepage?: boolean;
  is_featured_home?: boolean;
  home_sort_order?: number;
  seo_title_ar?: string;
  seo_title_en?: string;
  seo_description?: string;
  seo_keywords?: string;
  cover_alt?: string;
  cover_caption?: string;
  source_name?: string;
  source_url?: string;
}

export async function fetchAdminVideos(): Promise<VideoItem[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('videos')
    .select('*, video_section:video_sections(*), category:categories(*)')
    .order('published_at', { ascending: false });
  if (error) {
    if (!isMissingVideoColumnOrTable(error)) throw error;
    const legacy = await client
      .from('videos')
      .select('*, category:categories(*)')
      .order('published_at', { ascending: false });
    if (legacy.error) throw legacy.error;
    return (legacy.data ?? []) as VideoItem[];
  }
  return (data ?? []) as VideoItem[];
}

export async function saveVideo(input: SaveVideoInput, actorId: string): Promise<VideoItem> {
  const client = requireSupabase();
  const cleanTitle = input.title.trim();
  const cleanUrl = input.video_url.trim();
  if (!cleanTitle) throw new Error('عنوان الفيديو بالعربية مطلوب.');
  if (!cleanUrl) throw new Error('يرجى رفع ملف فيديو أو إدخال رابط فيديو / تضمين صالح.');

  const resolvedStatus: VideoStatus =
    input.status ?? (input.is_published ? 'published' : 'draft');
  const resolvedPublished = resolvedStatus === 'published';

  const baseSlug =
    slugify(input.slug?.trim() || input.title_en?.trim() || cleanTitle) ||
    `video-${Date.now().toString(36)}`;

  const parsedYear =
    input.production_year && Number.isFinite(Number(input.production_year))
      ? Math.round(Number(input.production_year))
      : null;
  if (parsedYear !== null && (parsedYear < 1900 || parsedYear > 2100)) {
    throw new Error('سنة الإنتاج يجب أن تكون بين 1900 و 2100.');
  }

  const legacyPayload = {
    title: cleanTitle,
    slug: baseSlug,
    description: (input.description ?? '').trim(),
    cover_image_url: input.cover_image_url || null,
    video_url: cleanUrl,
    embed_provider: input.embed_provider,
    category_id: input.category_id || null,
    duration_seconds: Math.max(0, Math.round(Number(input.duration_seconds) || 0)),
    published_at: input.published_at || new Date().toISOString(),
    is_published: resolvedPublished,
  };

  const extendedPayload = {
    ...legacyPayload,
    title_en: (input.title_en ?? '').trim(),
    video_section_id: input.video_section_id || null,
    production_year: parsedYear,
    status: resolvedStatus,
    show_on_homepage: input.show_on_homepage !== false,
    is_featured_home: Boolean(input.is_featured_home),
    home_sort_order: Math.max(0, Math.round(Number(input.home_sort_order) || 0)),
    home_cover_url: input.home_cover_url?.trim() || null,
    seo_title_ar: (input.seo_title_ar ?? '').trim(),
    seo_title_en: (input.seo_title_en ?? '').trim(),
    seo_description: (input.seo_description ?? '').trim(),
    seo_keywords: (input.seo_keywords ?? '').trim(),
    cover_alt: (input.cover_alt ?? '').trim(),
    cover_caption: (input.cover_caption ?? '').trim(),
    source_name: (input.source_name ?? '').trim(),
    source_url: (input.source_url ?? '').trim(),
  };

  const executeWrite = async (payloadToSave: Record<string, unknown>, withSectionJoin: boolean) => {
    const selectClause = withSectionJoin
      ? '*, video_section:video_sections(*), category:categories(*)'
      : '*, category:categories(*)';
    if (input.id) {
      return client
        .from('videos')
        .update(payloadToSave)
        .eq('id', input.id)
        .select(selectClause)
        .single();
    }
    const res = await client
      .from('videos')
      .insert(payloadToSave)
      .select(selectClause)
      .single();
    if (res.error?.code === '23505') {
      return client
        .from('videos')
        .insert({ ...payloadToSave, slug: `${baseSlug}-${Date.now().toString(36).slice(-4)}` })
        .select(selectClause)
        .single();
    }
    return res;
  };

  let row: VideoItem;
  const extendedRes = await executeWrite(extendedPayload, true);
  if (extendedRes.error) {
    if (!isMissingVideoColumnOrTable(extendedRes.error)) {
      throw extendedRes.error;
    }
    const legacyRes = await executeWrite(legacyPayload, false);
    if (legacyRes.error) throw legacyRes.error;
    row = legacyRes.data as unknown as VideoItem;
  } else {
    row = extendedRes.data as unknown as VideoItem;
  }

  await logAuditAction(actorId, 'save_video', 'videos', row.id, {
    title: row.title,
    embed_provider: row.embed_provider,
    status: resolvedStatus,
    is_published: resolvedPublished,
  });
  invalidatePublicContentCache();
  invalidateAdminCache();
  return row;
}

export async function setVideoStatus(
  id: string,
  status: VideoStatus,
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const isPublished = status === 'published';
  const { error } = await client
    .from('videos')
    .update({ status, is_published: isPublished })
    .eq('id', id);
  if (error) {
    if (!isMissingVideoColumnOrTable(error)) throw error;
    const legacy = await client
      .from('videos')
      .update({ is_published: isPublished })
      .eq('id', id);
    if (legacy.error) throw legacy.error;
  }
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'update_video_status', 'videos', id, {
    status,
    is_published: isPublished,
  });
}

export async function updateVideoHomepageControl(
  id: string,
  patch: {
    show_on_homepage?: boolean;
    is_featured_home?: boolean;
    home_sort_order?: number;
    home_cover_url?: string | null;
  },
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const cleanPatch: Record<string, unknown> = {};
  if (typeof patch.show_on_homepage === 'boolean') {
    cleanPatch.show_on_homepage = patch.show_on_homepage;
  }
  if (typeof patch.is_featured_home === 'boolean') {
    cleanPatch.is_featured_home = patch.is_featured_home;
  }
  if (typeof patch.home_sort_order === 'number' && Number.isFinite(patch.home_sort_order)) {
    cleanPatch.home_sort_order = Math.max(0, Math.round(patch.home_sort_order));
  }
  if (patch.home_cover_url !== undefined) {
    cleanPatch.home_cover_url = patch.home_cover_url?.trim() || null;
  }
  const { error } = await client.from('videos').update(cleanPatch).eq('id', id);
  if (error) {
    if (isMissingVideoColumnOrTable(error)) {
      throw new Error('يرجى تشغيل ترحيل قاعدة البيانات (025_videos_sections_homepage_seo.sql) أولاً لتفعيل إعدادات الصفحة الرئيسية للمرئيات.');
    }
    throw error;
  }
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'update_video_homepage_control', 'videos', id, cleanPatch);
}

export async function setVideoPublished(
  id: string,
  isPublished: boolean,
  actorId: string
): Promise<void> {
  await setVideoStatus(id, isPublished ? 'published' : 'draft', actorId);
}

export async function deleteVideo(id: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('videos').delete().eq('id', id);
  if (error) throw error;
  invalidatePublicContentCache();
  invalidateAdminCache();
  await logAuditAction(actorId, 'delete_video', 'videos', id);
}

