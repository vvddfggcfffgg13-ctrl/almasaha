import React from 'react';
import { Link } from 'react-router-dom';
import { Archive, Check, Edit3, Eye, Feather, RotateCcw, Send, Trash2, UserRound } from 'lucide-react';
import {
  HEMISTICH_SEPARATOR,
  inferPoetrySpecialty,
  isIraqiPopularPoem,
  isVerticalHemistichType,
  normalizeClassicalPoetryForm,
  parsePoemMetaSubtitle,
  resolvePoemPoetName,
} from '../../lib/poetryConfig';
import { formatArabicDate, formatNumber, statusLabel } from '../../lib/utils';
import type { Article, ArticleStatus } from '../../types/database';
import type { PoetRecord } from '../../lib/poetsConfig';
import { AdminButton, AdminIconButton, AdminStatusLabel, articleStatusTone } from './ui/AdminUI';

interface PoemListItemProps {
  poem: Article;
  linkedPoet?: PoetRecord | null;
  isEditorOrHigher: boolean;
  isAdminOrFounder: boolean;
  canManage?: boolean;
  canDelete?: boolean;
  busy?: boolean;
  isBusyRow?: boolean;
  showReviewHints?: boolean;
  onEdit: (poem: Article) => void;
  onStatusChange: (
    poem: Article,
    nextStatus: ArticleStatus,
    successMsg: string,
    errorFallback: string,
    toastType?: 'success' | 'info'
  ) => void;
  onDelete: (poem: Article) => void;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
}

function extractVersePreview(poem: Article): { lines: Array<{ right: string; left?: string }>; totalLines: number } {
  const raw = (poem.body_text || '').replace(/\r\n/g, '\n').trim();
  if (!raw) return { lines: [], totalLines: 0 };
  const nonEmpty = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^[-—_=*]{2,}$/.test(l));
  const isVertical = isVerticalHemistichType(poem.poetry_type || '');
  const previewLines = nonEmpty.slice(0, 2).map((line) => {
    const sepCandidates = [HEMISTICH_SEPARATOR, '***', '///', '||', ' ... '];
    for (const sep of sepCandidates) {
      if (line.includes(sep)) {
        const parts = line.split(sep).map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
          return { right: parts[0], left: parts.slice(1).join(' ') };
        }
      }
    }
    if (isVertical && line.includes('  ')) {
      const parts = line.split(/\s{2,}/).map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 2) {
        return { right: parts[0], left: parts.slice(1).join(' ') };
      }
    }
    return { right: line };
  });
  return { lines: previewLines, totalLines: nonEmpty.length };
}

function getPoemMissingHints(poem: Article, linkedPoet?: PoetRecord | null): string[] {
  const hints: string[] = [];
  if (!resolvePoemPoetName(poem)) hints.push('اسم الشاعر أو الشخصية غير محدد');
  else if (!poem.poet_id && !poem.figure_id && !linkedPoet) hints.push('غير مرتبط بملف شاعر أو شخصية في الموسوعة');
  if (!(poem.body_text || '').trim()) hints.push('النص الشعري فارغ');
  const meta = parsePoemMetaSubtitle(poem.subtitle);
  if (!isIraqiPopularPoem(poem) && !meta.meter) hints.push('البحر العروضي غير محدد');
  if (!poem.category_id) hints.push('بدون قسم');
  return hints;
}

