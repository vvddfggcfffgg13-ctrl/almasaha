/**
 * Real database-backed Divans (`الدواوين`) service.
 * Uses existing `public.encyclopedia_works` (owner_type='poet') and
 * the additive `public.diwan_poems` junction table linking real poems
 * in `public.articles` without duplicating records.
 */

import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { slugify } from '../lib/utils';

export interface DivanSummary {
  id: string;
  title: string;
  work_type: string;
  year_info: string;
  short_description: string;
  language: string;
  cover_image_url: string | null;
  status: string;
  poet_id: string | null;
  poet_name: string | null;
  poet_slug: string | null;
  poet_avatar_url: string | null;
  poems_count: number;
}

export interface DivanLinkedPoem {
  link_id: string;
  display_order: number;
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  poetry_type: string | null;
  published_at: string | null;
  poet_id: string | null;
}

export interface AvailablePoemLite {
  id: string;
  slug: string;
  title: string;
  poetry_type: string | null;
  poet_id: string | null;
  status: string;
}

const DIVAN_TYPES = ['diwan', 'poetry_collection'];

export async function fetchPublicDivans(limit = 60): Promise<{
  ok: boolean;
  divans: DivanSummary[];
  error?: string;
}> {
  if (!isSupabaseConfigured || !supabase) return { ok: true, divans: [] };

  let { data, error } = await supabase
    .from('encyclopedia_works')
    .select('id, title, work_type, year_info, short_description, language, cover_image_url, status, poet_id')
    .eq('owner_type', 'poet')
    .eq('status', 'published')
    .in('work_type', DIVAN_TYPES)
    .order('created_at', { ascending: false })
    .limit(limit);

  // Graceful fallback if cover_image_url column (migration 023) is not applied yet
  if (error && (error.code === '42703' || (error.message || '').includes('cover_image_url'))) {
    const retry = await supabase
      .from('encyclopedia_works')
      .select('id, title, work_type, year_info, short_description, language, status, poet_id')
      .eq('owner_type', 'poet')
      .eq('status', 'published')
      .in('work_type', DIVAN_TYPES)
      .order('created_at', { ascending: false })
      .limit(limit);
    data = (retry.data ?? []).map((row) => ({ ...row, cover_image_url: null }));
    error = retry.error;
  }

  if (error) return { ok: false, divans: [], error: error.message };

  const rows = (data ?? []) as Array<{
    id: string;
    title: string;
    work_type: string;
    year_info: string;
    short_description: string;
    language: string;
    cover_image_url?: string | null;
    status: string;
    poet_id: string | null;
  }>;

  if (rows.length === 0) return { ok: true, divans: [] };

  const poetIds = Array.from(new Set(rows.map((r) => r.poet_id).filter(Boolean) as string[]));
  const divanIds = rows.map((r) => r.id);

  const [poetsRes, linksRes] = await Promise.allSettled([
    poetIds.length > 0
      ? supabase.from('poets').select('id, slug, full_name, avatar_url').in('id', poetIds)
      : Promise.resolve({ data: [], error: null }),
    supabase.from('diwan_poems').select('diwan_id').in('diwan_id', divanIds),
  ]);

  const poetMap = new Map<string, { slug: string; full_name: string; avatar_url: string | null }>();
  if (poetsRes.status === 'fulfilled' && !poetsRes.value.error) {
    for (const p of (poetsRes.value.data ?? []) as Array<{
      id: string;
      slug: string;
      full_name: string;
      avatar_url: string | null;
    }>) {
      poetMap.set(p.id, p);
    }
  }

  const poemCountMap = new Map<string, number>();
  if (linksRes.status === 'fulfilled' && !linksRes.value.error) {
    for (const l of (linksRes.value.data ?? []) as Array<{ diwan_id: string }>) {
      poemCountMap.set(l.diwan_id, (poemCountMap.get(l.diwan_id) ?? 0) + 1);
    }
  }

  const divans: DivanSummary[] = rows.map((r) => {
    const poet = r.poet_id ? poetMap.get(r.poet_id) : undefined;
    return {
      id: r.id,
      title: r.title,
      work_type: r.work_type,
      year_info: r.year_info || '',
      short_description: r.short_description || '',
      language: r.language || 'ar',
      cover_image_url: r.cover_image_url ?? null,
      status: r.status,
      poet_id: r.poet_id,
      poet_name: poet?.full_name ?? null,
      poet_slug: poet?.slug ?? null,
      poet_avatar_url: poet?.avatar_url ?? null,
      poems_count: poemCountMap.get(r.id) ?? 0,
    };
  });

  return { ok: true, divans };
}

