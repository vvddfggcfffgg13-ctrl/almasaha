import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Eye, Feather, ShieldAlert, Search } from 'lucide-react';
import type { DiscoveredPoemCandidate, SourceConnectorHealth } from '../../lib/encyclopediaConfig';
import { findVerifiedPoetMatch } from '../../lib/poemVerification';
import { normalizeRightsStatus, RIGHTS_STATUS_META } from '../../lib/poetsConfig';
import { discoverPoemsApi, importPoemCandidateApi } from '../../services/encyclopediaService';
import {
  AdminButton,
  AdminNotice,
  AdminPageHeader,
  AdminStatusLabel,
  AdminSurface,
} from './ui/AdminUI';

interface PoetOption {
  id: string;
  full_name: string;
  english_name?: string;
}

interface PoemsDiscoveryPanelProps {
  poets: PoetOption[];
}

export function PoemsDiscoveryPanel({ poets }: PoemsDiscoveryPanelProps) {
  const [selectedPoetId, setSelectedPoetId] = useState('');
  const [customPoetName, setCustomPoetName] = useState('');
  const [poemTitle, setPoemTitle] = useState('');
  const [poetryStyle, setPoetryStyle] = useState<'all' | 'fusha' | 'popular_iraqi' | 'global'>('all');
  const [searching, setSearching] = useState(false);
  const [poems, setPoems] = useState<DiscoveredPoemCandidate[]>([]);
  const [connectors, setConnectors] = useState<SourceConnectorHealth[]>([]);
  const [importingRef, setImportingRef] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [rowPoetOverrides, setRowPoetOverrides] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedPoet = poets.find((p) => p.id === selectedPoetId) || null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetName = selectedPoet?.full_name || customPoetName.trim();
    if (!targetName && !poemTitle.trim()) {
      setError('أدخل عنوان القصيدة أو جزءاً منه أو اسم الشاعر للبحث.');
      return;
    }
    setSearching(true);
    setError(null);
    setNotice(null);
    setRowPoetOverrides({});
    const res = await discoverPoemsApi({
      poetId: selectedPoet?.id,
      poetName: targetName || '',
      englishName: selectedPoet?.english_name,
      poemTitle: poemTitle.trim() || undefined,
      poetryStyle,
      allowPublicDomainFullText: true,
      limit: 15,
    });
    setSearching(false);
    if (!res.ok) {
      setError(res.error || 'تعذّر البحث عن القصائد.');
      return;
    }
    setPoems(res.poems);
    setConnectors(res.connectors);
    if (res.poems.length === 0) {
      setNotice('لم يُعثر على قصائد مطابقة في المصادر المفتوحة المفعّلة حالياً.');
    }
  };

  const handleImport = async (p: DiscoveredPoemCandidate, resolvedPoetId: string | null, resolvedPoetName: string) => {
    const key = p.externalRef || p.normalizedTitle;
    setImportingRef(key);
    setError(null);
    setNotice(null);
    const res = await importPoemCandidateApi({
      poetId: resolvedPoetId,
      poetName: resolvedPoetName || p.poetName || 'غير محدد',
      candidate: p,
      allowMetadataDraft: true,
    });
    setImportingRef(null);
    if (!res.ok) {
      setError(res.error || 'تعذّر استيراد القصيدة.');
      return;
    }
    setPoems((prev) =>
      prev.map((x) =>
        (x.externalRef || x.normalizedTitle) === key
          ? {
              ...x,
              duplicate: true,
              duplicateReason: res.needsPoetLinking
                ? 'أُضيفت للمراجعة (تحتاج ربطاً يدوياً بالشاعر)'
                : res.status === 'in_review'
                  ? 'أُضيفت لقائمة التحقق والمراجعة'
                  : 'أُضيفت كمسودة مرتبطة بالشاعر',
            }
          : x
      )
    );
    setNotice(
      res.needsPoetLinking
        ? `تم حفظ «${p.title}» في قائمة المراجعة للربط اليدوي بملف الشاعر دون إنشاء شاعر مكرر.`
        : res.status === 'in_review'
          ? `تم حفظ «${p.title}» كمسودة للمراجعة (حالة الحقوق أو النص تحتاج تحققاً قبل النشر).`
          : `تم استيراد «${p.title}» كمسودة وربطها بالشاعر ${resolvedPoetName}.`
    );
  };

  return (
    <div className="space-y-5" dir="rtl">
      <AdminPageHeader
        title="محرك البحث واستيراد القصائد (مستقل عن بحث الشعراء)"
        description="ابحث بعنوان القصيدة وحده، أو جزء منه / كلمات مميزة، أو باسم الشاعر وحده، أو بكليهما — مع احترام المصادر المفعّلة في لوحة المصادر وحفظ النتائج كمسودات فقط."
        icon={<Feather className="w-5 h-5" />}
      />

      {error && <AdminNotice tone="error" description={error} />}
      {notice && <AdminNotice tone="success" description={notice} />}

      <form onSubmit={(e) => void handleSearch(e)} className="admin-glass-panel p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <label className="md:col-span-4 space-y-1.5">
          <span className="text-xs font-semibold text-ink">عنوان القصيدة أو جزء منه (اختياري)</span>
          <input
            type="text"
            value={poemTitle}
            onChange={(e) => setPoemTitle(e.target.value)}
            placeholder="مثال: أنشودة المطر أو يا دجلة الخير..."
            className="admin-input w-full min-h-[40px] px-3 text-xs"
          />
        </label>
        <label className="md:col-span-3 space-y-1.5">
          <span className="text-xs font-semibold text-ink">الشاعر المسجّل (اختياري)</span>
          <select
            value={selectedPoetId}
            onChange={(e) => setSelectedPoetId(e.target.value)}
            className="admin-select w-full min-h-[40px] px-3 text-xs"
          >
            <option value="">— بحث دون تقييد بشاعر —</option>
            {poets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}{p.english_name ? ` (${p.english_name})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="md:col-span-2 space-y-1.5">
          <span className="text-xs font-semibold text-ink">أو اسم شاعر حر</span>
          <input
            type="text"
            value={customPoetName}
            onChange={(e) => setCustomPoetName(e.target.value)}
            placeholder="مثل: المتنبي"
            className="admin-input w-full min-h-[40px] px-3 text-xs"
          />
        </label>
        <label className="md:col-span-1 space-y-1.5">
          <span className="text-xs font-semibold text-ink">النوع</span>
          <select
            value={poetryStyle}
            onChange={(e) => setPoetryStyle(e.target.value as 'all' | 'fusha' | 'popular_iraqi' | 'global')}
            className="admin-select w-full min-h-[40px] px-2 text-xs"
          >
            <option value="all">الكل</option>
            <option value="fusha">فصحى</option>
            <option value="popular_iraqi">شعبي</option>
            <option value="global">عالمي</option>
          </select>
        </label>
        <AdminButton
          type="submit"
          variant="primary"
          size="md"
          loading={searching}
          icon={<Search className="w-4 h-4" />}
          className="md:col-span-2 min-h-[40px]"
        >
          بحث في المصادر
        </AdminButton>
      </form>

      {connectors.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] px-1">
          {connectors.map((c) => (
            <AdminStatusLabel
              key={c.id}
              tone={c.status === 'available' ? 'success' : 'neutral'}
              label={`${c.name}: ${c.status === 'available' ? `${c.count ?? 0} نتيجة` : c.status === 'catalog_only' ? 'مستبعد لحماية النقاء' : 'غير متاح مؤقتاً'}`}
            />
          ))}
        </div>
      )}

      {poems.length > 0 && (
        <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
          {poems.map((p) => {
            const key = p.externalRef || p.normalizedTitle;
            const autoMatch = p.matchedPoetId
              ? { id: p.matchedPoetId, full_name: p.matchedPoetName || p.poetName }
              : !selectedPoet
                ? findVerifiedPoetMatch(p.poetName, poets).match
                : selectedPoet;
            const overrideId = rowPoetOverrides[key];
            const effectivePoet =
              (overrideId ? poets.find((x) => x.id === overrideId) : null) || selectedPoet || autoMatch || null;

            const isVerifiedAttr = p.attributionVerified === true && !p.attributionMismatch;
            const isMismatch = p.attributionMismatch === true;
            const rightsMeta = RIGHTS_STATUS_META[normalizeRightsStatus(p.rightsStatus)];
            const isPreviewOpen = previewKey === key;

            return (
              <div key={key} className="p-4 space-y-2.5 hover:bg-[var(--admin-glass-hover)] transition-colors">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display text-base font-bold text-ink">{p.title}</h4>
                      <AdminStatusLabel
                        tone={isMismatch ? 'danger' : isVerifiedAttr ? 'success' : 'warning'}
                        label={
                          isMismatch
                            ? 'تعارض في النسبة'
                            : isVerifiedAttr
                              ? 'نسبة موثّقة'
                              : p.attributionConfidence === 'medium'
                                ? 'نسبة متوسطة — للمراجعة'
                                : 'تحتاج تحققاً'
                        }
                      />
                      <span className={`text-[10px] px-1.5 py-0.5 border ${rightsMeta.tone}`}>
                        {rightsMeta.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      {[
                        p.poetName,
                        p.poemType,
                        p.poemMeter ? `البحر: ${p.poemMeter}` : '',
                        p.poemRhyme ? `القافية: ${p.poemRhyme}` : '',
                        p.poemPurpose ? `الغرض: ${p.poemPurpose}` : (p.poemTheme && p.poemTheme !== 'غير مصنفة' ? `التصنيف: ${p.poemTheme}` : ''),
                        p.hasFullText ? 'يتوفر نص كامل قانوني' : 'بيانات وصفية فقط (دون نص كامل)',
                        `المصدر: ${p.sourceName}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {p.sourceUrl && (
                      <a
                        href={p.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
                      >
                        <span>فتح رابط المصدر الداخلي</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {Array.isArray(p.verificationReasons) && p.verificationReasons.length > 0 && (
                      <div className="flex items-start gap-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                        {isMismatch ? (
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <span>{p.verificationReasons.join(' · ')}</span>
                      </div>
                    )}

                    {/* Automatic match badge OR manual poet picker (never auto-creates duplicate poets!) */}
                    {effectivePoet ? (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                        سيُربط بالشاعر المسجّل: <strong>{effectivePoet.full_name}</strong>
                      </p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] text-amber-700 dark:text-amber-300">
                          غير مربوط بشاعر مسجّل (يمكنك الربط الآن أو الحفظ بقائمة الربط اليدوي):
                        </span>
                        <select
                          value={overrideId || ''}
                          onChange={(e) => setRowPoetOverrides((prev) => ({ ...prev, [key]: e.target.value }))}
                          className="admin-select h-7 px-2 text-[11px]"
                        >
                          <option value="">— قائمة الربط اليدوي —</option>
                          {poets.map((po) => (
                            <option key={po.id} value={po.id}>{po.full_name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {(p.fullText || p.excerpt) && (
                      <AdminButton
                        variant="secondary"
                        size="xs"
                        icon={<Eye className="w-3.5 h-3.5" />}
                        onClick={() => setPreviewKey(isPreviewOpen ? null : key)}
                      >
                        {isPreviewOpen ? 'إخفاء' : 'معاينة'}
                      </AdminButton>
                    )}
                    {p.duplicate ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {p.duplicateReason || 'مسجّلة مسبقاً'}
                      </span>
                    ) : (
                      <AdminButton
                        variant={p.hasFullText && !isMismatch && isVerifiedAttr && effectivePoet ? 'primary' : 'warning'}
                        size="xs"
                        loading={importingRef === key}
                        disabled={isMismatch}
                        onClick={() => void handleImport(p, effectivePoet?.id || null, effectivePoet?.full_name || p.poetName)}
                      >
                        {effectivePoet
                          ? p.hasFullText && isVerifiedAttr
                            ? 'استيراد كمسودة'
                            : 'حفظ للمراجعة'
                          : 'حفظ للربط اليدوي'}
                      </AdminButton>
                    )}
                  </div>
                </div>

                {isPreviewOpen ? (
                  <pre
                    dir={p.language === 'ar' ? 'rtl' : 'ltr'}
                    lang={p.language === 'ar' ? 'ar-IQ' : 'en'}
                    className="p-3 bg-canvas hairline text-xs text-ink-secondary whitespace-pre-wrap leading-[2] font-sans m-0 max-h-60 overflow-y-auto"
                  >
                    {p.fullText || p.excerpt}
                  </pre>
                ) : (
                  p.excerpt && (
                    <p className="text-xs text-ink-secondary font-display line-clamp-2 whitespace-pre-line leading-relaxed">
                      {p.excerpt}
                    </p>
                  )
                )}
              </div>
            );
          })}
        </AdminSurface>
      )}
    </div>
  );
}
