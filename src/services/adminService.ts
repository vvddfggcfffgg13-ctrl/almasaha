import { isSupabaseConfigured, requireSupabase, supabase } from '../lib/supabase';
import { estimateReadingTime, slugify } from '../lib/utils';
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
  MediaAsset,
  NewsletterSubscriber,
  Profile,
  ReportItem,
  ReportStatus,
  SiteSettingsMap,
  Submission,
  SubmissionStatus,
} from '../types/database';

export interface DashboardStats {
  articlesCount: number;
  publishedCount: number;
  inReviewCount: number;
  usersCount: number;
  commentsCount: number;
  submissionsPendingCount: number;
  openReportsCount: number;
  totalViews: number;
}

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
    // non-fatal
  }
}

export async function fetchDashboardStats(): Promise<DashboardStats> {
  const client = requireSupabase();
  const [
    articlesRes,
    publishedRes,
    reviewRes,
    usersRes,
    commentsRes,
    subsRes,
    reportsRes,
    viewsRes,
  ] = await Promise.all([
    client.from('articles').select('id', { count: 'exact', head: true }),
    client.from('articles').select('id', { count: 'exact', head: true }).eq('status', 'published'),
    client.from('articles').select('id', { count: 'exact', head: true }).eq('status', 'in_review'),
    client.from('profiles').select('id', { count: 'exact', head: true }),
    client.from('comments').select('id', { count: 'exact', head: true }),
    client.from('submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    client.from('comment_reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    client.from('articles').select('views_count'),
  ]);

  const totalViews = (viewsRes.data ?? []).reduce(
    (sum, r) => sum + ((r.views_count as number) ?? 0),
    0
  );

  return {
    articlesCount: articlesRes.count ?? 0,
    publishedCount: publishedRes.count ?? 0,
    inReviewCount: reviewRes.count ?? 0,
    usersCount: usersRes.count ?? 0,
    commentsCount: commentsRes.count ?? 0,
    submissionsPendingCount: subsRes.count ?? 0,
    openReportsCount: reportsRes.count ?? 0,
    totalViews,
  };
}

/* ========================= المقالات ========================= */

export async function fetchAdminArticles(): Promise<Article[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('articles')
    .select('*, author:authors(*), category:categories(*)')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Article[];
}

export interface SaveArticleInput {
  id?: string;
  title: string;
  subtitle: string;
  excerpt: string;
  cover_image_url: string | null;
  cover_caption?: string;
  author_id: string | null;
  category_id: string | null;
  kind: ContentKind;
  poetry_type?: string | null;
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
}

export async function saveArticle(input: SaveArticleInput): Promise<Article> {
  const client = requireSupabase();
  const combinedText = [
    input.excerpt,
    input.body_text ?? '',
    ...input.blocks.map((b) => b.content.text ?? (b.content.items ?? []).join(' ')),
  ].join(' ');
  const reading_time_minutes = estimateReadingTime(combinedText);
  const slug = input.slug?.trim() || `${slugify(input.title)}-${Date.now().toString(36).slice(-4)}`;

  const payload = {
    title: input.title.trim(),
    subtitle: input.subtitle.trim(),
    excerpt: input.excerpt.trim(),
    cover_image_url: input.cover_image_url,
    cover_caption: input.cover_caption ?? '',
    author_id: input.author_id || null,
    category_id: input.category_id || null,
    kind: input.kind,
    poetry_type: input.poetry_type || null,
    body_text: input.body_text ?? '',
    status: input.status,
    is_featured: input.is_featured,
    is_editors_pick: input.is_editors_pick,
    is_visible: input.is_visible,
    allow_comments: input.allow_comments,
    reading_time_minutes,
    scheduled_at: input.scheduled_at || null,
    published_at: input.status === 'published' ? new Date().toISOString() : null,
    seo_title: input.seo_title || null,
    seo_description: input.seo_description || null,
  };

  let saved: Article;
  if (input.id) {
    const { data, error } = await client
      .from('articles')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) throw error;
    saved = data as Article;
  } else {
    const { data, error } = await client
      .from('articles')
      .insert({ ...payload, slug, created_by: input.actorId })
      .select('*')
      .single();
    if (error) throw error;
    saved = data as Article;
  }

  // Replace blocks safely
  await client.from('article_blocks').delete().eq('article_id', saved.id);
  if (input.blocks.length > 0) {
    const blockRows = input.blocks.map((b, idx) => ({
      article_id: saved.id,
      block_order: idx,
      block_type: b.block_type,
      content: b.content,
    }));
    const { error: blockError } = await client.from('article_blocks').insert(blockRows);
    if (blockError) throw blockError;
  }

  await logAuditAction(
    input.actorId,
    input.id ? 'update_article' : 'create_article',
    'articles',
    saved.id,
    { title: saved.title, status: saved.status }
  );

  return saved;
}

