import { useMemo, useState } from 'react';
import { ArchiveRestore, RotateCcw, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { deleteArticle, updateArticleStatus } from '../../services/adminService';
import { formatArabicDate, kindLabel } from '../../lib/utils';
import type { Article } from '../../types/database';
import {
  AdminButton,
  AdminModal,
  AdminNotice,
  AdminPageHeader,
  AdminSegmentedControl,
  AdminStatusLabel,
  AdminSurface,
} from './ui/AdminUI';

type RecycleScope = 'all' | 'articles' | 'poems' | 'drafts';

interface RecycleBinPanelProps {
  articles: Article[];
  actorId: string;
  isAdminOrFounder?: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
}

/**
 * Central Recycle Bin operating safely on archived/removed content records.
 * - Restores items cleanly to `draft` (never auto-publishes).
 * - Never deletes shared Supabase Storage assets.
 * - Permanent delete requires explicit in-page text confirmation.
 */
export function RecycleBinPanel({
  articles,
  actorId,
  isAdminOrFounder = false,
  onRefresh,
  onToast,
}: RecycleBinPanelProps) {
  const [scope, setScope] = useState<RecycleScope>('all');
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [permTarget, setPermTarget] = useState<Article[] | null>(null);
  const [confirmWord, setConfirmWord] = useState('');

  const archivedItems = useMemo(
    () =>
      articles
        .filter((a) => a.status === 'archived' && (isAdminOrFounder || a.created_by === actorId))
        .sort((a, b) => Date.parse(b.updated_at || '') - Date.parse(a.updated_at || '')),
    [articles, isAdminOrFounder, actorId]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return archivedItems.filter((item) => {
      if (scope === 'articles' && item.kind === 'poem') return false;
      if (scope === 'poems' && item.kind !== 'poem') return false;
      if (scope === 'drafts' && item.published_at) return false;
      if (q) {
        const hay = `${item.title} ${item.excerpt || ''} ${item.author?.display_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [archivedItems, scope, query]);

  const handleRestoreOne = async (item: Article) => {
    setBusyId(item.id);
    try {
      await updateArticleStatus(item, 'draft', actorId);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      await onRefresh();
      onToast(`تمت استعادة «${item.title}» إلى مركز المسودات.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّرت استعادة السجل.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkRestore = async () => {
    const targets = archivedItems.filter((a) => selectedIds.has(a.id));
    if (targets.length === 0) return;
    setBulkBusy(true);
    let okCount = 0;
    try {
      for (const item of targets) {
        try {
          await updateArticleStatus(item, 'draft', actorId);
          okCount += 1;
        } catch {
          // continue restoring remaining items
        }
      }
      setSelectedIds(new Set());
      await onRefresh();
      onToast(`تمت استعادة ${okCount} من ${targets.length} سجل إلى المسودات.`, 'success');
    } finally {
      setBulkBusy(false);
    }
  };

  const handlePermanentDeleteConfirmed = async () => {
    if (!permTarget || confirmWord.trim() !== 'حذف نهائي') return;
    setBulkBusy(true);
    let deletedCount = 0;
    let failedCount = 0;
    try {
      for (const item of permTarget) {
        try {
          await deleteArticle(item.id, actorId);
          deletedCount += 1;
        } catch {
          failedCount += 1;
        }
      }
      setSelectedIds(new Set());
      setPermTarget(null);
      setConfirmWord('');
      await onRefresh();
      if (failedCount > 0) {
        onToast(`تم حذف ${deletedCount} سجل وتعذّر حذف ${failedCount} سجل.`, 'error');
      } else {
        onToast(`تم الحذف النهائي لـ ${deletedCount} سجل (مع بقاء ملفات الوسائط المشتركة محفوظة).`, 'success');
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-5" dir="rtl">
      <AdminPageHeader
        title="سلة المحذوفات والأرشيف القابل للاستعادة"
        description="تُحفظ هنا المواد المؤرشفة والمزالة مؤقتاً لاستعادتها إلى المسودات بأمان دون المساس بملفات التخزين المشتركة في المكتبة."
        icon={<Trash2 className="w-5 h-5" />}
        actions={
          archivedItems.length > 0 ? (
            <AdminButton
              variant="danger"
              size="sm"
              disabled={bulkBusy}
              icon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={() => {
                setConfirmWord('');
                setPermTarget(filtered);
              }}
            >
              إفراغ القائمة المعروضة ({filtered.length})
            </AdminButton>
          ) : undefined
        }
      />

      <AdminNotice
        tone="info"
        description="تغطّي هذه السلة المقالات والقصائد والمسودات المؤرشفة فقط. الاستعادة تعيد العنصر دائماً إلى حالة «مسودة» لمراجعته قبل إعادة النشر، والحذف النهائي يزيل سجل النص فقط دون حذف صور أو ملفات التخزين المشتركة. تُدار حالات أرشفة الشعراء والشخصيات والأعمال الأدبية داخل أقسامها المخصصة في الموسوعات."
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <AdminSegmentedControl<RecycleScope>
          size="sm"
          ariaLabel="تصفية سلة المحذوفات"
          value={scope}
          onChange={setScope}
          options={[
            { id: 'all', label: 'الكل', count: archivedItems.length },
            { id: 'articles', label: 'المقالات', count: archivedItems.filter((a) => a.kind !== 'poem').length },
            { id: 'poems', label: 'القصائد', count: archivedItems.filter((a) => a.kind === 'poem').length },
            { id: 'drafts', label: 'مسودات سابقة', count: archivedItems.filter((a) => !a.published_at).length },
          ]}
        />

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث داخل السلة..."
            className="admin-input w-full h-9 pr-9 pl-3 text-xs"
          />
        </div>
      </div>

      {selectedIds.size > 0 && (
        <AdminSurface padding="sm" className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-ink tabular-nums">
            محدد: {selectedIds.size} عنصر
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <AdminButton
              variant="success"
              size="xs"
              loading={bulkBusy}
              icon={<ArchiveRestore className="w-3.5 h-3.5" />}
              onClick={() => void handleBulkRestore()}
            >
              استعادة المحدد
            </AdminButton>
            <AdminButton
              variant="danger"
              size="xs"
              disabled={bulkBusy}
              icon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={() => {
                setConfirmWord('');
                setPermTarget(archivedItems.filter((a) => selectedIds.has(a.id)));
              }}
            >
              حذف المحدد نهائياً
            </AdminButton>
            <AdminButton
              variant="ghost"
              size="xs"
              onClick={() => setSelectedIds(new Set())}
            >
              إلغاء التحديد
            </AdminButton>
          </div>
        </AdminSurface>
      )}

      <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-1">
            <p className="text-sm font-bold text-ink">السلة فارغة حالياً</p>
            <p className="text-xs text-ink-muted">
              لا توجد مقالات أو قصائد مؤرشفة أو مزالة ضمن هذا النطاق.
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const selected = selectedIds.has(item.id);
            return (
              <div
                key={item.id}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  selected ? 'bg-[var(--brand-accent-soft)]/40' : 'hover:bg-[var(--admin-glass-hover)]'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleSelect(item.id)}
                    aria-label={`تحديد ${item.title}`}
                    className="w-4 h-4 mt-1 accent-[var(--brand-accent)] shrink-0 cursor-pointer"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink truncate">{item.title}</span>
                      <AdminStatusLabel label="مؤرشف / قابل للاستعادة" tone="neutral" />
                    </div>
                    <p className="text-[11.5px] text-ink-muted">
                      {[
                        kindLabel(item.kind),
                        item.author?.display_name || '',
                        `آخر تحديث: ${formatArabicDate(item.updated_at)}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <AdminButton
                    variant="secondary"
                    size="xs"
                    loading={busyId === item.id}
                    icon={<RotateCcw className="w-3 h-3" />}
                    onClick={() => void handleRestoreOne(item)}
                  >
                    استعادة
                  </AdminButton>
                  <AdminButton
                    variant="danger"
                    size="xs"
                    disabled={busyId === item.id}
                    icon={<Trash2 className="w-3 h-3" />}
                    onClick={() => {
                      setConfirmWord('');
                      setPermTarget([item]);
                    }}
                  >
                    حذف نهائي
                  </AdminButton>
                </div>
              </div>
            );
          })
        )}
      </AdminSurface>

      <AdminModal
        open={Boolean(permTarget && permTarget.length > 0)}
        onClose={() => {
          if (!bulkBusy) {
            setPermTarget(null);
            setConfirmWord('');
          }
        }}
        title="تأكيد الحذف النهائي"
        description={
          permTarget && permTarget.length === 1
            ? `سيُحذف السجل «${permTarget[0].title}» نهائياً من قاعدة البيانات ولا يمكن التراجع عنه.`
            : `سيُحذف ${permTarget?.length ?? 0} سجل نهائياً من قاعدة البيانات ولا يمكن التراجع عن هذا الإجراء.`
        }
        size="sm"
        footer={
          <div className="flex items-center gap-2 w-full">
            <AdminButton
              variant="danger"
              size="md"
              loading={bulkBusy}
              disabled={confirmWord.trim() !== 'حذف نهائي'}
              className="flex-1"
              onClick={() => void handlePermanentDeleteConfirmed()}
            >
              تأكيد الحذف النهائي
            </AdminButton>
            <AdminButton
              variant="secondary"
              size="md"
              disabled={bulkBusy}
              className="flex-1"
              onClick={() => {
                setPermTarget(null);
                setConfirmWord('');
              }}
            >
              إلغاء
            </AdminButton>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-500/8 border border-rose-500/20 p-3 rounded-xl">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              تبقى ملفات الصور والوسائط المشتركة محفوظة في التخزين ولن تُحذف تلقائياً.
            </span>
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-ink">
              اكتب عبارة <strong>حذف نهائي</strong> للتأكيد:
            </span>
            <input
              type="text"
              value={confirmWord}
              onChange={(e) => setConfirmWord(e.target.value)}
              placeholder="حذف نهائي"
              className="admin-input w-full h-10 px-3 text-xs"
            />
          </label>
        </div>
      </AdminModal>
    </div>
  );
}
