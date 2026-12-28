import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
export const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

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
        flowType: 'pkce',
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

export function formatSupabaseError(err: unknown, fallback = 'حدث خطأ غير متوقع.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;

  const obj = err as {
    message?: string;
    code?: string;
    hint?: string;
    details?: string;
    status?: number;
  };
  const msg = (obj.message ?? '').trim();
  const code = (obj.code ?? '').trim();
  const hint = (obj.hint ?? '').trim();

  if (code === '42P01') {
    return `الجدول غير موجود في قاعدة البيانات (${msg}). تأكد من تنفيذ ملفات الهجرة في Supabase SQL Editor.`;
  }
  if (code === '42703') {
    return `عمود غير مطابق في مخطط البيانات (${msg}).`;
  }
  if (code === '42501') {
    return `صلاحية القراءة أو الكتابة مرفوضة عبر سياسة RLS (${msg}).`;
  }
  if (code === 'PGRST202') {
    return `توقيع الدالة في قاعدة البيانات غير مطابق للمتوقع (${msg}). تحقق من معاملات الدالة وتحديث ذاكرة PostgREST.`;
  }
  if (code === 'PGRST205' || code === 'PGRST204') {
    return `تحتاج ذاكرة المخطط في PostgREST إلى تحديث (${msg}). نفّذ: notify pgrst, 'reload schema';`;
  }
  if (msg.toLowerCase().includes('failed to fetch')) {
    return 'تعذّر الوصول إلى خادم Supabase (تحقق من رابط المشروع، اتصال الشبكة، أو أن المشروع غير متوقف).';
  }
  if (msg.toLowerCase().includes('invalid api key') || msg.toLowerCase().includes('jwt')) {
    return `مفتاح الاتصال غير صالح أو منتهي الصلاحية (${msg}).`;
  }

  const parts: string[] = [];
  if (msg) parts.push(msg);
  if (code) parts.push(`[${code}]`);
  if (hint) parts.push(`(${hint})`);

  return parts.length > 0 ? parts.join(' ') : fallback;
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
