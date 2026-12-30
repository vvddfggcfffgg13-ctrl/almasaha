import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  ImageOff,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  PORTRAIT_STATUS_META,
  type PortraitCandidate,
  type PortraitStatus,
} from '../../lib/figuresConfig';
import {
  importPortraitCandidate,
  searchAutoPortraits,
} from '../../services/encyclopediaService';

interface PortraitAutoFinderProps {
  name: string;
  englishName?: string;
  role?: string;
  country?: string;
  subjectType: 'poet' | 'figure';
  subjectId?: string;
  currentAvatarUrl?: string | null;
  currentPortraitStatus?: PortraitStatus;
  onSelectPortrait: (result: {
    avatarUrl: string;
    portraitStatus: PortraitStatus;
    sourceName: string | null;
    sourceUrl: string | null;
    license: string | null;
    libraryId: string | null;
  }) => void;
}

export function PortraitAutoFinder({
  name,
  englishName,
  role,
  country,
  subjectType,
  subjectId,
  currentAvatarUrl,
  currentPortraitStatus,
  onSelectPortrait,
}: PortraitAutoFinderProps) {
  const [searching, setSearching] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<PortraitCandidate[]>([]);
  const [seenUrls, setSeenUrls] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [resultStatus, setResultStatus] = useState<PortraitStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const runSearch = async (excludePrevious: boolean) => {
    const cleanName = (name || '').trim();
    const cleanEn = (englishName || '').trim();
    if (!cleanName && !cleanEn) {
      setError('أدخل الاسم أولاً قبل البحث عن صورة.');
      return;
    }

    setOpen(true);
    setSearching(true);
    setError(null);
    setStatusMessage(null);

    try {
      const excludeUrls = excludePrevious ? seenUrls : [];
      const res = await searchAutoPortraits({
        name: cleanName,
        englishName: cleanEn || undefined,
        role: role || (subjectType === 'poet' ? 'شاعر' : undefined),
        country: country || undefined,
        excludeUrls,
        limit: 8,
      });
      setCandidates(res.candidates);
      setResultStatus(res.portraitStatus);
      setSeenUrls((prev) =>
        excludePrevious
          ? Array.from(new Set([...prev, ...res.candidates.map((c) => c.url)]))
          : res.candidates.map((c) => c.url)
      );
      if (res.candidates.length === 0) {
        setStatusMessage('لم يُعثر على صور حقيقية موثّقة في المصادر المفتوحة لهذا الاسم. يمكنك الرفع اليدوي أو البحث بالاسم الإنجليزي.');
      } else {
        setStatusMessage(`تم العثور على ${res.candidates.length} نتيجة حقيقية من الأرشيفات المفتوحة (يُمنع استخدام صور الذكاء الاصطناعي للشخصيات الحقيقية).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر البحث التلقائي عن الصورة.');
    } finally {
      setSearching(false);
    }
  };

  const handleImport = async (candidate: PortraitCandidate) => {
    setImportingId(candidate.id);
    setError(null);
    try {
      const res = await importPortraitCandidate({
        candidate,
        subjectType,
        subjectId,
        subjectName: name || englishName || 'شخصية',
        attachToRecord: Boolean(subjectId),
      });
      setResultStatus(res.portraitStatus);

      if (res.ok && res.portraitUrl) {
        onSelectPortrait({
          avatarUrl: res.portraitUrl,
          portraitStatus: res.portraitStatus,
          sourceName: res.portraitSourceName,
          sourceUrl: res.portraitSourceUrl,
          license: res.portraitLicense,
          libraryId: res.portraitLibraryId,
        });
        setStatusMessage(res.messageAr || 'تم حفظ الصورة الحقيقية وتوثيقها في مكتبة الوسائط.');
      } else if (res.portraitUrl && res.portraitStatus === 'pending_verification') {
        // Honest fallback when Supabase Storage isn't configured in sandbox
        onSelectPortrait({
          avatarUrl: res.portraitUrl,
          portraitStatus: 'pending_verification',
          sourceName: res.portraitSourceName,
          sourceUrl: res.portraitSourceUrl,
          license: res.portraitLicense,
          libraryId: null,
        });
        setStatusMessage(res.messageAr || 'تم ربط الرابط الموثّق بحالة «بانتظار التحقق» لعدم توفر حاوية التخزين.');
      } else {
        setError(res.messageAr || res.error || 'تعذّر حفظ هذه الصورة تلقائياً.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر استيراد الصورة.');
    } finally {
      setImportingId(null);
    }
  };

  const statusMeta = currentPortraitStatus
    ? PORTRAIT_STATUS_META[currentPortraitStatus]
    : resultStatus
    ? PORTRAIT_STATUS_META[resultStatus]
    : null;

  return (
    <div className="border border-[var(--border-hairline)] bg-surface-subtle/40 p-3.5 space-y-3" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs font-bold text-ink">محرك جلب الصور الحقيقية التلقائي</p>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
            {statusMeta && (
              <span className={`px-2 py-0.5 text-[10px] font-semibold ${statusMeta.toneClass}`}>
                {statusMeta.label}
              </span>
            )}
            {currentAvatarUrl && (
              <span className="text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                <span>صورة مرتبطة حالياً</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => runSearch(false)}
            disabled={searching}
            className="ios-tap h-8 px-3 bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>البحث عن صورة تلقائياً</span>
          </button>

          {open && candidates.length > 0 && (
            <button
              type="button"
              onClick={() => runSearch(true)}
              disabled={searching}
              className="ios-tap h-8 px-3 bg-surface hairline text-xs font-semibold text-ink hover:border-accent inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>بحث عن بدائل</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-2.5 bg-rose-500/10 border border-rose-500/25 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {statusMessage && (
        <p className="text-[11px] text-ink-secondary">{statusMessage}</p>
      )}

      {open && !searching && candidates.length === 0 && (
        <div className="py-5 text-center text-xs text-ink-muted flex flex-col items-center gap-1.5">
          <ImageOff className="w-5 h-5 opacity-60" />
          <span>لا توجد نتائج مطابقة من المصادر المفتوحة</span>
        </div>
      )}

      {open && candidates.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {candidates.map((c) => {
            const pMeta = PORTRAIT_STATUS_META[c.suggestedPortraitStatus];
            const isBusy = importingId === c.id;
            return (
              <div
                key={c.id}
                className="border border-[var(--border-hairline)] bg-surface flex flex-col justify-between overflow-hidden"
              >
                <div className="aspect-[4/3] bg-surface-subtle relative overflow-hidden">
                  <img
                    src={c.thumbUrl || c.url}
                    alt={c.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                  <span
                    className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 text-[10px] font-semibold ${pMeta.toneClass}`}
                  >
                    {c.identityStatus === 'verified' ? 'مطابقة عالية' : c.identityStatus === 'likely' ? 'مطابقة محتملة' : 'تحتاج مراجعة'}
                  </span>
                </div>

                <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-ink line-clamp-1">{c.sourceName}</p>
                    <p className="text-[10px] text-ink-muted line-clamp-2">{c.license}</p>
                    {(c.width || c.height) && (
                      <p className="text-[10px] text-ink-muted tabular-nums">
                        الأبعاد: {c.width || '?'} × {c.height || '?'}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={isBusy || (!c.allowAutoDownload && c.rightsCategory === 'rights_unclear')}
                      onClick={() => handleImport(c)}
                      className="ios-tap flex-1 h-8 px-2 bg-accent text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      title={
                        !c.allowAutoDownload && c.rightsCategory === 'rights_unclear'
                          ? 'الحقوق غير واضحة — لا يُسمح بالاستيراد التلقائي'
                          : 'جلب الصورة وحفظها في مكتبة الوسائط'
                      }
                    >
                      {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                      <span>{c.allowAutoDownload ? 'استيراد وربط' : 'حقوق غير مؤكدة'}</span>
                    </button>
                    {c.originalPageUrl && (
                      <a
                        href={c.originalPageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="صفحة المصدر الأصلية"
                        className="ios-tap w-8 h-8 hairline bg-surface-subtle inline-flex items-center justify-center text-ink-muted hover:text-accent shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
