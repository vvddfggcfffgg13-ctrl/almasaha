import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import {
  BADGE_LABELS,
  fetchVerificationBadges,
  setVerificationBadge,
  type BadgeTargetType,
  type VerificationBadgeType,
} from '../../services/platformService';
import { VerificationBadge } from '../ui/VerificationBadge';
import { buildBadgeLookup, resolveVerificationBadge } from '../../lib/verification';
import { fetchPublicPoets } from '../../services/poetsService';
import { fetchPublicFigures } from '../../services/encyclopediaService';
import type { Author } from '../../types/database';
import type { FigureRecord } from '../../lib/figuresConfig';
import type { PoetRecord } from '../../lib/poetsConfig';

interface VerificationManagerProps {
  authors: Author[];
}

export const VerificationManager: React.FC<VerificationManagerProps> = ({ authors }) => {
  const [targetType, setTargetType] = useState<BadgeTargetType>('poet');
  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [badgeMap, setBadgeMap] = useState<Record<string, VerificationBadgeType>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, pRes, fRes] = await Promise.all([
        fetchVerificationBadges(),
        fetchPublicPoets().catch(() => ({ poets: [] as PoetRecord[], schemaReady: false })),
        fetchPublicFigures({ limit: 150 }).catch(() => ({ ok: false, figures: [] as FigureRecord[] })),
      ]);
      setBadgeMap(buildBadgeLookup(bRes.items));
      setPoets(pRes.poets || []);
      setFigures(fRes.figures || []);
      if (!bRes.schemaReady) {
        setMsg('تظهر الآن الشارات الافتراضية المعتمدة تلقائياً للملفات الموثّقة. لتخصيصها أو سحبها يدوياً، يرجى تشغيل supabase/migrations/019_editorial_platform_upgrade.sql.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const rows =
    targetType === 'poet'
      ? poets.map((p) => ({
          id: p.id,
          name: p.full_name,
          sub: p.era || 'شاعر',
          isEditorialBoard: false,
          schoolOrCountry: `${p.poetic_school || ''} ${p.era || ''}`,
        }))
      : targetType === 'figure'
      ? figures.map((f) => ({
          id: f.id,
          name: f.full_name,
          sub: f.primary_role || f.nationality || 'شخصية',
          isEditorialBoard: false,
          schoolOrCountry: null,
        }))
      : authors.map((a) => ({
          id: a.id,
          name: a.display_name,
          sub: a.is_editorial_board ? `هيئة التحرير · ${a.title || ''}` : a.title || 'كاتب/محرر',
          isEditorialBoard: Boolean(a.is_editorial_board),
          schoolOrCountry: null,
        }));

  const handleAssign = async (id: string, badge: VerificationBadgeType) => {
    setBusyId(id);
    setMsg(null);
    try {
      const res = await setVerificationBadge({ targetType, targetId: id, badgeType: badge });
      if (!res.ok) {
        setMsg(res.error || 'تعذّر تحديث الشارة.');
        return;
      }
      setBadgeMap((prev) => ({ ...prev, [`${targetType}:${id}`]: badge }));
      setMsg('تم تحديث شارة التوثيق وتسجيلها في سجل التغييرات.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5" dir="rtl">
      <div>
        <h2 className="text-xl font-bold text-ink flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-accent" />
          <span>إدارة شارات التوثيق المسنّنة</span>
        </h2>
        <p className="text-xs text-ink-muted mt-1">
          تُمنح الشارات يدوياً حصراً من قِبل المدير أو المؤسس مع حفظ سجل تدقيق لكل تغيير.
        </p>
      </div>

      {/* Badge legend */}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(BADGE_LABELS) as VerificationBadgeType[])
          .filter((k) => k !== 'none')
          .map((k) => (
            <VerificationBadge key={k} type={k} size="md" showLabel />
          ))}
      </div>

      <div className="flex items-center gap-2">
        {[
          { id: 'poet', label: 'الشعراء' },
          { id: 'figure', label: 'الشخصيات' },
          { id: 'author', label: 'الكتّاب والمحررون' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTargetType(t.id as BadgeTargetType)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
              targetType === t.id
                ? 'bg-accent text-white border-accent'
                : 'bg-surface border-hairline text-ink-secondary hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="p-3 rounded-xl border border-accent/30 bg-accent/10 text-xs text-ink">
          {msg}
        </div>
      )}

      <div className="rounded-2xl border border-hairline bg-surface divide-y divide-hairline">
        {loading ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            <Loader2 className="w-5 h-5 animate-spin inline-block ml-2" /> جارٍ التحميل...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">لا توجد سجلات ضمن هذا القسم.</div>
        ) : (
          rows.map((r) => {
            const explicit = badgeMap[`${targetType}:${r.id}`];
            const current =
              explicit ??
              resolveVerificationBadge({
                explicitBadge: null,
                targetType,
                isEditorialBoard: r.isEditorialBoard,
                poetSchoolOrCountry: r.schoolOrCountry,
              }) ??
              'none';
            return (
              <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-semibold text-sm text-ink truncate">{r.name}</span>
                  <VerificationBadge type={current} size="md" />
                  <span className="text-xs text-ink-muted truncate">{r.sub}</span>
                  {!explicit && current !== 'none' && (
                    <span className="text-[10px] text-ink-muted border border-hairline rounded-full px-2 py-0.5 shrink-0">
                      تلقائي
                    </span>
                  )}
                </div>
                <select
                  value={current}
                  disabled={busyId === r.id}
                  onChange={(e) => handleAssign(r.id, e.target.value as VerificationBadgeType)}
                  className="rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink cursor-pointer"
                >
                  {(Object.keys(BADGE_LABELS) as VerificationBadgeType[]).map((k) => (
                    <option key={k} value={k}>
                      {BADGE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
