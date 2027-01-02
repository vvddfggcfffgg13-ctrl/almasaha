/**
 * Direct Personal Publishing Service (`public.member_posts`).
 *
 * Strictly separated from official editorial `public.articles`:
 * - Any signed-in user can publish directly to their own personal profile
 *   without waiting for admin approval or verification.
 * - Personal posts NEVER appear on the editorial homepage, featured authors,
 *   official categories, or encyclopedia sections.
 */

import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type MemberPostType = 'post' | 'reflection' | 'literary_text' | 'poem' | 'personal';
export type MemberPostPrivacy = 'public' | 'followers';

export interface MemberPersonalPost {
  id: string;
  user_id: string;
  post_type: MemberPostType;
  title: string;
  body: string;
  image_url: string | null;
  privacy: MemberPostPrivacy;
  created_at: string;
  updated_at: string;
}

export const MEMBER_POST_TYPE_LABELS: Record<MemberPostType, string> = {
  post: 'منشور',
  reflection: 'خاطرة',
  literary_text: 'نص أدبي',
  poem: 'قصيدة',
  personal: 'مشاركة شخصية',
};

export const MEMBER_POST_PRIVACY_LABELS: Record<MemberPostPrivacy, string> = {
  public: 'عام للجميع',
  followers: 'للمتابعين فقط',
};

export function sanitizeOptionalImageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().slice(0, 1000);
  } catch {
    return null;
  }
}

export function isMissingMemberPostsTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return error.code === '42P01' || error.code === 'PGRST205' || msg.includes('member_posts');
}

export async function fetchMemberPersonalPosts(
  userId: string,
  limit = 50
): Promise<{ ok: boolean; posts: MemberPersonalPost[]; migrationRequired?: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase || !userId) {
    return { ok: true, posts: [] };
  }
  const { data, error } = await supabase
    .from('member_posts')
    .select('id, user_id, post_type, title, body, image_url, privacy, created_at, updated_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingMemberPostsTable(error)) {
      return {
        ok: false,
        posts: [],
        migrationRequired: true,
        error: 'يتطلب النشر الشخصي المباشر تطبيق تحديث قاعدة البيانات (023).',
      };
    }
    return { ok: false, posts: [], error: error.message };
  }

  return { ok: true, posts: (data ?? []) as MemberPersonalPost[] };
}

export async function createMemberPersonalPost(input: {
  userId: string;
  postType: MemberPostType;
  title?: string;
  body: string;
  imageUrl?: string;
  privacy: MemberPostPrivacy;
}): Promise<{ ok: boolean; post?: MemberPersonalPost; migrationRequired?: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'اتصال قاعدة البيانات غير متاح حالياً.' };
  }
  const cleanBody = input.body.trim();
  if (!cleanBody) {
    return { ok: false, error: 'يرجى كتابة نص المنشور أولاً.' };
  }
  const rawImg = (input.imageUrl || '').trim();
  const safeImg = rawImg ? sanitizeOptionalImageUrl(rawImg) : null;
  if (rawImg && !safeImg) {
    return { ok: false, error: 'رابط الصورة يجب أن يبدأ بـ https:// أو http://.' };
  }

  const { data, error } = await supabase
    .from('member_posts')
    .insert({
      user_id: input.userId,
      post_type: input.postType,
      title: (input.title || '').trim().slice(0, 200),
      body: cleanBody.slice(0, 20000),
      image_url: safeImg,
      privacy: input.privacy,
    })
    .select('id, user_id, post_type, title, body, image_url, privacy, created_at, updated_at')
    .single();

  if (error) {
    if (isMissingMemberPostsTable(error)) {
      return {
        ok: false,
        migrationRequired: true,
        error: 'يتطلب النشر الشخصي المباشر تطبيق تحديث قاعدة البيانات (023).',
      };
    }
    return { ok: false, error: error.message };
  }

  return { ok: true, post: data as MemberPersonalPost };
}

export async function updateMemberPersonalPost(
  id: string,
  userId: string,
  patch: {
    postType?: MemberPostType;
    title?: string;
    body?: string;
    imageUrl?: string;
    privacy?: MemberPostPrivacy;
  }
): Promise<{ ok: boolean; post?: MemberPersonalPost; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'اتصال قاعدة البيانات غير متاح حالياً.' };
  }
  const payload: Record<string, unknown> = {};
  if (patch.postType) payload.post_type = patch.postType;
  if (typeof patch.title === 'string') payload.title = patch.title.trim().slice(0, 200);
  if (typeof patch.body === 'string') {
    if (!patch.body.trim()) return { ok: false, error: 'لا يمكن ترك نص المنشور فارغاً.' };
    payload.body = patch.body.trim().slice(0, 20000);
  }
  if (typeof patch.imageUrl === 'string') {
    const raw = patch.imageUrl.trim();
    if (raw) {
      const safe = sanitizeOptionalImageUrl(raw);
      if (!safe) return { ok: false, error: 'رابط الصورة غير صالح.' };
      payload.image_url = safe;
    } else {
      payload.image_url = null;
    }
  }
  if (patch.privacy) payload.privacy = patch.privacy;

  const { data, error } = await supabase
    .from('member_posts')
    .update(payload)
    .eq('id', id)
    .eq('user_id', userId)
    .select('id, user_id, post_type, title, body, image_url, privacy, created_at, updated_at')
    .single();

  if (error) return { ok: false, error: error.message };
  return { ok: true, post: data as MemberPersonalPost };
}

export async function deleteMemberPersonalPost(
  id: string,
  userId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'اتصال قاعدة البيانات غير متاح حالياً.' };
  }
  const { error } = await supabase
    .from('member_posts')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
