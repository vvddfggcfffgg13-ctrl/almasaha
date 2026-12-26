import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

function hasValidConfig(url: string, key: string): boolean {
  if (!url || !key) return false;
  if (url.includes('YOUR_PROJECT_ID') || key.includes('YOUR_SUPABASE_ANON_KEY')) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured = hasValidConfig(supabaseUrl, supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'almasaha-supabase-auth',
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'لم يتم ربط قاعدة بيانات Supabase بعد. أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY في ملف البيئة لتفعيل هذه الوظيفة.'
    );
  }
  return supabase;
}

export const STORAGE_BUCKETS = {
  articleCovers: 'article-covers',
  articleImages: 'article-images',
  authorAvatars: 'author-avatars',
  podcastCovers: 'podcast-covers',
  podcastAudio: 'podcast-audio',
  videoCovers: 'video-covers',
  videos: 'videos',
} as const;
