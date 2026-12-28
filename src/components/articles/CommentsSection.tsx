import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flag, Pin, Reply, Trash2, Edit3 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured } from '../../lib/supabase';
import { peekCached, setCached } from '../../lib/dataCache';
import {
  addComment,
  deleteComment,
  fetchComments,
  submitReport,
  updateComment,
} from '../../services/interactionService';
import { formatArabicDate } from '../../lib/utils';
import type { CommentItem } from '../../types/database';

interface CommentsSectionProps {
  articleId: string;
  allowComments: boolean;
}

const COMMENTS_CACHE_TTL_MS = 30_000;
const commentsCacheKey = (articleId: string, sort: 'newest' | 'oldest') =>
  `priv:comments:${articleId}:${sort}`;

export function CommentsSection({ articleId, allowComments }: CommentsSectionProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const initialComments = peekCached<CommentItem[]>(commentsCacheKey(articleId, 'newest'));
  const [comments, setComments] = useState<CommentItem[]>(() => initialComments ?? []);
  const [loading, setLoading] = useState<boolean>(() => !initialComments);
  const [hasLoaded, setHasLoaded] = useState<boolean>(() => Boolean(initialComments));
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');

  const load = async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const data = await fetchComments(articleId, sort);
      setComments(data);
      setHasLoaded(true);
      setCached(commentsCacheKey(articleId, sort), data, { maxAgeMs: COMMENTS_CACHE_TTL_MS });
    } catch {
      if (!silent) {
        toast('تعذّر تحميل التعليقات.', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const cached = peekCached<CommentItem[]>(commentsCacheKey(articleId, sort));
    if (cached) {
      setComments(cached);
      setHasLoaded(true);
      setLoading(false);
      load(true);
    } else {
      load(comments.length > 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [articleId, sort]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (body.trim().length < 2) {
      toast('يرجى كتابة تعليق لا يقل عن حرفين.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await addComment(articleId, user.id, body);
      setBody('');
      toast('نُشر تعليقك بنجاح.', 'success');
      await load();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر نشر التعليق.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (parentId: string) => {
    if (!user || replyBody.trim().length < 2) return;
    try {
      await addComment(articleId, user.id, replyBody, parentId);
      setReplyTo(null);
      setReplyBody('');
      toast('أُضيف ردّك بنجاح.', 'success');
      await load();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر إضافة الرد.'), 'error');
    }
  };

  const handleSaveEdit = async (commentId: string) => {
    if (editBody.trim().length < 2) return;
    try {
      await updateComment(commentId, editBody);
      setEditingId(null);
      toast('تم تعديل التعليق.', 'success');
      await load();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر التعديل.'), 'error');
    }
  };

  const handleDelete = async (commentId: string) => {
    try {
      await deleteComment(commentId);
      toast('تم حذف التعليق.', 'success');
      await load();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حذف التعليق.'), 'error');
    }
  };

  const handleReport = async (commentId: string) => {
    if (!user || reportReason.trim().length < 3) {
      toast('يرجى توضيح سبب الإبلاغ.', 'error');
      return;
    }
    try {
      await submitReport({
        reporterId: user.id,
        targetType: 'comment',
        commentId,
        reason: reportReason,
      });
      setReportingId(null);
      setReportReason('');
      toast('تم إرسال البلاغ إلى هيئة التحرير لمراجعته.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر إرسال البلاغ.'), 'error');
    }
  };

  const renderComment = (item: CommentItem, depth = 0) => {
    const isOwner = user?.id === item.user_id;
    return (
      <div
        key={item.id}
        className={`${depth > 0 ? 'mr-6 sm:mr-10 mt-4 pt-4 hairline-t' : 'py-6 hairline-b'}`}
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-surface-subtle hairline flex items-center justify-center text-xs font-medium text-ink shrink-0 overflow-hidden">
            {item.profile?.avatar_url ? (
              <img
                src={item.profile.avatar_url}
                alt={item.profile.full_name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              (item.profile?.full_name || 'ع').slice(0, 1)
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-ink">
                {item.profile?.full_name || 'عضو المساحة'}
              </span>
              <span className="text-ink-muted" aria-hidden="true">·</span>
              <span className="text-ink-muted">{formatArabicDate(item.created_at)}</span>
              {item.is_pinned && (
                <span className="inline-flex items-center gap-1 text-accent">
                  <Pin className="w-3 h-3" /> مثبّت
                </span>
              )}
              {item.is_edited && <span className="text-ink-muted">(معدّل)</span>}
            </div>

            {editingId === item.id ? (
              <div className="mt-3 space-y-2">
                <textarea
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  rows={3}
                  className="w-full p-3 rounded-lg bg-surface hairline text-sm text-ink outline-none focus:border-accent"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveEdit(item.id)}
                    className="ios-tap px-4 py-1.5 rounded-full bg-accent text-white text-xs font-semibold cursor-pointer"
                  >
                    حفظ التعديل
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="px-4 py-1.5 rounded-lg bg-surface-subtle text-ink-secondary text-xs cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-sm text-ink-secondary leading-relaxed whitespace-pre-line">
                {item.is_hidden ? 'تم إخفاء هذا التعليق من قِبل هيئة التحرير.' : item.body}
              </p>
            )}

            {user && allowComments && !item.is_hidden && (
              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                {depth === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(replyTo === item.id ? null : item.id);
                      setReplyBody('');
                    }}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5" /> رد
                  </button>
                )}
                {isOwner && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditBody(item.body);
                      }}
                      className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="inline-flex items-center gap-1 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> حذف
                    </button>
                  </>
                )}
                {!isOwner && (
                  <button
                    type="button"
                    onClick={() => setReportingId(reportingId === item.id ? null : item.id)}
                    className="inline-flex items-center gap-1 hover:text-red-600 cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" /> إبلاغ
                  </button>
                )}
              </div>
            )}

            {replyTo === item.id && (
              <div className="mt-3 space-y-2">
                <textarea
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  rows={2}
                  placeholder="اكتب ردّك..."
                  className="w-full p-3 rounded-lg bg-surface hairline text-sm text-ink outline-none focus:border-accent"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleReply(item.id)}
                    className="ios-tap px-4 py-1.5 rounded-full bg-accent text-white text-xs font-semibold cursor-pointer"
                  >
                    إرسال الرد
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="px-4 py-1.5 rounded-lg bg-surface-subtle text-ink-secondary text-xs cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {reportingId === item.id && (
              <div className="mt-3 p-3 rounded-lg bg-surface-subtle space-y-2">
                <input
                  type="text"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="سبب الإبلاغ عن هذا التعليق..."
                  className="w-full px-3 py-2 rounded-md bg-surface hairline text-xs text-ink outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleReport(item.id)}
                    className="px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-medium cursor-pointer"
                  >
                    إرسال البلاغ
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportingId(null)}
                    className="px-3 py-1.5 rounded-md text-xs text-ink-muted cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {item.replies && item.replies.length > 0 && (
              <div>{item.replies.map((reply) => renderComment(reply, depth + 1))}</div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <section id="comments" className="pt-12 hairline-t space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-display text-2xl font-bold text-ink">
          التعليقات والنقاش
          {comments.length > 0 && (
            <span className="text-sm font-sans font-normal text-ink-muted mr-2 tabular-nums">
              ({comments.length})
            </span>
          )}
        </h2>
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle">
          <button
            type="button"
            onClick={() => setSort('newest')}
            className={`px-3.5 py-1 text-xs font-medium rounded-full cursor-pointer ${
              sort === 'newest' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
            }`}
          >
            الأحدث
          </button>
          <button
            type="button"
            onClick={() => setSort('oldest')}
            className={`px-3.5 py-1 text-xs font-medium rounded-full cursor-pointer ${
              sort === 'oldest' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
            }`}
          >
            الأقدم
          </button>
        </div>
      </div>

      {!allowComments ? (
        <p className="text-sm text-ink-muted p-4 rounded-2xl bg-surface-subtle">
          التعليقات مغلقة على هذه المادة من قِبل هيئة التحرير.
        </p>
      ) : !isSupabaseConfigured ? (
        <p className="text-sm text-ink-muted p-4 rounded-2xl bg-surface-subtle">
          تتطلب التعليقات والردود الفعلية ربط قاعدة بيانات Supabase (راجع SETUP.md).
        </p>
      ) : !user ? (
        <div className="ios-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-sm text-ink-secondary">
            المشاركة في التعليقات والردود متاحة للأعضاء المسجلين فقط حفاظاً على رصانة النقاش.
          </p>
          <Link
            to="/auth"
            className="ios-tap px-6 py-2.5 rounded-full bg-accent text-white text-xs font-semibold whitespace-nowrap text-center"
          >
            تسجيل الدخول للمشاركة
          </Link>
        </div>
      ) : (
        <form onSubmit={handleAdd} className="space-y-3">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="شاركنا قراءتك أو تعليقك بلغة هادئة ومحترمة..."
            className="w-full p-4 rounded-2xl bg-surface hairline text-sm text-ink placeholder:text-ink-muted outline-none focus:border-accent transition-colors"
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-ink-muted font-mono tabular-nums">
              {body.length}/2000
            </span>
            <button
              type="submit"
              disabled={submitting || body.trim().length < 2}
              className="ios-tap px-6 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'جارٍ الإرسال...' : 'إضافة تعليق'}
            </button>
          </div>
        </form>
      )}

      {loading && !hasLoaded && comments.length === 0 ? (
        <div className="divide-y divide-[var(--border-hairline)]" aria-busy="true">
          {[0, 1].map((i) => (
            <div key={i} className="py-6 flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-surface-subtle animate-pulse shrink-0" />
              <div className="flex-1 space-y-2.5">
                <div className="h-3.5 w-36 rounded-md bg-surface-subtle animate-pulse" />
                <div className="h-4 w-full rounded-md bg-surface-subtle animate-pulse" />
                <div className="h-4 w-2/3 rounded-md bg-surface-subtle animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : hasLoaded && comments.length === 0 ? (
        <p className="text-sm text-ink-muted py-6">لا توجد تعليقات حتى الآن. كن أول من يفتح النقاش.</p>
      ) : (
        <div>{comments.map((c) => renderComment(c))}</div>
      )}
    </section>
  );
}
