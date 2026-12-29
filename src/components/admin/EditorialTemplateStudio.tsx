import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  LayoutTemplate,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BUILTIN_EDITORIAL_TEMPLATES,
  cloneTemplateSnapshot,
  createBlankCustomTemplate,
  DEFAULT_ELEMENT_ORDER,
  TEMPLATE_BG_TONE_PRESETS,
  TEMPLATE_ELEMENT_LABELS,
  TEMPLATE_HERO_POSITION_LABELS,
  TEMPLATE_KIND_LABELS,
  TEMPLATE_LAYOUT_LABELS,
  type EditorialTemplateConfig,
  type EditorialTemplateKind,
  type TemplateBackgroundTone,
  type TemplateBodyFontSize,
  type TemplateBylineStyle,
  type TemplateCardRadius,
  type TemplateDividerStyle,
  type TemplateElementKey,
  type TemplateFontFamily,
  type TemplateHeroAspect,
  type TemplateHeroPosition,
  type TemplateLayoutMode,
  type TemplateLineHeight,
  type TemplatePaddingScale,
  type TemplateTextAlign,
  type TemplateTextWidth,
  type TemplateTitleSize,
  type TemplateTitleWeight,
} from '../../lib/editorialTemplates';
import {
  deleteCustomTemplate,
  duplicateTemplate,
  exportTemplatesJson,
  importTemplatesJson,
  loadTemplateLibrary,
  saveCustomTemplate,
} from '../../services/editorialTemplateService';
import {
  EditorialTemplatePreview,
  type EditorialTemplatePreviewData,
} from './EditorialTemplatePreview';

interface EditorialTemplateStudioProps {
  open: boolean;
  onClose: () => void;
  userId?: string | null;
  activeSnapshot: EditorialTemplateConfig | null;
  previewData: EditorialTemplatePreviewData;
  isPoemEditor?: boolean;
  canInsertStarterBlocks?: boolean;
  onApplyTemplate: (snapshot: EditorialTemplateConfig, insertStarterBlocks: boolean) => void;
  onResetSnapshot?: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type StudioTab = 'library' | 'designer' | 'article';

export function EditorialTemplateStudio({
  open,
  onClose,
  userId,
  activeSnapshot,
  previewData,
  isPoemEditor = false,
  canInsertStarterBlocks = false,
  onApplyTemplate,
  onResetSnapshot,
  onToast,
}: EditorialTemplateStudioProps) {
  const [tab, setTab] = useState<StudioTab>('library');
  const [library, setLibrary] = useState<EditorialTemplateConfig[]>(() => loadTemplateLibrary(userId));
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<EditorialTemplateKind | 'all'>('all');
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [editingTemplate, setEditingTemplate] = useState<EditorialTemplateConfig>(() =>
    createBlankCustomTemplate(isPoemEditor ? 'poem' : 'cultural', userId)
  );
  const [articleDraftTpl, setArticleDraftTpl] = useState<EditorialTemplateConfig>(() =>
    activeSnapshot
      ? cloneTemplateSnapshot(activeSnapshot)
      : cloneTemplateSnapshot(
          isPoemEditor
            ? BUILTIN_EDITORIAL_TEMPLATES.find((t) => t.contentKind === 'poem') ?? BUILTIN_EDITORIAL_TEMPLATES[0]
            : BUILTIN_EDITORIAL_TEMPLATES[0]
        )
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshLibrary = () => setLibrary(loadTemplateLibrary(userId));

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return library.filter((tpl) => {
      const kindOk = kindFilter === 'all' || tpl.contentKind === kindFilter;
      const textOk =
        !q ||
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        TEMPLATE_KIND_LABELS[tpl.contentKind].toLowerCase().includes(q);
      return kindOk && textOk;
    });
  }, [library, searchQuery, kindFilter]);

  if (!open) return null;

  const startNewTemplate = () => {
    setEditingTemplate(createBlankCustomTemplate(isPoemEditor ? 'poem' : 'cultural', userId));
    setTab('designer');
  };

