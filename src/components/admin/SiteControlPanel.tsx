import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useSiteControl } from '../../contexts/SiteControlContext';
import { useToast } from '../../contexts/ToastContext';
import {
  createDefaultSiteControlConfig,
  setAllSiteControlVisibility,
  SITE_CONTROL_GROUPS,
  SITE_CONTROL_ITEMS,
  type SiteControlConfig,
  type SiteControlId,
} from '../../lib/siteControl';

export function SiteControlPanel() {
  const { config, previewConfig, setPreviewConfig, save } = useSiteControl();
  const { toast } = useToast();
  const [draft, setDraft] = useState<SiteControlConfig>(() => structuredClone(config));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(structuredClone(config));
  }, [config]);

  const toggleButton = (id: SiteControlId) => {
    setDraft((prev) => ({
      ...prev,
      items: {
        ...prev.items,
        [id]: {
          ...prev.items[id],
          buttonVisible: !prev.items[id].buttonVisible,
        },
      },
    }));
  };

  const toggleSection = (id: SiteControlId) => {
    setDraft((prev) => {
      const nextEnabled = !prev.items[id].sectionEnabled;
      return {
        ...prev,
        items: {
          ...prev.items,
          [id]: {
            sectionEnabled: nextEnabled,
            // When hiding a whole section, also mark button hidden; when re-enabling, keep previous or show
            buttonVisible: nextEnabled ? true : false,
          },
        },
      };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await save(draft);
      toast('تم حفظ إعدادات الأزرار والأقسام وتطبيقها فوراً على جميع واجهات المجلة.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ الإعدادات.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewToggle = () => {
    if (previewConfig) {
      setPreviewConfig(null);
      toast('تم إيقاف وضع المعاينة.', 'info');
    } else {
      setPreviewConfig(draft);
      toast('تم تفعيل المعاينة الحية. افتح أي صفحة عامة للتحقق ثم اضغط حفظ.', 'info');
    }
  };

  const handleShowAll = () => {
    setDraft((prev) => setAllSiteControlVisibility(prev, true));
  };

  const handleHideAll = () => {
    setDraft((prev) => setAllSiteControlVisibility(prev, false));
  };

  const handleReset = () => {
    setDraft(createDefaultSiteControlConfig());
    toast('تمت إعادة الضبط الافتراضي في المسودة. اضغط حفظ لتطبيقها.', 'info');
  };

  const visibleCount = SITE_CONTROL_ITEMS.filter(
    (d) => draft.items[d.id]?.sectionEnabled && draft.items[d.id]?.buttonVisible
  ).length;
  const hiddenBtnOnlyCount = SITE_CONTROL_ITEMS.filter(
    (d) => draft.items[d.id]?.sectionEnabled && !draft.items[d.id]?.buttonVisible
  ).length;
  const disabledSectionCount = SITE_CONTROL_ITEMS.filter(
    (d) => !draft.items[d.id]?.sectionEnabled
  ).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="ios-card-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
              <SlidersHorizontal className="w-4 h-4" />
              <span>SITE CONTROL · نظام التحكم المركزي</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-ink">
              إدارة الأزرار والأقسام
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed max-w-2xl">
              تحكّم بإظهار وإخفاء أي زر أو قسم بشكل مستقل في جميع واجهات المجلة (الشريط العلوي، القائمة الجانبية، القائمة السفلية، الصفحة الرئيسية، البطاقات، الاختصارات والروابط الداخلية) فوراً دون إعادة بناء المشروع.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePreviewToggle}
              className={`ios-tap h-9 px-3.5 rounded-xl text-xs font-semibold hairline inline-flex items-center gap-1.5 cursor-pointer ${
                previewConfig ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' : 'bg-surface text-ink hover:text-accent'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{previewConfig ? 'إيقاف المعاينة' : 'معاينة'}</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="ios-tap h-9 px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer shadow-sm"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>حفظ التغييرات</span>
            </button>
          </div>
        </div>

        {/* Summary & Quick actions */}
        <div className="pt-4 hairline-t flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
              ظاهر ومفعّل: {visibleCount}
            </span>
            <span className="text-amber-700 dark:text-amber-400 font-semibold">
              الزر مخفي فقط: {hiddenBtnOnlyCount}
            </span>
            <span className="text-rose-700 dark:text-rose-400 font-semibold">
              قسم معطّل بالكامل: {disabledSectionCount}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleShowAll}
              className="ios-tap h-8 px-3 rounded-lg bg-surface hairline text-xs font-medium text-ink hover:text-accent cursor-pointer"
            >
              إظهار الكل
            </button>
            <button
              type="button"
              onClick={handleHideAll}
              className="ios-tap h-8 px-3 rounded-lg bg-surface hairline text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
            >
              إخفاء الكل
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="ios-tap h-8 px-3 rounded-lg bg-surface hairline text-xs font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>إعادة ضبط</span>
            </button>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-accent-soft/60 text-xs text-ink-secondary flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <span>
            عند تعطيل قسم بالكامل يُمنع الزوار من فتحه حتى عبر الرابط المباشر، بينما تبقى صلاحية المؤسس الأعلى متاحة دائماً للوصول إلى جميع الأقسام المخفية وإدارتها.
          </span>
        </div>
      </div>

      {/* Grouped controls */}
      {SITE_CONTROL_GROUPS.map((group) => {
        const groupItems = SITE_CONTROL_ITEMS.filter((d) => d.group === group.id);
        if (groupItems.length === 0) return null;
        return (
          <section key={group.id} className="ios-card overflow-hidden">
            <div className="px-5 py-3.5 bg-surface-subtle/60 hairline-b flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink">{group.label}</h3>
              <span className="text-[11px] text-ink-muted">{groupItems.length} عناصر</span>
            </div>
            <div className="divide-y divide-[var(--border-hairline)]">
              {groupItems.map((item) => {
                const state = draft.items[item.id] ?? {
                  sectionEnabled: true,
                  buttonVisible: true,
                };
                const statusLabel = !state.sectionEnabled
                  ? 'قسم معطّل'
                  : !state.buttonVisible
                  ? 'الزر مخفي فقط'
                  : 'ظاهر ومفعّل';
                const statusClass = !state.sectionEnabled
                  ? 'text-rose-600 dark:text-rose-400'
                  : !state.buttonVisible
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400';

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-surface-subtle/30 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink">{item.label}</span>
                        <span className={`text-[11px] font-semibold ${statusClass}`}>
                          {statusLabel}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleButton(item.id)}
                        disabled={!state.sectionEnabled}
                        className={`ios-tap h-8 px-3 rounded-lg text-xs font-semibold hairline inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${
                          state.buttonVisible && state.sectionEnabled
                            ? 'bg-accent/10 text-accent border-accent/25'
                            : 'bg-surface text-ink-muted'
                        }`}
                      >
                        {state.buttonVisible && state.sectionEnabled ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                        <span>{state.buttonVisible ? 'الزر ظاهر' : 'الزر مخفي'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleSection(item.id)}
                        className={`ios-tap h-8 px-3 rounded-lg text-xs font-semibold hairline inline-flex items-center gap-1.5 cursor-pointer ${
                          state.sectionEnabled
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                            : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{state.sectionEnabled ? 'القسم مفعّل' : 'القسم معطّل'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
