import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  deleteNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/interactionService';
import { formatArabicDate, updateDocumentSeo } from '../lib/utils';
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
    updateDocumentSeo('الإشعارات | المساحة');
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    setUnreadNotifications((c) => Math.max(0, c - 1));
  };

  const handleMarkAll = async () => {
    if (!user) return;
    await markAllNotificationsRead(user.id);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadNotifications(0);
    toast('تم تعليم جميع الإشعارات كمقروءة.', 'success');
  };

  const handleDelete = async (id: string) => {
    await deleteNotification(id);
    setItems((prev) => prev.filter((n) => n.id !== id));
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl text-ink">مركز الإشعارات</h1>
        <Link to="/auth" className="inline-flex px-6 py-2.5 rounded-lg bg-accent text-white dark:text-[#0E0F12] text-sm font-medium">
          تسجيل الدخول
        </Link>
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
        <div className="divide-y divide-[var(--border-hairline)]">
          {items.map((n) => (
            <div
              key={n.id}
              className={`py-5 flex items-start justify-between gap-4 ${n.is_read ? 'opacity-75' : ''}`}
            >
              <Link to={n.link_url || '/'} className="space-y-1 flex-1">
                <p className="text-sm font-semibold text-ink">{n.title}</p>
                {n.body && <p className="text-sm text-ink-secondary">{n.body}</p>}
                <p className="text-xs text-ink-muted">{formatArabicDate(n.created_at)}</p>
              </Link>
              <div className="flex items-center gap-2 shrink-0">
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    aria-label="تعليم كمقروء"
                    className="p-2 rounded-lg bg-surface-subtle text-accent hover:bg-line cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(n.id)}
                  aria-label="حذف الإشعار"
                  className="p-2 rounded-lg bg-surface-subtle text-ink-muted hover:text-red-600 cursor-pointer"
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