  const openTemplateInDesigner = (tpl: EditorialTemplateConfig) => {
    if (tpl.isBuiltin) {
      // Clone before editing so built-in library templates can NEVER be mutated
      const now = new Date().toISOString();
      setEditingTemplate(
        cloneTemplateSnapshot(tpl, {
          id: `tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: `${tpl.name} (نسختي)`,
          isBuiltin: false,
          createdBy: userId ?? null,
          createdAt: now,
          updatedAt: now,
        })
      );
      onToast('تم إنشاء نسخة قابلة للتعديل دون المساس بالقالب الأساسي.', 'info');
    } else {
      setEditingTemplate(cloneTemplateSnapshot(tpl));
    }
    setTab('designer');
  };

  const handleSaveDesignerTemplate = () => {
    const res = saveCustomTemplate(editingTemplate, userId);
    if (!res.ok || !res.data) {
      onToast(res.error || 'تعذّر حفظ القالب.', 'error');
      return;
    }
    setEditingTemplate(res.data);
    refreshLibrary();
    onToast('تم حفظ القالب في مكتبتك وتأكيد استرجاعه من المتصفح.', 'success');
  };

  const handleDuplicate = (tpl: EditorialTemplateConfig) => {
    const res = duplicateTemplate(tpl, userId);
    if (!res.ok || !res.data) {
      onToast(res.error || 'تعذّر نسخ القالب.', 'error');
      return;
    }
    refreshLibrary();
    onToast(`تم إنشاء نسخة مستقلة: «${res.data.name}».`, 'success');
  };

  const handleDelete = (tpl: EditorialTemplateConfig) => {
    if (tpl.isBuiltin) return;
    const res = deleteCustomTemplate(tpl.id, userId);
    if (!res.ok) {
      onToast(res.error || 'تعذّر حذف القالب.', 'error');
      return;
    }
    refreshLibrary();
    onToast('تم حذف القالب المخصّص.', 'info');
  };

  const handleApplyFromLibrary = (tpl: EditorialTemplateConfig, insertStarter: boolean) => {
    const independent = cloneTemplateSnapshot(tpl, { isBuiltin: false });
    setArticleDraftTpl(cloneTemplateSnapshot(independent));
    onApplyTemplate(independent, insertStarter);
    onToast(
      insertStarter
        ? `تم تطبيق قالب «${tpl.name}» وإدراج هيكله كمحتوى ابتدائي قابل للتعديل.`
        : `تم تطبيق نسخة مستقلة من قالب «${tpl.name}» على هذه المادة.`,
      'success'
    );
    onClose();
  };

  const handleApplyArticleCustomization = () => {
    const independent = cloneTemplateSnapshot(articleDraftTpl, { isBuiltin: false });
    onApplyTemplate(independent, false);
    onToast('تم حفظ تخصيص القالب لهذه المادة فقط دون تعديل القالب الأصلي.', 'success');
    onClose();
  };

  const handleExport = () => {
    const json = exportTemplatesJson(userId);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `almasaha-editorial-templates-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('تم تصدير القوالب المخصّصة كملف JSON.', 'success');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const res = importTemplatesJson(text, userId);
      if (!res.ok) {
        onToast(res.error || 'تعذّر استيراد الملف.', 'error');
        return;
      }
      refreshLibrary();
      onToast(`تم استيراد ${res.data} قالب بنجاح.`, 'success');
    } catch {
      onToast('تعذّر قراءة ملف الاستيراد.', 'error');
    }
  };

  const renderControlPanel = (
    cfg: EditorialTemplateConfig,
    setCfg: (next: EditorialTemplateConfig) => void,
    isLibraryDesigner: boolean
  ) => {
    const patch = (partial: Partial<EditorialTemplateConfig>) =>
      setCfg({ ...cfg, ...partial });

    const moveOrder = (idx: number, dir: -1 | 1) => {
      const order = [...(cfg.elementOrder || DEFAULT_ELEMENT_ORDER)];
      const target = idx + dir;
      if (target < 0 || target >= order.length) return;
      [order[idx], order[target]] = [order[target], order[idx]];
      patch({ elementOrder: order });
    };

    return (
      <div className="space-y-5 text-xs">
        {isLibraryDesigner && (
          <div className="space-y-2.5 pb-4 hairline-b">
            <p className="font-bold text-ink">هوية القالب</p>
            <div className="space-y-1">
              <label className="text-ink-muted">اسم القالب *</label>
              <input
                type="text"
                value={cfg.name}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="مثال: مقال نقدي كلاسيكي"
                className="w-full min-h-[38px] px-3 rounded-lg bg-canvas hairline text-ink outline-none focus:border-accent"
              />
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">وصف مختصر</label>
              <textarea
                rows={2}
                value={cfg.description}
                onChange={(e) => patch({ description: e.target.value })}
                placeholder="استخدام القالب ونبرته البصرية..."
                className="w-full p-2.5 rounded-lg bg-canvas hairline text-ink outline-none focus:border-accent"
              />
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">نوع المحتوى المناسب</label>
              <select
                value={cfg.contentKind}
                onChange={(e) => patch({ contentKind: e.target.value as EditorialTemplateKind })}
                className="w-full min-h-[38px] px-3 rounded-lg bg-canvas hairline text-ink"
              >
                {(Object.keys(TEMPLATE_KIND_LABELS) as EditorialTemplateKind[]).map((k) => (
                  <option key={k} value={k}>
                    {TEMPLATE_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Layout & Hero */}
        <div className="space-y-2.5 pb-4 hairline-b">
          <p className="font-bold text-ink">تخطيط الصفحة والصورة الرئيسية</p>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-ink-muted">نمط التخطيط</label>
              <select
                value={cfg.layout}
                onChange={(e) => patch({ layout: e.target.value as TemplateLayoutMode })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                {(Object.keys(TEMPLATE_LAYOUT_LABELS) as TemplateLayoutMode[]).map((k) => (
                  <option key={k} value={k}>
                    {TEMPLATE_LAYOUT_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">موضع الصورة</label>
              <select
                value={cfg.heroPosition}
                onChange={(e) => patch({ heroPosition: e.target.value as TemplateHeroPosition })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                {(Object.keys(TEMPLATE_HERO_POSITION_LABELS) as TemplateHeroPosition[]).map((k) => (
                  <option key={k} value={k}>
                    {TEMPLATE_HERO_POSITION_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">نسبة الصورة</label>
              <select
                value={cfg.heroAspect}
                onChange={(e) => patch({ heroAspect: e.target.value as TemplateHeroAspect })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="16/9">16:9 عريضة</option>
                <option value="16/10">16:10 مجلة</option>
                <option value="4/3">4:3 كلاسيكية</option>
                <option value="3/4">3:4 طولية</option>
                <option value="auto">تلقائية</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">عرض النص</label>
              <select
                value={cfg.textWidth}
                onChange={(e) => patch({ textWidth: e.target.value as TemplateTextWidth })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="narrow">ضيق مريح (58 حرفاً)</option>
                <option value="comfortable">متوسط متوازن (68 حرفاً)</option>
                <option value="wide">عريض (82 حرفاً)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Element Order */}
        <div className="space-y-2 pb-4 hairline-b">
          <p className="font-bold text-ink">ترتيب عناصر الواجهة</p>
          <div className="space-y-1">
            {(cfg.elementOrder || DEFAULT_ELEMENT_ORDER).map((elKey, idx, arr) => (
              <div
                key={elKey}
                className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-canvas hairline"
              >
                <span className="text-ink">{TEMPLATE_ELEMENT_LABELS[elKey as TemplateElementKey]}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveOrder(idx, -1)}
                    aria-label="تحريك لأعلى"
                    className="p-1 text-ink-muted hover:text-ink disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === arr.length - 1}
                    onClick={() => moveOrder(idx, 1)}
                    aria-label="تحريك لأسفل"
                    className="p-1 text-ink-muted hover:text-ink disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Typography */}
        <div className="space-y-2.5 pb-4 hairline-b">
          <p className="font-bold text-ink">الخطوط والعنوان والمحاذاة</p>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-ink-muted">عائلة الخط</label>
              <select
                value={cfg.fontFamily}
                onChange={(e) => patch({ fontFamily: e.target.value as TemplateFontFamily })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="default">خط المساحة الافتراضي</option>
                <option value="serif_display">خط العناوين التحريرية</option>
                <option value="poetry">خط الديوان الأدبي</option>
                <option value="sans">خط عصري نظيف</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">محاذاة العنوان</label>
              <select
                value={cfg.titleAlign}
                onChange={(e) => patch({ titleAlign: e.target.value as TemplateTextAlign })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="right">محاذاة يمين</option>
                <option value="center">توسيط</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">حجم العنوان</label>
              <select
                value={cfg.titleSize}
                onChange={(e) => patch({ titleSize: e.target.value as TemplateTitleSize })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="compact">مضغوط</option>
                <option value="normal">متوسط</option>
                <option value="large">كبير</option>
                <option value="display">افتتاحي ضخم</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">وزن العنوان</label>
              <select
                value={cfg.titleWeight}
                onChange={(e) => patch({ titleWeight: e.target.value as TemplateTitleWeight })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="semibold">متوسط السماكة</option>
                <option value="bold">عريض</option>
                <option value="extrabold">عريض جداً</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">حجم خط المتن</label>
              <select
                value={cfg.bodyFontSize}
                onChange={(e) => patch({ bodyFontSize: e.target.value as TemplateBodyFontSize })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="sm">هادئ (15px)</option>
                <option value="base">قياسي (17px)</option>
                <option value="lg">كبير للقراءة (19px)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">تباعد الأسطر</label>
              <select
                value={cfg.lineHeight}
                onChange={(e) => patch({ lineHeight: e.target.value as TemplateLineHeight })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="normal">متماسك</option>
                <option value="relaxed">مريح</option>
                <option value="loose">واسع (مناسب للشعر)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Colors, Background, Dividers, Spacing */}
        <div className="space-y-2.5 pb-4 hairline-b">
          <p className="font-bold text-ink">الخلفية والألوان والفواصل والهوامش</p>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-ink-muted">نغمة الخلفية</label>
              <select
                value={cfg.backgroundTone}
                onChange={(e) => patch({ backgroundTone: e.target.value as TemplateBackgroundTone })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                {(Object.keys(TEMPLATE_BG_TONE_PRESETS) as Exclude<TemplateBackgroundTone, 'custom'>[]).map(
                  (key) => (
                    <option key={key} value={key}>
                      {TEMPLATE_BG_TONE_PRESETS[key].label}
                    </option>
                  )
                )}
                <option value="custom">لون مخصّص</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">شكل الفاصل</label>
              <select
                value={cfg.dividerStyle}
                onChange={(e) => patch({ dividerStyle: e.target.value as TemplateDividerStyle })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="hairline">خط رفيع</option>
                <option value="double">خط مزدوج</option>
                <option value="ornament">زخرفة هادئة</option>
                <option value="none">بدون فاصل</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">الهوامش الداخلية</label>
              <select
                value={cfg.paddingScale}
                onChange={(e) => patch({ paddingScale: e.target.value as TemplatePaddingScale })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="compact">مضغوطة</option>
                <option value="normal">متوازنة</option>
                <option value="airy">رحبة</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-ink-muted">زوايا الإطار</label>
              <select
                value={cfg.cardRadius}
                onChange={(e) => patch({ cardRadius: e.target.value as TemplateCardRadius })}
                className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
              >
                <option value="none">حادة (صحفية)</option>
                <option value="md">خفيفة</option>
                <option value="lg">ناعمة</option>
                <option value="xl">واسعة</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            {cfg.backgroundTone === 'custom' && (
              <label className="space-y-1">
                <span className="text-ink-muted block">لون الخلفية</span>
                <input
                  type="color"
                  value={cfg.customBgColor || '#FFFFFF'}
                  onChange={(e) => patch({ customBgColor: e.target.value })}
                  className="w-full h-9 rounded cursor-pointer bg-transparent"
                />
              </label>
            )}
            <label className="space-y-1">
              <span className="text-ink-muted block">لون النص</span>
              <input
                type="color"
                value={cfg.textColor || '#111827'}
                onChange={(e) => patch({ textColor: e.target.value })}
                className="w-full h-9 rounded cursor-pointer bg-transparent"
              />
            </label>
            <label className="space-y-1">
              <span className="text-ink-muted block">لون الإبراز</span>
              <input
                type="color"
                value={cfg.accentColor || '#1D4ED8'}
                onChange={(e) => patch({ accentColor: e.target.value })}
                className="w-full h-9 rounded cursor-pointer bg-transparent"
              />
            </label>
          </div>
        </div>

        {/* Metadata & Brand Identity Toggles */}
        <div className="space-y-2">
          <p className="font-bold text-ink">العناصر الظاهرة وهوية المجلة</p>
          <div className="space-y-1">
            <label className="text-ink-muted block">أسلوب شريط الكاتب</label>
            <select
              value={cfg.bylineStyle}
              onChange={(e) => patch({ bylineStyle: e.target.value as TemplateBylineStyle })}
              className="w-full min-h-[36px] px-2.5 rounded-lg bg-canvas hairline text-ink"
            >
              <option value="inline">سطري بسيط</option>
              <option value="editorial_bar">شريط تحريري محاط بخطين</option>
              <option value="centered">متوسط</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1.5 text-ink-secondary">
            {[
              { key: 'showCategory', label: 'إظهار القسم' },
              { key: 'showSubtitle', label: 'العنوان الفرعي' },
              { key: 'showByline', label: 'اسم الكاتب' },
              { key: 'showDate', label: 'التاريخ' },
              { key: 'showLogoMark', label: 'شعار المساحة' },
              { key: 'showExcerpt', label: 'المقتطف' },
            ].map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(cfg[key as keyof EditorialTemplateConfig])}
                  onChange={(e) => patch({ [key]: e.target.checked } as Partial<EditorialTemplateConfig>)}
                  className="accent-[var(--brand-accent)]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center p-2 sm:p-5 overflow-y-auto"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="استوديو تصميم القوالب ومكتبة القوالب"
    >
      <div className="w-full max-w-7xl bg-surface hairline rounded-2xl shadow-2xl overflow-hidden my-auto flex flex-col max-h-[94vh]">
        {/* Header */}
        <header className="px-4 sm:px-6 py-4 hairline-b flex flex-wrap items-center justify-between gap-3 shrink-0 bg-surface">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
              <LayoutTemplate className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-ink truncate">
                مكتبة القوالب واستوديو تصميم القوالب
              </h2>
              <p className="text-[11px] sm:text-xs text-ink-muted truncate">
                متاح لجميع المحررين · يُحفظ محلياً في متصفحك مع نسخة مستقلة لكل مادة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-1 rounded-lg bg-surface-subtle text-xs">
              <button
                type="button"
                onClick={() => setTab('library')}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  tab === 'library' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                }`}
              >
                المكتبة ({library.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('designer')}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors inline-flex items-center gap-1 ${
                  tab === 'designer' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span>استوديو التصميم</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('article')}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors inline-flex items-center gap-1 ${
                  tab === 'article' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>لهذه المادة</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق استوديو القوالب"
              className="w-9 h-9 rounded-full bg-surface-subtle hairline inline-flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 bg-canvas">
          {tab === 'library' && (
            <div className="space-y-5">
              {/* Filter & Actions Bar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ابحث باسم القالب أو نوعه..."
                      className="w-full min-h-[40px] pr-9 pl-3 rounded-lg bg-surface hairline text-xs text-ink outline-none focus:border-accent"
                    />
                  </div>
                  <select
                    value={kindFilter}
                    onChange={(e) => setKindFilter(e.target.value as EditorialTemplateKind | 'all')}
                    className="min-h-[40px] px-3 rounded-lg bg-surface hairline text-xs text-ink"
                  >
                    <option value="all">كل أنواع القوالب</option>
                    {(Object.keys(TEMPLATE_KIND_LABELS) as EditorialTemplateKind[]).map((k) => (
                      <option key={k} value={k}>
                        {TEMPLATE_KIND_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="min-h-[38px] px-3 rounded-lg bg-surface hairline text-xs font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>تصدير</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[38px] px-3 rounded-lg bg-surface hairline text-xs font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>استيراد</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json"
                    onChange={(e) => void handleImport(e)}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    onClick={startNewTemplate}
                    className="min-h-[38px] px-4 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إنشاء قالب جديد</span>
                  </button>
                </div>
              </div>

              <div className="text-[11px] text-ink-muted leading-relaxed">
                عند تطبيق أي قالب تُنشأ نسخة مستقلة خاصة بهذه المادة فقط؛ تعديل المادة أو تصميمها لاحقاً لا يغيّر القالب الأصلي في المكتبة.
              </div>

              {/* Templates Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredTemplates.map((tpl) => {
                  const isActive = activeSnapshot?.id === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={`ios-card p-3.5 flex flex-col gap-3 border ${
                        isActive ? 'border-accent' : 'border-transparent'
                      }`}
                    >
                      <EditorialTemplatePreview
                        template={tpl}
                        data={previewData}
                        mode="thumb"
                      />
                      <div className="space-y-1 flex-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                          <span className="font-semibold text-accent">
                            {TEMPLATE_KIND_LABELS[tpl.contentKind]}
                          </span>
                          <span>{tpl.isBuiltin ? 'قالب جاهز' : 'قالب مخصّص'}</span>
                        </div>
                        <h3 className="text-sm font-bold text-ink">{tpl.name}</h3>
                        <p className="text-[11px] text-ink-muted leading-relaxed line-clamp-2">
                          {tpl.description}
                        </p>
                      </div>

                      <div className="pt-2.5 hairline-t space-y-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleApplyFromLibrary(tpl, false)}
                            className="flex-1 min-h-[34px] px-3 rounded-lg bg-accent hover:bg-accent-hover text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>تطبيق التصميم</span>
                          </button>
                          {canInsertStarterBlocks && tpl.starterBlocks && tpl.starterBlocks.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleApplyFromLibrary(tpl, true)}
                              title="تطبيق القالب مع إدراج فقرات هيكلية ابتدائية"
                              className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hairline text-ink text-[11px] font-medium cursor-pointer"
                            >
                              + هيكل
                            </button>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => openTemplateInDesigner(tpl)}
                            className="text-accent hover:underline font-medium cursor-pointer"
                          >
                            {tpl.isBuiltin ? 'تعديل نسخة منه' : 'تعديل في الاستوديو'}
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleDuplicate(tpl)}
                              title="تكرار القالب"
                              className="text-ink-muted hover:text-ink cursor-pointer inline-flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" />
                              <span>نسخ</span>
                            </button>
                            {!tpl.isBuiltin && (
                              <button
                                type="button"
                                onClick={() => handleDelete(tpl)}
                                title="حذف القالب المخصّص"
                                className="text-red-600 dark:text-red-400 hover:underline cursor-pointer inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>حذف</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredTemplates.length === 0 && (
                <div className="ios-card p-10 text-center text-sm text-ink-muted">
                  لا توجد قوالب مطابقة لبحثك. جرّب كلمة أخرى أو أنشئ قالباً جديداً.
                </div>
              )}
            </div>
          )}

          {(tab === 'designer' || tab === 'article') && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Controls Column */}
              <div className="lg:col-span-4 ios-card p-4 sm:p-5 space-y-4">
                {tab === 'article' && (
                  <div className="pb-3 hairline-b space-y-1">
                    <p className="text-xs font-bold text-ink">تخصيص مستقل لهذه المادة فقط</p>
                    <p className="text-[11px] text-ink-muted leading-relaxed">
                      أي تغيير هنا يُحفظ كنسخة مستقلة لهذه المادة وحدها ولا يؤثر على القالب الأصلي في المكتبة.
                    </p>
                  </div>
                )}

                {renderControlPanel(
                  tab === 'designer' ? editingTemplate : articleDraftTpl,
                  tab === 'designer' ? setEditingTemplate : setArticleDraftTpl,
                  tab === 'designer'
                )}

                <div className="pt-3 hairline-t flex flex-wrap gap-2">
                  {tab === 'designer' ? (
                    <>
                      <button
                        type="button"
                        onClick={handleSaveDesignerTemplate}
                        className="flex-1 min-h-[40px] px-4 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>حفظ في المكتبة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyFromLibrary(editingTemplate, false)}
                        className="min-h-[40px] px-3.5 rounded-lg bg-surface-subtle hairline text-ink text-xs font-semibold cursor-pointer"
                      >
                        تطبيق هنا
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleApplyArticleCustomization}
                        className="flex-1 min-h-[40px] px-4 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>اعتماد لهذه المادة فقط</span>
                      </button>
                      {onResetSnapshot && activeSnapshot && (
                        <button
                          type="button"
                          onClick={() => {
                            onResetSnapshot();
                            onToast('تمت العودة إلى التصميم القياسي للمجلة.', 'info');
                            onClose();
                          }}
                          className="min-h-[40px] px-3 rounded-lg bg-surface-subtle hairline text-ink-secondary hover:text-ink text-xs inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>استعادة</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Live Interactive Preview Column */}
              <div className="lg:col-span-8 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink">
                    معاينة تفاعلية مباشرة ({previewMode === 'desktop' ? 'كمبيوتر' : 'هاتف'})
                  </p>
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface hairline text-xs">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('desktop')}
                      className={`px-3 py-1 rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                        previewMode === 'desktop' ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Monitor className="w-3.5 h-3.5" />
                      <span>كمبيوتر</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('mobile')}
                      className={`px-3 py-1 rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                        previewMode === 'mobile' ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>هاتف</span>
                    </button>
                  </div>
                </div>

                <EditorialTemplatePreview
                  template={tab === 'designer' ? editingTemplate : articleDraftTpl}
                  data={previewData}
                  mode={previewMode}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
