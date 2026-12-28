import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError } from '../lib/supabase';
import { peekCached, setCached } from '../lib/dataCache';
import {
  deleteNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/interactionService';
import { formatArabicDate } from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import type { NotificationItem } from '../types/database';

const NOTIF_CACHE_TTL_MS = 45_000;
const notifCacheKey = (userId: string) => `priv:user:${userId}:notifications`;

export function NotificationsPage() {
  const { user, setUnreadNotifications } = useAuth();
  const { toast } = useToast();
  const initialCache = user?.id ? peekCached<NotificationItem[]>(notifCacheKey(user.id)) : undefined;
  const [items, setItems] = useState<NotificationItem[]>(() => initialCache ?? []);
  const [loading, setLoading] = useState<boolean>(() => Boolean(user?.id) && !initialCache);
  const [hasLoaded, setHasLoaded] = useState<boolean>(() => Boolean(initialCache));

  const persistNotifications = (userId: string, next: NotificationItem[]) => {
    setCached(notifCacheKey(userId), next, { maxAgeMs: NOTIF_CACHE_TTL_MS });
  };

  const load = async (silent = false) => {
    if (!user) {
      setLoading(false);
      setHasLoaded(true);
      return;
    }
    if (!silent) {
      setLoading(true);
    }
    try {
      const data = await fetchNotifications(user.id);
      setItems(data);
      setHasLoaded(true);
      persistNotifications(user.id, data);
      setUnreadNotifications(data.filter((n) => !n.is_read).length);
    } catch {
      if (!silent) {
        toast('تعذّر تحميل الإشعارات.', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    applyPageSeo({
      title: 'الإشعارات | المساحة',
      path: '/notifications',
      noindex: true,
    });
    if (!user?.id) {
      setItems([]);
      setHasLoaded(false);
      setLoading(false);
      return;
    }
    const cached = peekCached<NotificationItem[]>(notifCacheKey(user.id));
    if (cached) {
      setItems(cached);
      setHasLoaded(true);
      setLoading(false);
      load(true);
    } else {
      setItems([]);
      setHasLoaded(false);
      load(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleMarkRead = async (id: string) => {
    if (!user) return;
    try {
      await markNotificationRead(id);
      const next = items.map((n) => (n.id === id ? { ...n, is_read: true } : n));
      setItems(next);
      persistNotifications(user.id, next);
      setUnreadNotifications((c) => Math.max(0, c - 1));
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث حالة الإشعار.'), 'error');
    }
  };

  const handleMarkAll = async () => {
    if (!user) return;
    try {
      await markAllNotificationsRead(user.id);
      const next = items.map((n) => ({ ...n, is_read: true }));
      setItems(next);
      persistNotifications(user.id, next);
      setUnreadNotifications(0);
      toast('تم تعليم جميع الإشعارات كمقروءة.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تعليم الإشعارات كمقروءة.'), 'error');
    }
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    try {
      await deleteNotification(id);
      const next = items.filter((n) => n.id !== id);
      setItems(next);
      persistNotifications(user.id, next);
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حذف الإشعار.'), 'error');
    }
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="ios-card-lg p-10 text-center space-y-4">
          <h1 className="text-2xl font-bold text-ink">مركز الإشعارات</h1>
          <Link to="/auth" className="ios-tap inline-flex items-center min-h-[44px] px-7 rounded-full bg-accent text-white text-sm font-semibold">
            تسجيل الدخول
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8 animate-soft-enter">
      <EditorialPageHeader
        kicker="حسابي"
        title="الإشعارات"
        actions={
          items.some((n) => !n.is_read) ? (
            <button
              type="button"
              onClick={handleMarkAll}
              className="text-xs font-medium text-accent hover:underline cursor-pointer whitespace-nowrap"
            >
              تعليم الكل كمقروء
            </button>
          ) : undefined
        }
      />

      {loading && !hasLoaded ? (
        <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-5 flex items-start justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="h-4 w-48 rounded-md bg-surface-subtle animate-pulse" />
                <div className="h-3.5 w-3/4 rounded-md bg-surface-subtle animate-pulse" />
                <div className="h-3 w-24 rounded-md bg-surface-subtle animate-pulse" />
              </div>
              <div className="flex gap-2 shrink-0">
                <div className="w-8 h-8 rounded-full bg-surface-subtle animate-pulse" />
                <div className="w-8 h-8 rounded-full bg-surface-subtle animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : hasLoaded && items.length === 0 ? (
        <p className="text-sm text-ink-muted py-10">لا توجد إشعارات جديدة في حسابك.</p>
      ) : (
        <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex items-start justify-between gap-4 ${n.is_read ? 'opacity-70' : ''}`}
            >
              <Link to={n.link_url || '/'} className="space-y-1 flex-1 min-w-0">
                <p className="text-sm font-bold text-ink">{n.title}</p>
                {n.body && <p className="text-sm text-ink-secondary">{n.body}</p>}
                <p className="text-xs text-ink-muted">{formatArabicDate(n.created_at)}</p>
              </Link>
              <div className="flex items-center gap-2 shrink-0">
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    aria-label="تعليم كمقروء"
                    className="ios-tap p-2 rounded-full bg-accent-soft text-accent cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(n.id)}
                  aria-label="حذف الإشعار"
                  className="ios-tap p-2 rounded-full bg-surface-subtle text-ink-muted hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
