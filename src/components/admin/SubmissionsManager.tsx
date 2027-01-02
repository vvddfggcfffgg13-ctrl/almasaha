import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  RotateCcw,
  Search,
  ShieldAlert,
  UserCheck,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  grantEditorRoleForSubmission,
  grantWriterFromSubmission,
  resolveVerifiedAccountForSubmission,
  reviewSubmission,
  rollbackSubmissionStatus,
  triggerSubmissionEmail,
  updateSubmissionVolunteerStatus,
  type VerifiedSubmissionAccount,
} from '../../services/adminService';
import { reviewPoetApplication } from '../../services/platformService';
import { useToast } from '../../contexts/ToastContext';
import { formatSupabaseError } from '../../lib/supabase';
import {
  applicationTypeLabel,
  auditActionLabel,
  formatArabicDate,
  roleLabel,
  sanitizeUrl,
  submissionEmailStatusLabel,
  submissionStatusLabel,
  volunteerStatusLabel,
} from '../../lib/utils';
import { EmptyState } from '../ui/EmptyState';
import type {
  AppRole,
  ApplicationType,
  AuditLog,
  Submission,
  SubmissionEmailLog,
  SubmissionEmailStatus,
  SubmissionStatus,
} from '../../types/database';

interface SubmissionsManagerProps {
  submissions: Submission[];
  emailLogs: SubmissionEmailLog[];
  emailMigrationMissing?: boolean;
  sendEmailOnArchive: boolean;
  logs: AuditLog[];
  currentUserId: string;
  currentRole?: AppRole;
  initialSubmissionId?: string | null;
  onRefresh: () => Promise<void>;
  onToggleArchiveEmail: (enabled: boolean) => Promise<void>;
  onOpenUsersTab: (targetUserId?: string) => void;
  onConfirm: (config: {
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  }) => void;
}

const STATUS_BADGE_CLASS: Record<SubmissionStatus, string> = {
  pending: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  under_review: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  needs_info: 'bg-orange-500/10 text-orange-700 dark:text-orange-300',
  approved: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  rejected: 'bg-red-500/10 text-red-700 dark:text-red-300',
  archived: 'bg-surface-subtle text-ink-muted',
};

const EMAIL_STATUS_BADGE_CLASS: Record<SubmissionEmailStatus, string> = {
  sent: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  failed: 'bg-red-500/10 text-red-700 dark:text-red-400',
  pending: 'bg-amber-500/10 text-amber-800 dark:text-amber-300',
};

const STATUS_ORDER: Record<SubmissionStatus, number> = {
  pending: 0,
  under_review: 1,
  needs_info: 2,
  approved: 3,
  rejected: 4,
  archived: 5,
};

function parseLinks(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[\n,،\s]+/)
    .map((x) => sanitizeUrl(x))
    .filter(Boolean);
}

