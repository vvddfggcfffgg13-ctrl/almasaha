import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Feather,
  ScrollText,
  Send,
  ShieldCheck,
  SplitSquareHorizontal,
} from 'lucide-react';
import { normalizeEmailInput, useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { fetchAuthors, fetchCategories } from '../services/contentService';
import { saveArticle } from '../services/adminService';
import { submitApplication } from '../services/interactionService';
import { applyPageSeo, buildBreadcrumbSchema } from '../lib/seo';
import { formatSupabaseError } from '../lib/supabase';
import {
  CLASSICAL_POETRY_TYPES,
  HEMISTICH_SEPARATOR,
  IRAQI_EXTRA_LETTERS,
  IRAQI_POETRY_CATEGORY_SLUG,
  IRAQI_POETRY_THEMES,
  IRAQI_POETRY_TYPES,
} from '../lib/poetryConfig';
import { PoemView } from '../components/articles/PoemView';
import { DraftStatusBar, type DraftSaveState } from '../components/ui/DraftStatusBar';
import {
  buildDraftKey,
  deleteDraft,
  loadDraft,
  saveDraft,
} from '../lib/draftStorage';
import type { Category } from '../types/database';

type TrackMode = 'iraqi' | 'classical';

interface SubmitPoemDraftData {
  track: TrackMode;
  title: string;
  poetryType: string;
  customType: string;
  theme: string;
  bodyText: string;
  notes: string;
  fullName: string;
  email: string;
  rightsAck: boolean;
  volunteerAck: boolean;
}

export function SubmitPoemPage() {
  const { user, profile, role } = useAuth();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const initialTrack: TrackMode =
    searchParams.get('track') === 'classical' ? 'classical' : 'iraqi';

  const [track, setTrack] = useState<TrackMode>(initialTrack);
  const [title, setTitle] = useState('');
  const [poetryType, setPoetryType] = useState<string>(
    initialTrack === 'iraqi' ? IRAQI_POETRY_TYPES[0].value : CLASSICAL_POETRY_TYPES[0].value
  );
  const [customType, setCustomType] = useState('');
  const [theme, setTheme] = useState<string>(IRAQI_POETRY_THEMES[0]);
  const [bodyText, setBodyText] = useState('');
  const [notes, setNotes] = useState('');

  // Guest / reader submission fields (uses existing `submissions` RLS-safe workflow)
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [websiteHp, setWebsiteHp] = useState('');
  const [rightsAck, setRightsAck] = useState(false);
  const [volunteerAck, setVolunteerAck] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedMode, setSubmittedMode] = useState<'article' | 'submission' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Local IndexedDB autosave state for poem submissions
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [draftSaveState, setDraftSaveState] = useState<DraftSaveState>('idle');
  const [draftLastSavedAt, setDraftLastSavedAt] = useState<number | null>(null);
  const [draftRestoredAt, setDraftRestoredAt] = useState<number | null>(null);
  const [hasLocalDraft, setHasLocalDraft] = useState(false);
  const skipNextAutosaveRef = useRef(false);
  const draftDeletedRef = useRef(false);

  const draftKey = useMemo(
    () => buildDraftKey('poem-submit', user?.id ?? 'guest', 'new'),
    [user?.id]
  );

  const canSubmitAsContributor =
    Boolean(user) &&
    (role === 'founder' || role === 'editor_in_chief' || role === 'editor' || role === 'contributor');

  useEffect(() => {
    applyPageSeo({
      title: 'تقديم قصيدة للمراجعة | المساحة',
      description: 'أرسل قصيدتك من الشعر الشعبي العراقي أو الشعر الفصيح لمراجعتها لدى هيئة تحرير مجلة المساحة قبل النشر.',
      path: '/submit-poem',
      jsonLd: buildBreadcrumbSchema([
        { name: 'الرئيسية', path: '/' },
        { name: 'تقديم قصيدة للمراجعة', path: '/submit-poem' },
      ]),
    });
    fetchCategories()
      .then(setCategories)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (profile?.full_name && !fullName) setFullName(profile.full_name);
    if (user?.email && !email) setEmail(user.email);
  }, [profile?.full_name, user?.email, fullName, email]);

  useEffect(() => {
    let active = true;
    draftDeletedRef.current = false;
    setDraftHydrated(false);
    loadDraft<SubmitPoemDraftData>(draftKey)
      .then((stored) => {
        if (!active || !stored) return;
        const d = stored.data;
        const hasMeaningful =
          Boolean(d.title?.trim()) ||
          Boolean(d.bodyText?.trim()) ||
          Boolean(d.notes?.trim());
        if (!hasMeaningful) return;
        skipNextAutosaveRef.current = true;
        if (d.track) setTrack(d.track);
        setTitle(d.title ?? '');
        if (d.poetryType) setPoetryType(d.poetryType);
        setCustomType(d.customType ?? '');
        if (d.theme) setTheme(d.theme);
        setBodyText(d.bodyText ?? '');
        setNotes(d.notes ?? '');
        if (d.fullName) setFullName(d.fullName);
        if (d.email) setEmail(d.email);
        setRightsAck(Boolean(d.rightsAck));
        setVolunteerAck(Boolean(d.volunteerAck));
        setDraftLastSavedAt(stored.savedAt);
        setDraftRestoredAt(stored.savedAt);
        setDraftSaveState('saved');
        setHasLocalDraft(true);
        toast('تمت استعادة مسودة قصيدتك السابقة.', 'info');
      })
      .finally(() => {
        if (active) setDraftHydrated(true);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  const currentDraftData = useMemo<SubmitPoemDraftData>(
    () => ({
      track,
      title,
      poetryType,
      customType,
      theme,
      bodyText,
      notes,
      fullName,
      email,
      rightsAck,
      volunteerAck,
    }),
    [track, title, poetryType, customType, theme, bodyText, notes, fullName, email, rightsAck, volunteerAck]
  );

  const hasUnsavedContent = Boolean(title.trim() || bodyText.trim() || notes.trim() || customType.trim());

  const latestRef = useRef({
    data: currentDraftData,
    hasContent: hasUnsavedContent,
    key: draftKey,
    ownerId: user?.id ?? 'guest',
  });

  useEffect(() => {
    latestRef.current = {
      data: currentDraftData,
      hasContent: hasUnsavedContent,
      key: draftKey,
      ownerId: user?.id ?? 'guest',
    };
  }, [currentDraftData, hasUnsavedContent, draftKey, user?.id]);

  const persistDraftNow = async (silent = false) => {
    const snap = latestRef.current;
    if (!snap.hasContent || draftDeletedRef.current || submittedMode) return;
    if (!silent) setDraftSaveState('saving');
    const savedAt = Date.now();
    const ok = await saveDraft<SubmitPoemDraftData>({
      key: snap.key,
      scope: 'poem-submit',
      ownerId: snap.ownerId,
      recordId: 'new',
      savedAt,
      data: snap.data,
    });
    if (ok) {
      setDraftLastSavedAt(savedAt);
      setDraftSaveState('saved');
      setHasLocalDraft(true);
    } else if (!silent) {
      setDraftSaveState('unavailable');
    }
  };

  useEffect(() => {
    if (!draftHydrated || draftDeletedRef.current || submittedMode) return;
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }
    if (!hasUnsavedContent) return;
    const timer = window.setTimeout(() => {
      void persistDraftNow(false);
    }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftHydrated, hasUnsavedContent, currentDraftData, submittedMode]);

  useEffect(() => {
    if (!draftHydrated || submittedMode) return;
    const flush = () => void persistDraftNow(true);
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftHydrated, submittedMode]);

  const handleDiscardDraft = async () => {
    draftDeletedRef.current = true;
    await deleteDraft(draftKey);
    skipNextAutosaveRef.current = true;
    setTitle('');
    setCustomType('');
    setBodyText('');
    setNotes('');
    setRightsAck(false);
    setVolunteerAck(false);
    setHasLocalDraft(false);
    setDraftRestoredAt(null);
    setDraftLastSavedAt(null);
    setDraftSaveState('idle');
    window.setTimeout(() => {
      draftDeletedRef.current = false;
    }, 300);
    toast('تم حذف مسودة القصيدة المحلية.', 'info');
  };

  const handleTrackSwitch = (next: TrackMode) => {
    setTrack(next);
    setPoetryType(next === 'iraqi' ? IRAQI_POETRY_TYPES[0].value : CLASSICAL_POETRY_TYPES[0].value);
    setCustomType('');
  };

  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBodyText((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? bodyText.length;
    const end = el.selectionEnd ?? bodyText.length;
    const updated = bodyText.slice(0, start) + snippet + bodyText.slice(end);
    setBodyText(updated);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const effectivePoetryType =
    track === 'iraqi' && poetryType === 'أخرى'
      ? customType.trim() || 'شعر شعبي عراقي'
      : poetryType;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('يرجى كتابة عنوان القصيدة.');
      return;
    }
    if (!bodyText.trim()) {
      setErrorMsg('يرجى كتابة نص القصيدة.');
      return;
    }
    if (!rightsAck) {
      setErrorMsg('يرجى الإقرار بملكية النص واحترام حقوق النشر قبل الإرسال.');
      return;
    }

    setSubmitting(true);
    try {
      if (canSubmitAsContributor && user) {
        // Save strictly as `in_review` — NEVER auto-publish
        const targetSlug =
          track === 'iraqi' ? IRAQI_POETRY_CATEGORY_SLUG : 'poetry';
        const matchedCat =
          categories.find((c) => c.slug.toLowerCase() === targetSlug) ??
          categories.find((c) => c.slug.toLowerCase() === 'poetry') ??
          null;

        const allAuthors = await fetchAuthors().catch(() => []);
        const linkedAuthor = allAuthors.find((a) => a.user_id === user.id) ?? null;

        await saveArticle({
          title: cleanTitle,
          subtitle: track === 'iraqi' ? `شعر شعبي عراقي · ${theme}` : effectivePoetryType,
          excerpt: bodyText.trim().split('\n').slice(0, 2).join(' / ').slice(0, 180),
          cover_image_url: null,
          author_id: linkedAuthor?.id ?? null,
          category_id: matchedCat?.id ?? null,
          kind: 'poem',
          poetry_type: effectivePoetryType,
          body_text: bodyText, // Verbatim: NO normalization or auto-correction
          status: 'in_review',
          is_featured: false,
          is_editors_pick: false,
          is_visible: false,
          allow_comments: true,
          blocks: [],
          actorId: user.id,
        });

        draftDeletedRef.current = true;
        await deleteDraft(draftKey);
        setHasLocalDraft(false);
        setDraftRestoredAt(null);
        setSubmittedMode('article');
        toast('أُرسلت القصيدة للمراجعة التحريرية بنجاح ولن تُنشر إلا بعد الموافقة.', 'success');
      } else {
        // Reader / guest path via existing `submissions` table (RLS-safe, zero new tables)
        const cleanName = fullName.trim();
        const cleanEmail = normalizeEmailInput(email);
        if (!cleanName) {
          setErrorMsg('يرجى إدخال اسم الشاعر أو الاسم الكامل.');
          return;
        }
        if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
          setErrorMsg('يرجى إدخال بريد إلكتروني صحيح للتواصل بشأن القصيدة.');
          return;
        }
        if (!volunteerAck) {
          setErrorMsg('يرجى الإقرار بطبيعة النشر التطوعي في المرحلة الحالية.');
          return;
        }

        const trackName = track === 'iraqi' ? 'الشعر الشعبي العراقي' : 'الشعر الفصيح';
        const poemPayload = [
          `عنوان القصيدة: ${cleanTitle}`,
          `المسار: ${trackName}`,
          `الشكل الشعري: ${effectivePoetryType}`,
          track === 'iraqi' ? `الغرض: ${theme}` : '',
          '',
          '--- نص القصيدة (باللهجة والأصل دون تعديل) ---',
          bodyText,
          notes.trim() ? `\n--- ملاحظات الشاعر ---\n${notes.trim()}` : '',
        ]
          .filter((line) => line !== undefined)
          .join('\n');

        const result = await submitApplication({
          applicationType: 'writer',
          applicantUserId: user?.id ?? null,
          fullName: cleanName,
          email: cleanEmail,
          specialty: `${trackName} — ${effectivePoetryType}`,
          bio: notes.trim() || `مشاركة شعرية في قسم ${trackName} (${effectivePoetryType})`,
          writingSamples: poemPayload,
          volunteerAck: true,
          publishingPolicyAck: true,
          websiteHp,
        });

        if (!result.saved) {
          setErrorMsg('تعذّر إرسال القصيدة في الوقت الحالي. يرجى المحاولة مجدداً.');
          return;
        }

        draftDeletedRef.current = true;
        await deleteDraft(draftKey);
        setHasLocalDraft(false);
        setDraftRestoredAt(null);
        setSubmittedMode('submission');
        toast('استلمنا قصيدتك بنجاح ضمن قائمة المراجعة التحريرية.', 'success');
      }
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر إرسال القصيدة حالياً. حاول مرة أخرى.');
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedMode) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-14 animate-soft-enter">
        <div className="ios-card-lg p-8 sm:p-10 text-center space-y-5">
          <div className="w-14 h-14 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold text-ink">تم إرسال قصيدتك للمراجعة التحريرية</h1>
          <p className="text-sm text-ink-secondary leading-relaxed">
            {submittedMode === 'article'
              ? 'حُفظ نصك بحالة «قيد المراجعة» مع الحفاظ التام على لهجته وحروفه وتنسيقه. لن يُنشر أي نص تلقائياً قبل موافقة هيئة التحرير.'
              : 'وصلت قصيدتك إلى هيئة التحرير عبر نظام طلبات المشاركة مع الحفاظ التام على لهجتها وحروفها وتنسيقها، وستتم مراجعتها قبل أي نشر.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to={track === 'iraqi' ? '/iraqi-poetry' : '/poetry'}
              className="ios-tap inline-flex items-center gap-2 h-10 px-5 rounded-full bg-accent text-white text-sm font-medium"
            >
              <span>العودة إلى الديوان</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                setSubmittedMode(null);
                setTitle('');
                setBodyText('');
                setNotes('');
                setRightsAck(false);
              }}
              className="ios-tap inline-flex items-center gap-2 h-10 px-5 rounded-full bg-surface-subtle hairline text-sm font-medium text-ink cursor-pointer"
            >
              <span>تقديم قصيدة أخرى</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const typeOptions = track === 'iraqi' ? IRAQI_POETRY_TYPES : CLASSICAL_POETRY_TYPES;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <header className="pb-6 editorial-rule-subtle space-y-2.5">
        <Link
          to={track === 'iraqi' ? '/iraqi-poetry' : '/poetry'}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-accent transition-colors"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>العودة إلى {track === 'iraqi' ? 'الشعر الشعبي العراقي' : 'الشعر الفصيح'}</span>
        </Link>
        <p className="editorial-kicker">بوابة المساهمات الشعرية</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-ink leading-[1.22]">تقديم قصيدة للمراجعة</h1>
        <p className="text-sm sm:text-base text-ink-secondary leading-[1.85] max-w-2xl">
          لا تُنشر القصائد تلقائياً؛ تُحفظ جميع النصوص بلهجتها وحروفها الأصلية (بما فيها گ، چ، ژ)
          وتُحال إلى هيئة التحرير للمراجعة قبل النشر.
        </p>
      </header>

      {/* Track Switch */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => handleTrackSwitch('iraqi')}
          className={`ios-tap rounded-2xl p-4 text-right transition-all cursor-pointer flex items-center gap-3 ${
            track === 'iraqi'
              ? 'bg-amber-500/12 border border-amber-700/40 dark:border-amber-400/40 text-ink'
              : 'bg-surface hairline text-ink-secondary hover:text-ink'
          }`}
        >
          <ScrollText className="w-5 h-5 shrink-0 text-amber-700 dark:text-amber-300" />
          <div>
            <div className="text-sm font-bold">الشعر الشعبي العراقي</div>
            <div className="text-[11px] text-ink-muted">عمودي، حر، أبوذية، دارمي، زهيري...</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleTrackSwitch('classical')}
          className={`ios-tap rounded-2xl p-4 text-right transition-all cursor-pointer flex items-center gap-3 ${
            track === 'classical'
              ? 'bg-accent-soft border border-accent/40 text-ink'
              : 'bg-surface hairline text-ink-secondary hover:text-ink'
          }`}
        >
          <Feather className="w-5 h-5 shrink-0 text-accent" />
          <div>
            <div className="text-sm font-bold">الشعر الفصيح</div>
            <div className="text-[11px] text-ink-muted">عمودي، شعر التفعيلة (الحر)، قصيدة نثر</div>
          </div>
        </button>
      </div>

      <DraftStatusBar
        saveState={draftSaveState}
        lastSavedAt={draftLastSavedAt}
        restoredFromAt={draftRestoredAt}
        hasLocalDraft={hasLocalDraft}
        onDiscardDraft={() => void handleDiscardDraft()}
      />

      <form onSubmit={handleSubmit} noValidate className="ios-card-lg p-6 sm:p-8 space-y-6">
        {!canSubmitAsContributor && (
          <div className="grid sm:grid-cols-2 gap-4 pb-5 hairline-b">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">اسم الشاعر / الاسم الكامل *</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="الاسم الذي تودّ نسبة القصيدة إليه"
                className="w-full h-11 px-4 rounded-xl bg-surface border border-line text-sm text-ink outline-none focus:border-accent"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">البريد الإلكتروني للتواصل *</label>
              <input
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                spellCheck={false}
                autoComplete="email"
                placeholder="name@example.com"
                className="w-full h-11 px-4 rounded-xl bg-surface border border-line text-sm text-ink text-left outline-none focus:border-accent"
              />
            </div>
            {/* Honeypot hidden field */}
            <input
              type="text"
              name="website"
              value={websiteHp}
              onChange={(e) => setWebsiteHp(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              className="hidden"
              aria-hidden="true"
            />
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-xs font-semibold text-ink">عنوان القصيدة *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="none"
              placeholder="اكتب عنوان القصيدة كما تحب أن يظهر"
              className="w-full h-11 px-4 rounded-xl bg-surface border border-line text-sm text-ink outline-none focus:border-accent"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-ink">الشكل الشعري *</label>
            <select
              value={poetryType}
              onChange={(e) => setPoetryType(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-surface border border-line text-sm text-ink outline-none focus:border-accent"
            >
              {typeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {track === 'iraqi' && poetryType === 'أخرى' ? (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">اسم الشكل الشعري المخصّص</label>
              <input
                type="text"
                value={customType}
                onChange={(e) => setCustomType(e.target.value)}
                spellCheck={false}
                placeholder="مثال: موال، حدي، ركباني..."
                className="w-full h-11 px-4 rounded-xl bg-surface border border-line text-sm text-ink outline-none focus:border-accent"
              />
            </div>
          ) : track === 'iraqi' ? (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">غرض القصيدة</label>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-surface border border-line text-sm text-ink outline-none focus:border-accent"
              >
                {IRAQI_POETRY_THEMES.map((th) => (
                  <option key={th} value={th}>
                    {th}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        {/* Poem Editor */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-ink">نص القصيدة *</label>
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="text-xs font-medium text-accent hover:underline cursor-pointer"
            >
              {showPreview ? 'العودة إلى التحرير' : 'معاينة شكل النشر'}
            </button>
          </div>

          {/* Formatting helpers */}
          {!showPreview && (
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-surface-subtle border border-line">
              <button
                type="button"
                onClick={() => insertAtCursor(` ${HEMISTICH_SEPARATOR} `)}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:border-accent/40 cursor-pointer"
                title="إدراج فاصل بين الصدر والعجز"
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5 text-accent" />
                <span>فاصل صدر وعجز</span>
              </button>

              {track === 'iraqi' && (
                <>
                  <span className="text-[11px] text-ink-muted mr-1">حروف عراقية:</span>
                  {IRAQI_EXTRA_LETTERS.map((item) => (
                    <button
                      key={item.char}
                      type="button"
                      onClick={() => insertAtCursor(item.char)}
                      title={item.label}
                      className="w-8 h-8 rounded-lg bg-surface border border-line text-sm font-bold text-ink hover:border-accent/40 hover:text-accent cursor-pointer"
                    >
                      {item.char}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}

          {showPreview ? (
            <div className="rounded-2xl bg-surface border border-line p-5 sm:p-7">
              <PoemView
                title={title || 'عنوان القصيدة'}
                body={bodyText || 'اكتب نص القصيدة لتظهر المعاينة هنا...'}
                poetryType={effectivePoetryType}
                poetName={fullName || profile?.full_name || 'اسم الشاعر'}
                categorySlug={track === 'iraqi' ? IRAQI_POETRY_CATEGORY_SLUG : 'poetry'}
                showRightsNotice
              />
            </div>
          ) : (
            <textarea
              ref={textareaRef}
              dir="rtl"
              lang={track === 'iraqi' ? 'ar-IQ' : 'ar'}
              rows={12}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="none"
              placeholder={
                track === 'iraqi'
                  ? `اكتب قصيدتك كما هي تماماً دون أي تصحيح أو تحويل للفصحى.\nللفصل بين الصدر والعجز في البيت الواحد استخدم زر «فاصل صدر وعجز»:\nالصدر هنا ${HEMISTICH_SEPARATOR} العجز هنا`
                  : `اكتب أبيات أو أسطر القصيدة مع الحفاظ على ترتيبها.\nللفصل بين الصدر والعجز استخدم زر «فاصل صدر وعجز».`
              }
              className="poem-verse w-full p-4 sm:p-5 rounded-2xl bg-surface border border-line text-lg sm:text-xl leading-[2.1] text-ink outline-none focus:border-accent resize-y"
            />
          )}

          <p className="text-[11px] text-ink-muted leading-relaxed">
            التصحيح الإملائي التلقائي معطّل داخل محرر القصيدة حفاظاً على سلامة اللهجة العراقية والوزن وحروف گ، چ، ژ.
          </p>
        </div>

        {/* Optional Notes */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-ink">ملاحظة اختيارية لهيئة التحرير</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="أي توضيح حول مناسبة النص أو وزنه أو اسم النشر..."
            className="w-full p-3.5 rounded-xl bg-surface border border-line text-sm text-ink outline-none focus:border-accent resize-y"
          />
        </div>

        {/* Acknowledgements */}
        <div className="space-y-3 pt-2 border-t border-line">
          <label className="flex items-start gap-2.5 text-xs text-ink-secondary leading-relaxed cursor-pointer">
            <input
              type="checkbox"
              checked={rightsAck}
              onChange={(e) => setRightsAck(e.target.checked)}
              className="mt-0.5 rounded border-line accent-accent"
            />
            <span>
              أقرّ بأن هذه القصيدة من تأليفي الشخصي أو أنني مخوّل بنشرها مع نسبة واضحة لصاحبها،
              وأحترم حقوق الملكية الفكرية وسياسة النشر في مجلة المساحة.
            </span>
          </label>

          {!canSubmitAsContributor && (
            <label className="flex items-start gap-2.5 text-xs text-ink-secondary leading-relaxed cursor-pointer">
              <input
                type="checkbox"
                checked={volunteerAck}
                onChange={(e) => setVolunteerAck(e.target.checked)}
                className="mt-0.5 rounded border-line accent-accent"
              />
              <span>
                أفهم أن المشاركة والنشر في المرحلة التأسيسية لمجلة المساحة عمل ثقافي تطوعي، وأن
                القصيدة لن تُنشر إلا بعد مراجعة وموافقة هيئة التحرير.
              </span>
            </label>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/8 p-3.5 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>حالة الإرسال: قيد المراجعة التحريرية</span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="ios-tap inline-flex items-center gap-2 h-11 px-6 rounded-full bg-accent text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'جاري الإرسال...' : 'إرسال القصيدة للمراجعة'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
