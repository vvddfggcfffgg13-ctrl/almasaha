import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { formatSupabaseError, isSupabaseConfigured, requireSupabase, supabase } from '../lib/supabase';
import { clearPrivateCache } from '../lib/dataCache';
import { sanitizeInternalRedirect, validateUsername } from '../lib/username';
import type { AppRole, Profile } from '../types/database';

export interface SignUpOutcome {
  status: 'confirmation_required' | 'already_registered' | 'signed_in';
  email: string;
  usernameWarning?: string;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  role: AppRole;
  loading: boolean;
  roleLoading: boolean;
  roleError: string | null;
  authCallbackError: string | null;
  isPasswordRecovery: boolean;
  authProviders: string[];
  isEmailVerified: boolean;
  unreadNotifications: number;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    username?: string
  ) => Promise<SignUpOutcome>;
  signInWithGoogle: (redirectPath?: string) => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  clearAuthCallbackError: () => void;
  clearPasswordRecovery: () => void;
  refreshProfile: () => Promise<AppRole | null>;
  setUnreadNotifications: React.Dispatch<React.SetStateAction<number>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const VALID_APP_ROLES = new Set<AppRole>([
  'founder',
  'editor_in_chief',
  'editor',
  'contributor',
  'reader',
]);

/**
 * تنظيف البريد الإلكتروني من المحارف الخفية وعلامات اتجاه النص (BiDi)
 * والمسافات غير المرئية (بما فيها NBSP \u00A0) ثم تحويله إلى أحرف صغيرة.
 */
export function normalizeEmailInput(raw: string): string {
  return raw
    .replace(/[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, '')
    .trim()
    .toLowerCase();
}

function mapOAuthCallbackError(code: string, description: string): string {
  const c = code.trim().toLowerCase();
  const d = description.trim().toLowerCase();

  if (c === 'identity_already_exists' || d.includes('identity is already linked')) {
    return 'هوية Google هذه مرتبطة بالفعل بحساب آخر. يرجى تسجيل الدخول بالحساب المرتبط أو مراجعة الإدارة دون إنشاء حساب جديد.';
  }
  if (c === 'manual_linking_disabled' || d.includes('manual linking is disabled')) {
    return 'إعداد ربط الهويات في Supabase يحتاج مراجعة. يعتمد الموقع على الربط التلقائي الرسمي للبريد الإلكتروني الموثّق.';
  }
  if (c === 'email_not_confirmed' || d.includes('email not confirmed')) {
    return 'يجب تأكيد البريد الإلكتروني أولاً قبل إتمام تسجيل الدخول أو ربط الهوية.';
  }
  if (c === 'access_denied' || d.includes('access_denied') || d.includes('user cancelled')) {
    return 'تم إلغاء عملية تسجيل الدخول عبر Google.';
  }
  if (d.includes('multiple accounts') || d.includes('already exists')) {
    return 'يوجد تعارض بين أكثر من حساب بنفس البريد الإلكتروني. لن يتم دمج الحسابات تلقائياً؛ يرجى تسجيل الدخول بطريقتك الأصلية أو مراجعة الإدارة.';
  }
  if (d.includes('provider is not enabled') || d.includes('unsupported provider')) {
    return 'تسجيل الدخول عبر Google غير مفعّل حالياً في إعدادات Supabase Auth.';
  }
  if (d.includes('unverified') || d.includes('not verified')) {
    return 'رفض خادم المصادقة ربط الهوية لأن البريد الإلكتروني غير موثّق لحماية الحساب.';
  }
  return description.trim() || 'تعذّر إتمام تسجيل الدخول عبر المزوّد الخارجي.';
}

function readAndClearOAuthErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const hashRaw = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  const hashParams = new URLSearchParams(hashRaw);

  const errorCode =
    url.searchParams.get('error_code') ?? hashParams.get('error_code') ?? '';
  const error = url.searchParams.get('error') ?? hashParams.get('error') ?? '';
  const errorDesc =
    url.searchParams.get('error_description') ?? hashParams.get('error_description') ?? '';

  if (!error && !errorCode && !errorDesc) {
    return null;
  }

  // Strip only OAuth error parameters so reloading the page does not replay stale errors
  url.searchParams.delete('error');
  url.searchParams.delete('error_code');
  url.searchParams.delete('error_description');
  hashParams.delete('error');
  hashParams.delete('error_code');
  hashParams.delete('error_description');
  const nextHash = hashParams.toString();
  const nextUrl = `${url.pathname}${url.search}${nextHash ? `#${nextHash}` : ''}`;
  window.history.replaceState({}, document.title, nextUrl);

  return mapOAuthCallbackError(errorCode || error, errorDesc.replace(/\+/g, ' '));
}

