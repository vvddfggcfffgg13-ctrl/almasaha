import React, { useState } from 'react';
import { ArrowUpDown, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  contentSourceLabel,
  countActiveContentFilters,
  type ContentCreationSource,
  type ContentDateField,
  type ContentFilterState,
  type ContentLengthBucket,
  type ContentSortOption,
} from '../../lib/adminContent';
import { POETRY_SPECIALTIES, type PoetrySpecialty } from '../../lib/poetryConfig';
import { kindLabel, statusLabel } from '../../lib/utils';
import type { ArticleStatus, Category, ContentKind } from '../../types/database';

interface ContentFilterBarProps {
  value: ContentFilterState;
  onChange: (next: ContentFilterState) => void;
  onReset: () => void;
  categories: Category[];
  totalCount: number;
  filteredCount: number;
  searchPlaceholder?: string;
  showStatusFilter?: boolean;
  showKindFilter?: boolean;
  showSourceFilter?: boolean;
  showPoetrySpecialtyFilter?: boolean;
  showPublishedSort?: boolean;
  kindOptions?: ContentKind[];
  statusOptions?: ArticleStatus[];
}

export function ContentFilterBar({
  value,
  onChange,
  onReset,
  categories,
  totalCount,
  filteredCount,
  searchPlaceholder = 'ابحث بالعنوان أو الكلمات المفتاحية أو الكاتب أو القسم...',
  showStatusFilter = true,
  showKindFilter = true,
  showSourceFilter = true,
  showPoetrySpecialtyFilter = false,
  showPublishedSort = true,
  kindOptions = ['article', 'poem', 'dialogue', 'investigation', 'dossier'],
  statusOptions = ['draft', 'in_review', 'published', 'archived'],
}: ContentFilterBarProps) {
  const [expanded, setExpanded] = useState(false);

  const activeCount = countActiveContentFilters(value, {
    ignoreStatus: !showStatusFilter,
    ignoreSource: !showSourceFilter,
    ignorePoetrySpecialty: !showPoetrySpecialtyFilter,
  });

  const advancedActiveCount =
    (showKindFilter && value.kind !== 'all' ? 1 : 0) +
    (value.categoryId !== 'all' ? 1 : 0) +
    (showSourceFilter && value.source !== 'all' ? 1 : 0) +
    (value.length !== 'all' ? 1 : 0) +
    (showStatusFilter && value.status !== 'all' ? 1 : 0) +
    (showPoetrySpecialtyFilter && value.poetrySpecialty !== 'all' ? 1 : 0) +
    (value.dateFrom ? 1 : 0) +
    (value.dateTo ? 1 : 0);

  const patch = (updates: Partial<ContentFilterState>) => {
    onChange({ ...value, ...updates });
  };

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (showStatusFilter && value.status !== 'all') {
    activeChips.push({
      key: 'status',
      label: `الحالة: ${statusLabel(value.status)}`,
      onRemove: () => patch({ status: 'all' }),
    });
  }
  if (showKindFilter && value.kind !== 'all') {
    activeChips.push({
      key: 'kind',
      label: `النوع: ${kindLabel(value.kind)}`,
      onRemove: () => patch({ kind: 'all' }),
    });
  }
  if (value.categoryId !== 'all') {
    const catLabel =
      value.categoryId === '__none__'
        ? 'بدون قسم'
        : categories.find((c) => c.id === value.categoryId)?.name_ar ?? 'قسم محدد';
    activeChips.push({
      key: 'category',
      label: `القسم: ${catLabel}`,
      onRemove: () => patch({ categoryId: 'all' }),
    });
  }
  if (showSourceFilter && value.source !== 'all') {
    activeChips.push({
      key: 'source',
      label: `المصدر: ${contentSourceLabel(value.source)}`,
      onRemove: () => patch({ source: 'all' }),
    });
  }
  if (value.length !== 'all') {
    const lenLabel =
      value.length === 'short'
        ? 'قصير (< 300)'
        : value.length === 'medium'
        ? 'متوسط (300–999)'
        : 'طويل (1000+)';
    activeChips.push({
      key: 'length',
      label: `الطول: ${lenLabel}`,
      onRemove: () => patch({ length: 'all' }),
    });
  }
  if (showPoetrySpecialtyFilter && value.poetrySpecialty !== 'all') {
    activeChips.push({
      key: 'specialty',
      label: `الاختصاص: ${value.poetrySpecialty}`,
      onRemove: () => patch({ poetrySpecialty: 'all' }),
    });
  }
  if (value.dateFrom || value.dateTo) {
    const fieldName =
      value.dateField === 'created_at'
        ? 'الإنشاء'
        : value.dateField === 'published_at'
        ? 'النشر'
        : 'آخر تحديث';
    const rangeLabel = [value.dateFrom && `من ${value.dateFrom}`, value.dateTo && `إلى ${value.dateTo}`]
      .filter(Boolean)
      .join(' ');
    activeChips.push({
      key: 'date',
      label: `${fieldName}: ${rangeLabel}`,
      onRemove: () => patch({ dateFrom: '', dateTo: '' }),
    });
  }

  return (
    <div className="admin-glass-panel p-3.5 sm:p-4 space-y-3">
      {/* Primary search + sort + filter toggle row */}
      <div className="flex flex-col md:flex-row md:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={value.search}
            onChange={(e) => patch({ search: e.target.value })}
            placeholder={searchPlaceholder}
            className="admin-input w-full min-h-[38px] pr-9 pl-8 text-xs"
          />
          {value.search && (
            <button
              type="button"
              onClick={() => patch({ search: '' })}
              aria-label="مسح البحث"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="admin-select inline-flex items-center gap-1.5 min-h-[38px] px-3 text-xs text-ink-secondary">
            <ArrowUpDown className="w-3.5 h-3.5 text-ink-muted shrink-0" />
            <span className="sr-only">ترتيب النتائج</span>
            <select
              value={value.sort}
              onChange={(e) => patch({ sort: e.target.value as ContentSortOption })}
              className="bg-transparent text-xs text-ink font-medium outline-none cursor-pointer"
            >
              <option value="updated_desc">الأحدث تحديثاً</option>
              <option value="updated_asc">الأقدم تحديثاً</option>
              <option value="created_desc">الأحدث إنشاءً</option>
              <option value="created_asc">الأقدم إنشاءً</option>
              {showPublishedSort && (
                <>
                  <option value="published_desc">الأحدث نشراً</option>
                  <option value="published_asc">الأقدم نشراً</option>
                </>
              )}
              <option value="words_desc">الأطول (الأكثر كلمات)</option>
              <option value="words_asc">الأقصر (الأقل كلمات)</option>
              <option value="title_asc">العنوان (أ - ي)</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className={`ios-tap min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors border ${
              expanded || advancedActiveCount > 0
                ? 'bg-[var(--brand-accent-soft)] text-[var(--brand-accent)] border-[var(--admin-glass-border-strong)]'
                : 'admin-glass-subtle-btn text-ink-secondary hover:text-ink'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>فلاتر</span>
            {advancedActiveCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-md bg-accent text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                {advancedActiveCount}
              </span>
            )}
          </button>

          {activeCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="ios-tap min-h-[38px] px-3 rounded-xl admin-glass-subtle-btn text-xs font-medium text-ink-muted hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
              title="إعادة ضبط الفلاتر"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">إعادة ضبط</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable multi-filter panel */}
      {expanded && (
        <div className="pt-3 border-t border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-ink-muted">القسم / التصنيف</span>
            <select
              value={value.categoryId}
              onChange={(e) => patch({ categoryId: e.target.value })}
              className="w-full min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            >
              <option value="all">جميع الأقسام</option>
              <option value="__none__">بدون قسم</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name_ar}
                </option>
              ))}
            </select>
          </label>

          {showKindFilter && (
            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-ink-muted">الموضوع / نوع المادة</span>
              <select
                value={value.kind}
                onChange={(e) => patch({ kind: e.target.value as 'all' | ContentKind })}
                className="w-full min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
              >
                <option value="all">جميع الأنواع</option>
                {kindOptions.map((k) => (
                  <option key={k} value={k}>
                    {kindLabel(k)}
                  </option>
                ))}
              </select>
            </label>
          )}

          {showSourceFilter && (
            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-ink-muted">مصدر الإنشاء</span>
              <select
                value={value.source}
                onChange={(e) => patch({ source: e.target.value as 'all' | ContentCreationSource })}
                className="w-full min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
              >
                <option value="all">جميع المصادر</option>
                <option value="smart_editor">المحرر الذكي</option>
                <option value="manual">إنشاء يدوي</option>
                <option value="imported">دفعات مستوردة</option>
              </select>
            </label>
          )}

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-ink-muted">طول المحتوى / عدد الكلمات</span>
            <select
              value={value.length}
              onChange={(e) => patch({ length: e.target.value as ContentLengthBucket })}
              className="w-full min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            >
              <option value="all">جميع الأطوال</option>
              <option value="short">قصير (أقل من 300 كلمة)</option>
              <option value="medium">متوسط (300 – 999 كلمة)</option>
              <option value="long">طويل (1000 كلمة فأكثر)</option>
            </select>
          </label>

          {showStatusFilter && (
            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-ink-muted">حالة المادة</span>
              <select
                value={value.status}
                onChange={(e) => patch({ status: e.target.value as 'all' | ArticleStatus })}
                className="w-full min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
              >
                <option value="all">جميع الحالات</option>
                {statusOptions.map((st) => (
                  <option key={st} value={st}>
                    {statusLabel(st)}
                  </option>
                ))}
              </select>
            </label>
          )}

          {showPoetrySpecialtyFilter && (
            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-ink-muted">الاختصاص الشعري</span>
              <select
                value={value.poetrySpecialty}
                onChange={(e) => patch({ poetrySpecialty: e.target.value as 'all' | PoetrySpecialty })}
                className="w-full min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
              >
                <option value="all">جميع الاختصاصات</option>
                {POETRY_SPECIALTIES.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-ink-muted">نطاق التاريخ حسب</span>
            <select
              value={value.dateField}
              onChange={(e) => patch({ dateField: e.target.value as ContentDateField })}
              className="w-full min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            >
              <option value="updated_at">آخر تحديث</option>
              <option value="created_at">تاريخ الإنشاء</option>
              {showPublishedSort && <option value="published_at">تاريخ النشر</option>}
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-ink-muted">من تاريخ</span>
            <input
              type="date"
              value={value.dateFrom}
              onChange={(e) => patch({ dateFrom: e.target.value })}
              className="w-full min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-ink-muted">إلى تاريخ</span>
            <input
              type="date"
              value={value.dateTo}
              onChange={(e) => patch({ dateTo: e.target.value })}
              className="w-full min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            />
          </label>
        </div>
      )}

      {/* Results count & active removable filter pills */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
        <span className="tabular-nums">
          عرض <strong className="text-ink font-semibold">{filteredCount}</strong> من أصل{' '}
          <strong className="text-ink font-semibold">{totalCount}</strong> مادة
        </span>
        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onRemove}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-soft text-accent font-medium cursor-pointer hover:opacity-85"
              >
                <span>{chip.label}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
