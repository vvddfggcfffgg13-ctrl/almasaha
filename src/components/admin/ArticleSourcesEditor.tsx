import { ArrowDown, ArrowUp, BookOpen, Plus, Trash2 } from 'lucide-react';
import { getArticleLinkValidationError } from '../../lib/articleLinks';
import type { ArticleSourceItem } from '../../types/database';

interface ArticleSourcesEditorProps {
  sources: ArticleSourceItem[];
  onChange: (next: ArticleSourceItem[]) => void;
}

export function ArticleSourcesEditor({ sources, onChange }: ArticleSourcesEditorProps) {
  const handleAdd = () => {
    const newItem: ArticleSourceItem = {
      id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source_name: '',
      title: '',
      url: '',
      open_in_new_tab: true,
    };
    onChange([...sources, newItem]);
  };

  const handleUpdate = (idx: number, patch: Partial<ArticleSourceItem>) => {
    onChange(sources.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sources.length) return;
    const next = [...sources];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  const handleRemove = (idx: number) => {
    onChange(sources.filter((_, i) => i !== idx));
  };

  return (
    <section className="ios-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-ink inline-flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-accent" />
            <span>المصادر والمراجع</span>
          </h3>
          <p className="text-[11px] text-ink-muted">
            تظهر في نهاية المقال كقائمة مراجع منظمة بروابط قابلة للنقر.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAdd}
          className="ios-tap px-3.5 py-2 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>إضافة مصدر</span>
        </button>
      </div>

      {sources.length === 0 ? (
        <p className="text-xs text-ink-muted py-2">
          لا توجد مصادر مضافة بعد. يمكنك إضافة المصادر أو المراجع الاختيارية هنا.
        </p>
      ) : (
        <div className="space-y-3">
          {sources.map((src, idx) => {
            const urlError = src.url.trim() ? getArticleLinkValidationError(src.url) : null;
            return (
              <div
                key={src.id || idx}
                className="p-3.5 rounded-xl bg-canvas hairline space-y-3"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <span className="font-semibold text-accent">مرجع {idx + 1}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMove(idx, -1)}
                      disabled={idx === 0}
                      className="p-1.5 hover:text-ink cursor-pointer disabled:opacity-35"
                      aria-label="تحريك المصدر لأعلى"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(idx, 1)}
                      disabled={idx === sources.length - 1}
                      className="p-1.5 hover:text-ink cursor-pointer disabled:opacity-35"
                      aria-label="تحريك المصدر لأسفل"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      className="p-1.5 hover:text-red-600 cursor-pointer"
                      aria-label="حذف المصدر"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={src.source_name}
                    onChange={(e) => handleUpdate(idx, { source_name: e.target.value })}
                    placeholder="اسم المصدر أو الموقع (مثال: موسوعة بريتانيكا)"
                    className="w-full px-3 py-2 rounded-lg bg-surface hairline text-xs text-ink outline-none focus:border-accent"
                  />
                  <input
                    type="text"
                    value={src.title}
                    onChange={(e) => handleUpdate(idx, { title: e.target.value })}
                    placeholder="عنوان المقال أو الكتاب أو الدراسة"
                    className="w-full px-3 py-2 rounded-lg bg-surface hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1">
                  <input
                    type="text"
                    dir="ltr"
                    value={src.url}
                    onChange={(e) => handleUpdate(idx, { url: e.target.value })}
                    placeholder="https://... (رابط المصدر — اختياري)"
                    className="w-full px-3 py-2 rounded-lg bg-surface hairline text-xs text-ink text-left outline-none focus:border-accent break-all"
                  />
                  {urlError && (
                    <p className="text-[11px] text-red-600 dark:text-red-400">{urlError}</p>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={src.open_in_new_tab}
                    onChange={(e) => handleUpdate(idx, { open_in_new_tab: e.target.checked })}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>فتح رابط المصدر في تبويب جديد</span>
                </label>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
