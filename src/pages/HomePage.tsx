import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Play } from 'lucide-react';
import {
  fetchArticles,
  fetchAuthors,
  fetchCategories,
  fetchPodcastEpisodes,
  fetchVideos,
} from '../services/contentService';
import { useAudioPlayer } from '../contexts/AudioPlayerContext';
import {
  formatArabicDate,
  formatDuration,
  formatNumber,
  kindLabel,
  updateDocumentSeo,
} from '../lib/utils';
import { EditorialImage } from '../components/ui/EditorialImage';
import { HomePageSkeleton } from '../components/ui/Skeleton';
import { NewsletterForm } from '../components/ui/NewsletterForm';
import type { Article, Author, Category, PodcastEpisode, VideoItem } from '../types/database';

export function HomePage() {
  const { playEpisode } = useAudioPlayer();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [articles, setArticles] = useState<Article[]>([]);
  const [popular, setPopular] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);

  useEffect(() => {
    updateDocumentSeo(
      'المساحة | مجلة ثقافية وفكرية وأدبية معاصرة',
      'منصة ثقافية فكرية مستقلة — عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.'
    );
    Promise.all([
      fetchArticles({ sortBy: 'latest', limit: 20 }),
      fetchArticles({ sortBy: 'popular', limit: 5 }),
      fetchCategories(),
      fetchAuthors({ featuredOnly: true }),
      fetchPodcastEpisodes(),
      fetchVideos(),
    ])
      .then(([arts, pop, cats, auths, eps, vids]) => {
        setArticles(arts);
        setPopular(pop);
        setCategories(cats);
        setAuthors(auths);
        setEpisodes(eps);
        setVideos(vids);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'تعذّر تحميل محتوى المجلة.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <HomePageSkeleton />;

  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl text-ink">تعذّر الاتصال بالمحتوى</h1>
        <p className="text-sm text-ink-muted">{error}</p>
      </div>
    );
  }

  const editorialArticles = articles.filter((a) => a.kind !== 'poem');
  const poems = articles.filter((a) => a.kind === 'poem');
  const lead = editorialArticles.find((a) => a.is_featured) ?? editorialArticles[0];
  const editorsPicks = editorialArticles
    .filter((a) => a.is_editors_pick && a.id !== lead?.id)
    .slice(0, 3);
  const latest = editorialArticles
    .filter((a) => a.id !== lead?.id)
    .slice(0, 6);
  const dialoguesAndDossiers = editorialArticles
    .filter((a) => a.kind === 'dialogue' || a.kind === 'investigation' || a.kind === 'dossier')
    .slice(0, 4);
  const leadPoem = poems[0];
  const otherPoems = poems.slice(1, 4);

  return (
    <div className="animate-soft-enter">
      {/* Quiet Editorial Masthead Strip */}
      <div className="hairline-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <span>مجلة ثقافية فكرية معاصرة</span>
          <span className="hidden sm:inline">عراقية المنشأ · عربية الأفق · عالمية الاهتمامات</span>
          <Link to="/join" className="text-accent hover:underline font-medium">
            انضم إلى كتّاب المساحة
          </Link>
        </div>
      </div>

      {/* 1. Lead Featured Material */}
      {lead && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14 hairline-b">
          <Link to={`/article/${lead.slug}`} className="group grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-7">
              <EditorialImage
                src={lead.cover_image_url}
                alt={lead.title}
                aspectClass="aspect-[16/10]"
                className="rounded-lg h-full"
                priority
              />
            </div>
            <div className="lg:col-span-5 flex flex-col justify-center space-y-5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span className="text-accent font-medium">{lead.category?.name_ar || 'ملف العدد'}</span>
                <span aria-hidden="true">·</span>
                <span>{kindLabel(lead.kind)}</span>
                <span aria-hidden="true">·</span>
                <span>{lead.reading_time_minutes} دقائق قراءة</span>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold text-ink leading-[1.3] group-hover:text-accent transition-colors">
                {lead.title}
              </h1>

              {lead.subtitle && (
                <p className="text-base sm:text-[17px] text-ink-secondary leading-[1.85]">
                  {lead.subtitle}
                </p>
              )}

              <div className="pt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span className="text-ink font-medium">{lead.author?.display_name || 'هيئة التحرير'}</span>
                <span aria-hidden="true">·</span>
                <span>{formatArabicDate(lead.published_at)}</span>
              </div>
            </div>
          </Link>
        </section>
      )}

      {/* 2. Editors' Picks */}
      {editorsPicks.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 hairline-b">
          <div className="flex items-end justify-between gap-4 mb-9">
            <div>
              <p className="text-xs text-ink-muted mb-1">مختارات هيئة التحرير</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">قراءات تستحق التأمل</h2>
            </div>
            <Link to="/search" className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1 whitespace-nowrap">
              <span>تصفح الأرشيف</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid md:grid-cols-3 gap-8 lg:gap-10">
            {editorsPicks.map((art) => (
              <Link key={art.id} to={`/article/${art.slug}`} className="group flex flex-col space-y-4">
                <EditorialImage
                  src={art.cover_image_url}
                  alt={art.title}
                  aspectClass="aspect-[4/3]"
                  className="rounded-lg"
                />
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs text-ink-muted">
                    <span className="text-accent">{art.category?.name_ar}</span>
                    <span aria-hidden="true">·</span>
                    <span>{art.reading_time_minutes} د</span>
                  </div>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                    {art.title}
                  </h3>
                  <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2">
                    {art.excerpt}
                  </p>
                  <p className="text-xs text-ink-muted pt-1">
                    {art.author?.display_name} · {formatArabicDate(art.published_at)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 3. Latest Articles & Most Read (Asymmetric 8/4 Split) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 hairline-b">
        <div className="grid lg:grid-cols-12 gap-12">
          <div className="lg:col-span-8">
            <div className="mb-8">
              <p className="text-xs text-ink-muted mb-1">الجديد في المجلة</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">أحدث المواد المنشورة</h2>
            </div>

            <div className="divide-y divide-[var(--border-hairline)]">
              {latest.map((art) => (
                <Link
                  key={art.id}
                  to={`/article/${art.slug}`}
                  className="group py-6 first:pt-0 grid sm:grid-cols-12 gap-5 items-center"
                >
                  <div className="sm:col-span-8 space-y-2 order-2 sm:order-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <span className="text-accent">{art.category?.name_ar}</span>
                      <span aria-hidden="true">·</span>
                      <span>{kindLabel(art.kind)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatArabicDate(art.published_at)}</span>
                    </div>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                      {art.title}
                    </h3>
                    <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2">
                      {art.excerpt}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {art.author?.display_name} · {art.reading_time_minutes} دقائق قراءة
                    </p>
                  </div>
                  <div className="sm:col-span-4 order-1 sm:order-2">
                    <EditorialImage
                      src={art.cover_image_url}
                      alt={art.title}
                      aspectClass="aspect-[4/3]"
                      className="rounded-lg"
                    />
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <aside className="lg:col-span-4 lg:pr-8 lg:border-r lg:border-[var(--border-hairline)]">
            <div className="mb-7">
              <p className="text-xs text-ink-muted mb-1">اختيارات القراء</p>
              <h2 className="font-display text-2xl font-bold text-ink">الأكثر قراءة</h2>
            </div>

            <ol className="divide-y divide-[var(--border-hairline)]">
              {popular.map((art, index) => (
                <li key={art.id} className="py-5 first:pt-0">
                  <Link to={`/article/${art.slug}`} className="group flex items-start gap-4">
                    <span className="font-display text-3xl text-ink-muted/50 tabular-nums leading-none mt-1">
                      0{index + 1}
                    </span>
                    <div className="space-y-1.5 min-w-0">
                      <p className="text-xs text-ink-muted">
                        {art.category?.name_ar} · <span className="font-mono tabular-nums">{formatNumber(art.views_count)}</span> قراءة
                      </p>
                      <h3 className="font-display text-lg font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                        {art.title}
                      </h3>
                      <p className="text-xs text-ink-muted">{art.author?.display_name}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      </section>

      {/* 4. Poetry & Poems Showcase */}
      {leadPoem && (
        <section className="bg-surface-subtle hairline-t hairline-b">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <div className="flex items-end justify-between gap-4 mb-10">
              <div>
                <p className="text-xs text-ink-muted mb-1">باب الشعر</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">الشعر والقصائد</h2>
              </div>
              <Link to="/poetry" className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1 whitespace-nowrap">
                <span>دخول ديوان المساحة</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-5">
                <Link to={`/article/${leadPoem.slug}`} className="group block h-full">
                  <EditorialImage
                    src={leadPoem.cover_image_url}
                    alt={leadPoem.title}
                    aspectClass="aspect-[3/4]"
                    className="rounded-lg h-full"
                  />
                </Link>
              </div>
              <div className="lg:col-span-7 flex flex-col justify-between gap-8">
                <Link to={`/article/${leadPoem.slug}`} className="group space-y-5">
                  <div className="flex items-center gap-2 text-xs text-ink-muted">
                    <span className="text-accent">{leadPoem.poetry_type || 'قصيدة'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{leadPoem.author?.display_name}</span>
                  </div>
                  <h3 className="font-display text-3xl sm:text-4xl font-bold text-ink group-hover:text-accent transition-colors">
                    {leadPoem.title}
                  </h3>
                  <div className="poem-verse text-xl sm:text-2xl text-ink-secondary">
                    {(leadPoem.body_text || leadPoem.excerpt).split('\n').slice(0, 6).join('\n')}
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-accent pt-1">
                    قراءة القصيدة كاملة <ArrowLeft className="w-3.5 h-3.5" />
                  </span>
                </Link>

                {otherPoems.length > 0 && (
                  <div className="grid sm:grid-cols-2 gap-6 pt-8 hairline-t">
                    {otherPoems.map((poem) => (
                      <Link key={poem.id} to={`/article/${poem.slug}`} className="group space-y-2">
                        <p className="text-xs text-ink-muted">
                          {poem.poetry_type || 'قصيدة'} · {poem.author?.display_name}
                        </p>
                        <h4 className="font-display text-xl font-bold text-ink group-hover:text-accent transition-colors">
                          {poem.title}
                        </h4>
                        <p className="poem-verse text-base text-ink-secondary line-clamp-2">
                          {poem.excerpt}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 5. Dialogues, Investigations & Special Dossiers */}
      {dialoguesAndDossiers.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 hairline-b">
          <div className="flex items-end justify-between gap-4 mb-9">
            <div>
              <p className="text-xs text-ink-muted mb-1">تحقيقات وحوارات وملفات خاصة</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">أصوات مطوّلة</h2>
            </div>
            <Link to="/category/dialogues" className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1 whitespace-nowrap">
              <span>جميع الحوارات</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {dialoguesAndDossiers.map((item) => (
              <Link key={item.id} to={`/article/${item.slug}`} className="group p-6 rounded-lg bg-surface hairline flex flex-col justify-between space-y-5 hover:border-[var(--border-strong)] transition-colors">
                <div className="space-y-3">
                  <p className="text-xs text-accent font-medium">
                    {kindLabel(item.kind)} · {item.category?.name_ar}
                  </p>
                  <h3 className="font-display text-2xl font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-sm text-ink-secondary leading-relaxed line-clamp-3">
                    {item.excerpt}
                  </p>
                </div>
                <p className="text-xs text-ink-muted pt-4 hairline-t">
                  {item.author?.display_name} · {item.reading_time_minutes} دقائق قراءة
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 6. Magazine Sections Directory (All 15 Categories) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 hairline-b">
        <div className="mb-8">
          <p className="text-xs text-ink-muted mb-1">خريطة المجلة</p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">أقسام المساحة</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-6 gap-y-5">
          {categories.map((cat) => (
            <Link
              key={cat.id}
              to={cat.slug === 'poetry' ? '/poetry' : cat.slug === 'podcasts' ? '/podcasts' : cat.slug === 'videos' ? '/videos' : `/category/${cat.slug}`}
              className="group py-3 hairline-b flex items-center justify-between gap-2 text-sm font-medium text-ink hover:text-accent transition-colors"
            >
              <span className="truncate">{cat.name_ar}</span>
              <ArrowLeft className="w-3.5 h-3.5 text-ink-muted group-hover:text-accent shrink-0" />
            </Link>
          ))}
        </div>
      </section>

      {/* 7. Podcasts & Audio Shelf */}
      {episodes.length > 0 && (
        <section className="bg-[#14171D] text-[#F2F0EC]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <div className="flex items-end justify-between gap-4 mb-10">
              <div>
                <p className="text-xs text-[#A39E96] mb-1">الاستماع على مهل</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F2F0EC]">البودكاست والحلقات الصوتية</h2>
              </div>
              <Link to="/podcasts" className="text-xs font-medium text-[#8ABBE0] hover:underline inline-flex items-center gap-1 whitespace-nowrap">
                <span>جميع البرامج</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid md:grid-cols-3 gap-8">
              {episodes.slice(0, 3).map((ep) => (
                <article key={ep.id} className="group flex flex-col space-y-4">
                  <div className="relative">
                    <EditorialImage
                      src={ep.cover_image_url}
                      alt={ep.title}
                      aspectClass="aspect-square"
                      className="rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => playEpisode(ep)}
                      aria-label={`تشغيل حلقة ${ep.title}`}
                      className="absolute bottom-3 left-3 w-11 h-11 rounded-full bg-[#F2F0EC] text-[#14171D] inline-flex items-center justify-center shadow-lg hover:scale-105 transition-transform cursor-pointer"
                    >
                      <Play className="w-4 h-4 mr-0.5" />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-xs text-[#A39E96]">
                      {ep.show?.title || 'بودكاست المساحة'} · <span className="font-mono tabular-nums">{formatDuration(ep.duration_seconds)}</span>
                    </p>
                    <h3 className="font-display text-xl font-bold text-[#F2F0EC] leading-snug">
                      {ep.title}
                    </h3>
                    <p className="text-sm text-[#C2BDB5] leading-relaxed line-clamp-2">
                      {ep.description}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 8. Writers of Almasaha */}
      {authors.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 hairline-b">
          <div className="flex items-end justify-between gap-4 mb-9">
            <div>
              <p className="text-xs text-ink-muted mb-1">الأقلام المساهمة</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">كتّاب المساحة</h2>
            </div>
            <Link to="/authors" className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1 whitespace-nowrap">
              <span>عرض جميع الكتّاب</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-6">
            {authors.slice(0, 5).map((author) => (
              <Link
                key={author.id}
                to={`/author/${author.slug}`}
                className="group space-y-3 py-2"
              >
                <div className="w-16 h-16 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-2xl text-ink overflow-hidden">
                  {author.avatar_url ? (
                    <img
                      src={author.avatar_url}
                      alt={author.display_name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    author.display_name.slice(0, 1)
                  )}
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-ink group-hover:text-accent transition-colors">
                    {author.display_name}
                  </h3>
                  <p className="text-xs text-ink-muted mt-0.5">{author.title}</p>
                  <p className="text-xs text-ink-secondary leading-relaxed mt-2 line-clamp-2">
                    {author.bio}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 9. Videos & Visual Essays */}
      {videos.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 hairline-b">
          <div className="flex items-end justify-between gap-4 mb-9">
            <div>
              <p className="text-xs text-ink-muted mb-1">صورة ووثائقي</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">المرئيات</h2>
            </div>
            <Link to="/videos" className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1 whitespace-nowrap">
              <span>جميع المواد المرئية</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid md:grid-cols-3 gap-8">
            {videos.slice(0, 3).map((vid) => (
              <Link key={vid.id} to={`/video/${vid.slug}`} className="group space-y-3">
                <div className="relative">
                  <EditorialImage
                    src={vid.cover_image_url}
                    alt={vid.title}
                    aspectClass="aspect-video"
                    className="rounded-lg"
                  />
                  <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 text-white text-[11px] font-mono tabular-nums">
                    {formatDuration(vid.duration_seconds)}
                  </span>
                </div>
                <p className="text-xs text-ink-muted">{vid.category?.name_ar || 'مرئيات'}</p>
                <h3 className="font-display text-xl font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                  {vid.title}
                </h3>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 10. Newsletter Subscription */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-6">
        <div className="p-8 sm:p-12 rounded-xl bg-surface hairline flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-2.5 max-w-xl">
            <p className="text-xs text-accent font-medium">النشرة الأسبوعية</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">
              رسالة هادئة تصلك بمختارات المساحة
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              نرسل مرة واحدة أسبوعياً خلاصة مختارة من المقالات والقصائد والحوارات والحلقات الصوتية، دون إعلانات أو رسائل مزعجة.
            </p>
          </div>
          <NewsletterForm />
        </div>
      </section>
    </div>
  );
}