export async function deleteArticle(articleId: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('articles').delete().eq('id', articleId);
  if (error) throw error;
  await logAuditAction(actorId, 'delete_article', 'articles', articleId);
}

/* ========================= الأقسام ========================= */

export async function saveCategory(
  input: Partial<Category> & { name_ar: string; slug: string },
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  if (input.id) {
    const { error } = await client
      .from('categories')
      .update({
        name_ar: input.name_ar.trim(),
        name_en: input.name_en?.trim() ?? '',
        slug: slugify(input.slug),
        description: input.description?.trim() ?? '',
        display_order: input.display_order ?? 0,
        is_active: input.is_active ?? true,
      })
      .eq('id', input.id);
    if (error) throw error;
  } else {
    const { error } = await client.from('categories').insert({
      name_ar: input.name_ar.trim(),
      name_en: input.name_en?.trim() ?? '',
      slug: slugify(input.slug),
      description: input.description?.trim() ?? '',
      display_order: input.display_order ?? 0,
      is_active: input.is_active ?? true,
    });
    if (error) throw error;
  }
  await logAuditAction(actorId, 'save_category', 'categories', input.id, { name: input.name_ar });
}

export async function deleteCategory(categoryId: string, actorId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('categories').delete().eq('id', categoryId);
  if (error) throw error;
  await logAuditAction(actorId, 'delete_category', 'categories', categoryId);
}

/* ========================= المستخدمون والأدوار ========================= */

export async function fetchAdminUsers(): Promise<Profile[]> {
  const client = requireSupabase();
  const [profilesRes, rolesRes] = await Promise.all([
    client.from('profiles').select('*').order('created_at', { ascending: false }),
    client.from('user_roles').select('user_id, role'),
  ]);
  if (profilesRes.error) throw profilesRes.error;
  const roleMap = new Map<string, AppRole>();
  for (const r of rolesRes.data ?? []) {
    roleMap.set(r.user_id as string, r.role as AppRole);
  }
  return (profilesRes.data ?? []).map((p) => ({
    ...(p as Profile),
    role: roleMap.get(p.id as string) ?? 'reader',
  }));
}

export async function updateUserRole(targetUserId: string, role: AppRole, actorId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('user_roles')
    .upsert({ user_id: targetUserId, role, assigned_by: actorId }, { onConflict: 'user_id' });
  if (error) throw error;
  await logAuditAction(actorId, 'update_user_role', 'user_roles', targetUserId, { role });
}

export async function updateUserRestriction(
  targetUserId: string,
  patch: { is_restricted?: boolean; is_banned?: boolean },
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('profiles').update(patch).eq('id', targetUserId);
  if (error) throw error;
  await logAuditAction(actorId, 'update_user_restriction', 'profiles', targetUserId, patch);
}

/* ========================= التعليقات والبلاغات ========================= */

