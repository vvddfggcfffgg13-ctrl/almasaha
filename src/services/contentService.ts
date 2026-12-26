import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  PREVIEW_ARTICLES,
  PREVIEW_AUTHORS,
  PREVIEW_CATEGORIES,
  PREVIEW_PODCAST_EPISODES,
  PREVIEW_PODCAST_SHOWS,
  PREVIEW_SETTINGS,
  PREVIEW_VIDEOS,
} from '../data/previewData';
import type {
  Article,
  ArticleBlock,
  Author,
  Category,
  ContentKind,
  PodcastEpisode,
  PodcastShow,
  SiteSettingsMap,
  VideoItem,
} from '../types/database';

const ARTICLE_SELECT = `
  *,
  author:authors(*),
  category:categories(*)
`;

export async function fetchSiteSettings(): Promise<SiteSettingsMap> {
  if (!isSupabaseConfigured || !supabase) return PREVIEW_SETTINGS;
  const { data, error } = await supabase.from('site_settings').select('key, value');
  if (error || !data || data.length === 0) return PREVIEW_SETTINGS;
  const map: Record<string, unknown> = {};
  for (const row of data) {
    map[row.key] = row.value;
  }
  return {
    general: { ...PREVIEW_SETTINGS.general, ...(map.general as object) },
    social: { ...PREVIEW_SETTINGS.social, ...(map.social as object) },
    seo: { ...PREVIEW_SETTINGS.seo, ...(map.seo as object) },
  };
}

export async function fetchCategories(includeInactive = false): Promise<Category[]> {
  if (!isSupabaseConfigured || !supabase) return PREVIEW_CATEGORIES;
  let q = supabase.from('categories').select('*').order('display_order', { ascending: true });
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Category[];
}

export async function fetchArticles(options?: {
  categorySlug?: string;
  authorSlug?: string;
  kind?: ContentKind;
  featuredOnly?: boolean;
  editorsPickOnly?: boolean;
  sortBy?: 'latest' | 'popular';
  limit?: number;
  excludeId?: string;
}): Promise<Article[]> {
  if (!isSupabaseConfigured || !supabase) {
    let items = [...PREVIEW_ARTICLES];
    if (options?.categorySlug) {
      items = items.filter((a) => a.category?.slug === options.categorySlug);
    }
    if (options?.authorSlug) {
      items = items.filter((a) => a.author?.slug === options.authorSlug);
    }
    if (options?.kind) {
      items = items.filter((a) => a.kind === options.kind);
    }
    if (options?.featuredOnly) {
      items = items.filter((a) => a.is_featured);
    }
    if (options?.editorsPickOnly) {
      items = items.filter((a) => a.is_editors_pick);
    }
    if (options?.excludeId) {
      items = items.filter((a) => a.id !== options.excludeId);
    }
    if (options?.sortBy === 'popular') {
      items.sort((a, b) => b.views_count - a.views_count);
    } else {
      items.sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''));
    }
    return options?.limit ? items.slice(0, options.limit) : items;
  }

  let q = supabase
    .from('articles')
    .select(ARTICLE_SELECT)
    .eq('status', 'published')
    .eq('is_visible', true);

  if (options?.kind) q = q.eq('kind', options.kind);
  if (options?.featuredOnly) q = q.eq('is_featured', true);
  if (options?.editorsPickOnly) q = q.eq('is_editors_pick', true);
  if (options?.excludeId) q = q.neq('id', options.excludeId);

  if (options?.categorySlug) {
    const { data: cat } = await supabase
      .from('categories')
      .select('id')
      .eq('slug', options.categorySlug)
      .maybeSingle();
    if (!cat) return [];
    q = q.eq('category_id', cat.id);
  }

  if (options?.authorSlug) {
    const { data: authRow } = await supabase
      .from('authors')
      .select('id')
      .eq('slug', options.authorSlug)
      .maybeSingle();
    if (!authRow) return [];
    q = q.eq('author_id', authRow.id);
  }

  if (options?.sortBy === 'popular') {
    q = q.order('views_count', { ascending: false });
  } else {
    q = q.order('published_at', { ascending: false });
  }

  if (options?.limit) q = q.limit(options.limit);

  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Article[];
}