export const PoemListItem = React.memo(function PoemListItem({
  poem,
  linkedPoet,
  isEditorOrHigher,
  isAdminOrFounder,
  canManage = true,
  canDelete = false,
  busy = false,
  isBusyRow = false,
  showReviewHints = false,
  onEdit,
  onStatusChange,
  onDelete,
  selectable = false,
  selected = false,
  onToggleSelect,
}: PoemListItemProps) {
  const isIraqi = isIraqiPopularPoem(poem);
  const meta = parsePoemMetaSubtitle(poem.subtitle);
  const specialty = inferPoetrySpecialty(poem);
  const poetName = linkedPoet?.full_name || resolvePoemPoetName(poem);
  const poetSlug = linkedPoet?.slug;
  const formLabel = poem.poetry_type
    ? isIraqi
      ? poem.poetry_type
      : normalizeClassicalPoetryForm(poem.poetry_type)
    : isIraqi
    ? 'شعر شعبي عراقي'
    : 'شعر فصيح';
  const trackLabel = isIraqi ? 'شعبي عراقي' : 'فصيح';
  const preview = extractVersePreview(poem);
  const missingHints = showReviewHints ? getPoemMissingHints(poem, linkedPoet) : [];
  const wordCount = (poem.body_text || '').trim().split(/\s+/).filter(Boolean).length;

  return (
    <article
      className={`p-4 sm:p-5 transition-colors ${
        selected ? 'bg-[var(--brand-accent-soft)]/45' : 'hover:bg-[var(--admin-glass-hover)]/60'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        {selectable && canManage && (
          <div className="pt-1 shrink-0">
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onToggleSelect?.(poem.id)}
              className="w-4 h-4 accent-[var(--brand-accent)] cursor-pointer"
              aria-label={`تحديد قصيدة ${poem.title}`}
            />
          </div>
        )}
        {/* Main Literary Info */}
        <div className="min-w-0 flex-1 space-y-2.5">
          {/* Top metadata line — clean unboxed typography */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-ink-muted">
            <AdminStatusLabel label={statusLabel(poem.status)} tone={articleStatusTone(poem.status)} />
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-ink-secondary">{trackLabel}</span>
            {formLabel !== trackLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formLabel}</span>
              </>
            )}
            {specialty && (
              <>
                <span aria-hidden="true">·</span>
                <span>{specialty}</span>
              </>
            )}
            {meta?.meter && (
              <>
                <span aria-hidden="true">·</span>
                <span>بحر {meta.meter}</span>
              </>
            )}
            {meta?.theme && (
              <>
                <span aria-hidden="true">·</span>
                <span>{meta.theme}</span>
              </>
            )}
          </div>

          {/* Poem title + poet link */}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3
              onClick={canManage ? () => onEdit(poem) : undefined}
              className={`font-poetry text-lg sm:text-xl font-bold text-ink leading-snug ${
                canManage ? 'cursor-pointer hover:text-accent transition-colors' : ''
              }`}
            >
              {poem.title}
            </h3>
            {poetName && (
              poetSlug ? (
                <Link
                  to={`/poet/${poetSlug}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline whitespace-nowrap"
                  title="فتح ملف الشاعر في الموسوعة"
                >
                  <UserRound className="w-3.5 h-3.5 shrink-0" />
                  <span>{poetName}</span>
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary whitespace-nowrap">
                  <Feather className="w-3 h-3 text-ink-muted shrink-0" />
                  <span>{poetName}</span>
                </span>
              )
            )}
          </div>

          {/* Literary verse preview preserving lines & hemistichs */}
          {preview.lines.length > 0 && (
            <div className="rounded-xl bg-[var(--admin-subtle-bg)]/55 border border-[var(--admin-glass-border)] px-4 py-2.5 space-y-1.5 max-w-2xl">
              {preview.lines.map((line, idx) =>
                line.left ? (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-5 font-poetry text-[15px] leading-relaxed text-ink-secondary"
                  >
                    <p className="truncate">{line.right}</p>
                    <p className="truncate sm:text-left">{line.left}</p>
                  </div>
                ) : (
                  <p
                    key={idx}
                    className="font-poetry text-[15px] leading-relaxed text-ink-secondary truncate"
                  >
                    {line.right}
                  </p>
                )
              )}
              {preview.totalLines > 2 && (
                <p className="text-[10.5px] text-ink-muted tabular-nums">
                  +{formatNumber(preview.totalLines - 2)} شطر/سطر إضافي
                </p>
              )}
            </div>
          )}

          {/* Bottom meta + review hints */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-ink-muted tabular-nums">
            <span>{formatNumber(wordCount)} كلمة</span>
            <span aria-hidden="true">·</span>
            <span>{formatNumber(preview.totalLines)} سطر</span>
            <span aria-hidden="true">·</span>
            <span>أُضيفت: {formatArabicDate(poem.created_at)}</span>
            {poem.updated_at && (
              <>
                <span aria-hidden="true">·</span>
                <span>تحديث: {formatArabicDate(poem.updated_at)}</span>
              </>
            )}
            {poem.category?.name_ar && (
              <>
                <span aria-hidden="true">·</span>
                <span>{poem.category.name_ar}</span>
              </>
            )}
          </div>

          {missingHints.length > 0 && (
            <div className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
              نواقص للمراجعة: {missingHints.join(' · ')}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 lg:pt-1">
          {poem.status === 'published' && (
            <Link
              to={`/article/${poem.slug}`}
              className="ios-tap w-8 h-8 rounded-lg admin-glass-subtle-btn inline-flex items-center justify-center text-ink-secondary hover:text-accent"
              aria-label="عرض القصيدة في الموقع"
              title="عرض القصيدة في الموقع"
            >
              <Eye className="w-3.5 h-3.5" />
            </Link>
          )}

          {canManage && isEditorOrHigher && poem.status === 'in_review' && (
            <>
              <AdminButton
                variant="success"
                size="sm"
                loading={isBusyRow}
                disabled={busy}
                icon={<Check className="w-3.5 h-3.5" />}
                onClick={() =>
                  onStatusChange(poem, 'published', 'تم اعتماد القصيدة ونشرها.', 'تعذّر اعتماد القصيدة.')
                }
              >
                اعتماد ونشر
              </AdminButton>
              <AdminButton
                variant="warning"
                size="sm"
                disabled={busy || isBusyRow}
                onClick={() => onEdit(poem)}
              >
                مراجعة بملاحظة
              </AdminButton>
            </>
          )}

          {canManage &&
            (isAdminOrFounder
              ? poem.status !== 'in_review'
              : isEditorOrHigher && poem.status !== 'in_review' && poem.status !== 'archived') && (
            <AdminButton
              variant={poem.status === 'published' ? 'secondary' : poem.status === 'archived' ? 'secondary' : 'success'}
              size="sm"
              loading={isBusyRow}
              disabled={busy}
              icon={
                poem.status === 'archived' ? (
                  <RotateCcw className="w-3.5 h-3.5" />
                ) : poem.status === 'published' ? undefined : (
                  <Send className="w-3.5 h-3.5" />
                )
              }
              onClick={() => {
                const nextStatus: ArticleStatus =
                  poem.status === 'published' || poem.status === 'archived' ? 'draft' : 'published';
                const msg =
                  nextStatus === 'published'
                    ? 'تم نشر القصيدة.'
                    : poem.status === 'archived'
                    ? 'تمت استعادة القصيدة إلى المسودات.'
                    : 'تم إلغاء نشر القصيدة وإرجاعها للمسودات.';
                onStatusChange(poem, nextStatus, msg, 'تعذّر تحديث حالة القصيدة.');
              }}
            >
              {poem.status === 'published'
                ? 'إلغاء النشر'
                : poem.status === 'archived'
                ? 'استعادة'
                : 'نشر'}
            </AdminButton>
          )}

          {canManage && !isEditorOrHigher && poem.status === 'draft' && (
            <AdminButton
              variant="primary"
              size="sm"
              loading={isBusyRow}
              disabled={busy}
              icon={<Send className="w-3.5 h-3.5" />}
              onClick={() =>
                onStatusChange(poem, 'in_review', 'أُرسلت القصيدة إلى مراجعة الشعر.', 'تعذّر إرسال القصيدة.')
              }
            >
              إرسال للمراجعة
            </AdminButton>
          )}

          {isAdminOrFounder && poem.status !== 'archived' && (
            <AdminButton
              variant="ghost"
              size="sm"
              disabled={busy || isBusyRow}
              icon={<Archive className="w-3.5 h-3.5" />}
              onClick={() =>
                onStatusChange(poem, 'archived', 'تمت أرشفة القصيدة.', 'تعذّر أرشفة القصيدة.', 'info')
              }
            >
              أرشفة
            </AdminButton>
          )}

          {canManage && (
            <AdminButton
              variant="soft"
              size="sm"
              icon={<Edit3 className="w-3.5 h-3.5" />}
              onClick={() => onEdit(poem)}
            >
              تحرير
            </AdminButton>
          )}

          {canDelete && (
            <AdminIconButton
              label={`حذف قصيدة ${poem.title}`}
              size="sm"
              variant="danger"
              onClick={() => onDelete(poem)}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </AdminIconButton>
          )}
        </div>
      </div>
    </article>
  );
});
