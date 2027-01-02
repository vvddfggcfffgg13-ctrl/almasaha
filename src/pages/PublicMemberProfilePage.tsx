import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, BookOpen, Calendar, Loader2, MessageSquare, PenLine, UserRound } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { applyPageSeo } from '../lib/seo';
import { formatArabicDate } from '../lib/utils';
import { useAuth } from '../contexts/AuthContext';
import { FollowProfileButton } from '../components/ui/FollowProfileButton';
import { EmptyState } from '../components/ui/EmptyState';

interface PublicMember {
  id: string;
  username: string | null;
  full_name: string;
  avatar_url: string | null;
  bio: string | null;
  created_at?: string | null;
}

interface MemberPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  kind: string | null;
  poetry_type: string | null;
  published_at: string | null;
}

interface MemberParticipation {
  id: string;
  body: string;
  created_at: string;
  article_title: string;
  article_slug: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function PublicMemberProfilePage() {
  const { identifier } = useParams<{ identifier: string }>();
  const { user } = useAuth();
  const [member, setMember] = useState<PublicMember | null>(null);
  const [posts, setPosts] = useState<MemberPost[]>([]);
  const [participations, setParticipations] = useState<MemberParticipation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!identifier) return;
    let active = true;
    setLoading(true);
    setError(null);

    const load = async () => {
      if (!isSupabaseConfigured || !supabase) {
        if (active) {
          setError('اتصال قاعدة البيانات غير متاح حالياً.');
          setLoading(false);
        }
        return;
      }

      const rawId = decodeURIComponent(identifier).trim();
      const byUuid = UUID_REGEX.test(rawId);

      // Query safe public view first (never exposes email)
      let found: PublicMember | null = null;
      const viewQuery = supabase
        .from('public_member_profiles')
        .select('id, username, full_name, avatar_url, bio, created_at')
        .limit(1);
      const viewRes = byUuid
        ? await viewQuery.eq('id', rawId).maybeSingle()
        : await viewQuery.eq('username', rawId.toLowerCase()).maybeSingle();

      if (!viewRes.error && viewRes.data) {
        found = viewRes.data as PublicMember;
      } else {
        // Fallback before migration 022 (never exposes banned accounts or email)
        const profQuery = supabase
          .from('profiles')
          .select('id, username, full_name, avatar_url, bio, created_at')
          .eq('is_banned', false)
          .limit(1);
        const profRes = byUuid
          ? await profQuery.eq('id', rawId).maybeSingle()
          : await profQuery.eq('username', rawId.toLowerCase()).maybeSingle();
        if (!profRes.error && profRes.data && (profRes.data.full_name?.trim() || profRes.data.username)) {
          found = {
            ...(profRes.data as PublicMember),
            full_name: profRes.data.full_name?.trim() || profRes.data.username || 'عضو المساحة',
          };
        }
      }

      if (!active) return;
      if (!found) {
        setError('لم يُعثر على حساب هذا العضو.');
        setLoading(false);
        return;
      }

      setMember(found);
      applyPageSeo({
        title: `${found.full_name} — عضو في مجتمع المساحة`,
        description: found.bio || `الملف الشخصي والمنشورات العامة للعضو ${found.full_name} في مجلة المساحة.`,
        path: `/member/${encodeURIComponent(found.username || found.id)}`,
        type: 'profile',
        image: found.avatar_url,
      });

      const [postsRes, commentsRes] = await Promise.allSettled([
        supabase
          .from('articles')
          .select('id, slug, title, excerpt, kind, poetry_type, published_at')
          .eq('created_by', found.id)
          .eq('status', 'published')
          .eq('is_visible', true)
          .order('published_at', { ascending: false })
          .limit(60),
        supabase
          .from('comments')
          .select('id, body, created_at, article:articles(title, slug, status, is_visible)')
          .eq('user_id', found.id)
          .eq('is_hidden', false)
          .order('created_at', { ascending: false })
          .limit(30),
      ]);

      if (active) {
        if (postsRes.status === 'fulfilled' && !postsRes.value.error && Array.isArray(postsRes.value.data)) {
          setPosts(postsRes.value.data as MemberPost[]);
        }
        if (commentsRes.status === 'fulfilled' && !commentsRes.value.error && Array.isArray(commentsRes.value.data)) {
          const parsed: MemberParticipation[] = [];
          for (const row of commentsRes.value.data as Array<{
            id: string;
            body: string;
            created_at: string;
            article: { title?: string; slug?: string; status?: string; is_visible?: boolean } | Array<{ title?: string; slug?: string; status?: string; is_visible?: boolean }> | null;
          }>) {
            const art = Array.isArray(row.article) ? row.article[0] : row.article;
            if (art?.slug && art?.title && art.status === 'published' && art.is_visible !== false) {
              parsed.push({
                id: row.id,
                body: row.body,
                created_at: row.created_at,
                article_title: art.title,
                article_slug: art.slug,
              });
            }
          }
          setParticipations(parsed);
        }
        setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [identifier]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 flex flex-col items-center justify-center gap-3 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-accent" />
        <span className="text-xs">جارٍ تحميل الملف الشخصي...</span>
      </div>
    );
  }

