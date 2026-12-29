import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpLeft,
  BookOpen,
  Feather,
  Headphones,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react';
import { useAiStatus } from '../../contexts/AiStatusContext';
import { askAlmasaha, AiClientError } from '../../services/aiService';
import type { AiChatMessage, AskAlmasahaResponse } from '../../lib/aiTypes';

const SUGGESTED_QUESTIONS = [
  'ماذا كتب مظفر النواب عن العراق؟',
  'أريد مقالات عن الفلسفة والوجودية',
  'هل لديكم مواد عن تاريخ بغداد؟',
  'أريد التعرف على نازك الملائكة',
  'ابحث لي عن قصائد عراقية شعبية',
  'ما المواد التي تتناول الحرية؟',
  'أعطني مقالات عن الأدب العربي الحديث',
];

interface ChatTurn {
  id: string;
  question: string;
  response?: AskAlmasahaResponse;
  error?: string;
  loading?: boolean;
}

function itemTypeMeta(type: string) {
  switch (type) {
    case 'poem':
      return { label: 'قصيدة', Icon: Feather };
    case 'podcast':
      return { label: 'صوتيات وبودكاست', Icon: Headphones };
    case 'video':
      return { label: 'مرئيات', Icon: Video };
    case 'author':
      return { label: 'كاتب / شاعر', Icon: User };
    default:
      return { label: 'مقال', Icon: BookOpen };
  }
}

function answerOriginMeta(answeredFrom?: AskAlmasahaResponse['answeredFrom']) {
  switch (answeredFrom) {
    case 'archive':
      return {
        label: 'من أرشيف المجلة',
        cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
      };
    case 'archive_and_general':
      return {
        label: 'أرشيف المجلة + شرح معرفي',
        cls: 'bg-accent-soft text-accent',
      };
    case 'general':
      return {
        label: 'معرفة عامة وتحليل',
        cls: 'bg-surface-subtle text-ink-secondary',
      };
    default:
      return null;
  }
}

interface AskAlmasahaContentProps {
  mode: 'drawer' | 'page';
  onClose?: () => void;
  onNavigate?: () => void;
}

