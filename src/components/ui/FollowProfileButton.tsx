import React, { useEffect, useState } from 'react';
import { UserCheck, UserPlus, Loader2 } from 'lucide-react';
import {
  fetchFollowSummary,
  toggleProfileFollow,
  type FollowTargetType,
} from '../../services/platformService';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

interface FollowProfileButtonProps {
  targetType: FollowTargetType;
  targetId: string;
  targetName?: string;
  initialFollowing?: boolean;
  initialCount?: number;
  compact?: boolean;
  onChange?: (state: { following: boolean; followerCount: number }) => void;
}

export const FollowProfileButton: React.FC<FollowProfileButtonProps> = ({
  targetType,
  targetId,
  targetName,
  initialFollowing,
  initialCount,
  compact = false,
  onChange,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [following, setFollowing] = useState(Boolean(initialFollowing));
  const [count, setCount] = useState<number>(initialCount ?? 0);
  const [loading, setLoading] = useState(false);
  const [schemaReady, setSchemaReady] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!targetId) return;
    fetchFollowSummary(targetType, [targetId])
      .then((res) => {
        if (!active) return;
        setSchemaReady(res.schemaReady !== false);
        setCount(res.counts?.[targetId] ?? 0);
        setFollowing(Boolean(res.following?.includes(targetId)));
      })
      .catch(() => {
        if (!active) return;
      });
    return () => {
      active = false;
    };
  }, [targetType, targetId, user?.id]);

  const handleToggle = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    if (loading || !targetId) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await toggleProfileFollow(targetType, targetId);
      if (!res.ok) {
        setNotice(res.error || 'تعذّر تحديث حالة المتابعة حالياً، يرجى المحاولة لاحقاً.');
        return;
      }
      const nextFollowing = Boolean(res.following);
      const nextCount =
        typeof res.followerCount === 'number'
          ? res.followerCount
          : Math.max(0, count + (nextFollowing === following ? 0 : nextFollowing ? 1 : -1));
      setFollowing(nextFollowing);
      setCount(nextCount);
      onChange?.({ following: nextFollowing, followerCount: nextCount });
    } catch {
      setNotice('تعذّر إتمام عملية المتابعة حالياً. تحقق من الاتصال ثم حاول مجدداً.');
    } finally {
      setLoading(false);
    }
  };

  if (targetType === 'profile' && user?.id === targetId) {
    return null;
  }

  if (!schemaReady && targetType !== 'author' && count === 0) {
    return (
      <div className="inline-flex flex-col items-start gap-1">
        <button
          type="button"
          onClick={() =>
            setNotice(
              targetType === 'profile'
                ? 'ميزة متابعة الحسابات الشخصية بانتظار تطبيق تحديث قاعدة البيانات (021).'
                : 'ميزة متابعة هذا الملف بانتظار تفعيل تحديث قاعدة البيانات (019).'
            )
          }
          className={`inline-flex items-center gap-2 rounded-full border border-hairline bg-surface text-ink-secondary font-semibold cursor-pointer ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-xs sm:text-sm'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>متابعة</span>
          <span className="inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums bg-surface-subtle text-ink-secondary">
            {count}
          </span>
        </button>
        {notice && <span className="text-[11px] text-amber-700 dark:text-amber-300 max-w-xs leading-relaxed">{notice}</span>}
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleToggle}
        disabled={loading}
        aria-pressed={following}
        aria-label={following ? `إلغاء متابعة ${targetName || ''}` : `متابعة ${targetName || ''}`}
        className={`inline-flex items-center gap-2 rounded-full border font-semibold transition-all cursor-pointer disabled:opacity-60 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-xs sm:text-sm'
        } ${
          following
            ? 'bg-accent text-white border-accent shadow-sm hover:opacity-90'
            : 'bg-surface text-ink border-hairline hover:border-accent hover:text-accent'
        }`}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : following ? (
          <UserCheck className="w-3.5 h-3.5" />
        ) : (
          <UserPlus className="w-3.5 h-3.5" />
        )}
        <span>{following ? 'إلغاء المتابعة' : 'متابعة'}</span>
        <span
          className={`inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
            following ? 'bg-white/20 text-white' : 'bg-surface-subtle text-ink-secondary'
          }`}
        >
          {count}
        </span>
      </button>
      {notice && <span className="text-[11px] text-amber-700 dark:text-amber-300 max-w-xs leading-relaxed">{notice}</span>}
    </div>
  );
};