export function SubmissionsManager({
  submissions,
  emailLogs,
  emailMigrationMissing,
  sendEmailOnArchive,
  logs,
  currentUserId,
  currentRole,
  initialSubmissionId,
  onRefresh,
  onToggleArchiveEmail,
  onOpenUsersTab,
  onConfirm,
}: SubmissionsManagerProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ApplicationType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SubmissionStatus>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'status'>('newest');
  const [selectedId, setSelectedId] = useState<string | null>(initialSubmissionId ?? null);
  const appliedInitialIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      initialSubmissionId &&
      appliedInitialIdRef.current !== initialSubmissionId &&
      submissions.some((s) => s.id === initialSubmissionId)
    ) {
      appliedInitialIdRef.current = initialSubmissionId;
      setSelectedId(initialSubmissionId);
      setTypeFilter('all');
      setStatusFilter('all');
    }
  }, [initialSubmissionId, submissions]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [applicantMessages, setApplicantMessages] = useState<Record<string, string>>({});
  const [notifyApplicant, setNotifyApplicant] = useState(true);
  const [archiveToggleBusy, setArchiveToggleBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [grantEditorOnApprove, setGrantEditorOnApprove] = useState<Record<string, boolean>>({});
  const [lookupResult, setLookupResult] = useState<
    Record<string, VerifiedSubmissionAccount & { checked: true }>
  >({});
  const checkedAutoRef = useRef<Set<string>>(new Set());

  const emailLogsBySubmission = useMemo(() => {
    const map = new Map<string, SubmissionEmailLog[]>();
    for (const row of emailLogs) {
      const list = map.get(row.submission_id) ?? [];
      list.push(row);
      map.set(row.submission_id, list);
    }
    return map;
  }, [emailLogs]);

  const counts = useMemo(() => {
    const byStatus: Record<string, number> = {};
    const byType: Record<string, number> = {};
    for (const s of submissions) {
      byStatus[s.status] = (byStatus[s.status] ?? 0) + 1;
      const t = s.application_type ?? 'writer';
      byType[t] = (byType[t] ?? 0) + 1;
    }
    return { byStatus, byType };
  }, [submissions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = submissions.filter((s) => {
      const t = s.application_type ?? 'writer';
      if (typeFilter !== 'all' && t !== typeFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.specialty ?? '').toLowerCase().includes(q) ||
        (s.skills ?? '').toLowerCase().includes(q) ||
        (s.experience ?? '').toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'status') {
        const diff = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
        if (diff !== 0) return diff;
      }
      const ta = new Date(a.created_at).getTime();
      const tb = new Date(b.created_at).getTime();
      return sortBy === 'oldest' ? ta - tb : tb - ta;
    });
    return list;
  }, [submissions, search, typeFilter, statusFilter, sortBy]);

  const selected = filtered.find((s) => s.id === selectedId) ?? filtered[0] ?? null;
  const selectedEmailLogs = useMemo(
    () => (selected ? emailLogsBySubmission.get(selected.id) ?? [] : []),
    [emailLogsBySubmission, selected]
  );
  const selectedLogs = useMemo(
    () =>
      selected
        ? logs.filter((l) => l.entity_type === 'submissions' && l.entity_id === selected.id)
        : [],
    [logs, selected]
  );

  // Automatically verify account match when an editor or non-approved writer submission is selected
  useEffect(() => {
    if (!selected) return;
    const isEditor = selected.application_type === 'editor';
    const isPendingWriter =
      (selected.application_type ?? 'writer') === 'writer' && selected.status !== 'approved';
    if (!isEditor && !isPendingWriter) return;
    const key = `${selected.id}:${selected.email}:${selected.applicant_user_id ?? ''}:${selected.status}`;
    if (checkedAutoRef.current.has(key)) return;
    checkedAutoRef.current.add(key);

    let cancelled = false;
    resolveVerifiedAccountForSubmission(selected)
      .then((verified) => {
        if (!cancelled) {
          setLookupResult((prev) => ({
            ...prev,
            [selected.id]: { ...verified, checked: true },
          }));
        }
      })
      .catch(() => {
        // Keep manual lookup / approve button available if auto-check fails transiently
        checkedAutoRef.current.delete(key);
      });

    return () => {
      cancelled = true;
    };
  }, [selected]);

  const handleStatusChange = async (sub: Submission, nextStatus: SubmissionStatus) => {
    if (busyId) return;
    setBusyId(sub.id);
    try {
      const note = notes[sub.id] ?? sub.internal_note ?? '';
      const applicantMessage = (applicantMessages[sub.id] ?? '').trim();
      const shouldEmail =
        sub.status !== nextStatus &&
        nextStatus !== 'pending' &&
        (nextStatus !== 'archived' || sendEmailOnArchive);

      const { statusChanged, emailResult } = await reviewSubmission(
        sub,
        nextStatus,
        note,
        currentUserId,
        {
          notifyApplicant: notifyApplicant && nextStatus !== 'archived',
          sendEmail: shouldEmail,
          applicantMessage,
        }
      );

      let editorGrantFeedback: { kind: 'success' | 'warning' | 'error'; text: string } | null = null;
      const shouldAlsoGrantEditor =
        nextStatus === 'approved' &&
        sub.application_type === 'editor' &&
        currentRole === 'founder' &&
        Boolean(grantEditorOnApprove[sub.id]);

      if (shouldAlsoGrantEditor) {
        try {
          const grantRes = await grantEditorRoleForSubmission(sub, currentUserId, currentRole);
          setLookupResult((prev) => ({
            ...prev,
            [sub.id]: { ...grantRes.account, checked: true },
          }));
          editorGrantFeedback = {
            kind: grantRes.granted || grantRes.alreadyHadHigherOrEqual ? 'success' : 'warning',
            text: grantRes.message,
          };
          setGrantEditorOnApprove((prev) => ({ ...prev, [sub.id]: false }));
        } catch (grantErr) {
          editorGrantFeedback = {
            kind: 'error',
            text: formatSupabaseError(
              grantErr,
              'تم قبول الطلب لكن تعذّر منح دور محرر في قاعدة البيانات.'
            ),
          };
        }
      }

      if (!statusChanged && !editorGrantFeedback) {
        toast('تم حفظ الملاحظة الداخلية (لم تتغير الحالة لذا لم يُرسل بريد جديد).', 'info');
      } else if (!shouldEmail && nextStatus === 'archived') {
        toast('تمت أرشفة الطلب (البريد التلقائي عند الأرشفة معطّل).', 'success');
      } else if (emailResult?.ok && emailResult.status === 'sent') {
        toast(
          `تم تحديث الحالة إلى «${submissionStatusLabel(nextStatus)}» وإرسال البريد الإلكتروني بنجاح.`,
          'success'
        );
        setApplicantMessages((prev) => ({ ...prev, [sub.id]: '' }));
      } else if (emailResult?.skipped) {
        toast(
          `تم تحديث الحالة إلى «${submissionStatusLabel(nextStatus)}» (تم تخطي إرسال البريد لمنع التكرار أو حسب الإعداد).`,
          'info'
        );
      } else if (emailResult && !emailResult.ok) {
        toast(
          `تم تحديث الحالة إلى «${submissionStatusLabel(nextStatus)}»، لكن فشل إرسال البريد: ${
            emailResult.error || 'خطأ غير معروف'
          }`,
          'error'
        );
      } else if (statusChanged) {
        toast(`تم تحديث حالة الطلب إلى «${submissionStatusLabel(nextStatus)}».`, 'success');
      }

      if (editorGrantFeedback) {
        toast(
          editorGrantFeedback.text,
          editorGrantFeedback.kind === 'error'
            ? 'error'
            : editorGrantFeedback.kind === 'warning'
            ? 'info'
            : 'success'
        );
      }

      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث حالة الطلب.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRetryEmail = (sub: Submission, emailLog: SubmissionEmailLog) => {
    if (emailLog.status !== 'failed' || busyId) return;
    onConfirm({
      title: 'إعادة إرسال الرسالة البريدية؟',
      description: `سيتم إعادة إرسال رسالة «${submissionStatusLabel(
        emailLog.new_status
      )}» إلى ${emailLog.recipient_email}.`,
      confirmLabel: 'تأكيد إعادة الإرسال',
      onConfirm: async () => {
        setBusyId(sub.id);
        try {
          const result = await triggerSubmissionEmail({
            submissionId: sub.id,
            newStatus: emailLog.new_status,
            previousStatus: (emailLog.previous_status as SubmissionStatus | null) ?? undefined,
            applicantMessage:
              (applicantMessages[sub.id] ?? '').trim() || emailLog.editor_note || '',
            isRetry: true,
          });
          if (result.ok && (result.status === 'sent' || result.reason === 'already_sent')) {
            toast('تم إرسال الرسالة البريدية بنجاح.', 'success');
          } else {
            toast(
              `فشلت إعادة الإرسال: ${result.error || 'تحقق من إعدادات خدمة البريد.'}`,
              'error'
            );
          }
          await onRefresh();
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleArchiveSettingToggle = async (next: boolean) => {
    setArchiveToggleBusy(true);
    try {
      await onToggleArchiveEmail(next);
      toast(
        next
          ? 'تم تفعيل إرسال البريد التلقائي عند أرشفة الطلب.'
          : 'تم تعطيل إرسال البريد التلقائي عند أرشفة الطلب.',
        'success'
      );
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ إعداد البريد.'), 'error');
    } finally {
      setArchiveToggleBusy(false);
    }
  };

  const handleLookupAccount = async (sub: Submission) => {
    setBusyId(sub.id);
    try {
      const verified = await resolveVerifiedAccountForSubmission(sub);
      setLookupResult((prev) => ({
        ...prev,
        [sub.id]: { ...verified, checked: true },
      }));
      if (verified.mismatch) {
        toast(verified.message || 'تعارض في هوية الحساب المرتبط بهذا الطلب.', 'error');
      } else if (verified.found) {
        toast(
          `وُجد حساب مطابق: ${verified.full_name || sub.email} (${roleLabel(verified.current_role)})`,
          'success'
        );
      } else {
        toast(
          verified.message || 'لا يوجد حساب مسجل بهذا البريد الإلكتروني بعد.',
          'info'
        );
      }
    } catch (err) {
      toast(
        formatSupabaseError(err, 'تعذّر فحص الحساب. تأكد من تطبيق الترقية 007 على Supabase.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantEditor = (sub: Submission) => {
    if (currentRole !== 'founder') {
      toast('منح دور المحرر يقتصر حصراً على حساب المؤسس.', 'error');
      return;
    }
    const verified = lookupResult[sub.id];
    const targetDesc =
      verified?.found && verified.user_id
        ? `سيتم ربط الطلب وتحديث دور الحساب التالي في قاعدة البيانات عبر الدالة الآمنة set_user_role_safe:\n• الاسم: ${verified.full_name || 'عضو المساحة'}\n• البريد الإلكتروني: ${sub.email}\n• معرّف الحساب: ${verified.user_id}\n• الدور الحالي: ${roleLabel(verified.current_role)} → الجديد: محرر (editor)`
        : `سيتم أولاً التحقق من وجود حساب مطابق للبريد الإلكتروني (${sub.email}) وتطابقه مع معرّف الطلب قبل منح دور محرر (editor). لن يُمنح أي دور في حال عدم التطابق.`;

    onConfirm({
      title: `منح «${sub.full_name}» دور محرر (editor)؟`,
      description: targetDesc,
      confirmLabel: 'تأكيد منح دور محرر',
      onConfirm: async () => {
        setBusyId(sub.id);
        try {
          const res = await grantEditorRoleForSubmission(sub, currentUserId, currentRole);
          setLookupResult((prev) => ({
            ...prev,
            [sub.id]: { ...res.account, checked: true },
          }));
          if (!res.granted && !res.alreadyHadHigherOrEqual) {
            toast(res.message, 'info');
            return;
          }
          toast(res.message, 'success');
          await onRefresh();
        } catch (err) {
          toast(formatSupabaseError(err, 'تعذّر منح دور المحرر.'), 'error');
          throw err;
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleGrantWriter = (sub: Submission) => {
    onConfirm({
      title: `منح «${sub.full_name}» صفة كاتب مساهم؟`,
      description:
        'سيتم التحقق من وجود حساب مرتبط بهذا البريد، وترقية دوره من قارئ إلى كاتب مساهم فقط دون المساس بالأدوار الإدارية، وإنشاء ملف كاتب غير مكرر وربطه بالحساب والطلب. لن تُنشر أي مقالات تلقائياً.',
      confirmLabel: 'ربط الحساب ومنح الصلاحية',
      onConfirm: async () => {
        setBusyId(sub.id);
        try {
          const previousRole = lookupResult[sub.id]?.current_role;
          const res = await grantWriterFromSubmission(sub.id, {
            previousLinkedAuthorId: sub.linked_author_id,
            previousRole,
            email: sub.email,
          });
          if (!res || !res.account_found) {
            toast(
              res?.message ||
                'لا يوجد حساب مسجل بهذا البريد بعد. اطلب من المتقدم إنشاء حساب أولاً.',
              'info'
            );
            return;
          }
          const authorText = res.author_name ? ` («${res.author_name}»)` : '';
          const roleText = res.current_role ? ` · الدور الحالي: ${roleLabel(res.current_role)}` : '';
          toast(
            res.role_granted
              ? `تم ربط الطلب ومنح دور الكاتب المساهم وربط ملف الكاتب${authorText}${roleText}.`
              : `تم ربط الطلب بالحساب وملف الكاتب${authorText}${roleText} (مع الحفاظ على الدور الحالي دون تكرار).`,
            'success'
          );
          await onRefresh();
        } catch (err) {
          throw new Error(
            formatSupabaseError(err, 'تعذّر ربط الحساب ومنح صفة كاتب مساهم.')
          );
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleApproveAndGrantWriter = async (sub: Submission) => {
    if (busyId || sub.status === 'approved' || (sub.application_type ?? 'writer') !== 'writer') {
      return;
    }

    setBusyId(sub.id);
    let verified: VerifiedSubmissionAccount;
    try {
      verified = await resolveVerifiedAccountForSubmission(sub);
      setLookupResult((prev) => ({
        ...prev,
        [sub.id]: { ...verified, checked: true },
      }));
    } catch (err) {
      toast(
        formatSupabaseError(
          err,
          'تعذّر التحقق من وجود حساب مطابق قبل القبول والتفعيل. يمكنك إعادة المحاولة أو استخدام «قبول فقط».'
        ),
        'error'
      );
      setBusyId(null);
      return;
    } finally {
      setBusyId(null);
    }

    const willActivateWriter = Boolean(verified.found && !verified.mismatch);
    const hasExistingHigherOrContributor =
      willActivateWriter &&
      Boolean(verified.current_role && verified.current_role !== 'reader');

    const accountSummary = verified.mismatch
      ? 'حالة الحساب: تعارض في هوية الحساب (المعرّف المرتبط بالطلب يختلف عن صاحب البريد) — سيتم قبول الطلب فقط ولن يُمنح أي دور أو ملف كاتب.'
      : !verified.found
      ? 'حالة الحساب: لا يوجد حساب مسجّل بهذا البريد الإلكتروني حتى الآن — سيُقبل الطلب فقط دون إنشاء حساب وهمي، ويمكنك لاحقاً استخدام «ربط الحساب ومنح صفة كاتب مساهم» بعد تسجيل المتقدم.'
      : hasExistingHigherOrContributor
      ? `حالة الحساب: حساب مطابق ومتحقَّق منه (${verified.full_name || 'عضو المساحة'} · ${roleLabel(verified.current_role)}) — لن يتكرر أو يُخفَّض الدور، وسيُربط الطلب وملف الكاتب غير المكرر عند الحاجة.`
      : `حالة الحساب: حساب مطابق ومتحقَّق منه (${verified.full_name || 'عضو المساحة'} · ${roleLabel(verified.current_role)}) — سيُرقّى الدور من «قارئ» إلى «كاتب مساهم» (contributor) ويُنشأ ملف كاتب غير مكرر عند الحاجة دون نشر أي مقال تلقائياً.`;

    const approvalSummary =
      'سيُحدَّث الطلب إلى «مقبول» ويُرسل بريد القبول وفق الإعدادات الحالية.';

    onConfirm({
      title: willActivateWriter
        ? `قبول طلب «${sub.full_name}» وتفعيل الكاتب؟`
        : `قبول طلب «${sub.full_name}» فقط (دون تفعيل دور)؟`,
      description: `المتقدم: ${sub.full_name} (${sub.email}). ${approvalSummary} ${accountSummary}`,
      confirmLabel: willActivateWriter ? 'تأكيد القبول والتفعيل' : 'تأكيد قبول الطلب فقط',
      onConfirm: async () => {
        setBusyId(sub.id);
        try {
          const note = notes[sub.id] ?? sub.internal_note ?? '';
          const applicantMessage = (applicantMessages[sub.id] ?? '').trim();
          const shouldEmail = sub.status !== 'approved';

          // Step 1: Approve first. When writer activation is required, hold email/in-app notice
          // until granting succeeds so a failed grant never leaves a silently approved request.
          let emailResult: Awaited<ReturnType<typeof reviewSubmission>>['emailResult'] = null;
          let approvedLocally = false;
          try {
            const reviewRes = await reviewSubmission(sub, 'approved', note, currentUserId, {
              notifyApplicant: willActivateWriter ? false : notifyApplicant,
              sendEmail: willActivateWriter ? false : shouldEmail,
              applicantMessage,
            });
            approvedLocally = true;
            emailResult = reviewRes.emailResult;
          } catch (approveErr) {
            throw new Error(formatSupabaseError(approveErr, 'تعذّر قبول الطلب.'));
          }

          // Step 2: Activate writer ONLY when a matching, non-conflicting verified account exists.
          let activationFeedback: { kind: 'success' | 'info' | 'error'; text: string } | null =
            null;
          let grantSucceeded = false;

          if (willActivateWriter) {
            try {
              const grantRes = await grantWriterFromSubmission(sub.id, {
                previousLinkedAuthorId: sub.linked_author_id,
                previousRole: verified.current_role,
                email: sub.email,
              });
              if (!grantRes || !grantRes.account_found) {
                // Attempt rollback so request is not silently marked approved without linking
                let rolledBack = false;
                if (approvedLocally && sub.status !== 'approved') {
                  try {
                    await rollbackSubmissionStatus(sub, currentUserId);
                    rolledBack = true;
                  } catch {
                    rolledBack = false;
                  }
                }
                activationFeedback = {
                  kind: rolledBack ? 'error' : 'info',
                  text: rolledBack
                    ? `تعذّر العثور على حساب مرتبط لإتمام التفعيل، لذا أُعيدت حالة الطلب إلى «${submissionStatusLabel(sub.status)}» ولم يُرسل بريد قبول.`
                    : grantRes?.message ||
                      'تم قبول الطلب، لكن تعذّر التحقق من وجود حساب مسجّل حالياً. استخدم زر «ربط الحساب ومنح صفة كاتب مساهم» بعد تسجيل المتقدم.',
                };
              } else {
                grantSucceeded = true;
                const authorLabel = grantRes.author_name ? ` («${grantRes.author_name}»)` : '';
                const roleSuffix = grantRes.current_role
                  ? ` · الدور الحالي: ${roleLabel(grantRes.current_role)}`
                  : '';
                activationFeedback = {
                  kind: 'success',
                  text: grantRes.role_granted
                    ? `وتم ربط الحساب ومنح صفة «كاتب مساهم» وإنشاء/ربط ملف الكاتب${authorLabel}${roleSuffix}.`
                    : `وتم ربط الطلب بالحساب وملف الكاتب${authorLabel}${roleSuffix} (مع الحفاظ على الدور الحالي دون تكرار).`,
                };
              }
            } catch (grantErr) {
              const reason = formatSupabaseError(grantErr, 'خطأ غير متوقع.');
              // Roll back approval so the request is NOT silently left approved when granting fails
              let rolledBack = false;
              if (approvedLocally && sub.status !== 'approved') {
                try {
                  await rollbackSubmissionStatus(sub, currentUserId);
                  rolledBack = true;
                } catch {
                  rolledBack = false;
                }
              }
              activationFeedback = {
                kind: 'error',
                text: rolledBack
                  ? `فشل تفعيل الكاتب وربط الحساب (${reason})، لذا أُعيدت حالة الطلب تلقائياً إلى «${submissionStatusLabel(sub.status)}» ولم يُرسل بريد قبول.`
                  : `تم تسجيل حالة «مقبول» لكن تعذّر تفعيل الكاتب وتراجع الحالة تلقائياً: ${reason} استخدم زر «ربط الحساب ومنح صفة كاتب مساهم» لإعادة المحاولة.`,
              };
            }

            // Send approval email ONLY after writer granting/linking has succeeded
            if (grantSucceeded && shouldEmail) {
              emailResult = await triggerSubmissionEmail({
                submissionId: sub.id,
                newStatus: 'approved',
                previousStatus: sub.status,
                applicantMessage,
                isRetry: false,
              });
            }
          }

          if (emailResult?.ok && emailResult.status === 'sent') {
            setApplicantMessages((prev) => ({ ...prev, [sub.id]: '' }));
          }

          // Step 3: Present clear, non-conflicting feedback.
          if (activationFeedback?.kind === 'error') {
            toast(activationFeedback.text, 'error');
            if (emailResult && !emailResult.ok) {
              toast(
                `كما فشل إرسال بريد القبول: ${emailResult.error || 'خطأ غير معروف'}`,
                'error'
              );
            }
          } else if (activationFeedback?.kind === 'success') {
            const emailSuffix =
              emailResult?.ok && emailResult.status === 'sent'
                ? ' وأُرسل بريد القبول بنجاح.'
                : emailResult?.skipped
                ? ' (تم تخطي إرسال البريد لمنع التكرار أو حسب الإعداد).'
                : '';
            toast(`تم قبول الطلب ${activationFeedback.text}${emailSuffix}`, 'success');
            if (emailResult && !emailResult.ok) {
              toast(
                `تم القبول وتفعيل الكاتب، لكن فشل إرسال بريد القبول: ${
                  emailResult.error || 'خطأ غير معروف'
                }`,
                'error'
              );
            }
          } else if (activationFeedback?.kind === 'info') {
            toast(activationFeedback.text, 'info');
            if (emailResult && !emailResult.ok) {
              toast(
                `تم قبول الطلب، لكن فشل إرسال بريد القبول: ${emailResult.error || 'خطأ غير معروف'}`,
                'error'
              );
            }
          } else {
            const reasonText = verified.mismatch
              ? 'تم قبول الطلب فقط (تُخطّي منح الصلاحية لوجود تعارض في هوية الحساب).'
              : 'تم قبول الطلب فقط (لا يوجد حساب مسجّل بهذا البريد بعد؛ استخدم زر «ربط الحساب ومنح صفة كاتب مساهم» بعد تسجيل المتقدم).';
            toast(reasonText, 'info');
            if (emailResult && !emailResult.ok) {
              toast(
                `فشل إرسال بريد القبول: ${emailResult.error || 'خطأ غير معروف'}`,
                'error'
              );
            }
          }

          // Always refresh so authors, users, roles, stats, and submission statuses stay synced.
          await onRefresh();
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleVolunteerToggle = async (sub: Submission, next: 'active' | 'inactive') => {
    setBusyId(sub.id);
    try {
      await updateSubmissionVolunteerStatus(sub.id, next, currentUserId);
      toast(
        next === 'active'
          ? 'تم تفعيل حالة المتطوع (دون منح أي صلاحيات تحريرية أو إدارية).'
          : 'تم تحديث حالة المتطوع إلى غير نشط.',
        'success'
      );
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث حالة المتطوع.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (submissions.length === 0) {
    return (
      <EmptyState
        icon={<UserCheck className="w-7 h-7" />}
        title="لا توجد طلبات انضمام حالياً"
        description="عندما يتقدم كتّاب أو محررون أو متطوعون عبر صفحة «انضم إلى المساحة» ستظهر طلباتهم هنا."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">
            إدارة طلبات الانضمام ({submissions.length})
          </h2>
          <p className="text-xs text-ink-muted">
            شعراء: {counts.byType.poet ?? 0} · كتّاب: {counts.byType.writer ?? 0} · محررون:{' '}
            {counts.byType.editor ?? 0} · متطوعون: {counts.byType.volunteer ?? 0}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="px-3 py-1 rounded-full bg-sky-500/10 text-sky-700 dark:text-sky-300 font-medium">
            جديد: {counts.byStatus.pending ?? 0}
          </span>
          <span className="px-3 py-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 font-medium">
            قيد المراجعة: {counts.byStatus.under_review ?? 0}
          </span>
          <span className="px-3 py-1 rounded-full bg-orange-500/10 text-orange-700 dark:text-orange-300 font-medium">
            بحاجة معلومات: {counts.byStatus.needs_info ?? 0}
          </span>
          <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium">
            مقبول: {counts.byStatus.approved ?? 0}
          </span>
        </div>
      </div>

      {/* Configurable Archive Email Toggle & Migration Notice */}
      <div className="ios-card p-3.5 px-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <label className="flex items-center gap-2 text-ink-secondary cursor-pointer">
          <input
            type="checkbox"
            checked={sendEmailOnArchive}
            disabled={archiveToggleBusy}
            onChange={(e) => handleArchiveSettingToggle(e.target.checked)}
            className="accent-[var(--brand-accent)]"
          />
          <span>إرسال بريد إلكتروني تلقائي عند أرشفة الطلب (مُعطّل افتراضياً)</span>
        </label>
        {emailMigrationMissing && (
          <span className="text-amber-700 dark:text-amber-300 font-medium">
            تنبيه: نفّذ الهجرة 010 في Supabase لتفعيل سجل المراسلات البريدية.
          </span>
        )}
      </div>

      {/* Search, Filters & Sort */}
      <div className="ios-card p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو البريد أو المجال..."
            className="w-full min-h-[40px] pr-9 pl-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | ApplicationType)}
          aria-label="تصفية حسب نوع الطلب"
          className="min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
        >
          <option value="all">جميع المسارات</option>
          <option value="poet">شاعر</option>
          <option value="writer">كاتب</option>
          <option value="editor">محرر</option>
          <option value="volunteer">متطوع</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | SubmissionStatus)}
          aria-label="تصفية حسب الحالة"
          className="min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
        >
          <option value="all">جميع الحالات</option>
          <option value="pending">جديد</option>
          <option value="under_review">قيد المراجعة</option>
          <option value="needs_info">بحاجة إلى معلومات إضافية</option>
          <option value="approved">مقبول</option>
          <option value="rejected">مرفوض</option>
          <option value="archived">مؤرشف</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'status')}
          aria-label="ترتيب الطلبات"
          className="min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none"
        >
          <option value="newest">الأحدث أولاً</option>
          <option value="oldest">الأقدم أولاً</option>
          <option value="status">حسب الحالة</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="ios-card p-8 text-center text-sm text-ink-muted">
          لا توجد طلبات مطابقة لخيارات البحث والتصفية الحالية.
        </div>
      ) : (
        <div className="grid xl:grid-cols-12 gap-5 items-start">
          {/* List */}
          <div className="xl:col-span-5 ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            {filtered.map((s) => {
              const active = selected?.id === s.id;
              const latestEmail = (emailLogsBySubmission.get(s.id) ?? [])[0] ?? null;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`w-full text-right p-4 space-y-1.5 cursor-pointer transition-colors ${
                    active ? 'bg-accent-soft/70' : 'hover:bg-surface-subtle/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-ink truncate">{s.full_name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                        STATUS_BADGE_CLASS[s.status]
                      }`}
                    >
                      {submissionStatusLabel(s.status)}
                    </span>
                  </div>
                  <p className="text-xs text-accent truncate">
                    {applicationTypeLabel(s.application_type)} · {s.specialty}
                  </p>
                  <p className="text-[11px] text-ink-muted flex items-center justify-between gap-2">
                    <span dir="ltr" className="truncate">
                      {s.email}
                    </span>
                    <span className="shrink-0">{formatArabicDate(s.created_at)}</span>
                  </p>
                  {latestEmail && (
                    <div className="pt-0.5 flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          EMAIL_STATUS_BADGE_CLASS[latestEmail.status]
                        }`}
                      >
                        <Mail className="w-2.5 h-2.5" />
                        {submissionEmailStatusLabel(latestEmail.status)}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Detail Panel */}
          {selected && (
            <div className="xl:col-span-7 ios-card-lg p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 hairline-b">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xl font-bold text-ink">{selected.full_name}</h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-accent-soft text-accent text-xs font-semibold">
                      {applicationTypeLabel(selected.application_type)}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        STATUS_BADGE_CLASS[selected.status]
                      }`}
                    >
                      {submissionStatusLabel(selected.status)}
                    </span>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    المجال: <span className="font-medium text-ink">{selected.specialty}</span> ·{' '}
                    تاريخ التقديم: {formatArabicDate(selected.created_at)}
                  </p>
                  <p className="text-xs text-ink-muted flex flex-wrap items-center gap-3">
                    <span dir="ltr">{selected.email}</span>
                    {selected.phone && <span dir="ltr">{selected.phone}</span>}
                  </p>
                </div>

                {/* Safe mailto link — NEVER includes internal_note */}
                <a
                  href={`mailto:${selected.email}?subject=${encodeURIComponent(
                    `متابعة طلب الانضمام إلى مجلة المساحة (${applicationTypeLabel(
                      selected.application_type
                    )})`
                  )}`}
                  className="ios-tap px-4 min-h-[38px] rounded-full bg-surface-subtle text-xs font-semibold text-ink hover:text-accent inline-flex items-center gap-1.5"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>مراسلة المتقدم</span>
                </a>
              </div>

              {/* Consent Badges */}
              <div className="flex flex-wrap gap-2 text-[11px]">
                <span
                  className={`px-3 py-1 rounded-full font-medium ${
                    selected.volunteer_ack
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'bg-surface-subtle text-ink-muted'
                  }`}
                >
                  {selected.volunteer_ack
                    ? '✓ أقرّ بطبيعة المشاركة التطوعية'
                    : 'طلب سابق قبل إضافة إقرار العمل التطوعي'}
                </span>
                {((selected.application_type ?? 'writer') === 'writer' ||
                  selected.application_type === 'poet') && (
                  <span
                    className={`px-3 py-1 rounded-full font-medium ${
                      selected.publishing_policy_ack
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'bg-surface-subtle text-ink-muted'
                    }`}
                  >
                    {selected.publishing_policy_ack
                      ? '✓ وافق على سياسة النشر'
                      : 'موافقة سياسة النشر غير مسجلة (طلب قديم)'}
                  </span>
                )}
              </div>

              {selected.application_type === 'poet' &&
                selected.application_meta &&
                Object.keys(selected.application_meta).length > 0 && (
                  <div className="p-4 rounded-2xl bg-surface-subtle hairline space-y-2.5 text-xs">
                    <h4 className="font-bold text-ink">بيانات ملف الشاعر المقترح</h4>
                    <dl className="grid sm:grid-cols-2 gap-2.5 text-ink-secondary">
                      {selected.application_meta.literary_name ? (
                        <div>
                          <dt className="text-[11px] text-ink-muted">الاسم الأدبي</dt>
                          <dd className="font-semibold text-ink">
                            {String(selected.application_meta.literary_name)}
                          </dd>
                        </div>
                      ) : null}
                      {selected.application_meta.username ? (
                        <div>
                          <dt className="text-[11px] text-ink-muted">اسم المستخدم</dt>
                          <dd dir="ltr" className="font-mono text-ink text-right">
                            @{String(selected.application_meta.username)}
                          </dd>
                        </div>
                      ) : null}
                      {selected.application_meta.country ? (
                        <div>
                          <dt className="text-[11px] text-ink-muted">الدولة / الجنسية</dt>
                          <dd className="text-ink">{String(selected.application_meta.country)}</dd>
                        </div>
                      ) : null}
                      {selected.application_meta.birth_year ? (
                        <div>
                          <dt className="text-[11px] text-ink-muted">سنة الميلاد</dt>
                          <dd className="tabular-nums text-ink">
                            {String(selected.application_meta.birth_year)}
                          </dd>
                        </div>
                      ) : null}
                      {selected.application_meta.poetry_track ? (
                        <div>
                          <dt className="text-[11px] text-ink-muted">المسار الشعري</dt>
                          <dd className="font-semibold text-accent">
                            {selected.application_meta.poetry_track === 'iraqi'
                              ? 'الشعر الشعبي العراقي'
                              : 'الشعر الفصيح'}
                          </dd>
                        </div>
                      ) : null}
                      {selected.application_meta.avatar_url ? (
                        <div>
                          <dt className="text-[11px] text-ink-muted">رابط الصورة</dt>
                          <dd dir="ltr" className="truncate text-right">
                            <a
                              href={sanitizeUrl(String(selected.application_meta.avatar_url))}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-accent hover:underline"
                            >
                              {String(selected.application_meta.avatar_url)}
                            </a>
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                    {selected.application_meta.literary_bio ? (
                      <div className="pt-2 hairline-t space-y-1">
                        <h5 className="text-[11px] font-semibold text-ink-muted">النبذة الأدبية</h5>
                        <p className="text-ink-secondary leading-relaxed whitespace-pre-line bg-canvas p-3 rounded-xl">
                          {String(selected.application_meta.literary_bio)}
                        </p>
                      </div>
                    ) : null}
                  </div>
                )}

              {/* Applicant Details */}
              <div className="space-y-4 text-sm">
                {selected.bio && (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold text-ink-muted">النبذة التعريفية</h4>
                    <p className="text-ink-secondary leading-relaxed whitespace-pre-line bg-canvas p-3.5 rounded-xl">
                      {selected.bio}
                    </p>
                  </div>
                )}

                {selected.experience && (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold text-ink-muted">المؤهلات والخبرات</h4>
                    <p className="text-ink-secondary leading-relaxed whitespace-pre-line bg-canvas p-3.5 rounded-xl">
                      {selected.experience}
                    </p>
                  </div>
                )}

                {selected.skills && (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold text-ink-muted">المهارات</h4>
                    <p className="text-ink-secondary leading-relaxed whitespace-pre-line bg-canvas p-3.5 rounded-xl">
                      {selected.skills}
                    </p>
                  </div>
                )}

                {selected.availability && (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold text-ink-muted">الوقت التقريبي المتاح</h4>
                    <p className="text-xs text-ink-secondary bg-canvas px-3.5 py-2.5 rounded-xl">
                      {selected.availability}
                    </p>
                  </div>
                )}

                {selected.writing_samples && (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold text-ink-muted">
                      عينة الكتابة / الأعمال المقدمة
                    </h4>
                    <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line bg-canvas p-3.5 rounded-xl max-h-60 overflow-y-auto">
                      {selected.writing_samples}
                    </p>
                  </div>
                )}

                {selected.message_to_editors && (
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold text-ink-muted">رسالة المتقدم</h4>
                    <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line bg-canvas p-3.5 rounded-xl">
                      {selected.message_to_editors}
                    </p>
                  </div>
                )}

                {parseLinks(selected.portfolio_links).length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-semibold text-ink-muted">الروابط المرفقة</h4>
                    <div className="flex flex-wrap gap-2">
                      {parseLinks(selected.portfolio_links).map((url) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          dir="ltr"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-subtle text-xs text-accent hover:underline max-w-full truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{url}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Internal Note (Never shared with applicant) */}
              <div className="space-y-3 pt-3 hairline-t">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-ink-muted block">
                    ملاحظة داخلية لهيئة التحرير (سرية — لا تُرسل للمتقدم)
                  </label>
                  <textarea
                    rows={2}
                    value={notes[selected.id] ?? selected.internal_note ?? ''}
                    onChange={(e) => setNotes({ ...notes, [selected.id]: e.target.value })}
                    placeholder="أضف ملاحظة داخلية للتداول بين هيئة التحرير فقط..."
                    className="w-full p-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-ink-secondary block">
                    رسالة اختيارية للمتقدم عبر البريد الإلكتروني (سبب الرفض أو المعلومات المطلوبة)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={2000}
                    value={applicantMessages[selected.id] ?? ''}
                    onChange={(e) =>
                      setApplicantMessages({ ...applicantMessages, [selected.id]: e.target.value })
                    }
                    placeholder="تُضمَّن هذه الرسالة فقط في البريد المرسل للمتقدم عند تغيير الحالة (مثل سبب الرفض إن وُجد، أو التفاصيل المطلوب استكمالها)."
                    className="w-full p-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyApplicant}
                    onChange={(e) => setNotifyApplicant(e.target.checked)}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>
                    إرسال إشعار داخل الموقع عند توفر حساب للمتقدم (بدون تضمين الملاحظة الداخلية)
                  </span>
                </label>

                {selected.application_type === 'editor' &&
                  selected.status !== 'approved' &&
                  currentRole === 'founder' && (() => {
                    const verified = lookupResult[selected.id];
                    const canPreselect =
                      Boolean(verified?.found && verified.user_id && !verified.mismatch) &&
                      verified.user_id !== currentUserId &&
                      verified.current_role !== 'founder' &&
                      verified.current_role !== 'editor' &&
                      verified.current_role !== 'editor_in_chief';
                    return (
                      <div className="p-3.5 rounded-xl bg-surface-subtle hairline space-y-2 text-xs">
                        <label
                          className={`flex items-start gap-2 ${
                            canPreselect ? 'cursor-pointer text-ink' : 'opacity-65 cursor-not-allowed text-ink-muted'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={!canPreselect}
                            checked={canPreselect && Boolean(grantEditorOnApprove[selected.id])}
                            onChange={(e) =>
                              setGrantEditorOnApprove((prev) => ({
                                ...prev,
                                [selected.id]: e.target.checked,
                              }))
                            }
                            className="mt-0.5 accent-[var(--brand-accent)]"
                          />
                          <span>
                            عند الضغط على «قبول»، منح دور <strong>محرر (editor)</strong> للحساب
                            المطابق في قاعدة البيانات (خاص بالمؤسس فقط).
                          </span>
                        </label>
                        {!verified && (
                          <button
                            type="button"
                            disabled={busyId === selected.id}
                            onClick={() => handleLookupAccount(selected)}
                            className="text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                          >
                            تحقق من الحساب المطابق بالبريد الإلكتروني أولاً
                          </button>
                        )}
                        {verified && verified.mismatch && (
                          <p className="text-[11px] text-red-700 dark:text-red-400 leading-relaxed">
                            {verified.message}
                          </p>
                        )}
                        {verified && !verified.found && !verified.mismatch && (
                          <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                            {verified.message}
                          </p>
                        )}
                        {verified && verified.found && !verified.mismatch && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 leading-relaxed">
                            الحساب المطابق: <strong>{verified.full_name}</strong> ·{' '}
                            <span dir="ltr">{selected.email}</span> · الدور الحالي:{' '}
                            <strong>{roleLabel(verified.current_role)}</strong>
                            {verified.user_id ? (
                              <span dir="ltr" className="text-ink-muted mr-1.5">
                                ({verified.user_id.slice(0, 10)}…)
                              </span>
                            ) : null}
                          </p>
                        )}
                      </div>
                    );
                  })()}
              </div>

              {/* Status Action Buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === selected.id}
                  onClick={() => handleStatusChange(selected, 'under_review')}
                  className="ios-tap px-4 py-2 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Clock className="w-3.5 h-3.5" /> بدء المراجعة
                </button>
                <button
                  type="button"
                  disabled={busyId === selected.id}
                  onClick={() => handleStatusChange(selected, 'needs_info')}
                  className="ios-tap px-4 py-2 rounded-full bg-orange-500/15 text-orange-800 dark:text-orange-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ShieldAlert className="w-3.5 h-3.5" /> طلب معلومات إضافية
                </button>
                {selected.application_type === 'poet' ? (
                  <>
                    {selected.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={busyId === selected.id}
                        onClick={() => {
                          onConfirm({
                            title: `اعتماد ملف الشاعر «${selected.full_name}»؟`,
                            description:
                              'سيتم إنشاء أو ربط ملف الشاعر في موسوعة الشعراء، ومنحه شارة توثيق الشعراء المعتمدة، وإرسال إشعار بالقبول إلى حسابه.',
                            confirmLabel: 'تأكيد الاعتماد وإنشاء الملف',
                            onConfirm: async () => {
                              setBusyId(selected.id);
                              try {
                                const note = (
                                  applicantMessages[selected.id] ??
                                  notes[selected.id] ??
                                  ''
                                ).trim();
                                const res = await reviewPoetApplication(
                                  selected.id,
                                  'approved',
                                  note || undefined
                                );
                                if (!res.ok) {
                                  toast(res.error || 'تعذّر اعتماد طلب الشاعر.', 'error');
                                  return;
                                }
                                toast(
                                  'تم اعتماد ملف الشاعر ومنحه شارة التوثيق وإشعار المتقدم.',
                                  'success'
                                );
                                await onRefresh();
                              } catch (err) {
                                toast(
                                  formatSupabaseError(err, 'تعذّر اعتماد طلب الشاعر.'),
                                  'error'
                                );
                              } finally {
                                setBusyId(null);
                              }
                            },
                          });
                        }}
                        className="ios-tap px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <UserPlus className="w-3.5 h-3.5" /> اعتماد الشاعر ومنح الشارة
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === selected.id}
                      onClick={() => {
                        onConfirm({
                          title: `رفض طلب الشاعر «${selected.full_name}»؟`,
                          description:
                            'سيُحدَّث الطلب إلى «مرفوض» وسيصل للمتقدم إشعار بالقرار مع الملاحظة الاختيارية إن وُجدت.',
                          confirmLabel: 'تأكيد الرفض',
                          destructive: true,
                          onConfirm: async () => {
                            setBusyId(selected.id);
                            try {
                              const note = (
                                applicantMessages[selected.id] ??
                                notes[selected.id] ??
                                ''
                              ).trim();
                              const res = await reviewPoetApplication(
                                selected.id,
                                'rejected',
                                note || undefined
                              );
                              if (!res.ok) {
                                toast(res.error || 'تعذّر رفض طلب الشاعر.', 'error');
                                return;
                              }
                              toast('تم تحديث طلب الشاعر إلى مرفوض وإشعار المتقدم.', 'info');
                              await onRefresh();
                            } catch (err) {
                              toast(
                                formatSupabaseError(err, 'تعذّر رفض طلب الشاعر.'),
                                'error'
                              );
                            } finally {
                              setBusyId(null);
                            }
                          },
                        });
                      }}
                      className="ios-tap px-4 py-2 rounded-full bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" /> رفض
                    </button>
                  </>
                ) : (selected.application_type ?? 'writer') === 'writer' &&
                  selected.status !== 'approved' ? (
                  <>
                    <button
                      type="button"
                      disabled={busyId === selected.id}
                      onClick={() => handleApproveAndGrantWriter(selected)}
                      className="ios-tap px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> قبول الطلب وتفعيل الكاتب
                    </button>
                    <button
                      type="button"
                      disabled={busyId === selected.id}
                      onClick={() => handleStatusChange(selected, 'approved')}
                      className="ios-tap px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> قبول فقط
                    </button>
                    <button
                      type="button"
                      disabled={busyId === selected.id}
                      onClick={() => handleStatusChange(selected, 'rejected')}
                      className="ios-tap px-4 py-2 rounded-full bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" /> رفض
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busyId === selected.id}
                      onClick={() => handleStatusChange(selected, 'approved')}
                      className="ios-tap px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> قبول
                    </button>
                    <button
                      type="button"
                      disabled={busyId === selected.id}
                      onClick={() => handleStatusChange(selected, 'rejected')}
                      className="ios-tap px-4 py-2 rounded-full bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" /> رفض
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={busyId === selected.id}
                  onClick={() => handleStatusChange(selected, 'archived')}
                  className="ios-tap px-4 py-2 rounded-full bg-surface-subtle text-ink-secondary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Archive className="w-3.5 h-3.5" /> أرشفة
                </button>
              </div>

              {/* Post-Approval Safe Account Linking */}
              {selected.status === 'approved' && (
                <div className="p-4 rounded-2xl bg-surface-subtle hairline space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-ink">
                      خطوات ما بعد القبول ({applicationTypeLabel(selected.application_type)})
                    </h4>
                    <button
                      type="button"
                      disabled={busyId === selected.id}
                      onClick={() => handleLookupAccount(selected)}
                      className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                    >
                      فحص وجود حساب بالبريد
                    </button>
                  </div>

                  {lookupResult[selected.id] && (
                    <div
                      className={`text-xs leading-relaxed p-3 rounded-xl bg-canvas ${
                        lookupResult[selected.id].mismatch
                          ? 'text-red-700 dark:text-red-400'
                          : lookupResult[selected.id].found
                          ? 'text-ink-secondary'
                          : 'text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {lookupResult[selected.id].mismatch ? (
                        <p>{lookupResult[selected.id].message}</p>
                      ) : lookupResult[selected.id].found ? (
                        <p>
                          حساب مطابق ومتحقَّق منه:{' '}
                          <strong className="text-ink">{lookupResult[selected.id].full_name}</strong>{' '}
                          · الدور الفعلي في <code>user_roles</code>:{' '}
                          <strong className="text-ink">
                            {roleLabel(lookupResult[selected.id].current_role)}
                          </strong>{' '}
                          <span dir="ltr" className="text-ink-muted">
                            ({lookupResult[selected.id].current_role} ·{' '}
                            {lookupResult[selected.id].user_id?.slice(0, 10)}…)
                          </span>
                        </p>
                      ) : (
                        <p>
                          {lookupResult[selected.id].message ||
                            'لا يوجد حساب مسجل بهذا البريد الإلكتروني حتى الآن. لا تنشئ حساباً بكلمة مرور افتراضية؛ اطلب من المتقدم التسجيل عبر /auth بنفس البريد.'}
                        </p>
                      )}
                    </div>
                  )}

                  {(selected.application_type ?? 'writer') === 'writer' && (
                    <div className="space-y-2">
                      <p className="text-xs text-ink-muted leading-relaxed">
                        {selected.linked_author_id
                          ? 'تم ربط هذا الطلب بملف كاتب في النظام مسبقاً.'
                          : 'عند التفعيل يُمنح المستخدم دور «كاتب مساهم» (contributor) فقط عند وجود حساب، ويُنشأ له ملف كاتب غير مكرر دون نشر أي مقال تلقائياً.'}
                      </p>
                      <button
                        type="button"
                        disabled={busyId === selected.id}
                        onClick={() => handleGrantWriter(selected)}
                        className="ios-tap px-5 py-2 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>
                          {selected.linked_author_id
                            ? 'تحديث ربط حساب الكاتب'
                            : 'ربط الحساب ومنح صفة كاتب مساهم'}
                        </span>
                      </button>
                    </div>
                  )}

                  {selected.application_type === 'editor' && (() => {
                    const verified = lookupResult[selected.id];
                    const alreadyEditor = verified?.found && verified.current_role === 'editor';
                    const alreadyHigher =
                      verified?.found &&
                      (verified.current_role === 'editor_in_chief' ||
                        verified.current_role === 'founder');
                    const canGrantNow =
                      currentRole === 'founder' &&
                      !alreadyEditor &&
                      !alreadyHigher &&
                      !verified?.mismatch &&
                      Boolean(verified?.found && verified.user_id && verified.user_id !== currentUserId);

                    return (
                      <div className="space-y-2.5">
                        {alreadyEditor ? (
                          <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold leading-relaxed">
                            ✓ تم التحقق من قاعدة البيانات: هذا الحساب يملك دور «محرر» (editor) حالياً.
                          </p>
                        ) : alreadyHigher ? (
                          <p className="text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                            هذا الحساب يملك صلاحية أعلى من المحرر بالفعل ({roleLabel(verified?.current_role)}).
                          </p>
                        ) : (
                          <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                            تنبيه أمني: قبول طلب المحرر وحده لا يمنح دور <code>editor</code> تلقائياً.
                            منح دور المحرر إجراء صريح ومؤكَّد يملكه المؤسس فقط بعد التحقق من تطابق
                            البريد الإلكتروني مع الحساب الفعلي.
                          </p>
                        )}
                        {currentRole === 'founder' && (
                          <div className="flex flex-wrap items-center gap-2">
                            {canGrantNow && (
                              <button
                                type="button"
                                disabled={busyId === selected.id}
                                onClick={() => handleGrantEditor(selected)}
                                className="ios-tap px-5 py-2 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>منح دور محرر (editor) لهذا الحساب</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenUsersTab(verified?.user_id)}
                              className="ios-tap px-4 py-2 rounded-full bg-surface text-xs font-semibold text-ink hairline cursor-pointer"
                            >
                              الانتقال إلى إدارة المستخدمين والأدوار
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {selected.application_type === 'volunteer' && (
                    <div className="space-y-2">
                      <p className="text-xs text-ink-muted leading-relaxed">
                        الحالة الحالية:{' '}
                        <strong className="text-ink">
                          {volunteerStatusLabel(selected.volunteer_role_status)}
                        </strong>{' '}
                        · المجال: {selected.specialty}. لا تُمنح أي صلاحيات إدارية أو تحريرية للمتطوع
                        تلقائياً.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === selected.id}
                          onClick={() => handleVolunteerToggle(selected, 'active')}
                          className="ios-tap px-4 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          تفعيل كمتطوع نشط
                        </button>
                        <button
                          type="button"
                          disabled={busyId === selected.id}
                          onClick={() => handleVolunteerToggle(selected, 'inactive')}
                          className="ios-tap px-4 py-1.5 rounded-full bg-surface text-ink-secondary hairline text-xs font-medium cursor-pointer"
                        >
                          تعيين غير نشط
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Email Communication Log for this Submission */}
              <div className="space-y-2.5 pt-3 hairline-t">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-ink-muted inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" />
                    <span>سجل المراسلات البريدية ({selectedEmailLogs.length})</span>
                  </h4>
                </div>
                {selectedEmailLogs.length === 0 ? (
                  <p className="text-[11px] text-ink-muted bg-canvas px-3.5 py-2.5 rounded-xl">
                    {emailMigrationMissing
                      ? 'سجل المراسلات غير مفعّل بعد (يتطلب تطبيق الهجرة 010 في Supabase).'
                      : 'لم تُرسل أي رسالة بريدية تلقائية لهذا الطلب بعد.'}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {selectedEmailLogs.map((row) => (
                      <li
                        key={row.id}
                        className="bg-canvas px-3.5 py-3 rounded-xl space-y-1.5 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="font-bold text-ink truncate">{row.subject}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                EMAIL_STATUS_BADGE_CLASS[row.status]
                              }`}
                            >
                              {submissionEmailStatusLabel(row.status)}
                            </span>
                          </div>
                          <span className="text-ink-muted shrink-0">
                            {formatArabicDate(row.sent_at ?? row.created_at)}
                          </span>
                        </div>
                        <p className="text-ink-secondary">
                          الحالة المسبِّبة: <strong>{submissionStatusLabel(row.new_status)}</strong> ·
                          المحاولات: {row.attempt_count}
                        </p>
                        {row.status === 'failed' && row.error_message && (
                          <p className="text-red-700 dark:text-red-400 leading-relaxed">
                            سبب الفشل: {row.error_message}
                          </p>
                        )}
                        {row.status === 'failed' && (
                          <button
                            type="button"
                            disabled={busyId === selected.id}
                            onClick={() => handleRetryEmail(selected, row)}
                            className="ios-tap mt-1 px-3 py-1.5 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>إعادة إرسال الرسالة</span>
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Audit History for this Submission */}
              {selectedLogs.length > 0 && (
                <div className="space-y-2 pt-3 hairline-t">
                  <h4 className="text-xs font-semibold text-ink-muted">سجل تغييرات هذا الطلب</h4>
                  <ul className="space-y-1.5 text-[11px] text-ink-secondary">
                    {selectedLogs.slice(0, 8).map((log) => (
                      <li
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 bg-canvas px-3 py-2 rounded-lg"
                      >
                        <span>
                          {auditActionLabel(log.action)}
                          {log.details?.to_status
                            ? ` → ${submissionStatusLabel(
                                log.details.to_status as SubmissionStatus
                              )}`
                            : ''}
                        </span>
                        <span className="text-ink-muted">{formatArabicDate(log.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
