import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Quote, Trash2, Edit3, Check, X } from 'lucide-react';
import {
  createQuote,
  deleteQuote,
  fetchQuotes,
  QUOTE_TYPE_LABELS,
  updateQuote,
  type FollowTargetType,
  type QuoteItem,
  type QuoteType,
} from '../../services/platformService';
import { fetchPublicPoets } from '../../services/poetsService';
import { fetchPublicFigures } from '../../services/encyclopediaService';
import type { Author } from '../../types/database';
import type { FigureRecord } from '../../lib/figuresConfig';
import type { PoetRecord } from '../../lib/poetsConfig';

interface QuotesManagerProps {
  authors: Author[];
  canDelete?: boolean;
}

export const QuotesManager: React.FC<QuotesManagerProps> = ({ authors, canDelete = true }) => {
  const [items, setItems] = useState<QuoteItem[]>([]);
  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaNotice, setSchemaNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [quoteType, setQuoteType] = useState<QuoteType>('literary_quote');
  const [ownerType, setOwnerType] = useState<FollowTargetType>('poet');
  const [ownerId, setOwnerId] = useState('');
  const [body, setBody] = useState('');
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [status, setStatus] = useState<QuoteItem['status']>('published');
  const [isFeatured, setIsFeatured] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [qRes, pRes, fRes] = await Promise.all([
        fetchQuotes({ includeAll: true, limit: 100 }),
        fetchPublicPoets().catch(() => ({ poets: [] as PoetRecord[], schemaReady: false })),
        fetchPublicFigures({ limit: 100 }).catch(() => ({ ok: false, figures: [] as FigureRecord[] })),
      ]);
      if (!qRes.schemaReady) {
        setSchemaNotice(
          qRes.message ||
            'يرجى تشغيل supabase/migrations/019_editorial_platform_upgrade.sql لتفعيل نظام الاقتباسات.'
        );
      } else {
        setSchemaNotice(null);
      }
      setItems(qRes.items || []);
      setPoets(pRes.poets || []);
      setFigures(fRes.figures || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تحميل الاقتباسات.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const ownerOptions =
    ownerType === 'poet'
      ? poets.map((p) => ({ id: p.id, name: p.full_name }))
      : ownerType === 'figure'
      ? figures.map((f) => ({ id: f.id, name: f.full_name }))
      : authors.map((a) => ({ id: a.id, name: a.display_name }));

  const resetForm = () => {
    setEditingId(null);
    setQuoteType('literary_quote');
    setOwnerType('poet');
    setOwnerId('');
    setBody('');
    setSourceTitle('');
    setSourceUrl('');
    setStatus('published');
    setIsFeatured(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) {
      setError('يرجى كتابة نص الاقتباس أو البيت الشعري.');
      return;
    }
    setSaving(true);
    setError(null);
    const chosenOwner = ownerOptions.find((o) => o.id === ownerId);
    const payload: Partial<QuoteItem> = {
      quote_type: quoteType,
      owner_type: ownerType,
      poet_id: ownerType === 'poet' && ownerId ? ownerId : null,
      figure_id: ownerType === 'figure' && ownerId ? ownerId : null,
      author_id: ownerType === 'author' && ownerId ? ownerId : null,
      owner_name_cache: chosenOwner?.name || null,
      body: body.trim(),
      source_title: sourceTitle.trim() || null,
      source_url: sourceUrl.trim() || null,
      status,
      is_featured: isFeatured,
    };
    try {
      const res = editingId ? await updateQuote(editingId, payload) : await createQuote(payload);
      if (!res.ok) {
        setError(res.error || 'تعذّر حفظ الاقتباس.');
        return;
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: QuoteItem) => {
    setEditingId(item.id);
    setQuoteType(item.quote_type);
    setOwnerType(item.owner_type);
    setOwnerId(
      item.owner_type === 'poet'
        ? item.poet_id || ''
        : item.owner_type === 'figure'
        ? item.figure_id || ''
        : item.author_id || ''
    );
    setBody(item.body);
    setSourceTitle(item.source_title || '');
    setSourceUrl(item.source_url || '');
    setStatus(item.status);
    setIsFeatured(item.is_featured);
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await deleteQuote(id);
      if (!res.ok) {
        setError(res.error || 'تعذّر حذف الاقتباس.');
        return;
      }
      setItems((prev) => prev.filter((x) => x.id !== id));
    } catch {
      setError('تعذّر حذف الاقتباس.');
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink flex items-center gap-2">
            <Quote className="w-5 h-5 text-accent" />
            <span>الاقتباسات والأبيات المختارة</span>
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            نظام مستقل للأبيات المفردة والمقاطع القصيرة والمقولات والأقوال المختارة دون خلطها بالقصائد الكاملة.
          </p>
        </div>
      </div>

      {schemaNotice && (
        <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
          {schemaNotice}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-ink">
            {editingId ? 'تعديل اقتباس' : 'إضافة اقتباس أو بيت شعري جديد'}
          </h3>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs text-ink-muted hover:text-ink inline-flex items-center gap-1 cursor-pointer">
              <X className="w-3.5 h-3.5" /> إلغاء التعديل
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-ink-secondary">نوع المختار</span>
            <select
              value={quoteType}
              onChange={(e) => setQuoteType(e.target.value as QuoteType)}
              className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
            >
              {(Object.keys(QUOTE_TYPE_LABELS) as QuoteType[]).map((k) => (
                <option key={k} value={k}>
                  {QUOTE_TYPE_LABELS[k]}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-ink-secondary">نوع صاحب الاقتباس</span>
            <select
              value={ownerType}
              onChange={(e) => {
                setOwnerType(e.target.value as FollowTargetType);
                setOwnerId('');
              }}
              className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
            >
              <option value="poet">شاعر</option>
              <option value="figure">شخصية</option>
              <option value="author">كاتب أو محرر</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-ink-secondary">ربط بالملف</span>
            <select
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
              className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
            >
              <option value="">اختر من السجلات...</option>
              {ownerOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="space-y-1 text-xs block">
          <span className="font-semibold text-ink-secondary">النص (بيت، أبيات، مقولة أو اقتباس)</span>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            required
            placeholder="اكتب البيت الشعري أو النص المختار..."
            className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink resize-y"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={sourceTitle}
            onChange={(e) => setSourceTitle(e.target.value)}
            placeholder="المصدر (اختياري)"
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
          />
          <input
            type="url"
            dir="ltr"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://... (رابط المصدر اختياري)"
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as QuoteItem['status'])}
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
          >
            <option value="published">منشور</option>
            <option value="draft">مسودة</option>
            <option value="in_review">قيد المراجعة</option>
            <option value="archived">مؤرشف</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={isFeatured}
              onChange={(e) => setIsFeatured(e.target.checked)}
              className="rounded"
            />
            <span>تمييز ضمن مختارات الرئيسية</span>
          </label>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-accent text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{editingId ? 'حفظ التعديلات' : 'إضافة الاقتباس'}</span>
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-hairline bg-surface divide-y divide-hairline">
        {loading ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            <Loader2 className="w-5 h-5 animate-spin inline-block ml-2" /> جارٍ التحميل...
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">لا توجد اقتباسات مسجّلة بعد.</div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded-full bg-accent/10 text-accent font-semibold">
                    {QUOTE_TYPE_LABELS[item.quote_type]}
                  </span>
                  {item.owner_name_cache && (
                    <span className="font-semibold text-ink">{item.owner_name_cache}</span>
                  )}
                  <span className="text-ink-muted">({item.status})</span>
                </div>
                <p className="text-sm text-ink whitespace-pre-line leading-relaxed">{item.body}</p>
                {item.source_title && (
                  <p className="text-xs text-ink-muted">المصدر: {item.source_title}</p>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => startEdit(item)}
                  className="p-2 rounded-lg border border-hairline hover:border-accent text-ink-secondary hover:text-accent cursor-pointer"
                  aria-label="تعديل"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="p-2 rounded-lg border border-hairline hover:border-rose-500 text-ink-secondary hover:text-rose-500 cursor-pointer"
                    aria-label="حذف"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
