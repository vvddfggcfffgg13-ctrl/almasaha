import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Lock,
  Search,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  lookupProfileByEmail,
  revokeUserRoleAndVerification,
  updateUserRestriction,
  updateUserRole,
} from '../../services/adminService';
import { useToast } from '../../contexts/ToastContext';
import { formatSupabaseError } from '../../lib/supabase';
import { formatArabicDate, roleLabel } from '../../lib/utils';
import { EmptyState } from '../ui/EmptyState';
import type { AppRole, Profile } from '../../types/database';

interface UsersManagerProps {
  users: Profile[];
  currentUserId: string;
  currentRole: AppRole;
  initialUserId?: string | null;
  onRefresh: () => Promise<void>;
  onConfirm: (config: {
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  }) => void;
}

const ROLE_BADGE_CLASS: Record<AppRole, string> = {
  founder: 'bg-purple-500/15 text-purple-800 dark:text-purple-300',
  editor_in_chief: 'bg-accent-soft text-accent',
  editor: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  contributor: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  reader: 'bg-surface-subtle text-ink-secondary',
};

const ASSIGNABLE_ROLES: AppRole[] = ['reader', 'contributor', 'editor', 'editor_in_chief'];

export function UsersManager({
  users,
  currentUserId,
  currentRole,
  initialUserId,
  onRefresh,
  onConfirm,
}: UsersManagerProps) {
  const { toast } = useToast();
  const detailRef = useRef<HTMLDivElement>(null);
  const appliedInitialUserRef = useRef<string | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all');
  const [emailQuery, setEmailQuery] = useState('');
  const [emailLookupBusy, setEmailLookupBusy] = useState(false);
  const [emailLookupFeedback, setEmailLookupFeedback] = useState<{
    kind: 'success' | 'warning' | 'error';
    text: string;
    email?: string;
    userId?: string;
  } | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(
    initialUserId ?? users[0]?.id ?? null
  );
  const [draftRole, setDraftRole] = useState<AppRole>('reader');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  const counts = useMemo(() => {
    const byRole: Record<AppRole, number> = {
      founder: 0,
      editor_in_chief: 0,
      editor: 0,
      contributor: 0,
      reader: 0,
    };
    for (const u of users) {
      const r = u.role ?? 'reader';
      byRole[r] = (byRole[r] ?? 0) + 1;
    }
    return byRole;
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const r = u.role ?? 'reader';
      if (roleFilter !== 'all' && r !== roleFilter) return false;
      if (!q) return true;
      return (
        (u.full_name ?? '').toLowerCase().includes(q) ||
        (u.username ?? '').toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        roleLabel(r).toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  // Select an explicitly requested user (e.g., redirected from join submissions)
  useEffect(() => {
    if (
      initialUserId &&
      appliedInitialUserRef.current !== initialUserId &&
      users.some((u) => u.id === initialUserId)
    ) {
      appliedInitialUserRef.current = initialUserId;
      setSelectedUserId(initialUserId);
      setRoleFilter('all');
      setSearch('');
      setMobileShowDetail(true);
    }
  }, [initialUserId, users]);

  // Keep a valid selectedUser even after refresh or filtering
  useEffect(() => {
    if (users.length === 0) {
      setSelectedUserId(null);
      return;
    }
    if (!selectedUserId || !users.some((u) => u.id === selectedUserId)) {
      setSelectedUserId(filtered[0]?.id ?? users[0].id);
    }
  }, [users, filtered, selectedUserId]);

  const selectedUser = useMemo(
    () =>
      filtered.find((u) => u.id === selectedUserId) ??
      users.find((u) => u.id === selectedUserId) ??
      filtered[0] ??
      null,
    [filtered, users, selectedUserId]
  );

  // Sync role dropdown whenever the selected user or their persisted role changes
  useEffect(() => {
    setDraftRole(selectedUser?.role ?? 'reader');
    setErrorMsg('');
  }, [selectedUser?.id, selectedUser?.role]);

  const handleSelectUser = (userItem: Profile) => {
    setSelectedUserId(userItem.id);
    setDraftRole(userItem.role ?? 'reader');
    setErrorMsg('');
    setMobileShowDetail(true);
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setTimeout(() => {
        detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      toast('تعذّر نسخ المعرّف.', 'error');
    }
  };

  const isFounderActor = currentRole === 'founder';
  const targetRole: AppRole = selectedUser?.role ?? 'reader';
  const isSelf = selectedUser?.id === currentUserId;
  const isTargetFounder = targetRole === 'founder';
  const canChangeRole = Boolean(selectedUser && isFounderActor && !isSelf && !isTargetFounder);
  const roleDirty = canChangeRole && draftRole !== targetRole;

  const handleEmailLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = emailQuery.trim().toLowerCase();
    if (!trimmed || emailLookupBusy) return;
    setEmailLookupBusy(true);
    setEmailLookupFeedback(null);
    try {
      const match = await lookupProfileByEmail(trimmed);
      if (!match) {
        setEmailLookupFeedback({
          kind: 'warning',
          text: `لا يوجد حساب مسجّل بالبريد الإلكتروني (${trimmed}) في قاعدة البيانات.`,
        });
        toast('لا يوجد حساب مطابق لهذا البريد الإلكتروني.', 'info');
        return;
      }
      setSearch('');
      setRoleFilter('all');
      setSelectedUserId(match.user_id);
      setDraftRole(match.current_role);
      setMobileShowDetail(true);
      setEmailLookupFeedback({
        kind: 'success',
        text: `تم العثور على الحساب المطابق وتحديده: ${match.full_name || trimmed} — الدور المسجّل حالياً: ${roleLabel(match.current_role)} (${match.current_role}).`,
        email: trimmed,
        userId: match.user_id,
      });
      toast(`تم تحديد الحساب المطابق لـ ${trimmed}`, 'success');
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر البحث عن الحساب بالبريد الإلكتروني.');
      setEmailLookupFeedback({ kind: 'error', text: msg });
      toast(msg, 'error');
    } finally {
      setEmailLookupBusy(false);
    }
  };

  const handleSaveRole = () => {
    if (!selectedUser || !canChangeRole || !roleDirty || busy) return;
    setErrorMsg('');
    const requestedRole = draftRole;
    const verifiedEmailNote =
      emailLookupFeedback?.userId === selectedUser.id && emailLookupFeedback.email
        ? `\nالبريد المتحقَّق منه: ${emailLookupFeedback.email}`
        : '';

    onConfirm({
      title: `تغيير دور «${selectedUser.full_name || 'عضو المساحة'}»؟`,
      description: `سيتم تحديث الدور في قاعدة البيانات من «${roleLabel(targetRole)}» إلى «${roleLabel(
        requestedRole
      )}» للحساب (${selectedUser.id.slice(0, 13)}…).${verifiedEmailNote}\nهذا الإجراء مستقل تماماً عن طلبات الانضمام ولن يغيّر حالة أي طلب أو يرسل بريد قبول.`,
      confirmLabel: 'تأكيد حفظ الدور',
      destructive: requestedRole === 'editor_in_chief' || targetRole === 'editor_in_chief',
      onConfirm: async () => {
        setBusy(true);
        setErrorMsg('');
        try {
          const verified = await updateUserRole(
            selectedUser.id,
            requestedRole,
            currentUserId,
            targetRole
          );
          toast(
            `تم تأكيد حفظ دور «${roleLabel(verified.toRole)}» (${verified.toRole}) في قاعدة البيانات للحساب «${selectedUser.full_name || 'العضو'}».`,
            'success'
          );
          await onRefresh();
          if (emailLookupFeedback?.userId === verified.userId) {
            setEmailLookupFeedback({
              kind: 'success',
              email: emailLookupFeedback.email,
              userId: verified.userId,
              text: `تم التحقق من تحديث دور (${emailLookupFeedback.email}) في قاعدة البيانات إلى: ${roleLabel(verified.toRole)} (${verified.toRole}).`,
            });
          }
        } catch (err) {
          const msg = formatSupabaseError(err, 'تعذّر تحديث دور المستخدم.');
          setErrorMsg(msg);
          toast(msg, 'error');
          throw err;
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleRevokeRoleAndVerification = () => {
    if (!selectedUser || !canChangeRole || busy) return;
    setErrorMsg('');
    onConfirm({
      title: `سحب الدور والتوثيق من «${selectedUser.full_name || 'عضو المساحة'}»؟`,
      description:
        `سيتم فوراً:\n` +
        `• إزالة الدور الحالي «${roleLabel(targetRole)}» وإعادة الحساب إلى «قارئ / عضو».\n` +
        `• إلغاء شارة التوثيق المرتبطة بالحساب (الملف الشخصي، الكاتب، أو الشاعر المملوك).\n` +
        `• إنهاء الجلسات النشطة المرتبطة بالصلاحيات السابقة وتسجيل العملية في سجل الإدارة.\n` +
        `• لن يتم حذف حساب المستخدم أو أي من منشوراته.`,
      confirmLabel: 'تأكيد سحب الدور والتوثيق',
      destructive: true,
      onConfirm: async () => {
        setBusy(true);
        setErrorMsg('');
        try {
          const result = await revokeUserRoleAndVerification(
            selectedUser.id,
            currentUserId,
            targetRole,
            'سحب الدور والتوثيق بواسطة المسؤول الأعلى'
          );
          setDraftRole('reader');
          toast(
            `تم سحب الدور والتوثيق من «${selectedUser.full_name || 'العضو'}» وإعادته إلى قارئ (شارات أُلغيت: ${result.revokedBadges}).`,
            'success'
          );
          await onRefresh();
        } catch (err) {
          const msg = formatSupabaseError(err, 'تعذّر سحب الدور والتوثيق.');
          setErrorMsg(msg);
          toast(msg, 'error');
          throw err;
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleToggleRestriction = async () => {
    if (!selectedUser || isSelf || busy) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await updateUserRestriction(
        selectedUser.id,
        { is_restricted: !selectedUser.is_restricted },
        currentUserId
      );
      toast(
        selectedUser.is_restricted ? 'تم فك تقييد المستخدم.' : 'تم تقييد المستخدم بنجاح.',
        'success'
      );
      await onRefresh();
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر تحديث حالة التقييد.');
      setErrorMsg(msg);
      toast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBan = () => {
    if (!selectedUser || isSelf || busy) return;
    onConfirm({
      title: selectedUser.is_banned
        ? `إلغاء حظر «${selectedUser.full_name || 'العضو'}»؟`
        : `حظر «${selectedUser.full_name || 'العضو'}»؟`,
      description: selectedUser.is_banned
        ? 'سيتمكن المستخدم من التفاعل مجدداً.'
        : 'سيُمنع هذا المستخدم من التعليق أو إرسال المساهمات.',
      confirmLabel: selectedUser.is_banned ? 'إلغاء الحظر' : 'تأكيد الحظر',
      destructive: !selectedUser.is_banned,
      onConfirm: async () => {
        setBusy(true);
        setErrorMsg('');
        try {
          await updateUserRestriction(
            selectedUser.id,
            { is_banned: !selectedUser.is_banned },
            currentUserId
          );
          toast(selectedUser.is_banned ? 'أُلغي الحظر.' : 'تم حظر المستخدم.', 'success');
          await onRefresh();
        } catch (err) {
          const msg = formatSupabaseError(err, 'تعذّر تحديث حالة الحظر.');
          setErrorMsg(msg);
          toast(msg, 'error');
          throw err;
        } finally {
          setBusy(false);
        }
      },
    });
  };

  if (users.length === 0) {
    return (
      <EmptyState
        icon={<Users className="w-7 h-7" />}
        title="لا يوجد مستخدمون لعرضهم"
        description="عندما يسجّل أعضاء جدد في مجلة المساحة ستظهر حساباتهم هنا."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">المستخدمون والأدوار ({users.length})</h2>
          <p className="text-xs text-ink-muted">
            اختر أي مستخدم من القائمة لعرض تفاصيله وتغيير دوره (تغيير الأدوار يقتصر على المؤسس فقط).
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-800 dark:text-purple-300 font-medium">
            المؤسس: {counts.founder}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-accent-soft text-accent font-medium">
            رئيس تحرير: {counts.editor_in_chief}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-700 dark:text-sky-300 font-medium">
            محرر: {counts.editor}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium">
            كاتب مساهم: {counts.contributor}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-surface-subtle text-ink-secondary font-medium">
            قارئ: {counts.reader}
          </span>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="ios-card p-4 space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو اسم المستخدم أو الدور..."
              className="w-full min-h-[42px] pr-9 pl-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | AppRole)}
            aria-label="تصفية حسب الدور"
            className="min-h-[42px] px-3 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
          >
            <option value="all">جميع الأدوار</option>
            <option value="founder">المؤسس</option>
            <option value="editor_in_chief">رئيس التحرير</option>
            <option value="editor">محرر</option>
            <option value="contributor">كاتب مساهم</option>
            <option value="reader">قارئ / عضو</option>
          </select>
        </div>

        {/* Exact Email Verification Lookup */}
        {isFounderActor && (
          <form onSubmit={handleEmailLookup} className="pt-3 hairline-t flex flex-wrap gap-2 items-center">
            <input
              type="email"
              dir="ltr"
              value={emailQuery}
              onChange={(e) => setEmailQuery(e.target.value)}
              placeholder="البحث والتحقق بالبريد الإلكتروني الدقيق (name@example.com)"
              className="flex-1 min-w-[220px] min-h-[40px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={!emailQuery.trim() || emailLookupBusy}
              className="ios-tap px-4 min-h-[40px] rounded-full bg-surface-subtle hover:bg-line text-xs font-semibold text-ink cursor-pointer disabled:opacity-50"
            >
              {emailLookupBusy ? 'جارٍ التحقق...' : 'البحث والتحقق بالبريد الإلكتروني'}
            </button>
            {emailLookupFeedback && (
              <p
                role="status"
                className={`w-full text-[11px] leading-relaxed ${
                  emailLookupFeedback.kind === 'success'
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : emailLookupFeedback.kind === 'warning'
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {emailLookupFeedback.text}
              </p>
            )}
          </form>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="ios-card p-8 text-center text-sm text-ink-muted">
          لا يوجد مستخدمون مطابقون لخيارات البحث الحالية.
        </div>
      ) : (
        <div className="grid xl:grid-cols-12 gap-5 items-start">
          {/* Selectable Users List */}
          <div
            className={`xl:col-span-5 ios-card divide-y divide-[var(--border-hairline)] overflow-hidden max-h-[640px] overflow-y-auto ${
              mobileShowDetail ? 'hidden xl:block' : 'block'
            }`}
            role="listbox"
            aria-label="قائمة المستخدمين"
          >
            {filtered.map((u) => {
              const r: AppRole = u.role ?? 'reader';
              const active = selectedUser?.id === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => handleSelectUser(u)}
                  className={`relative z-0 w-full text-right p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    active
                      ? 'bg-accent-soft ring-2 ring-inset ring-accent/50'
                      : 'hover:bg-surface-subtle/60 active:bg-surface-subtle'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {u.avatar_url ? (
                      <img
                        src={u.avatar_url}
                        alt=""
                        className="w-10 h-10 rounded-full object-cover shrink-0 bg-surface-subtle"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-surface-subtle text-ink font-bold text-sm flex items-center justify-center shrink-0">
                        {(u.full_name || 'ع').trim().slice(0, 1)}
                      </div>
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-bold text-ink truncate">
                        {u.full_name || 'عضو المساحة'}
                        {u.id === currentUserId ? (
                          <span className="text-[10px] font-medium text-accent mr-1.5">(أنت)</span>
                        ) : null}
                      </p>
                      <p className="text-[11px] text-ink-muted truncate">
                        {u.username ? `@${u.username}` : 'بدون اسم مستخدم'}
                        {u.is_banned ? ' · محظور' : u.is_restricted ? ' · مقيّد' : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0 ${ROLE_BADGE_CLASS[r]}`}
                  >
                    {roleLabel(r)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected User Detail & Role Editor */}
          {selectedUser && (
            <div
              ref={detailRef}
              className={`xl:col-span-7 ios-card-lg p-5 sm:p-6 space-y-5 ${
                mobileShowDetail ? 'block' : 'hidden xl:block'
              }`}
            >
              {/* Mobile Back Button */}
              <button
                type="button"
                onClick={() => setMobileShowDetail(false)}
                className="xl:hidden inline-flex items-center gap-1.5 text-xs font-semibold text-accent cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة إلى قائمة المستخدمين</span>
              </button>

              {/* Profile Summary */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 hairline-b">
                <div className="flex items-center gap-3.5 min-w-0">
                  {selectedUser.avatar_url ? (
                    <img
                      src={selectedUser.avatar_url}
                      alt=""
                      className="w-14 h-14 rounded-2xl object-cover shrink-0 bg-surface-subtle"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-2xl bg-accent-soft text-accent font-bold text-xl flex items-center justify-center shrink-0">
                      {(selectedUser.full_name || 'ع').trim().slice(0, 1)}
                    </div>
                  )}
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-lg font-bold text-ink truncate">
                      {selectedUser.full_name || 'عضو المساحة'}
                    </h3>
                    <p className="text-xs text-ink-muted">
                      {selectedUser.username ? `@${selectedUser.username}` : 'بدون اسم مستخدم'} · انضم{' '}
                      {formatArabicDate(selectedUser.created_at)}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopyId(selectedUser.id)}
                      className="inline-flex items-center gap-1 text-[11px] text-ink-muted hover:text-accent cursor-pointer"
                      dir="ltr"
                    >
                      {copiedId ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      <span className="font-mono">{selectedUser.id.slice(0, 13)}…</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${ROLE_BADGE_CLASS[targetRole]}`}
                  >
                    {roleLabel(targetRole)}
                  </span>
                  {selectedUser.is_banned && (
                    <span className="px-2.5 py-1 rounded-full bg-red-500/15 text-red-700 dark:text-red-400 text-[11px] font-semibold">
                      محظور
                    </span>
                  )}
                  {!selectedUser.is_banned && selectedUser.is_restricted && (
                    <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-semibold">
                      مقيّد
                    </span>
                  )}
                </div>
              </div>

              {selectedUser.bio && (
                <div className="space-y-1">
                  <h4 className="text-xs font-semibold text-ink-muted">النبذة</h4>
                  <p className="text-xs text-ink-secondary leading-relaxed bg-canvas p-3.5 rounded-xl">
                    {selectedUser.bio}
                  </p>
                </div>
              )}

              {/* Role Management Section */}
              <div className="p-4 sm:p-5 rounded-2xl bg-surface-subtle hairline space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-accent shrink-0" />
                  <h4 className="text-sm font-bold text-ink">إدارة الدور والصلاحيات</h4>
                </div>

                <div className="text-xs text-ink-secondary">
                  الدور الحالي: <strong className="text-ink">{roleLabel(targetRole)}</strong>
                  <span className="text-ink-muted mr-1.5" dir="ltr">
                    ({targetRole})
                  </span>
                </div>

                {!isFounderActor ? (
                  <div className="flex items-start gap-2 text-xs text-ink-muted bg-canvas p-3.5 rounded-xl">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      تعديل أدوار المستخدمين يقتصر على حساب المؤسس فقط، ويُتحقق منه في قاعدة البيانات.
                    </p>
                  </div>
                ) : isSelf ? (
                  <div className="flex items-start gap-2 text-xs text-ink-muted bg-canvas p-3.5 rounded-xl">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      لا يمكن تعديل دور حسابك الشخصي من هذه الشاشة حمايةً لصلاحيات الإدارة.
                    </p>
                  </div>
                ) : isTargetFounder ? (
                  <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-500/10 p-3.5 rounded-xl">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      دور المؤسس محمي ولا يمكن إزالته أو نقل ملكية التأسيس عبر هذه الشاشة. يتطلب ذلك
                      إجراءً مستقلاً ومصرّحاً به.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="user-role-select"
                        className="text-xs font-medium text-ink-secondary block"
                      >
                        اختر الدور الجديد
                      </label>
                      <select
                        id="user-role-select"
                        value={draftRole}
                        disabled={busy}
                        onChange={(e) => {
                          setDraftRole(e.target.value as AppRole);
                          setErrorMsg('');
                        }}
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {roleLabel(r)} ({r})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={!roleDirty || busy}
                        onClick={handleSaveRole}
                        className="ios-tap px-6 min-h-[42px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <UserCheck className="w-4 h-4" />
                        <span>{busy ? 'جارٍ الحفظ...' : 'حفظ الدور الجديد'}</span>
                      </button>
                      {roleDirty && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDraftRole(targetRole)}
                          className="text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
                        >
                          إلغاء الاختيار
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleRevokeRoleAndVerification}
                        className="ios-tap px-5 min-h-[42px] rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <ShieldOff className="w-4 h-4" />
                        <span>سحب الدور والتوثيق</span>
                      </button>
                    </div>

                    <p className="text-[11px] text-ink-muted leading-relaxed">
                      ملاحظة: تغيير الدور إجراء مستقل تماماً عن طلبات الانضمام؛ يُحفظ حصراً عبر الدالة
                      الآمنة في <code>user_roles</code> ويُتحقق منه مباشرة من قاعدة البيانات. إذا كان
                      المستخدم مسجّلاً الدخول حالياً ستنعكس صلاحياته الجديدة تلقائياً عند العودة إلى
                      تبويب الموقع أو تحديث الصفحة أو إعادة الجلسة.
                    </p>
                  </div>
                )}

                {errorMsg && (
                  <p role="alert" className="text-xs text-red-700 dark:text-red-400 leading-relaxed">
                    {errorMsg}
                  </p>
                )}
              </div>

              {/* Moderation Controls */}
              {!isSelf && (
                <div className="pt-3 hairline-t space-y-2.5">
                  <h4 className="text-xs font-semibold text-ink-muted">إجراءات إشرافية على الحساب</h4>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleToggleRestriction}
                      className="ios-tap px-4 min-h-[40px] rounded-full bg-surface-subtle hover:bg-line text-xs font-semibold text-ink cursor-pointer disabled:opacity-50"
                    >
                      {selectedUser.is_restricted ? 'فك التقييد' : 'تقييد الحساب'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleToggleBan}
                      className={`ios-tap px-4 min-h-[40px] rounded-full text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                        selectedUser.is_banned
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-red-500/10 text-red-600 dark:text-red-400'
                      }`}
                    >
                      {selectedUser.is_banned ? 'إلغاء الحظر' : 'حظر المستخدم'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