export async function fetchAdminComments(): Promise<CommentItem[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('comments')
    .select('*, profile:profiles(id, full_name, avatar_url, username)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as CommentItem[];
}

export async function moderateComment(
  commentId: string,
  patch: { is_pinned?: boolean; is_hidden?: boolean },
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('comments').update(patch).eq('id', commentId);
  if (error) throw error;
  await logAuditAction(actorId, 'moderate_comment', 'comments', commentId, patch);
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
  await logAuditAction(actorId, 'resolve_report', 'comment_reports', reportId, { status });
}

/* ========================= طلبات الانضمام والكتّاب ========================= */

export async function fetchAdminSubmissions(): Promise<Submission[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('submissions')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Submission[];
}

export async function reviewSubmission(
  submissionId: string,
  status: SubmissionStatus,
  internalNote: string,
  actorId: string
): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('submissions')
    .update({
      status,
      internal_note: internalNote,
      reviewed_by: actorId,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', submissionId);
  if (error) throw error;
  await logAuditAction(actorId, 'review_submission', 'submissions', submissionId, { status });
}

export async function saveAuthor(input: Partial<Author> & { display_name: string }, actorId: string): Promise<void> {
  const client = requireSupabase();
  const payload = {
    display_name: input.display_name.trim(),
    slug: input.slug ? slugify(input.slug) : slugify(input.display_name),
    title: input.title?.trim() ?? 'كاتب مساهم',
    bio: input.bio?.trim() ?? '',
    literary_biography: input.literary_biography?.trim() ?? '',
    avatar_url: input.avatar_url ?? null,
    is_poet: Boolean(input.is_poet),
    is_editorial_board: Boolean(input.is_editorial_board),
    is_featured: Boolean(input.is_featured),
  };
  if (input.id) {
    const { error } = await client.from('authors').update(payload).eq('id', input.id);
    if (error) throw error;
  } else {
    const { error } = await client.from('authors').insert(payload);
    if (error) throw error;
  }
  await logAuditAction(actorId, 'save_author', 'authors', input.id, { name: payload.display_name });
}

/* ========================= الوسائط (Supabase Storage) ========================= */

const ALLOWED_SIZE_LIMITS: Record<string, number> = {
  'article-covers': 10 * 1024 * 1024,
  'article-images': 10 * 1024 * 1024,
  'author-avatars': 5 * 1024 * 1024,
  'podcast-covers': 10 * 1024 * 1024,
  'podcast-audio': 100 * 1024 * 1024,
  'video-covers': 10 * 1024 * 1024,
  videos: 200 * 1024 * 1024,
};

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

  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const safePath =
    bucket === 'author-avatars'
      ? `${actorId}/${Date.now()}.${ext}`
      : `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadError } = await client.storage.from(bucket).upload(safePath, file, {
    cacheControl: '3600',
    upsert: bucket === 'author-avatars',
  });
  if (uploadError) throw uploadError;

  const { data: urlData } = client.storage.from(bucket).getPublicUrl(safePath);

  const { data: mediaRow, error: dbError } = await client
    .from('media')
    .insert({
      uploaded_by: actorId,
      bucket,
      storage_path: safePath,
      public_url: urlData.publicUrl,
      file_name: file.name,
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
      alt_text: altText,
      folder,
    })
    .select('*')
    .single();
  if (dbError) throw dbError;

  return mediaRow as MediaAsset;
}

export async function fetchMediaLibrary(): Promise<MediaAsset[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('media')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as MediaAsset[];
}

export async function deleteMediaAsset(asset: MediaAsset, actorId: string): Promise<void> {
  const client = requireSupabase();
  await client.storage.from(asset.bucket).remove([asset.storage_path]);
  const { error } = await client.from('media').delete().eq('id', asset.id);
  if (error) throw error;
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
  await logAuditAction(actorId, 'update_site_settings', 'site_settings', key);
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(80);
  if (error) throw error;
  return (data ?? []) as AuditLog[];
}