export async function fetchArticleBySlug(slug: string): Promise<Article | null> {
  if (!isSupabaseConfigured || !supabase) {
    return PREVIEW_ARTICLES.find((a) => a.slug === slug) ?? null;
  }

  const { data, error } = await supabase
    .from('articles')
    .select(ARTICLE_SELECT)
    .eq('slug', slug)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const [blocksRes, tagsRes] = await Promise.all([
    supabase
      .from('article_blocks')
      .select('*')
      .eq('article_id', data.id)
      .order('block_order', { ascending: true }),
    supabase
      .from('article_tags')
      .select('tag:tags(*)')
      .eq('article_id', data.id),
  ]);

  const tags = (tagsRes.data ?? [])
    .map((r) => (r as unknown as { tag: { id: string; slug: string; name: string } }).tag)
    .filter(Boolean);

  return {
    ...(data as Article),
    blocks: (blocksRes.data ?? []) as ArticleBlock[],
    tags,
  };
}

export async function recordArticleView(articleId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.rpc('record_article_view', { target_article_id: articleId });
  } catch {
    // Non-blocking telemetry
  }
}

export async function fetchAuthors(options?: {
  poetsOnly?: boolean;
  editorialBoardOnly?: boolean;
  featuredOnly?: boolean;
}): Promise<Author[]> {
  if (!isSupabaseConfigured || !supabase) {
    let list = [...PREVIEW_AUTHORS];
    if (options?.poetsOnly) list = list.filter((a) => a.is_poet);
    if (options?.editorialBoardOnly) list = list.filter((a) => a.is_editorial_board);
    if (options?.featuredOnly) list = list.filter((a) => a.is_featured);
    return list;
  }

  let q = supabase.from('authors').select('*').order('display_name', { ascending: true });
  if (options?.poetsOnly) q = q.eq('is_poet', true);
  if (options?.editorialBoardOnly) q = q.eq('is_editorial_board', true);
  if (options?.featuredOnly) q = q.eq('is_featured', true);

  const { data, error } = await q;
  if (error) throw error;
  const authors = (data ?? []) as Author[];

  // Fetch follower counts in parallel
  const withCounts = await Promise.all(
    authors.map(async (author) => {
      const [{ count: followers }, { count: articles }] = await Promise.all([
        supabase!
          .from('author_follows')
          .select('id', { count: 'exact', head: true })
          .eq('author_id', author.id),
        supabase!
          .from('articles')
          .select('id', { count: 'exact', head: true })
          .eq('author_id', author.id)
          .eq('status', 'published'),
      ]);
      return {
        ...author,
        followers_count: followers ?? 0,
        articles_count: articles ?? 0,
      };
    })
  );

  return withCounts;
}

export async function fetchAuthorBySlug(slug: string): Promise<Author | null> {
  if (!isSupabaseConfigured || !supabase) {
    return PREVIEW_AUTHORS.find((a) => a.slug === slug) ?? null;
  }
  const { data, error } = await supabase
    .from('authors')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { count: followers } = await supabase
    .from('author_follows')
    .select('id', { count: 'exact', head: true })
    .eq('author_id', data.id);

  return { ...(data as Author), followers_count: followers ?? 0 };
}

export async function fetchPodcastShows(): Promise<PodcastShow[]> {
  if (!isSupabaseConfigured || !supabase) return PREVIEW_PODCAST_SHOWS;
  const { data, error } = await supabase
    .from('podcast_shows')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as PodcastShow[];
}

