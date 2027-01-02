import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckCheck,
  Heart,
  MessageSquare,
  Settings2,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured, supabase } from '../lib/supabase';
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
const prefsStorageKey = (userId: string) => `almasaha:notif_prefs:${userId}`;

interface NotificationPreferences {
  notify_follows: boolean;
  notify_comments: boolean;
  notify_reactions: boolean;
  notify_mentions: boolean;
  notify_new_content: boolean;
  notify_admin_updates: boolean;
}

const DEFAULT_PREFS: NotificationPreferences = {
  notify_follows: true,
  notify_comments: true,
  notify_reactions: true,
  notify_mentions: true,
  notify_new_content: true,
  notify_admin_updates: true,
};

const PREF_LABELS: Array<{ key: keyof NotificationPreferences; label: string; desc: string }> = [
  { key: 'notify_follows', label: 'المتابعات', desc: 'إشعارات تأكيد المتابعة والمتابعين الجدد' },
  { key: 'notify_comments', label: 'التعليقات والردود', desc: 'الردود على تعليقاتك والتعليقات الجديدة على أعمالك' },
  { key: 'notify_reactions', label: 'التفاعلات', desc: 'عند تفاعل القرّاء مع موادك المنشورة' },
  { key: 'notify_mentions', label: 'الإشارات', desc: 'عند ذكرك باستخدام @username داخل التعليقات' },
  { key: 'notify_new_content', label: 'المنشورات الجديدة', desc: 'أحدث المواد للكتّاب والشعراء الذين تتابعهم' },
  { key: 'notify_admin_updates', label: 'تحديثات التحرير والإدارة', desc: 'إشعارات حالة المواد والتنبيهات الرسمية' },
];

const TYPE_META: Record<
  NotificationItem['type'],
  { label: string; Icon: typeof Bell; colorClass: string }
> = {
  new_follower: { label: 'متابع جديد', Icon: UserPlus, colorClass: 'text-emerald-600 bg-emerald-500/10' },
  follow_confirmation: { label: 'تأكيد متابعة', Icon: UserPlus, colorClass: 'text-teal-600 bg-teal-500/10' },
  content_reaction: { label: 'تفاعل', Icon: Heart, colorClass: 'text-rose-600 bg-rose-500/10' },
  new_comment: { label: 'تعليق جديد', Icon: MessageSquare, colorClass: 'text-blue-600 bg-blue-500/10' },
  comment_reply: { label: 'رد على تعليق', Icon: MessageSquare, colorClass: 'text-sky-600 bg-sky-500/10' },
  mention: { label: 'إشارة', Icon: Sparkles, colorClass: 'text-violet-600 bg-violet-500/10' },
  followed_author_post: { label: 'منشور جديد', Icon: Sparkles, colorClass: 'text-amber-600 bg-amber-500/10' },
  new_published_content: { label: 'محتوى منشور', Icon: Sparkles, colorClass: 'text-amber-600 bg-amber-500/10' },
  article_approved: { label: 'اعتماد مادة', Icon: CheckCheck, colorClass: 'text-emerald-600 bg-emerald-500/10' },
  article_rejected: { label: 'ملاحظات تحريرية', Icon: Bell, colorClass: 'text-orange-600 bg-orange-500/10' },
  poet_application_approved: { label: 'اعتماد ملف شاعر', Icon: CheckCheck, colorClass: 'text-emerald-600 bg-emerald-500/10' },
  poet_application_rejected: { label: 'نتيجة طلب شاعر', Icon: Bell, colorClass: 'text-orange-600 bg-orange-500/10' },
  profile_update: { label: 'تحديث الملف', Icon: Sparkles, colorClass: 'text-sky-600 bg-sky-500/10' },
  correction_suggestion: { label: 'اقتراح تصحيح', Icon: Bell, colorClass: 'text-indigo-600 bg-indigo-500/10' },
  admin_update: { label: 'تحديث إداري', Icon: Bell, colorClass: 'text-accent bg-accent/10' },
  editorial_notice: { label: 'إشعار تحريري', Icon: Bell, colorClass: 'text-accent bg-accent/10' },
  system: { label: 'نظام', Icon: Bell, colorClass: 'text-ink-secondary bg-surface-subtle' },
};

