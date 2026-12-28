import { useState } from 'react';
import { Check, ChevronDown, Sparkles } from 'lucide-react';
import {
  PLAYER_LOGOS,
  getPlayerLogoById,
  normalizePlayerLogoId,
  type PlayerLogoId,
} from '../../lib/playerLogos';
import { AnimatedAudioLogo } from '../audio/AnimatedAudioLogo';

interface PlayerLogoPickerProps {
  value?: number | null;
  onChange: (logoId: PlayerLogoId) => void;
}

/**
 * Per-work selector labeled «اختيار شعار المشغّل».
 * Displays the currently selected logo with live motion preview; clicking expands
 * all 8 logos with their independent programmatic wave animations.
 */
export function PlayerLogoPicker({ value, onChange }: PlayerLogoPickerProps) {
  const [open, setOpen] = useState(false);
  const selectedId = normalizePlayerLogoId(value);
  const selectedLogo = getPlayerLogoById(selectedId);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold text-ink inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-accent" />
          <span>اختيار شعار المشغّل</span>
        </label>
        <span className="text-[11px] text-ink-muted font-mono tabular-nums">
          #{selectedLogo.code}
        </span>
      </div>

      {/* Trigger button showing selected logo live */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full p-3 rounded-2xl bg-surface-subtle hover:bg-canvas hairline flex items-center gap-3 text-right cursor-pointer transition-colors"
      >
        <AnimatedAudioLogo
          logoId={selectedLogo.id}
          isPlaying
          size="sm"
          showNumberBadge
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-ink truncate">
            {selectedLogo.label} — {selectedLogo.motionName}
          </p>
          <p className="text-[11px] text-ink-muted truncate mt-0.5">
            {selectedLogo.isCustomUploaded
              ? selectedLogo.fileName
              : 'اضغط لاختيار أحد الشعارات الثمانية بحركته البرمجية'}
          </p>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-ink-muted shrink-0 transition-transform ${
            open ? 'rotate-180 text-accent' : ''
          }`}
        />
      </button>

      {/* Expanded inline 8-logo live picker */}
      {open && (
        <div className="p-3 rounded-2xl bg-canvas hairline space-y-3 animate-soft-enter">
          <p className="text-[11px] text-ink-muted leading-relaxed">
            كل شعار يتحرك بحركة صوتية مستقلة. اختيار الشعار يُحفظ مع هذا العمل فقط ولا يؤثر على بقية الأعمال.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {PLAYER_LOGOS.map((logo) => {
              const active = logo.id === selectedId;
              return (
                <button
                  key={logo.id}
                  type="button"
                  onClick={() => {
                    onChange(logo.id);
                    setOpen(false);
                  }}
                  aria-pressed={active}
                  className={`relative p-2.5 rounded-2xl flex flex-col items-center gap-2 text-center cursor-pointer transition-all ${
                    active
                      ? 'bg-accent-soft ring-2 ring-accent'
                      : 'bg-surface-subtle hover:bg-surface hairline'
                  }`}
                >
                  {active && (
                    <span className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full bg-accent text-white inline-flex items-center justify-center shadow-xs">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                  <AnimatedAudioLogo
                    logoId={logo.id}
                    isPlaying
                    size="md"
                    showNumberBadge
                  />
                  <div className="min-w-0 w-full">
                    <p className={`text-[11px] font-bold truncate ${active ? 'text-accent' : 'text-ink'}`}>
                      {logo.label}
                    </p>
                    <p className="text-[10px] text-ink-muted truncate">
                      {logo.motionName}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