export async function fetchDivanPoems(
  diwanId: string,
  includeDrafts = false
): Promise<{ ok: boolean; poems: DivanLinkedPoem[]; migrationRequired?: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !diwanId) {
    return { ok: true, poems: [] };
  }

  const { data, error } = await supabase
    .from('diwan_poems')
    .select(
      'id, display_order, article:articles(id, slug, title, excerpt, poetry_type, published_at, poet_id, status, is_visible)'
    )
    .eq('diwan_id', diwanId)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    const msg = (error.message || '').toLowerCase();
    if (error.code === '42P01' || error.code === 'PGRST205' || msg.includes('diwan_poems')) {
      return { ok: false, poems: [], migrationRequired: true, error: 'يتطلب ربط القصائد بالدواوين تطبيق الترحيل (023).' };
    }
    return { ok: false, poems: [], error: error.message };
  }

  const poems: DivanLinkedPoem[] = [];
  for (const row of (data ?? []) as Array<{
    id: string;
    display_order: number;
    article:
      | {
          id: string;
          slug: string;
          title: string;
          excerpt: string | null;
          poetry_type: string | null;
          published_at: string | null;
          poet_id: string | null;
          status: string;
          is_visible: boolean;
        }
      | Array<{
          id: string;
          slug: string;
          title: string;
          excerpt: string | null;
          poetry_type: string | null;
          published_at: string | null;
          poet_id: string | null;
          status: string;
          is_visible: boolean;
        }>
      | null;
  }>) {
    const art = Array.isArray(row.article) ? row.article[0] : row.article;
    if (!art?.id) continue;
    if (!includeDrafts && (art.status !== 'published' || !art.is_visible)) continue;
    poems.push({
      link_id: row.id,
      display_order: row.display_order ?? 0,
      id: art.id,
      slug: art.slug,
      title: art.title,
      excerpt: art.excerpt,
      poetry_type: art.poetry_type,
      published_at: art.published_at,
      poet_id: art.poet_id,
    });
  }

  return { ok: true, poems };
}

export async function fetchAvailablePoemsForDivan(
  poetId?: string | null
): Promise<AvailablePoemLite[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  let query = supabase
    .from('articles')
    .select('id, slug, title, poetry_type, poet_id, status')
    .eq('kind', 'poem')
    .order('published_at', { ascending: false, nullsFirst: false })
    .limit(200);

  if (poetId) {
    query = query.or(`poet_id.eq.${poetId},poet_id.is.null`);
  }
  const { data, error } = await query;
  if (error || !Array.isArray(data)) return [];
  return data as AvailablePoemLite[];
}

export async function linkPoemToDivan(
  diwanId: string,
  articleId: string
): Promise<{ ok: boolean; duplicate?: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'اتصال قاعدة البيانات غير متاح.' };
  }
  const { error } = await supabase
    .from('diwan_poems')
    .insert({ diwan_id: diwanId, article_id: articleId });

  if (error) {
    if (error.code === '23505') {
      return { ok: true, duplicate: true };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function unlinkPoemFromDivan(
  diwanId: string,
  articleId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'اتصال قاعدة البيانات غير متاح.' };
  }
  const { error } = await supabase
    .from('diwan_poems')
    .delete()
    .eq('diwan_id', diwanId)
    .eq('article_id', articleId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function updateDivanDetails(
  diwanId: string,
  patch: {
    title?: string;
    year_info?: string;
    short_description?: string;
    cover_image_url?: string | null;
    status?: 'draft' | 'published';
  }
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'اتصال قاعدة البيانات غير متاح.' };
  }
  const payload: Record<string, unknown> = {};
  if (typeof patch.title === 'string' && patch.title.trim()) {
    payload.title = patch.title.trim();
    payload.normalized_title = patch.title.trim().toLowerCase();
  }
  if (typeof patch.year_info === 'string') payload.year_info = patch.year_info.trim();
  if (typeof patch.short_description === 'string') payload.short_description = patch.short_description.trim();
  if (patch.cover_image_url !== undefined) {
    payload.cover_image_url = patch.cover_image_url ? patch.cover_image_url.trim() : null;
  }
  if (patch.status) {
    payload.status = patch.status;
    payload.verified = patch.status === 'published';
  }

  let { error } = await supabase.from('encyclopedia_works').update(payload).eq('id', diwanId);
  if (error && (error.code === '42703' || (error.message || '').includes('cover_image_url'))) {
    delete payload.cover_image_url;
    const retry = await supabase.from('encyclopedia_works').update(payload).eq('id', diwanId);
    error = retry.error;
  }
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function createNewPoemInDivan(input: {
  diwanId: string;
  poetId: string | null;
  title: string;
  bodyText: string;
  poetryType?: string;
  publishNow?: boolean;
}): Promise<{ ok: boolean; poemId?: string; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'اتصال قاعدة البيانات غير متاح.' };
  }
  const cleanTitle = input.title.trim();
  const cleanBody = input.bodyText.trim();
  if (!cleanTitle || !cleanBody) {
    return { ok: false, error: 'عنوان القصيدة ونصّها مطلوبان.' };
  }

  const slug = `${slugify(cleanTitle) || 'poem'}-${Date.now().toString(36)}`;
  const { data, error } = await supabase
    .from('articles')
    .insert({
      title: cleanTitle,
      slug,
      kind: 'poem',
      poetry_type: input.poetryType?.trim() || 'غير محدد',
      body_text: cleanBody,
      excerpt: cleanBody.replace(/\s+/g, ' ').slice(0, 180),
      poet_id: input.poetId || null,
      status: input.publishNow ? 'published' : 'draft',
      is_visible: Boolean(input.publishNow),
      published_at: input.publishNow ? new Date().toISOString() : null,
      blocks: [],
    })
    .select('id')
    .single();

  if (error || !data?.id) {
    return { ok: false, error: error?.message || 'تعذّر إنشاء القصيدة.' };
  }

  const linkRes = await linkPoemToDivan(input.diwanId, data.id);
  if (!linkRes.ok) {
    return { ok: false, error: linkRes.error || 'أُنشئت القصيدة لكن تعذّر ربطها بالديوان.' };
  }
  return { ok: true, poemId: data.id };
}
