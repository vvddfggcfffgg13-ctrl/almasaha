import { ArrowDown, ArrowUp, Film } from 'lucide-react';
import {
  ALL_HOME_SECTIONS,
  normalizeHomepageMediaSettings,
  type HomepageMediaSettings,
  type HomeSectionKey,
} from '../../lib/homepageMediaSettings';
import type { VideoItem } from '../../types/database';

interface HomepageMediaSettingsPanelProps {
  value?: HomepageMediaSettings;
  onChange: (next: HomepageMediaSettings) => void;
  videos: VideoItem[];
}

export function HomepageMediaSettingsPanel({
  value,
  onChange,
  videos,
}: HomepageMediaSettingsPanelProps) {
  const cfg = normalizeHomepageMediaSettings(value);
  const publishedVideos = videos.filter((v) => v.is_published);

  const moveSection = (index: number, delta: -1 | 1) => {
    const nextOrder = [...cfg.sectionOrder];
    const target = index + delta;
    if (target < 0 || target >= nextOrder.length) return;
    [nextOrder[index], nextOrder[target]] = [nextOrder[target], nextOrder[index]];
    onChange({ ...cfg, sectionOrder: nextOrder });
  };

  const getSectionMeta = (key: HomeSectionKey) =>
    ALL_HOME_SECTIONS.find((s) => s.key === key) ?? ALL_HOME_SECTIONS[0];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h3 className="text-base font-bold text-ink">التحكم بأقسام الصفحة الرئيسية</h3>
        <p className="text-xs text-ink-muted leading-relaxed">
          تحكّم في إظهار أو إخفاء قسم المرئيات في الصفحة الرئيسية، وثبّت فيديو مميزاً، وأعد ترتيب الأقسام.
        </p>
      </div>

      {/* Visibility toggle */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <label className="ios-card p-4 flex items-start justify-between gap-3 cursor-pointer">
          <div className="space-y-1">
            <span className="text-sm font-bold text-ink inline-flex items-center gap-1.5">
              <Film className="w-4 h-4 text-accent" />
              <span>المرئيات</span>
            </span>
            <p className="text-[11px] text-ink-muted">
              المنشور حالياً: {publishedVideos.length}
            </p>
          </div>
          <input
            type="checkbox"
            checked={cfg.showVideos}
            onChange={(e) => onChange({ ...cfg, showVideos: e.target.checked })}
            className="accent-[var(--brand-accent)] w-4 h-4 mt-1 cursor-pointer"
          />
        </label>
      </div>

      {/* Featured pinned video */}
      <div className="space-y-3.5 pt-2 hairline-t">
        <h4 className="text-sm font-bold text-ink">
          تثبيت المحتوى المميز في الصفحة الرئيسية (الأعمال المنشورة فقط)
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink-secondary">
              الفيديو المميز
            </label>
            <select
              value={cfg.featuredVideoId ?? ''}
              onChange={(e) =>
                onChange({ ...cfg, featuredVideoId: e.target.value || null })
              }
              className="w-full min-h-[42px] px-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
            >
              <option value="">بدون تثبيت</option>
              {publishedVideos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Section ordering */}
      <div className="space-y-3 pt-2 hairline-t">
        <h4 className="text-sm font-bold text-ink">ترتيب الأقسام في الصفحة الرئيسية</h4>
        <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          {cfg.sectionOrder.map((key, idx) => {
            const meta = getSectionMeta(key);
            return (
              <div key={key} className="p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0 flex items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-surface-subtle text-xs font-mono font-semibold text-ink-secondary inline-flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">{meta.label}</p>
                    <p className="text-[11px] text-ink-muted truncate">{meta.description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveSection(idx, -1)}
                    aria-label={`رفع قسم ${meta.label}`}
                    className="ios-tap w-8 h-8 rounded-full bg-surface-subtle hover:bg-canvas hairline inline-flex items-center justify-center text-ink-secondary disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === cfg.sectionOrder.length - 1}
                    onClick={() => moveSection(idx, 1)}
                    aria-label={`خفض قسم ${meta.label}`}
                    className="ios-tap w-8 h-8 rounded-full bg-surface-subtle hover:bg-canvas hairline inline-flex items-center justify-center text-ink-secondary disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
