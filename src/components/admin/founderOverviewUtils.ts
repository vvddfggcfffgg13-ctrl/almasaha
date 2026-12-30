import { isSupabaseConfigured } from '../../lib/supabase';
import { formatArabicDate as fmtDate } from '../../lib/utils';

export function isSupabaseConfiguredValue(): boolean {
  return isSupabaseConfigured;
}

export function formatArabicDate(iso: string | null | undefined): string {
  return fmtDate(iso ?? null);
}
