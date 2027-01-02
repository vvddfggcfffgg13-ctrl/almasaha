import type { ApplicationType } from '../types/database';

/**
 * Matches the existing `public.profiles.username` DB constraint:
 *   char_length(username) between 3 and 32 and username ~ '^[a-zA-Z0-9_.-]+$'
 */
const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/;

export function normalizeUsername(raw: string): string {
  return raw
    .replace(/[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();
}

export function validateUsername(
  raw: string,
  options?: { required?: boolean }
): { username: string; error: string | null } {
  const username = normalizeUsername(raw);
  if (!username) {
    if (options?.required) {
      return { username, error: 'يرجى اختيار اسم مستخدم.' };
    }
    return { username, error: null };
  }
  if (username.length < 3) {
    return { username, error: 'اسم المستخدم يجب أن يتكون من 3 أحرف على الأقل.' };
  }
  if (username.length > 32) {
    return { username, error: 'اسم المستخدم يجب ألا يتجاوز 32 حرفاً.' };
  }
  if (!USERNAME_PATTERN.test(username)) {
    return {
      username,
      error: 'استخدم أحرفاً إنجليزية وأرقاماً والرموز (_ . -) فقط في اسم المستخدم بدون مسافات.',
    };
  }
  return { username, error: null };
}

/** Validates internal redirect targets strictly to avoid open redirects */
export function sanitizeInternalRedirect(raw: string | null | undefined, fallback = '/profile'): string {
  const value = (raw ?? '').trim();
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return fallback;
  }
  return value;
}

const JOIN_DRAFT_KEY = 'almasaha-join-draft-v1';

export interface JoinFormDraft {
  track: ApplicationType;
  fullName: string;
  phone: string;
  specialty: string;
  bio: string;
  experience: string;
  skills: string;
  availability: string;
  writingSamples: string;
  portfolioLinks: string;
  messageToEditors: string;
  literaryName?: string;
  username?: string;
  avatarUrl?: string;
  country?: string;
  birthYear?: string;
  literaryBio?: string;
  poetryTrack?: 'classical' | 'iraqi';
}

export function saveJoinDraft(draft: JoinFormDraft): void {
  try {
    sessionStorage.setItem(JOIN_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore storage errors
  }
}

export function loadJoinDraft(): Partial<JoinFormDraft> | null {
  try {
    const raw = sessionStorage.getItem(JOIN_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as Partial<JoinFormDraft>;
  } catch {
    return null;
  }
}

export function clearJoinDraft(): void {
  try {
    sessionStorage.removeItem(JOIN_DRAFT_KEY);
  } catch {
    // ignore storage errors
  }
}