  if (error || !member) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <EmptyState
          icon={<UserRound className="w-7 h-7" />}
          title="ملف العضو غير متاح"
          description={error || 'لم يُعثر على هذا الحساب.'}
          actionLabel="البحث عن الأشخاص"
          actionTo="/search"
        />
      </div>
    );
  }

  const isOwner = Boolean(user?.id && user.id === member.id);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 animate-soft-enter" dir="rtl">
      <div>
        <Link
          to="/search"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-accent transition-colors"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>العودة إلى البحث</span>
        </Link>
      </div>

      {/* Member Header — clearly distinct from encyclopedic figures */}
      <header className="ios-card p-6 sm:p-8 flex flex-col sm:flex-row items-start gap-6">
        <div className="shrink-0">
          {member.avatar_url ? (
            <img
              src={member.avatar_url}
              alt={member.full_name}
              referrerPolicy="no-referrer"
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover hairline bg-surface-subtle"
            />
          ) : (
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-2xl font-bold text-ink">
              {member.full_name.slice(0, 1)}
            </div>
          )}
        </div>

        <div className="space-y-2.5 min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-ink-muted">
            عضو مسجّل في مجتمع المساحة
            {member.username ? <span className="mr-1.5 font-mono" dir="ltr">@{member.username}</span> : null}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink leading-tight">
            {member.full_name}
          </h1>
          {member.bio && (
            <p className="text-sm sm:text-base text-ink-secondary leading-relaxed whitespace-pre-line">
              {member.bio}
            </p>
          )}
          {member.created_at && (
            <p className="text-[11px] text-ink-muted inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>عضو منذ {formatArabicDate(member.created_at)}</span>
            </p>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-2.5">
            {!isOwner && (
              <FollowProfileButton
                targetType="profile"
                targetId={member.id}
                targetName={member.full_name}
              />
            )}
            {isOwner && (
              <>
                <Link
                  to="/publish"
                  className="ios-tap inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-accent text-white text-xs font-semibold hover:opacity-95"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>نشر كتابة جديدة</span>
                </Link>
                <Link
                  to="/profile"
                  className="ios-tap inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-surface-subtle hairline text-xs font-medium text-ink hover:text-accent"
                >
                  <span>تعديل الحساب</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Member's Published Posts */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-accent" />
          <span>المنشورات والكتابات ({posts.length})</span>
        </h2>

        {posts.length === 0 ? (
          <div className="ios-card p-8 text-center text-sm text-ink-muted">
            لا توجد منشورات عامة لهذا العضو حالياً.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] rounded-2xl bg-surface hairline overflow-hidden">
            {posts.map((post) => (
              <Link
                key={post.id}
                to={`/article/${encodeURIComponent(post.slug)}`}
                className="block p-4 sm:p-5 hover:bg-surface-subtle/50 transition-colors space-y-1.5"
              >
                <p className="text-[11px] text-ink-muted">
                  <span className="text-accent font-semibold">
                    {post.kind === 'poem' ? post.poetry_type || 'قصيدة' : 'مشاركة أدبية'}
                  </span>
                  {post.published_at ? ` · ${formatArabicDate(post.published_at)}` : ''}
                </p>
                <h3 className="font-display text-lg font-bold text-ink">{post.title}</h3>
                {post.excerpt && (
                  <p className="text-xs sm:text-sm text-ink-secondary line-clamp-2 leading-relaxed">
                    {post.excerpt}
                  </p>
                )}
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Member's Public Participations inside the Magazine */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-accent" />
          <span>المشاركات والتعليقات ({participations.length})</span>
        </h2>

        {participations.length === 0 ? (
          <div className="ios-card p-8 text-center text-sm text-ink-muted">
            لا توجد مشاركات أو تعليقات عامة لهذا العضو حالياً.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] rounded-2xl bg-surface hairline overflow-hidden">
            {participations.map((item) => (
              <Link
                key={item.id}
                to={`/article/${encodeURIComponent(item.article_slug)}`}
                className="block p-4 sm:p-5 hover:bg-surface-subtle/50 transition-colors space-y-1.5"
              >
                <p className="text-[11px] text-ink-muted">
                  <span>على مادة:</span>{' '}
                  <span className="text-accent font-semibold">{item.article_title}</span>
                  {item.created_at ? ` · ${formatArabicDate(item.created_at)}` : ''}
                </p>
                <p className="text-sm text-ink leading-relaxed line-clamp-3 whitespace-pre-line">
                  {item.body}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
