import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError } from '../lib/supabase';
import {
  deleteNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/interactionService';
import { formatArabicDate } from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import type { NotificationItem } from '../types/database';

export function NotificationsPage() {
  const { user, setUnreadNotifications } = useAuth();
  const { toast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await fetchNotifications(user.id);
      setItems(data);
      setUnreadNotifications(data.filter((n) => !n.is_read).length);
    } catch {
      toast('تعذّر تحميل الإشعارات.', 'error');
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
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleMarkRead = async (id: string) => {
    try {
      await markNotificationRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnreadNotifications((c) => Math.max(0, c - 1));
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث حالة الإشعار.'), 'error');
    }
  };

  const handleMarkAll = async () => {
    if (!user) return;
    try {
      await markAllNotificationsRead(user.id);
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadNotifications(0);
      toast('تم تعليم جميع الإشعارات كمقروءة.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تعليم الإشعارات كمقروءة.'), 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteNotification(id);
      setItems((prev) => prev.filter((n) => n.id !== id));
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
      <header className="flex flex-wrap items-center justify-between gap-4 pb-6 hairline-b">
        <h1 className="font-display text-4xl font-bold text-ink">الإشعارات</h1>
        {items.some((n) => !n.is_read) && (
          <button
            type="button"
            onClick={handleMarkAll}
            className="text-xs font-medium text-accent hover:underline cursor-pointer"
          >
            تعليم الكل كمقروء
          </button>
        )}
      </header>

      {loading ? (
        <p className="text-sm text-ink-muted">جارٍ تحميل الإشعارات...</p>
      ) : items.length === 0 ? (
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
