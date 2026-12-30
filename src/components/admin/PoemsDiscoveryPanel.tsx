import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Feather, ShieldAlert, Search } from 'lucide-react';
import type { DiscoveredPoemCandidate, SourceConnectorHealth } from '../../lib/encyclopediaConfig';
import { findVerifiedPoetMatch } from '../../lib/poemVerification';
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
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedPoet = poets.find((p) => p.id === selectedPoetId) || null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetName = selectedPoet?.full_name || customPoetName.trim();
    if (!targetName && !poemTitle.trim()) {
      setError('اختر شاعراً أو اكتب اسم الشاعر أو عنوان القصيدة للبحث.');
      return;
    }
    setSearching(true);
    setError(null);
    setNotice(null);
    const res = await discoverPoemsApi({
      poetId: selectedPoet?.id,
      poetName: targetName,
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
      setNotice('لم يُعثر على قصائد مطابقة في المصادر المفتوحة المتاحة حالياً.');
    }
  };

  const handleImport = async (p: DiscoveredPoemCandidate) => {
    if (!selectedPoet) {
      setError('يجب اختيار شاعر مسجّل في قاعدة البيانات أولاً لربط القصيدة بملفه.');
      return;
    }
    const key = p.externalRef || p.normalizedTitle;
    setImportingRef(key);
    setError(null);
    setNotice(null);
    const res = await importPoemCandidateApi({
      poetId: selectedPoet.id,
      poetName: selectedPoet.full_name,
      candidate: p,
    });
    setImportingRef(null);
    if (!res.ok) {
      setError(res.error || 'تعذّر استيراد القصيدة.');
      return;
    }
    setPoems((prev) => prev.map((x) => ((x.externalRef || x.normalizedTitle) === key ? { ...x, duplicate: true, duplicateReason: res.status === 'in_review' ? 'أُضيفت للمراجعة (دون نص كامل)' : 'أُضيفت كمسودة' } : x)));
    setNotice(
      res.status === 'in_review'
        ? `تم تسجيل «${p.title}» بحالة للمراجعة (لم يُختلق أي بيت غير متاح قانونياً).`
        : `تم استيراد «${p.title}» كمسودة وربطها بالشاعر ${selectedPoet.full_name}.`
    );
  };

  return (
    <div className="space-y-5" dir="rtl">
      <AdminPageHeader
        title="اكتشاف واستيراد القصائد (مرتبطة بالشعراء فقط)"
        description="يبحث بالتوازي في ويكي مصدر العربية والإنجليزية وPoetryDB وأرشيف الإنترنت. يُحفظ النص الكامل فقط عند توفره قانونياً ضمن الملكية العامة، وإلا يُسجّل العنصر بحالة «للمراجعة» دون اختلاق أي أبيات."
        icon={<Feather className="w-5 h-5" />}
      />

      {error && <AdminNotice tone="error" description={error} />}
      {notice && <AdminNotice tone="success" description={notice} />}

      <form onSubmit={(e) => void handleSearch(e)} className="admin-glass-panel p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <label className="md:col-span-4 space-y-1.5">
          <span className="text-xs font-semibold text-ink">اختر الشاعر المسجّل</span>
          <select
            value={selectedPoetId}
            onChange={(e) => setSelectedPoetId(e.target.value)}
            className="admin-select w-full min-h-[40px] px-3 text-xs"
          >
            <option value="">— اختر شاعراً للربط المباشر —</option>
            {poets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}{p.english_name ? ` (${p.english_name})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="md:col-span-2 space-y-1.5">
          <span className="text-xs font-semibold text-ink">أو اسم حر للبحث</span>
          <input
            type="text"
            value={customPoetName}
            onChange={(e) => setCustomPoetName(e.target.value)}
            placeholder="مثل: المتنبي"
            className="admin-input w-full min-h-[40px] px-3 text-xs"
          />
        </label>
        <label className="md:col-span-2 space-y-1.5">
          <span className="text-xs font-semibold text-ink">عنوان قصيدة</span>
          <input
            type="text"
            value={poemTitle}
            onChange={(e) => setPoemTitle(e.target.value)}
            placeholder="اختياري..."
            className="admin-input w-full min-h-[40px] px-3 text-xs"
          />
        </label>
        <label className="md:col-span-2 space-y-1.5">
          <span className="text-xs font-semibold text-ink">النوع</span>
          <select
            value={poetryStyle}
            onChange={(e) => setPoetryStyle(e.target.value as 'all' | 'fusha' | 'popular_iraqi' | 'global')}
            className="admin-select w-full min-h-[40px] px-2.5 text-xs"
          >
            <option value="all">الكل</option>
            <option value="fusha">فصحى</option>
            <option value="popular_iraqi">شعبي عراقي</option>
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
          بحث
        </AdminButton>
      </form>

      {connectors.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] px-1">
          {connectors.map((c) => (
            <AdminStatusLabel
              key={c.id}
              tone={c.status === 'available' ? 'success' : 'neutral'}
              label={`${c.name}: ${c.status === 'available' ? `${c.count ?? 0} نتيجة` : 'غير متاح مؤقتاً'}`}
            />
          ))}
        </div>
      )}

      {poems.length > 0 && (
        <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
          {poems.map((p) => {
            const key = p.externalRef || p.normalizedTitle;
            const poetMatch = !selectedPoet ? findVerifiedPoetMatch(p.poetName, poets) : { match: selectedPoet, ambiguous: [], score: 1 };
            const isVerifiedAttr = p.attributionVerified === true && !p.attributionMismatch;
            const isMismatch = p.attributionMismatch === true;
            return (
              <div key={key} className="p-4 space-y-2 hover:bg-[var(--admin-glass-hover)] transition-colors">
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
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      {[
                        p.poetName,
                        p.poemType,
                        p.diwanTitle ? `الديوان: ${p.diwanTitle}` : '',
                        p.poemTheme && p.poemTheme !== 'غير مصنفة' ? `التصنيف: ${p.poemTheme}` : '',
                        p.hasFullText ? 'يتوفر نص كامل مفتوح (مع حفظ تنسيق الأبيات)' : 'دون نص كامل (ستُسجّل للمراجعة)',
                        `المصدر الداخلي: ${p.sourceName}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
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
                    {!selectedPoet && !poetMatch.match && p.poetName && p.poetName !== 'غير محدد' && (
                      <p className="text-[11px] text-sky-700 dark:text-sky-300 font-medium">
                        تنبيه: الشاعر «{p.poetName}» غير مرتبط بملف محدد — اختر ملفه أو أنشئ له ملفاً في موسوعة الشعراء قبل الاستيراد.
                      </p>
                    )}
                  </div>
                  {p.duplicate ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {p.duplicateReason || 'مسجّلة مسبقاً'}
                    </span>
                  ) : (
                    <AdminButton
                      variant={p.hasFullText && !isMismatch && isVerifiedAttr ? 'primary' : 'warning'}
                      size="xs"
                      loading={importingRef === key}
                      disabled={!selectedPoet}
                      onClick={() => void handleImport(p)}
                    >
                      {p.hasFullText && !isMismatch && isVerifiedAttr ? 'استيراد كمسودة' : 'إضافة لقائمة التحقق'}
                    </AdminButton>
                  )}
                </div>
                {p.excerpt && (
                  <p className="text-xs text-ink-secondary font-display line-clamp-2 whitespace-pre-line leading-relaxed">
                    {p.excerpt}
                  </p>
                )}
              </div>
            );
          })}
        </AdminSurface>
      )}
    </div>
  );
}