function extractAuthProviders(currentUser: User | null): string[] {
  if (!currentUser) return [];
  const providers = new Set<string>();
  if (Array.isArray(currentUser.identities)) {
    for (const id of currentUser.identities) {
      if (id?.provider) providers.add(id.provider);
    }
  }
  const metaProviders = currentUser.app_metadata?.providers;
  if (Array.isArray(metaProviders)) {
    for (const p of metaProviders) {
      if (typeof p === 'string' && p) providers.add(p);
    }
  } else if (typeof currentUser.app_metadata?.provider === 'string') {
    providers.add(currentUser.app_metadata.provider);
  }
  return Array.from(providers);
}

const ROLE_QUERY_TIMEOUT_MS = 12_000;
const SESSION_TIMEOUT_MS = 10_000;
const ROLE_RETRY_DELAYS_MS = [500, 1500] as const;

function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  let timer: number | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = window.setTimeout(() => {
      reject(new Error(`انتهت مهلة ${label} (${Math.round(ms / 1000)} ث).`));
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        if (timer !== undefined) window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (timer !== undefined) window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<AppRole>('reader');
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [roleLoading, setRoleLoading] = useState<boolean>(false);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [authCallbackError, setAuthCallbackError] = useState<string | null>(() =>
    readAndClearOAuthErrorFromUrl()
  );
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);

  // Monotonic sequence & active UID guards prevent stale async responses from overwriting newer roles
  const loadSeqRef = useRef(0);
  const activeUidRef = useRef<string | null>(null);
  const roleResolvedUidRef = useRef<string | null>(null);
  const inFlightUidRef = useRef<string | null>(null);
  const roleErrorRef = useRef<string | null>(null);
  const lastSilentRefreshRef = useRef<number>(0);

  useEffect(() => {
    roleErrorRef.current = roleError;
  }, [roleError]);

  const loadProfileAndRole = useCallback(
    async (uid: string, options?: { silent?: boolean }): Promise<AppRole | null> => {
      if (!supabase || !uid) return null;
      const client = supabase;
      const seq = ++loadSeqRef.current;
      activeUidRef.current = uid;
      inFlightUidRef.current = uid;

      // Only show blocking roleLoading on initial verification for this user;
      // background refreshes (tab focus, token refresh, realtime) never unmount protected views.
      const shouldShowLoading = !options?.silent && roleResolvedUidRef.current !== uid;
      if (shouldShowLoading) {
        setRoleLoading(true);
      }
      if (!options?.silent) {
        setRoleError(null);
      }

      const fetchRoleWithRetry = async () => {
        let lastError: unknown = null;
        for (let attempt = 0; attempt <= ROLE_RETRY_DELAYS_MS.length; attempt++) {
          if (seq !== loadSeqRef.current || activeUidRef.current !== uid) {
            return { aborted: true as const };
          }
          try {
            // Source of truth: always query public.user_roles for the exact auth.uid()
            const res = await withTimeout(
              client.from('user_roles').select('role, updated_at').eq('user_id', uid).maybeSingle(),
              ROLE_QUERY_TIMEOUT_MS,
              'قراءة صلاحيات الحساب'
            );
            if (!res.error) {
              return { aborted: false as const, data: res.data, error: null };
            }
            lastError = res.error;
          } catch (err) {
            lastError = err;
          }
          const delay = ROLE_RETRY_DELAYS_MS[attempt];
          if (delay !== undefined) {
            await delayMs(delay);
          }
        }
        return { aborted: false as const, data: null, error: lastError };
      };

      try {
        // Decouple secondary queries (profiles, notifications) from role resolution so a slow
        // or failing secondary query can never hide or reset the user's verified role.
        const [roleOutcome, profileSettled, notifSettled] = await Promise.all([
          fetchRoleWithRetry(),
          Promise.resolve(
            withTimeout(
              client.from('profiles').select('*').eq('id', uid).maybeSingle(),
              ROLE_QUERY_TIMEOUT_MS,
              'قراءة الملف الشخصي'
            )
          ).then(
            (value) => ({ status: 'fulfilled' as const, value }),
            (reason) => ({ status: 'rejected' as const, reason })
          ),
          Promise.resolve(
            withTimeout(
              client
                .from('notifications')
                .select('id', { count: 'exact', head: true })
                .eq('user_id', uid)
                .eq('is_read', false),
              ROLE_QUERY_TIMEOUT_MS,
              'قراءة الإشعارات'
            )
          ).then(
            (value) => ({ status: 'fulfilled' as const, value }),
            (reason) => ({ status: 'rejected' as const, reason })
          ),
        ]);

        // Ignore stale responses if user changed or a newer request started
        if (roleOutcome.aborted || seq !== loadSeqRef.current || activeUidRef.current !== uid) {
          return null;
        }

        if (
          notifSettled.status === 'fulfilled' &&
          typeof notifSettled.value?.count === 'number'
        ) {
          setUnreadNotifications(notifSettled.value.count);
        }

        const profileData =
          profileSettled.status === 'fulfilled' ? profileSettled.value?.data : null;

        if (roleOutcome.error) {
          // Preserve an already-verified role for this exact user on silent refresh failure;
          // never silently disguise a DB read error as a confirmed 'reader' role.
          if (!options?.silent || roleResolvedUidRef.current !== uid) {
            const msg = formatSupabaseError(
              roleOutcome.error,
              'تعذّر قراءة صلاحيات الحساب من قاعدة البيانات.'
            );
            setRoleError(msg);
          }
          if (profileData) {
            setProfile((prev) => ({
              ...(profileData as Profile),
              role: prev?.id === uid ? prev.role : 'reader',
            }));
          }
          return null;
        }

        const rawRole = roleOutcome.data?.role as string | undefined;
        const resolvedRole: AppRole =
          rawRole && VALID_APP_ROLES.has(rawRole as AppRole)
            ? (rawRole as AppRole)
            : 'reader';

        roleResolvedUidRef.current = uid;
        lastSilentRefreshRef.current = Date.now();
        setRole(resolvedRole);
        setRoleError(null);

        if (profileData) {
          setProfile({ ...(profileData as Profile), role: resolvedRole });
        }
        return resolvedRole;
      } catch (err) {
        if (seq !== loadSeqRef.current || activeUidRef.current !== uid) {
          return null;
        }
        if (!options?.silent || roleResolvedUidRef.current !== uid) {
          setRoleError(formatSupabaseError(err, 'تعذّر تحديث صلاحيات الحساب.'));
        }
        return null;
      } finally {
        if (inFlightUidRef.current === uid && seq === loadSeqRef.current) {
          inFlightUidRef.current = null;
        }
        if (seq === loadSeqRef.current && activeUidRef.current === uid && shouldShowLoading) {
          setRoleLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    withTimeout(supabase.auth.getSession(), SESSION_TIMEOUT_MS, 'استعادة الجلسة')
      .then(({ data }) => {
        if (!mounted) return;
        const nextSession = data.session;
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        activeUidRef.current = nextSession?.user?.id ?? null;

        if (nextSession?.user) {
          loadProfileAndRole(nextSession.user.id).finally(() => {
            if (mounted) setLoading(false);
          });
        } else {
          setProfile(null);
          setRole('reader');
          setRoleError(null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      const prevUid = activeUidRef.current;
      const nextUid = nextSession?.user?.id ?? null;

      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      activeUidRef.current = nextUid;

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      if (!nextSession?.user) {
        loadSeqRef.current += 1;
        inFlightUidRef.current = null;
        roleResolvedUidRef.current = null;
        clearPrivateCache();
        setProfile(null);
        setRole('reader');
        setRoleError(null);
        setRoleLoading(false);
        setIsPasswordRecovery(false);
        setUnreadNotifications(0);
        return;
      }

      // Reset role immediately when switching accounts so previous user's role never leaks
      if (prevUid && prevUid !== nextUid) {
        roleResolvedUidRef.current = null;
        inFlightUidRef.current = null;
        clearPrivateCache();
        setProfile(null);
        setRole('reader');
        setRoleError(null);
      }

      // Never call signUp or insert into profiles on OAuth return; only read existing user_id data
      // Defer DB query outside the synchronous auth callback to guarantee JWT is settled
      if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED' ||
        prevUid !== nextUid
      ) {
        const uidToLoad = nextSession.user.id;
        const isSameVerifiedUser =
          prevUid === uidToLoad && roleResolvedUidRef.current === uidToLoad;
        const silent =
          isSameVerifiedUser &&
          (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'SIGNED_IN');
        window.setTimeout(() => {
          if (!mounted || activeUidRef.current !== uidToLoad) return;
          // Avoid issuing a duplicate concurrent role lookup started by signIn() or getSession()
          if (inFlightUidRef.current === uidToLoad) return;
          void loadProfileAndRole(uidToLoad, { silent });
        }, 0);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfileAndRole]);

  // Silently refresh the user's real DB role on window focus / tab visibility change (throttled >= 30s unless errored)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !user?.id) return;
    const uid = user.id;

    const handleRefreshTrigger = () => {
      if (document.visibilityState !== 'visible' || activeUidRef.current !== uid) return;
      if (inFlightUidRef.current === uid) return;
      const needsRecovery = Boolean(roleErrorRef.current) || roleResolvedUidRef.current !== uid;
      if (!needsRecovery && Date.now() - lastSilentRefreshRef.current < 30_000) return;
      void loadProfileAndRole(uid, { silent: !needsRecovery });
    };

    window.addEventListener('focus', handleRefreshTrigger);
    document.addEventListener('visibilitychange', handleRefreshTrigger);
    return () => {
      window.removeEventListener('focus', handleRefreshTrigger);
      document.removeEventListener('visibilitychange', handleRefreshTrigger);
    };
  }, [user?.id, loadProfileAndRole]);

  // Realtime listener for notifications AND live role updates on the current user's row
  useEffect(() => {
    if (!supabase || !user?.id) return;
    const uid = user.id;

    const notifChannel = supabase
      .channel(`notifications-${uid}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${uid}`,
        },
        () => {
          setUnreadNotifications((prev) => prev + 1);
        }
      )
      .subscribe();

    const roleChannel = supabase
      .channel(`user-role-${uid}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_roles',
          filter: `user_id=eq.${uid}`,
        },
        () => {
          // Always re-read from DB silently (never trust raw realtime payload alone)
          void loadProfileAndRole(uid, { silent: true });
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(notifChannel);
      supabase?.removeChannel(roleChannel);
    };
  }, [user?.id, loadProfileAndRole]);

  const signIn = async (email: string, password: string) => {
    const client = requireSupabase();
    const { data, error } = await client.auth.signInWithPassword({
      email: normalizeEmailInput(email),
      password,
    });
    if (error) throw error;
    if (data.user?.id) {
      // Clear previous account role and await fresh DB role before resolving signIn
      roleResolvedUidRef.current = null;
      clearPrivateCache();
      setProfile(null);
      setRole('reader');
      setRoleError(null);
      activeUidRef.current = data.user.id;
      await loadProfileAndRole(data.user.id);
    }
  };

  const signUp = async (
    email: string,
    password: string,
    fullName: string,
    username?: string
  ): Promise<SignUpOutcome> => {
    const client = requireSupabase();
    const normalized = normalizeEmailInput(email);
    const { username: cleanUsername, error: usernameError } = validateUsername(username ?? '', {
      required: Boolean(username !== undefined),
    });
    if (usernameError) {
      throw new Error(usernameError);
    }

    // Best-effort uniqueness check before creating an auth account (RLS-safe; falls back to DB constraint)
    if (cleanUsername) {
      try {
        const { count, error: checkErr } = await client
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .ilike('username', cleanUsername);
        if (!checkErr && typeof count === 'number' && count > 0) {
          throw new Error('اسم المستخدم هذا مستخدم بالفعل. يرجى اختيار اسم مستخدم آخر.');
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('مستخدم بالفعل')) {
          throw err;
        }
        // Ignore read restriction errors and rely on DB unique constraint after signup
      }
    }

    const { data, error } = await client.auth.signUp({
      email: normalized,
      password,
      options: {
        data: {
          full_name: fullName.trim(),
          ...(cleanUsername ? { username: cleanUsername } : {}),
        },
        emailRedirectTo: `${window.location.origin}/auth`,
      },
    });
    if (error) throw error;

    // When Confirm Email is ON and the email already belongs to a confirmed account
    // (including a Google OAuth account), Supabase returns an obfuscated user with empty identities.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { status: 'already_registered', email: normalized };
    }

    if (data.session && data.user?.id) {
      let usernameWarning: string | undefined;
      if (cleanUsername) {
        const { error: uErr } = await client
          .from('profiles')
          .update({ username: cleanUsername })
          .eq('id', data.user.id);
        if (uErr) {
          usernameWarning =
            uErr.code === '23505'
              ? 'تم إنشاء الحساب لكن اسم المستخدم حُجز للتو؛ يمكنك تعيين اسم آخر من الملف الشخصي.'
              : 'تم إنشاء الحساب لكن تعذّر حفظ اسم المستخدم الآن؛ يمكنك تحديثه من الملف الشخصي.';
        }
      }
      activeUidRef.current = data.user.id;
      await loadProfileAndRole(data.user.id);
      return { status: 'signed_in', email: normalized, usernameWarning };
    }

    return { status: 'confirmation_required', email: normalized };
  };

  const signInWithGoogle = async (redirectPath?: string) => {
    const client = requireSupabase();
    setAuthCallbackError(null);
    const safeTarget = sanitizeInternalRedirect(redirectPath, '/profile');
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}${safeTarget}`,
      },
    });
    if (error) throw error;
  };

  const signOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    loadSeqRef.current += 1;
    inFlightUidRef.current = null;
    activeUidRef.current = null;
    roleResolvedUidRef.current = null;
    clearPrivateCache();
    setSession(null);
    setUser(null);
    setProfile(null);
    setRole('reader');
    setRoleError(null);
    setRoleLoading(false);
    setIsPasswordRecovery(false);
    setAuthCallbackError(null);
    setUnreadNotifications(0);
  };

  const resetPassword = async (email: string) => {
    const client = requireSupabase();
    const { error } = await client.auth.resetPasswordForEmail(normalizeEmailInput(email), {
      redirectTo: `${window.location.origin}/auth`,
    });
    if (error) throw error;
  };

  // Official Supabase path to add or change a password on the SAME authenticated UUID (e.g. Google-first users)
  const updatePassword = async (newPassword: string) => {
    const client = requireSupabase();
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) throw error;
    setIsPasswordRecovery(false);
  };

  const clearAuthCallbackError = useCallback(() => setAuthCallbackError(null), []);
  const clearPasswordRecovery = useCallback(() => setIsPasswordRecovery(false), []);

  const refreshProfile = useCallback(async (): Promise<AppRole | null> => {
    const uid = activeUidRef.current ?? user?.id;
    if (!uid) return null;
    return loadProfileAndRole(uid);
  }, [user?.id, loadProfileAndRole]);

  const authProviders = extractAuthProviders(user);
  const isEmailVerified = Boolean(user?.email_confirmed_at);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        role,
        loading,
        roleLoading,
        roleError,
        authCallbackError,
        isPasswordRecovery,
        authProviders,
        isEmailVerified,
        unreadNotifications,
        signIn,
        signUp,
        signInWithGoogle,
        signOut,
        resetPassword,
        updatePassword,
        clearAuthCallbackError,
        clearPasswordRecovery,
        refreshProfile,
        setUnreadNotifications,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