export async function fetchPodcastEpisodes(showId?: string): Promise<PodcastEpisode[]> {
  if (!isSupabaseConfigured || !supabase) {
    return showId
      ? PREVIEW_PODCAST_EPISODES.filter((e) => e.show_id === showId)
      : PREVIEW_PODCAST_EPISODES;
  }
  let q = supabase
    .from('podcast_episodes')
    .select('*, show:podcast_shows(*)')
    .eq('is_published', true)
    .order('published_at', { ascending: false });
  if (showId) q = q.eq('show_id', showId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as PodcastEpisode[];
}

export async function fetchVideos(categorySlug?: string): Promise<VideoItem[]> {
  if (!isSupabaseConfigured || !supabase) {
    return categorySlug
      ? PREVIEW_VIDEOS.filter((v) => v.category?.slug === categorySlug)
      : PREVIEW_VIDEOS;
  }
  let q = supabase
    .from('videos')
    .select('*, category:categories(*)')
    .eq('is_published', true)
    .order('published_at', { ascending: false });

  if (categorySlug) {
    const { data: cat } = await supabase
      .from('categories')
      .select('id')
      .eq('slug', categorySlug)
      .maybeSingle();
    if (!cat) return [];
    q = q.eq('category_id', cat.id);
  }

  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as VideoItem[];
}

export async function fetchVideoBySlug(slug: string): Promise<VideoItem | null> {
  if (!isSupabaseConfigured || !supabase) {
    return PREVIEW_VIDEOS.find((v) => v.slug === slug) ?? null;
  }
  const { data, error } = await supabase
    .from('videos')
    .select('*, category:categories(*)')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw error;
  return (data as VideoItem) ?? null;
}

export interface SearchResults {
  articles: Article[];
  poems: Article[];
  authors: Author[];
  categories: Category[];
  episodes: PodcastEpisode[];
  videos: VideoItem[];
}

export async function searchAll(query: string, categorySlug?: string): Promise<SearchResults> {
  const q = query.trim().toLowerCase();
  if (!isSupabaseConfigured || !supabase) {
    const match = (text?: string | null) =>
      !q || (text ?? '').toLowerCase().includes(q);
    const filteredArticles = PREVIEW_ARTICLES.filter(
      (a) =>
        (!categorySlug || a.category?.slug === categorySlug) &&
        (match(a.title) || match(a.subtitle) || match(a.excerpt) || match(a.body_text) || match(a.author?.display_name))
    );
    return {
      articles: filteredArticles.filter((a) => a.kind !== 'poem'),
      poems: filteredArticles.filter((a) => a.kind === 'poem'),
      authors: PREVIEW_AUTHORS.filter((a) => match(a.display_name) || match(a.bio)),
      categories: PREVIEW_CATEGORIES.filter((c) => match(c.name_ar) || match(c.description)),
      episodes: PREVIEW_PODCAST_EPISODES.filter((e) => match(e.title) || match(e.description)),
      videos: PREVIEW_VIDEOS.filter((v) => match(v.title) || match(v.description)),
    };
  }

  const pattern = `%${q}%`;
  const [articlesRes, authorsRes, categoriesRes, episodesRes, videosRes] = await Promise.all([
    supabase
      .from('articles')
      .select(ARTICLE_SELECT)
      .eq('status', 'published')
      .eq('is_visible', true)
      .or(`title.ilike.${pattern},subtitle.ilike.${pattern},excerpt.ilike.${pattern},body_text.ilike.${pattern}`)
      .limit(30),
    supabase
      .from('authors')
      .select('*')
      .or(`display_name.ilike.${pattern},bio.ilike.${pattern}`)
      .limit(20),
    supabase
      .from('categories')
      .select('*')
      .eq('is_active', true)
      .or(`name_ar.ilike.${pattern},description.ilike.${pattern}`)
      .limit(20),
    supabase
      .from('podcast_episodes')
      .select('*, show:podcast_shows(*)')
      .eq('is_published', true)
      .or(`title.ilike.${pattern},description.ilike.${pattern}`)
      .limit(20),
    supabase
      .from('videos')
      .select('*, category:categories(*)')
      .eq('is_published', true)
      .or(`title.ilike.${pattern},description.ilike.${pattern}`)
      .limit(20),
  ]);

  let arts = (articlesRes.data ?? []) as Article[];
  if (categorySlug) {
    arts = arts.filter((a) => a.category?.slug === categorySlug);
  }

  return {
    articles: arts.filter((a) => a.kind !== 'poem'),
    poems: arts.filter((a) => a.kind === 'poem'),
    authors: (authorsRes.data ?? []) as Author[],
    categories: (categoriesRes.data ?? []) as Category[],
    episodes: (episodesRes.data ?? []) as PodcastEpisode[],
    videos: (videosRes.data ?? []) as VideoItem[],
  };
}
