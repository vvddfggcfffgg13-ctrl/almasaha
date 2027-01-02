import { supabase } from '../lib/supabase';
import type { SiteControlConfig } from '../lib/siteControl';

async function getAuthHeaders(): Promise<Record<string, string>> {
  if (!supabase) {
    throw new Error('لم يتم ربط قاعدة بيانات Supabase للتحقق من جلسة المؤسس.');
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('يرجى تسجيل الدخول بحساب المؤسس أولاً.');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchSiteControlConfig(): Promise<SiteControlConfig> {
  const res = await fetch('/api/site-control', { cache: 'no-store' });
  const data = (await res.json()) as { ok?: boolean; config?: SiteControlConfig; error?: string };
  if (!res.ok || !data.config) {
    throw new Error(data.error || 'تعذّر قراءة إعدادات إدارة الأزرار والأقسام.');
  }
  return data.config;
}

export async function saveSiteControlConfig(config: SiteControlConfig): Promise<SiteControlConfig> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/site-control', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ config }),
  });
  const data = (await res.json()) as { ok?: boolean; config?: SiteControlConfig; error?: string };
  if (!res.ok || !data.config) {
    throw new Error(data.error || 'تعذّر حفظ إعدادات إدارة الأزرار والأقسام.');
  }
  return data.config;
}