function readLocalPrefs(userId: string): NotificationPreferences {
  try {
    const raw = localStorage.getItem(prefsStorageKey(userId));
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<NotificationPreferences>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function NotificationsPage() {
  const { user, setUnreadNotifications } = useAuth();
  const { toast } = useToast();
  const initialCache = user?.id ? peekCached<NotificationItem[]>(notifCacheKey(user.id)) : undefined;
  const [items, setItems] = useState<NotificationItem[]>(() => initialCache ?? []);
  const [loading, setLoading] = useState<boolean>(() => Boolean(user?.id) && !initialCache);
  const [hasLoaded, setHasLoaded] = useState<boolean>(() => Boolean(initialCache));
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const persistNotifications = (userId: string, next: NotificationItem[]) => {
    setCached(notifCacheKey(userId), next, { maxAgeMs: NOTIF_CACHE_TTL_MS });
    setUnreadNotifications(next.filter((n) => !n.is_read).length);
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
    const localPrefs = readLocalPrefs(user.id);
    setPrefs(localPrefs);

    // Hydrate remote preferences gracefully if migration 020 is applied
    if (isSupabaseConfigured && supabase) {
      supabase
        .from('user_notification_preferences')
        .select(
          'notify_follows,notify_comments,notify_reactions,notify_mentions,notify_new_content,notify_admin_updates'
        )
        .eq('user_id', user.id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (!error && data) {
            const merged = { ...DEFAULT_PREFS, ...(data as Partial<NotificationPreferences>) };
            setPrefs(merged);
            try {
              localStorage.setItem(prefsStorageKey(user.id), JSON.stringify(merged));
            } catch {
              // ignore storage quota errors
            }
          }
        });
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

  // Live Realtime updates for user's notifications
  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured || !supabase) return;
    const client = supabase;
    const channel = client
      .channel(`notif-center-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as NotificationItem;
            setItems((prev) => {
              if (prev.some((n) => n.id === row.id)) return prev;
              const next = [row, ...prev];
              persistNotifications(user.id, next);
              return next;
            });
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as NotificationItem;
            setItems((prev) => {
              const next = prev.map((n) => (n.id === row.id ? row : n));
              persistNotifications(user.id, next);
              return next;
            });
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string };
            if (!oldRow?.id) return;
            setItems((prev) => {
              const next = prev.filter((n) => n.id !== oldRow.id);
              persistNotifications(user.id, next);
              return next;
            });
          }
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleMarkRead = async (id: string, silent = false) => {
    if (!user) return;
    const target = items.find((n) => n.id === id);
    if (!target || target.is_read) return;
    try {
      await markNotificationRead(id);
      const next = items.map((n) => (n.id === id ? { ...n, is_read: true } : n));
      setItems(next);
      persistNotifications(user.id, next);
    } catch (err) {
      if (!silent) {
        toast(formatSupabaseError(err, 'تعذّر تحديث حالة الإشعار.'), 'error');
      }
    }
  };

  const handleMarkAll = async () => {
    if (!user) return;
    try {
      await markAllNotificationsRead(user.id);
      const next = items.map((n) => ({ ...n, is_read: true }));
      setItems(next);
      persistNotifications(user.id, next);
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

  const handleTogglePref = async (key: keyof NotificationPreferences) => {
    if (!user) return;
    const nextPrefs = { ...prefs, [key]: !prefs[key] };
    setPrefs(nextPrefs);
    try {
      localStorage.setItem(prefsStorageKey(user.id), JSON.stringify(nextPrefs));
    } catch {
      // ignore storage errors
    }

    if (isSupabaseConfigured && supabase) {
      setSavingPrefs(true);
      try {
        const { error } = await supabase
          .from('user_notification_preferences')
          .upsert(
            {
              user_id: user.id,
              ...nextPrefs,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          );
        if (error) {
          // Table may not be migrated yet; preference stays saved locally
          toast('تم حفظ التفضيل محلياً على هذا الجهاز.', 'info');
        }
      } finally {
        setSavingPrefs(false);
      }
    }
  };

  const unreadCount = useMemo(() => items.filter((n) => !n.is_read).length, [items]);
  const visibleItems = useMemo(
    () => (filter === 'unread' ? items.filter((n) => !n.is_read) : items),
    [items, filter]
  );

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="ios-card-lg p-10 text-center space-y-4">
          <h1 className="text-2xl font-bold text-ink">مركز الإشعارات</h1>
          <p className="text-sm text-ink-muted">سجّل دخولك لمتابعة الإشعارات والردود والمتابعات.</p>
          <Link
            to="/auth"
            className="ios-tap inline-flex items-center min-h-[44px] px-7 rounded-full bg-accent text-white text-sm font-semibold"
          >
            تسجيل الدخول
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6 animate-soft-enter">
      <EditorialPageHeader
        kicker="حسابي"
        title="الإشعارات"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowPrefs((v) => !v)}
              className="ios-tap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface hairline text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>التفضيلات</span>
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                className="text-xs font-medium text-accent hover:underline cursor-pointer whitespace-nowrap"
              >
                تعليم الكل كمقروء
              </button>
            )}
          </div>
        }
      />

      {showPrefs && (
        <section className="ios-card p-5 space-y-4" aria-label="تفضيلات الإشعارات">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-ink">إعدادات وخصوصية الإشعارات</h2>
              <p className="text-xs text-ink-muted">تحكّم في أنواع الإشعارات التي تصلك داخل حسابك.</p>
            </div>
            {savingPrefs && <span className="text-[11px] text-ink-muted">جارٍ الحفظ...</span>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PREF_LABELS.map((item) => (
              <label
                key={item.key}
                className="flex items-start justify-between gap-3 p-3 rounded-xl bg-surface-subtle/60 border border-hairline cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink">{item.label}</p>
                  <p className="text-[11px] text-ink-muted mt-0.5 leading-relaxed">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  onChange={() => handleTogglePref(item.key)}
                  className="mt-1 accent-[var(--accent)] w-4 h-4 shrink-0"
                />
              </label>
            ))}
          </div>
        </section>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`ios-tap px-4 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
            filter === 'all'
              ? 'bg-accent text-white'
              : 'bg-surface hairline text-ink-secondary hover:text-ink'
          }`}
        >
          الكل ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('unread')}
          className={`ios-tap px-4 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
            filter === 'unread'
              ? 'bg-accent text-white'
              : 'bg-surface hairline text-ink-secondary hover:text-ink'
          }`}
        >
          غير مقروءة ({unreadCount})
        </button>
      </div>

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
      ) : hasLoaded && visibleItems.length === 0 ? (
        <div className="ios-card p-10 text-center space-y-2">
          <Bell className="w-7 h-7 text-ink-muted mx-auto opacity-60" />
          <p className="text-sm font-medium text-ink">
            {filter === 'unread' ? 'لا توجد إشعارات غير مقروءة.' : 'لا توجد إشعارات في حسابك حالياً.'}
          </p>
          <p className="text-xs text-ink-muted">
            ستظهر هنا إشعارات المتابعة، والردود، والتفاعلات، والتحديثات التحريرية فور وصولها.
          </p>
        </div>
      ) : (
        <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          {visibleItems.map((n) => {
            const meta = TYPE_META[n.type] || TYPE_META.system;
            const Icon = meta.Icon;
            return (
              <div
                key={n.id}
                className={`p-4 sm:p-5 flex items-start justify-between gap-3 sm:gap-4 transition-colors ${
                  n.is_read ? 'opacity-75' : 'bg-accent/[0.04]'
                }`}
              >
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-full shrink-0 inline-flex items-center justify-center ${meta.colorClass}`}
                    aria-hidden="true"
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <Link
                    to={n.link_url || '/'}
                    onClick={() => {
                      if (!n.is_read) {
                        void handleMarkRead(n.id, true);
                      }
                    }}
                    className="space-y-1 flex-1 min-w-0"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {!n.is_read && (
                        <span className="w-2 h-2 rounded-full bg-accent shrink-0" aria-label="غير مقروء" />
                      )}
                      <span className="text-[11px] font-semibold text-ink-muted">{meta.label}</span>
                      <span className="text-[11px] text-ink-muted/70">· {formatArabicDate(n.created_at)}</span>
                    </div>
                    <p className="text-sm font-bold text-ink leading-snug">{n.title}</p>
                    {n.body && <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">{n.body}</p>}
                  </Link>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      aria-label="تعليم كمقروء"
                      title="تعليم كمقروء"
                      className="ios-tap p-2 rounded-full bg-accent-soft text-accent cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(n.id)}
                    aria-label="حذف الإشعار"
                    title="حذف الإشعار"
                    className="ios-tap p-2 rounded-full bg-surface-subtle text-ink-muted hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
