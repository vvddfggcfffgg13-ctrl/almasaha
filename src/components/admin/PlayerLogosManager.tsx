import { useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  Info,
  Pause,
  Play,
  Sparkles,
} from 'lucide-react';
import {
  PLAYER_LOGOS,
  getDiscoveredCustomLogosCount,
  type PlayerLogoId,
} from '../../lib/playerLogos';
import { AnimatedAudioLogo } from '../audio/AnimatedAudioLogo';
import { AudioWaveBars } from '../audio/AudioWaveBars';

export function PlayerLogosManager() {
  const [selectedPreviewId, setSelectedPreviewId] = useState<PlayerLogoId>(1);
  const [playingMap, setPlayingMap] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true,
    5: true,
    6: true,
    7: true,
    8: true,
  });

  const discoveredCount = getDiscoveredCustomLogosCount();
  const allPlaying = PLAYER_LOGOS.every((logo) => Boolean(playingMap[logo.id]));
  const selectedLogo = PLAYER_LOGOS.find((l) => l.id === selectedPreviewId) ?? PLAYER_LOGOS[0];

  const toggleAll = () => {
    const nextState = !allPlaying;
    const next: Record<number, boolean> = {};
    for (const logo of PLAYER_LOGOS) {
      next[logo.id] = nextState;
    }
    setPlayingMap(next);
  };

  const toggleSingle = (id: PlayerLogoId) => {
    setPlayingMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6 animate-soft-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
            <Sparkles className="w-4 h-4" />
            <span>النظام البصري للمشغّل الصوتي المركزي</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-ink">
            شعارات المشغّل الصوتي
          </h2>
          <p className="text-xs sm:text-sm text-ink-secondary max-w-2xl leading-relaxed">
            ثمانية شعارات ثابتة تتحول برمجياً إلى عناصر صوتية متموجة ومتناغمة داخل مشغّل المساحة.
            لا يُفرض شعار واحد على جميع الأعمال؛ يمكنك اختيار أي شعار من الثمانية لكل أغنية أو قصيدة صوتية أو بودكاست بشكل مستقل من داخل محرر العمل.
          </p>
        </div>

        <button
          type="button"
          onClick={toggleAll}
          className="ios-tap h-10 px-4 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer shadow-sm"
        >
          {allPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 mr-0.5" />}
          <span>{allPlaying ? 'إيقاف جميع المعاينات' : 'تشغيل جميع المعاينات'}</span>
        </button>
      </div>

      {/* Discovery status & upload folder guide */}
      <div className="ios-card p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
            <FolderOpen className="w-5 h-5" />
          </div>
          <div className="space-y-1 text-xs sm:text-sm">
            <p className="font-bold text-ink">
              تم اكتشاف {discoveredCount} من أصل 8 صور مخصصة
            </p>
            <p className="text-ink-muted leading-relaxed">
              ضع الصور الثمانية الثابتة (<code>PNG</code> / <code>SVG</code> / <code>WebP</code> / <code>JPG</code>) داخل المجلد{' '}
              <code className="px-1.5 py-0.5 rounded bg-surface-subtle hairline font-mono text-[11px] text-ink">
                src/assets/player-logos/
              </code>{' '}
              بأسماء مرتبة مثل <code>01.png</code> إلى <code>08.png</code> ليتم اكتشافها تلقائياً مع الحفاظ الكامل على ألوانها وتفاصيلها ونسبها الأصلية.
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-subtle hairline text-[11px] font-medium text-ink-secondary shrink-0 self-start md:self-center">
          <Info className="w-3.5 h-3.5 text-accent shrink-0" />
          <span>
            {discoveredCount === 0
              ? 'يُعرض حالياً شعار المساحة الافتراضي مؤقتاً'
              : discoveredCount < 8
              ? 'تُستكمل الخانات المتبقية بشعار المساحة الافتراضي'
              : 'جميع الشعارات الثمانية مكتشفة ومفعّلة'}
          </span>
        </div>
      </div>

      {/* Selected Live Spotlight Preview */}
      <div className="ios-card p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-6 bg-gradient-to-l from-accent/6 via-surface to-surface">
        <AnimatedAudioLogo
          logoId={selectedLogo.id}
          isPlaying={Boolean(playingMap[selectedLogo.id])}
          size="xl"
          showNumberBadge
        />

        <div className="flex-1 min-w-0 text-center sm:text-right space-y-2.5">
          <div className="inline-flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <span className="px-2.5 py-1 rounded-full bg-accent text-white text-[11px] font-mono font-semibold tabular-nums">
              معاينة الشعار {selectedLogo.code}
            </span>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                selectedLogo.isCustomUploaded
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'bg-surface-subtle text-ink-muted hairline'
              }`}
            >
              {selectedLogo.isCustomUploaded
                ? `صورة مخصصة: ${selectedLogo.fileName}`
                : 'بانتظار رفع الصورة المخصصة'}
            </span>
          </div>

          <h3 className="text-lg sm:text-xl font-bold text-ink">
            {selectedLogo.motionName}
          </h3>
          <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed max-w-xl">
            {selectedLogo.motionDescription}
          </p>

          <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-4">
            <button
              type="button"
              onClick={() => toggleSingle(selectedLogo.id)}
              className="ios-tap h-9 px-4 rounded-full bg-surface hairline hover:border-accent text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              {playingMap[selectedLogo.id] ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-accent" />
                  <span>إيقاف الحركة</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-accent mr-0.5" />
                  <span>تشغيل الحركة</span>
                </>
              )}
            </button>
            <AudioWaveBars isPlaying={Boolean(playingMap[selectedLogo.id])} variant="wide" />
          </div>
        </div>
      </div>

      {/* 8-Logo Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {PLAYER_LOGOS.map((logo) => {
          const isSelected = logo.id === selectedPreviewId;
          const isActive = Boolean(playingMap[logo.id]);

          return (
            <article
              key={logo.id}
              onClick={() => setSelectedPreviewId(logo.id)}
              className={`ios-card p-4 flex flex-col gap-3.5 cursor-pointer transition-all ${
                isSelected
                  ? 'ring-2 ring-accent border-accent/40 shadow-md'
                  : 'hover:border-accent/40 hover:shadow-sm'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                  <span className="w-6 h-6 rounded-lg bg-accent-soft text-accent font-mono text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                    {logo.code}
                  </span>
                  <span>{logo.label}</span>
                </span>

                {isSelected && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-accent">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>محدد للمعاينة</span>
                  </span>
                )}
              </div>

              <div className="py-3 rounded-2xl bg-surface-subtle/75 hairline flex flex-col items-center justify-center gap-3">
                <AnimatedAudioLogo
                  logoId={logo.id}
                  isPlaying={isActive}
                  size="lg"
                />
                <AudioWaveBars isPlaying={isActive} variant="compact" />
              </div>

              <div className="space-y-1 flex-1">
                <h4 className="text-sm font-bold text-ink">{logo.motionName}</h4>
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  {logo.motionDescription}
                </p>
              </div>

              <div className="pt-2.5 hairline-t flex items-center justify-between gap-2">
                <span
                  className={`text-[10px] font-semibold truncate ${
                    logo.isCustomUploaded
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-ink-muted'
                  }`}
                >
                  {logo.isCustomUploaded ? 'صورة مخصصة مكتشفة' : 'شعار المساحة الافتراضي'}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSingle(logo.id);
                  }}
                  aria-label={isActive ? `إيقاف معاينة ${logo.label}` : `تشغيل معاينة ${logo.label}`}
                  className="ios-tap w-8 h-8 rounded-full bg-surface hover:bg-accent-soft text-ink hover:text-accent hairline inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  {isActive ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5 mr-0.5" />
                  )}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