export function AskAlmasahaContent({ mode, onClose, onNavigate }: AskAlmasahaContentProps) {
  const { askAlmasahaEnabled, showAiBadge, loaded, applyLocalStatus } = useAiStatus();
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (mode === 'drawer' && loaded && askAlmasahaEnabled) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 80);
      return () => window.clearTimeout(t);
    }
  }, [mode, loaded, askAlmasahaEnabled]);

  useEffect(() => {
    if (loaded && !askAlmasahaEnabled) {
      abortRef.current?.abort();
      setSubmitting(false);
    }
  }, [loaded, askAlmasahaEnabled]);

  useEffect(() => {
    if (turns.length > 0) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [turns]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const buildHistory = (sourceTurns: ChatTurn[]): AiChatMessage[] => {
    const out: AiChatMessage[] = [];
    for (const t of sourceTurns) {
      if (t.response?.answer && !t.error) {
        out.push({ role: 'user', content: t.question });
        out.push({ role: 'assistant', content: t.response.answer });
      }
    }
    return out.slice(-8);
  };

  const handleClearChat = () => {
    abortRef.current?.abort();
    setTurns([]);
    setSubmitting(false);
    setQuestion('');
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const submitQuestion = async (rawQ: string, retryTurnId?: string) => {
    const trimmed = rawQ.trim();
    if (!askAlmasahaEnabled || trimmed.length < 2 || submitting) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const historySnapshot = buildHistory(
      retryTurnId ? turns.filter((t) => t.id !== retryTurnId) : turns
    );

    const turnId = retryTurnId ?? `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (!retryTurnId) setQuestion('');
    setSubmitting(true);
    setTurns((prev) =>
      retryTurnId
        ? prev.map((t) =>
            t.id === retryTurnId ? { ...t, error: undefined, loading: true } : t
          )
        : [...prev, { id: turnId, question: trimmed, loading: true }]
    );

    try {
      const response = await askAlmasaha(trimmed, {
        history: historySnapshot,
        signal: controller.signal,
      });
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, response, error: undefined, loading: false } : t))
      );
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      if (err instanceof AiClientError && err.disabled) {
        applyLocalStatus({ askAlmasahaEnabled: false });
        setSubmitting(false);
        onClose?.();
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'تعذّر الاتصال بخدمة اسأل المساحة حالياً. يرجى المحاولة مجدداً.';
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, error: msg, loading: false } : t))
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  const handleLinkClick = () => {
    onNavigate?.();
    if (mode === 'drawer') onClose?.();
  };

  if (!loaded || !askAlmasahaEnabled) {
    return null;
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header */}
      {mode === 'drawer' && (
        <div className="shrink-0 px-5 py-4 flex items-center justify-between gap-3 hairline-b">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
              {showAiBadge ? <Sparkles className="w-4 h-4" /> : <MessageSquare className="w-4 h-4" />}
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-ink truncate">اسأل المساحة</h2>
              <p className="text-[11px] text-ink-muted truncate">
                {showAiBadge
                  ? 'مساعد ذكي يبحث في المحتوى المنشور فعلياً بالمجلة'
                  : 'يبحث في المحتوى المنشور فعلياً بالمجلة'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {turns.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                aria-label="محادثة جديدة"
                className="px-2.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>محادثة جديدة</span>
              </button>
            )}
            <Link
              to="/ask"
              onClick={handleLinkClick}
              className="px-2.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface text-[11px] font-medium text-ink-secondary hover:text-ink transition-colors"
            >
              صفحة كاملة
            </Link>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق اسأل المساحة"
                className="ios-tap w-9 h-9 rounded-full bg-surface-subtle hover:bg-surface inline-flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {mode === 'page' && turns.length > 0 && (
        <div className="flex justify-end pb-2">
          <button
            type="button"
            onClick={handleClearChat}
            className="px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface text-xs font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>محادثة جديدة</span>
          </button>
        </div>
      )}

      {/* Conversation Area */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-5 ${
          mode === 'drawer' ? 'px-5 py-4' : 'py-2'
        }`}
      >
        {turns.length === 0 ? (
          <div className="py-6 sm:py-8 space-y-6">
            <div className="text-center max-w-md mx-auto space-y-2.5">
              <span className="w-12 h-12 rounded-2xl bg-accent-soft text-accent inline-flex items-center justify-center mx-auto">
                <MessageSquare className="w-6 h-6" />
              </span>
              <h3 className="font-display text-xl font-bold text-ink">
                بماذا يمكنني مساعدتك في أرشيف المساحة؟
              </h3>
              <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                اكتب سؤالك باللغة العربية وسأبحث في المقالات والقصائد والمواد المنشورة فعلياً داخل
                المجلة لأقدم لك إجابة موثقة بروابط مباشرة.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-muted text-center">أسئلة مقترحة للبدء</p>
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTED_QUESTIONS.map((sq) => (
                  <button
                    key={sq}
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitQuestion(sq)}
                    className="ios-tap px-3.5 py-2 rounded-full bg-surface hairline text-xs text-ink-secondary hover:text-accent hover:border-accent/40 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {sq}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {turns.map((turn) => (
              <div key={turn.id} className="space-y-3">
                {/* User question */}
                <div className="flex justify-start">
                  <div className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-tr-sm bg-accent text-white text-sm leading-relaxed">
                    {turn.question}
                  </div>
                </div>

                {/* Assistant reply */}
                {turn.loading ? (
                  <div className="p-4 rounded-2xl bg-surface hairline flex items-center gap-2.5 text-xs text-ink-muted">
                    <Loader2 className="w-4 h-4 animate-spin text-accent" />
                    <span>جارٍ تجهيز الرد...</span>
                  </div>
                ) : turn.error ? (
                  <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-300 leading-relaxed flex flex-wrap items-center justify-between gap-2.5">
                    <span>{turn.error}</span>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void submitQuestion(turn.question, turn.id)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>إعادة المحاولة</span>
                    </button>
                  </div>
                ) : turn.response ? (
                  <div className="p-4 sm:p-5 rounded-2xl bg-surface hairline space-y-4">
                    {(() => {
                      const origin = answerOriginMeta(turn.response.answeredFrom);
                      return origin ? (
                        <div className="flex items-center">
                          <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${origin.cls}`}>
                            {origin.label}
                          </span>
                        </div>
                      ) : null;
                    })()}
                    <p className="text-sm text-ink leading-[1.85] whitespace-pre-line">{turn.response.answer}</p>

                    {turn.response.warning && (
                      <p className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/10 px-3 py-2 rounded-xl">
                        {turn.response.warning}
                      </p>
                    )}

                    {/* Magazine facts vs AI note */}
                    {turn.response.magazineFacts.length > 0 && (
                      <div className="space-y-1.5 pt-2 hairline-t">
                        <p className="text-[11px] font-bold text-ink-muted">
                          ما ورد في المواد المنشورة بالمجلة:
                        </p>
                        <ul className="space-y-1.5 text-xs text-ink-secondary leading-relaxed list-disc pr-4">
                          {turn.response.magazineFacts.map((fact, i) => (
                            <li key={i}>{fact}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {turn.response.aiNote && (
                      <div className="p-3 rounded-xl bg-accent-soft/60 text-xs text-ink-secondary leading-relaxed">
                        <span className="font-bold text-accent">ملاحظة تحليلية من المساعد: </span>
                        {turn.response.aiNote}
                      </div>
                    )}

                    {/* Related Published Items */}
                    {turn.response.relatedItems.length > 0 && (
                      <div className="space-y-2 pt-2 hairline-t">
                        <p className="text-xs font-bold text-ink">
                          المواد المنشورة ذات الصلة ({turn.response.relatedItems.length})
                        </p>
                        <div className="grid grid-cols-1 gap-2">
                          {turn.response.relatedItems.map((item) => {
                            const { label, Icon } = itemTypeMeta(item.type);
                            return (
                              <Link
                                key={item.url}
                                to={item.url}
                                onClick={handleLinkClick}
                                className="group p-3 rounded-xl bg-surface-subtle/50 hover:bg-accent-soft hairline flex items-start justify-between gap-3 transition-colors"
                              >
                                <div className="min-w-0 space-y-1">
                                  <p className="text-[11px] text-ink-muted inline-flex items-center gap-1.5">
                                    <Icon className="w-3.5 h-3.5 text-accent shrink-0" />
                                    <span>{item.poetryType || label}</span>
                                    {item.categoryName && <span>· {item.categoryName}</span>}
                                    {item.authorName && <span>· {item.authorName}</span>}
                                  </p>
                                  <h4 className="font-display text-sm font-bold text-ink group-hover:text-accent transition-colors">
                                    {item.title}
                                  </h4>
                                  {item.description && (
                                    <p className="text-xs text-ink-secondary line-clamp-2 leading-relaxed">
                                      {item.description}
                                    </p>
                                  )}
                                </div>
                                <ArrowUpLeft className="w-4 h-4 text-ink-muted group-hover:text-accent shrink-0 mt-1" />
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Suggested Additional Reading */}
                    {turn.response.suggestedItems.length > 0 && (
                      <div className="space-y-2 pt-2 hairline-t">
                        <p className="text-[11px] font-semibold text-ink-muted">
                          مواد أخرى قد تهمك:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {turn.response.suggestedItems.map((s) => (
                            <Link
                              key={s.url}
                              to={s.url}
                              onClick={handleLinkClick}
                              className="px-3 py-1.5 rounded-full bg-surface-subtle hover:bg-accent-soft text-xs text-ink-secondary hover:text-accent transition-colors inline-flex items-center gap-1"
                            >
                              <span>{s.title}</span>
                              <ArrowUpLeft className="w-3 h-3" />
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className={`shrink-0 ${
          mode === 'drawer' ? 'px-5 py-3.5 hairline-t bg-surface/60' : 'pt-4 sticky bottom-0 bg-canvas/95 backdrop-blur-sm pb-3'
        }`}
      >
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={500}
            placeholder="اسأل عن شاعر، مقال، قصيدة، موضوع ثقافي..."
            className="flex-1 min-h-[46px] px-4 rounded-full bg-surface hairline text-sm text-ink outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={submitting || question.trim().length < 2}
            aria-label="إرسال السؤال"
            className="ios-tap w-[46px] h-[46px] rounded-full bg-accent hover:bg-accent-hover text-white inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </div>
        <p className="text-[10px] text-ink-muted text-center mt-2">
          يعتمد «اسأل المساحة» على المحتوى المنشور فعلياً بالمجلة فقط ولا يعرض المسودات أو البيانات الخاصة.
        </p>
      </form>
    </div>
  );
}

export function AskAlmasahaDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { askAlmasahaEnabled, loaded } = useAiStatus();
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!loaded || !askAlmasahaEnabled) {
    return null;
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="اسأل المساحة"
    >
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
      />
      <div className="relative z-10 w-full sm:max-w-2xl h-[88dvh] sm:h-[80vh] sm:max-h-[760px] glass-strong hairline rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl animate-soft-enter">
        <AskAlmasahaContent mode="drawer" onClose={onClose} />
      </div>
    </div>
  );
}

export default AskAlmasahaDrawer;
