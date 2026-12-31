import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  GitMerge,
  Image as ImageIcon,
  Save,
  Search,
} from 'lucide-react';
import {
  POET_COUNTRIES,
  POET_ERAS,
  type PoetRecord,
} from '../../lib/poetsConfig';
import {
  searchPoetUnifiedApi,
  type UnifiedPoetSearchResponse,
} from '../../services/encyclopediaService';
import { createPoet, updatePoet } from '../../services/poetsService';
import {
  AdminButton,
  AdminNotice,
  AdminStatusLabel,
  AdminSurface,
} from './ui/AdminUI';

interface UnifiedPoetSearchPanelProps {
  onSaved: (poet: PoetRecord) => void;
}

export function UnifiedPoetSearchPanel({ onSaved }: UnifiedPoetSearchPanelProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<UnifiedPoetSearchResponse | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'warning' | 'error' | 'info'; text: string } | null>(null);

  // Editable draft fields populated from merged comparison
  const [fullName, setFullName] = useState('');
  const [englishName, setEnglishName] = useState('');
  const [birthInfo, setBirthInfo] = useState('');
  const [deathInfo, setDeathInfo] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [deathPlace, setDeathPlace] = useState('');
  const [era, setEra] = useState<string>('غير محدد');
  const [country, setCountry] = useState<string>('غير محدد');
  const [shortBio, setShortBio] = useState('');
  const [literaryBio, setLiteraryBio] = useState('');
  const [selectedPortraitUrl, setSelectedPortraitUrl] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) {
      setNotice({ tone: 'warning', text: 'أدخل اسم الشاعر (حرفين على الأقل).' });
      return;
    }
    setSearching(true);
    setNotice(null);
    const res = await searchPoetUnifiedApi({ query: query.trim(), includePortraits: true });
    setSearching(false);
    setResult(res);
    if (!res.ok) {
      setNotice({ tone: 'error', text: res.error || 'تعذّر البحث الموحّد عن الشاعر.' });
      return;
    }
    if (res.merged) {
      setFullName(res.merged.fullName);
      setEnglishName(res.merged.englishName);
      setBirthInfo(res.merged.birthInfo);
      setDeathInfo(res.merged.deathInfo);
      setBirthPlace(res.merged.birthPlace);
      setDeathPlace(res.merged.deathPlace);
      setEra(res.merged.era || 'غير محدد');
      setCountry(res.merged.country || 'غير محدد');
      setShortBio(res.merged.shortBio);
      setLiteraryBio(res.merged.literaryBiography);
      setSelectedPortraitUrl(res.portraits[0]?.url || null);
      if (res.conflicts.length > 0) {
        setNotice({
          tone: 'warning',
          text: `تم رصد تعارض في ${res.conflicts.length} حقل بين المصادر — يرجى اختيار القيمة الصحيحة أدناه قبل الحفظ.`,
        });
      }
    } else if (res.warnings.length > 0) {
      setNotice({ tone: 'info', text: res.warnings.join(' · ') });
    }
  };

  const applyConflictChoice = (field: string, value: string) => {
    if (field === 'fullName') setFullName(value);
    else if (field === 'englishName') setEnglishName(value);
    else if (field === 'birthInfo') setBirthInfo(value);
    else if (field === 'deathInfo') setDeathInfo(value);
    else if (field === 'birthPlace') setBirthPlace(value);
    else if (field === 'deathPlace') setDeathPlace(value);
    else if (field === 'era') setEra(value);
    else if (field === 'country') setCountry(value);
  };

  const handleSave = async (mode: 'new_draft' | 'merge_existing') => {
    if (!result?.merged || !fullName.trim()) return;
    setSaving(true);
    setNotice(null);
    const chosenPortrait = result.portraits.find((p) => p.url === selectedPortraitUrl) || null;
    try {
      if (mode === 'merge_existing' && result.existingMatch) {
        const updated = await updatePoet(result.existingMatch.id, {
          english_name: englishName.trim() || undefined,
          birth_info: birthInfo.trim() || undefined,
          death_info: deathInfo.trim() || undefined,
          birth_place: birthPlace.trim() || undefined,
          death_place: deathPlace.trim() || undefined,
          era: era !== 'غير محدد' ? era : undefined,
          country: country !== 'غير محدد' ? country : undefined,
          short_bio: shortBio.trim() || undefined,
          literary_biography: literaryBio.trim() || undefined,
          notable_works: result.merged.notableWorks,
          aliases: result.merged.aliases,
          source_name: result.merged.primarySourceName,
          source_url: result.merged.primarySourceUrl,
          source_ref: result.merged.primarySourceRef,
          ...(chosenPortrait
            ? {
                avatar_url: chosenPortrait.url,
                portrait_status: 'fetched' as const,
                portrait_source_name: chosenPortrait.sourceName,
                portrait_source_url: chosenPortrait.originalPageUrl || chosenPortrait.url,
                portrait_license: chosenPortrait.license,
              }
            : {}),
        });
        setNotice({ tone: 'success', text: `تم دمج البيانات الجديدة داخل ملف الشاعر «${updated.full_name}» دون إنشاء سجل مكرر.` });
        onSaved(updated);
      } else {
        const created = await createPoet({
          full_name: fullName.trim(),
          english_name: englishName.trim() || undefined,
          birth_info: birthInfo.trim(),
          death_info: deathInfo.trim(),
          era,
          country,
          short_bio: shortBio.trim(),
          literary_biography: literaryBio.trim(),
          notable_works: result.merged.notableWorks,
          avatar_url: chosenPortrait?.url || null,
          source_name: result.merged.primarySourceName,
          source_url: result.merged.primarySourceUrl,
          source_ref: result.merged.primarySourceRef,
          rights_status: result.merged.rightsStatus,
          rights_note: result.merged.rightsNote,
          status: 'draft',
          verified: false,
          extra_info: {
            ...(birthPlace.trim() ? { 'مكان الميلاد': birthPlace.trim() } : {}),
            ...(deathPlace.trim() ? { 'مكان الوفاة': deathPlace.trim() } : {}),
            ...(result.merged.aliases.length > 0 ? { 'أسماء بديلة': result.merged.aliases.join('، ') } : {}),
          },
        });
        // Persist optional extended profile/portrait metadata cleanly when created
        let finalPoet = created;
        if (chosenPortrait || birthPlace.trim() || deathPlace.trim() || result.merged.aliases.length > 0) {
          try {
            finalPoet = await updatePoet(created.id, {
              ...(birthPlace.trim() ? { birth_place: birthPlace.trim() } : {}),
              ...(deathPlace.trim() ? { death_place: deathPlace.trim() } : {}),
              ...(result.merged.aliases.length > 0 ? { aliases: result.merged.aliases } : {}),
              ...(chosenPortrait
                ? {
                    portrait_status: 'fetched' as const,
                    portrait_source_name: chosenPortrait.sourceName,
                    portrait_source_url: chosenPortrait.originalPageUrl || chosenPortrait.url,
                    portrait_license: chosenPortrait.license,
                  }
                : {}),
            });
          } catch {
            // Keep base created draft if optional Migration 016 columns aren't applied yet
          }
        }
        setNotice({ tone: 'success', text: `تم حفظ «${finalPoet.full_name}» كمسودة في موسوعة الشعراء للمراجعة قبل النشر.` });
        onSaved(finalPoet);
      }
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'تعذّر حفظ بيانات الشاعر.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      <AdminNotice
        tone="info"
        description="يبحث هذا المحرّك بالتوازي في المصادر المفتوحة المفعّلة (ويكيبيديا العربية والإنجليزية، ويكي بيانات، ويكي مصدر، Open Library)، يقارن الحقول، يُظهر التعارضات دون تخمين، ويوفّر روابط مرجعية آمنة لمواقع الشعر العربية المفعّلة."
      />

      <form onSubmit={(e) => void handleSearch(e)} className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث باسم الشاعر للمقارنة عبر المصادر (مثال: الجواهري، المتنبي، بدر شاكر السياب)..."
          className="admin-input flex-1 min-h-[42px] px-3.5 text-sm"
        />
        <AdminButton
          type="submit"
          variant="primary"
          size="lg"
          loading={searching}
          disabled={query.trim().length < 2}
          icon={<Search className="w-4 h-4" />}
        >
          بحث موحّد ومقارنة
        </AdminButton>
      </form>

      {notice && <AdminNotice tone={notice.tone} description={notice.text} />}

      {result && result.merged && (
        <div className="space-y-4">
          {result.existingMatch && (
            <AdminNotice
              tone="warning"
              title="تم العثور على ملف مطابق للشاعر في الموسوعة"
              description={`الشاعر «${result.existingMatch.full_name}» مسجّل مسبقاً (${result.existingMatch.status === 'published' ? 'منشور' : 'مسودة'}). يُفضّل دمج البيانات الجديدة داخله لمنع التكرار.`}
            />
          )}

          {/* Explicit Conflicts Picker */}
          {result.conflicts.length > 0 && (
            <AdminSurface padding="md" className="space-y-3 border border-amber-300 dark:border-amber-800">
              <h4 className="text-xs font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                <span>تعارضات مكتشفة بين المصادر ({result.conflicts.length}) — اختر القيمة الموثّقة:</span>
              </h4>
              <div className="space-y-2.5">
                {result.conflicts.map((conflict) => (
                  <div key={conflict.field} className="space-y-1.5 text-xs">
                    <p className="font-bold text-ink">{conflict.label}:</p>
                    <div className="flex flex-wrap gap-2">
                      {conflict.options.map((opt) => (
                        <button
                          key={`${conflict.field}-${opt.sourceId}`}
                          type="button"
                          onClick={() => applyConflictChoice(conflict.field, opt.value)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-canvas hairline hover:border-accent cursor-pointer text-[11px]"
                        >
                          <span className="font-bold text-ink">{opt.value}</span>
                          <span className="text-ink-muted">({opt.sourceName})</span>
                          <a
                            href={opt.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-accent hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </AdminSurface>
          )}

          {/* Editable Merged Form */}
          <AdminSurface padding="md" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
              <h4 className="text-sm font-bold text-ink">البيانات الموحّدة (قابلة للتعديل قبل الحفظ)</h4>
              <span className="text-[11px] text-ink-muted">
                المصادر التي أجابت: {result.sources.length} · الحالة عند الحفظ: مسودة فقط
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-ink-secondary">الاسم الكامل</span>
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="admin-input w-full h-9 px-3" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-ink-secondary">الاسم بالإنجليزية</span>
                <input dir="ltr" value={englishName} onChange={(e) => setEnglishName(e.target.value)} className="admin-input w-full h-9 px-3 text-left" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-ink-secondary">البلد</span>
                <select value={country} onChange={(e) => setCountry(e.target.value)} className="admin-select w-full h-9 px-2.5">
                  {POET_COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-ink-secondary">العصر الشعري</span>
                <select value={era} onChange={(e) => setEra(e.target.value)} className="admin-select w-full h-9 px-2.5">
                  {POET_ERAS.map((e) => <option key={e} value={e}>{e}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-ink-secondary">تاريخ الميلاد</span>
                <input value={birthInfo} onChange={(e) => setBirthInfo(e.target.value)} placeholder="غير محدد" className="admin-input w-full h-9 px-3" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-ink-secondary">تاريخ الوفاة</span>
                <input value={deathInfo} onChange={(e) => setDeathInfo(e.target.value)} placeholder="غير محدد" className="admin-input w-full h-9 px-3" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-ink-secondary">مكان الميلاد</span>
                <input value={birthPlace} onChange={(e) => setBirthPlace(e.target.value)} className="admin-input w-full h-9 px-3" />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-ink-secondary">مكان الوفاة</span>
                <input value={deathPlace} onChange={(e) => setDeathPlace(e.target.value)} className="admin-input w-full h-9 px-3" />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink-secondary">نبذة مختصرة</span>
              <textarea rows={2} value={shortBio} onChange={(e) => setShortBio(e.target.value)} className="admin-input w-full p-2.5" />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink-secondary">السيرة الأدبية</span>
              <textarea rows={4} value={literaryBio} onChange={(e) => setLiteraryBio(e.target.value)} className="admin-input w-full p-2.5" />
            </label>

            {/* Verified Portrait Picker (empty honestly if none available) */}
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
              <p className="text-xs font-bold text-ink flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-accent" />
                <span>الصورة الشخصية الموثّقة ({result.portraits.length})</span>
              </p>
              {result.portraits.length === 0 ? (
                <p className="text-[11px] text-ink-muted">لا تتوفر صورة موثّقة الحقوق لهذا الشاعر — سيُحفظ الملف بدون صورة (لا تُستخدم صور وهمية).</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {result.portraits.map((pt) => {
                    const active = selectedPortraitUrl === pt.url;
                    return (
                      <button
                        key={pt.url}
                        type="button"
                        onClick={() => setSelectedPortraitUrl(active ? null : pt.url)}
                        className={`p-2 text-right border cursor-pointer space-y-1.5 ${
                          active ? 'border-accent bg-accent-soft/30' : 'hairline bg-canvas'
                        }`}
                      >
                        <img
                          src={pt.thumbUrl || pt.url}
                          alt={fullName}
                          className="w-full h-28 object-cover object-top"
                        />
                        <p className="text-[10px] text-ink-secondary truncate">{pt.sourceName}</p>
                        <p className="text-[10px] text-ink-muted truncate">{pt.license}</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-hairline)]">
              {result.existingMatch && (
                <AdminButton
                  variant="primary"
                  size="sm"
                  loading={saving}
                  icon={<GitMerge className="w-3.5 h-3.5" />}
                  onClick={() => void handleSave('merge_existing')}
                >
                  دمج في الملف الموجود ({result.existingMatch.full_name})
                </AdminButton>
              )}
              <AdminButton
                variant={result.existingMatch ? 'secondary' : 'primary'}
                size="sm"
                loading={saving}
                icon={<Save className="w-3.5 h-3.5" />}
                onClick={() => void handleSave('new_draft')}
              >
                حفظ كمسودة شاعر جديدة
              </AdminButton>
            </div>
          </AdminSurface>

          {/* Per-Source Provenance Breakdown */}
          <AdminSurface padding="md" className="space-y-2.5">
            <h4 className="text-xs font-bold text-ink">تفصيل المصادر المستخدمة في المقارنة ({result.sources.length})</h4>
            <div className="divide-y divide-[var(--border-hairline)] text-xs">
              {result.sources.map((s) => (
                <div key={s.sourceId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-ink">{s.sourceName}</span>
                      <AdminStatusLabel tone="success" label="متصل" />
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      {[
                        s.fullName,
                        s.birthInfo ? `ميلاد: ${s.birthInfo}` : '',
                        s.deathInfo ? `وفاة: ${s.deathInfo}` : '',
                        s.country && s.country !== 'غير محدد' ? s.country : '',
                        s.notableWorks.length > 0 ? `أعمال: ${s.notableWorks.slice(0, 3).join('، ')}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <a
                    href={s.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline shrink-0"
                  >
                    <span>فتح المصدر</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>
          </AdminSurface>
        </div>
      )}

      {/* Safe External Reference Links */}
      {result && result.referenceLinks.length > 0 && (
        <AdminSurface padding="md" className="space-y-2">
          <h4 className="text-xs font-bold text-ink flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-accent" />
            <span>روابط مرجعية للتحقق المباشر من المصادر العربية والمكتبات المفعّلة</span>
          </h4>
          <div className="flex flex-wrap gap-2">
            {result.referenceLinks.map((lnk) => (
              <a
                key={lnk.sourceId}
                href={lnk.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] hairline bg-canvas text-ink-secondary hover:text-accent hover:border-accent"
              >
                <span>{lnk.sourceName}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>
        </AdminSurface>
      )}
    </div>
  );
}
