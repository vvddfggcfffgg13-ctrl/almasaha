import { useState } from 'react';
import { CheckCircle2, Feather, Loader2, Search } from 'lucide-react';
import type { DiscoveredPoemCandidate, SourceConnectorHealth } from '../../lib/encyclopediaConfig';
import { discoverPoemsApi, importPoemCandidateApi } from '../../services/encyclopediaService';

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
      <div>
        <h3 className="font-display text-lg font-bold text-ink flex items-center gap-2">
          <Feather className="w-5 h-5 text-accent" />
          <span>اكتشاف واستيراد القصائد (مرتبطة بالشعراء فقط)</span>
        </h3>
        <p className="text-xs text-ink-muted">
          يبحث بالتوازي في ويكي مصدر العربية والإنجليزية وPoetryDB وأرشيف الإنترنت. يُحفظ النص الكامل فقط عند توفره قانونياً ضمن الملكية العامة، وإلا يُسجّل العنصر بحالة «للمراجعة» دون اختلاق أي أبيات.
        </p>
      </div>

      {error && <div className="p-3 border border-rose-500/35 bg-rose-500/10 text-xs text-rose-800 dark:text-rose-200">{error}</div>}
      {notice && <div className="p-3 border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-200">{notice}</div>}

      <form onSubmit={(e) => void handleSearch(e)} className="p-4 border border-[var(--border-hairline)] bg-surface grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <label className="md:col-span-4 space-y-1">
          <span className="text-xs font-semibold text-ink">اختر الشاعر المسجّل</span>
          <select
            value={selectedPoetId}
            onChange={(e) => setSelectedPoetId(e.target.value)}
            className="w-full min-h-[40px] px-3 bg-surface hairline text-xs text-ink"
          >
            <option value="">— اختر شاعراً للربط المباشر —</option>
            {poets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}{p.english_name ? ` (${p.english_name})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="md:col-span-2 space-y-1">
          <span className="text-xs font-semibold text-ink">أو اسم حر للبحث</span>
          <input
            type="text"
            value={customPoetName}
            onChange={(e) => setCustomPoetName(e.target.value)}
            placeholder="مثل: المتنبي"
            className="w-full min-h-[40px] px-3 bg-surface hairline text-xs text-ink"
          />
        </label>
        <label className="md:col-span-2 space-y-1">
          <span className="text-xs font-semibold text-ink">عنوان قصيدة</span>
          <input
            type="text"
            value={poemTitle}
            onChange={(e) => setPoemTitle(e.target.value)}
            placeholder="اختياري..."
            className="w-full min-h-[40px] px-3 bg-surface hairline text-xs text-ink"
          />
        </label>
        <label className="md:col-span-2 space-y-1">
          <span className="text-xs font-semibold text-ink">النوع</span>
          <select
            value={poetryStyle}
            onChange={(e) => setPoetryStyle(e.target.value as 'all' | 'fusha' | 'popular_iraqi' | 'global')}
            className="w-full min-h-[40px] px-2 bg-surface hairline text-xs text-ink"
          >
            <option value="all">الكل</option>
            <option value="fusha">فصحى</option>
            <option value="popular_iraqi">شعبي عراقي</option>
            <option value="global">عالمي</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={searching}
          className="md:col-span-2 min-h-[40px] px-3 inline-flex items-center justify-center gap-1.5 bg-accent text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
        >
          {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          <span>بحث</span>
        </button>
      </form>

      {connectors.length > 0 && (
        <div className="flex flex-wrap gap-2 text-[11px]">
          {connectors.map((c) => (
            <span
              key={c.id}
              className={`px-2 py-1 border ${
                c.status === 'available'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-stone-400/35 bg-surface-subtle text-ink-muted'
              }`}
            >
              {c.name}: {c.status === 'available' ? `${c.count ?? 0} نتيجة` : 'غير متاح مؤقتاً'}
            </span>
          ))}
        </div>
      )}

      {poems.length > 0 && (
        <div className="border border-[var(--border-hairline)] bg-surface divide-y divide-[var(--border-hairline)]">
          {poems.map((p) => {
            const key = p.externalRef || p.normalizedTitle;
            return (
              <div key={key} className="p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <h4 className="font-display text-base font-bold text-ink">{p.title}</h4>
                    <p className="text-[11px] text-ink-muted">
                      {[
                        p.poetName,
                        p.poemType,
                        p.poemTheme && p.poemTheme !== 'غير مصنفة' ? `التصنيف: ${p.poemTheme}` : '',
                        p.hasFullText ? 'يتوفر نص كامل مفتوح' : 'دون نص كامل (ستُسجّل للمراجعة)',
                        `المصدر الداخلي: ${p.sourceName}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  {p.duplicate ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {p.duplicateReason || 'مسجّلة مسبقاً'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!selectedPoet || importingRef === key}
                      onClick={() => void handleImport(p)}
                      className="px-3 py-1.5 bg-accent text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {importingRef === key ? 'جارٍ الحفظ...' : p.hasFullText ? 'استيراد كمسودة' : 'إضافة للمراجعة'}
                    </button>
                  )}
                </div>
                {p.excerpt && <p className="text-xs text-ink-secondary line-clamp-2 whitespace-pre-line">{p.excerpt}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
