import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { formatSupabaseError, isSupabaseConfigured, requireSupabase, supabase } from '../lib/supabase';
import type { AppRole, Profile } from '../types/database';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  role: AppRole;
  loading: boolean;
  roleLoading: boolean;
  roleError: string | null;
  unreadNotifications: number;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [role, setRole] = useState<AppRole>('reader');
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [roleLoading, setRoleLoading] = useState<boolean>(false);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);

  // Monotonic sequence & active UID guards prevent stale async responses from overwriting newer roles
  const loadSeqRef = useRef(0);
  const activeUidRef = useRef<string | null>(null);

  const loadProfileAndRole = useCallback(async (uid: string): Promise<AppRole | null> => {
    if (!supabase || !uid) return null;
    const seq = ++loadSeqRef.current;
    activeUidRef.current = uid;
    setRoleLoading(true);
    setRoleError(null);

    try {
      const [profileRes, roleRes, notifRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
        // Source of truth: always query public.user_roles for the exact auth.uid()
        supabase.from('user_roles').select('role, updated_at').eq('user_id', uid).maybeSingle(),
        supabase
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', uid)
          .eq('is_read', false),
      ]);

      // Ignore stale responses if user changed or a newer request started
      if (seq !== loadSeqRef.current || activeUidRef.current !== uid) {
        return null;
      }

      setUnreadNotifications(notifRes.count ?? 0);

      if (roleRes.error) {
        // Never silently disguise a DB read error as a confirmed 'reader' role
        const msg = formatSupabaseError(roleRes.error, 'تعذّر قراءة صلاحيات الحساب من قاعدة البيانات.');
        setRoleError(msg);
        if (profileRes.data) {
          setProfile((prev) => ({
            ...(profileRes.data as Profile),
            role: prev?.id === uid ? prev.role : 'reader',
          }));
        }
        return null;
      }

      const rawRole = roleRes.data?.role as string | undefined;
      const resolvedRole: AppRole =
        rawRole && VALID_APP_ROLES.has(rawRole as AppRole)
          ? (rawRole as AppRole)
          : 'reader';

      setRole(resolvedRole);
      setRoleError(null);

      if (profileRes.data) {
        setProfile({ ...(profileRes.data as Profile), role: resolvedRole });
      }
      return resolvedRole;
    } catch (err) {
      if (seq !== loadSeqRef.current || activeUidRef.current !== uid) {
        return null;
      }
      setRoleError(formatSupabaseError(err, 'تعذّر تحديث صلاحيات الحساب.'));
      return null;
    } finally {
      if (seq === loadSeqRef.current && activeUidRef.current === uid) {
        setRoleLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth
      .getSession()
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

      if (!nextSession?.user) {
        loadSeqRef.current += 1;
        setProfile(null);
        setRole('reader');
        setRoleError(null);
        setRoleLoading(false);
        setUnreadNotifications(0);
        return;
      }

      // Reset role immediately when switching accounts so previous user's role never leaks
      if (prevUid && prevUid !== nextUid) {
        setProfile(null);
        setRole('reader');
        setRoleError(null);
      }

      // Defer DB query outside the synchronous auth callback to guarantee JWT is settled
      if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED' ||
        prevUid !== nextUid
      ) {
        const uidToLoad = nextSession.user.id;
        window.setTimeout(() => {
          if (mounted && activeUidRef.current === uidToLoad) {
            void loadProfileAndRole(uidToLoad);
          }
        }, 0);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfileAndRole]);

  // Refresh the user's real DB role on window focus / tab visibility change
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !user?.id) return;
    const uid = user.id;

    const handleRefreshTrigger = () => {
      if (document.visibilityState === 'visible' && activeUidRef.current === uid) {
        void loadProfileAndRole(uid);
      }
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
          // Always re-read from DB (never trust raw realtime payload alone)
          void loadProfileAndRole(uid);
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
      setProfile(null);
      setRole('reader');
      setRoleError(null);
      activeUidRef.current = data.user.id;
      await loadProfileAndRole(data.user.id);
    }
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const client = requireSupabase();
    const { error } = await client.auth.signUp({
      email: normalizeEmailInput(email),
      password,
      options: {
        data: { full_name: fullName.trim() },
        emailRedirectTo: `${window.location.origin}/auth`,
      },
    });
    if (error) throw error;
  };

  const signInWithGoogle = async () => {
    const client = requireSupabase();
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/profile`,
      },
    });
    if (error) throw error;
  };

  const signOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    loadSeqRef.current += 1;
    activeUidRef.current = null;
    setSession(null);
    setUser(null);
    setProfile(null);
    setRole('reader');
    setRoleError(null);
    setRoleLoading(false);
    setUnreadNotifications(0);
  };

  const resetPassword = async (email: string) => {
    const client = requireSupabase();
    const { error } = await client.auth.resetPasswordForEmail(normalizeEmailInput(email), {
      redirectTo: `${window.location.origin}/auth`,
    });
    if (error) throw error;
  };

  const refreshProfile = useCallback(async (): Promise<AppRole | null> => {
    const uid = activeUidRef.current ?? user?.id;
    if (!uid) return null;
    return loadProfileAndRole(uid);
  }, [user?.id, loadProfileAndRole]);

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
        unreadNotifications,
        signIn,
        signUp,
        signInWithGoogle,
        signOut,
        resetPassword,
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
