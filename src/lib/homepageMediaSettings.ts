export type HomeSectionKey = 'articles' | 'audio' | 'podcasts' | 'videos' | 'poetry';

export interface HomepageMediaSettings {
  showAudioWorks: boolean;
  showPodcasts: boolean;
  showVideos: boolean;
  featuredAudioWorkId: string | null;
  featuredPodcastEpisodeId: string | null;
  featuredVideoId: string | null;
  sectionOrder: HomeSectionKey[];
}

export const ALL_HOME_SECTIONS: readonly { key: HomeSectionKey; label: string; description: string }[] = [
  {
    key: 'articles',
    label: 'المقالات واختيارات التحرير',
    description: 'المقال الافتتاحي، اختيارات هيئة التحرير، أحدث المقالات، والرفوف الموضوعية.',
  },
  {
    key: 'videos',
    label: 'المرئيات',
    description: 'الفيديوهات الثقافية والأدبية والأمسيات واللقاءات المصورة.',
  },
  {
    key: 'poetry',
    label: 'ديوان الشعر الشعبي العراقي',
    description: 'المساحة المستقلة للشعر الشعبي العراقي والأقسام التحريرية.',
  },
] as const;

export const DEFAULT_SECTION_ORDER: HomeSectionKey[] = [
  'articles',
  'videos',
  'poetry',
];

export const DEFAULT_HOMEPAGE_MEDIA_SETTINGS: HomepageMediaSettings = {
  showAudioWorks: false,
  showPodcasts: false,
  showVideos: true,
  featuredAudioWorkId: null,
  featuredPodcastEpisodeId: null,
  featuredVideoId: null,
  sectionOrder: [...DEFAULT_SECTION_ORDER],
};

const VALID_KEYS = new Set<HomeSectionKey>(DEFAULT_SECTION_ORDER);

export function normalizeHomepageMediaSettings(
  raw: unknown
): HomepageMediaSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_HOMEPAGE_MEDIA_SETTINGS,
      sectionOrder: [...DEFAULT_SECTION_ORDER],
    };
  }
  const obj = raw as Partial<Record<keyof HomepageMediaSettings, unknown>>;

  const seen = new Set<HomeSectionKey>();
  const order: HomeSectionKey[] = [];
  if (Array.isArray(obj.sectionOrder)) {
    for (const item of obj.sectionOrder) {
      if (typeof item === 'string' && VALID_KEYS.has(item as HomeSectionKey) && !seen.has(item as HomeSectionKey)) {
        seen.add(item as HomeSectionKey);
        order.push(item as HomeSectionKey);
      }
    }
  }
  for (const fallbackKey of DEFAULT_SECTION_ORDER) {
    if (!seen.has(fallbackKey)) order.push(fallbackKey);
  }

  return {
    showAudioWorks: typeof obj.showAudioWorks === 'boolean' ? obj.showAudioWorks : true,
    showPodcasts: typeof obj.showPodcasts === 'boolean' ? obj.showPodcasts : true,
    showVideos: typeof obj.showVideos === 'boolean' ? obj.showVideos : true,
    featuredAudioWorkId:
      typeof obj.featuredAudioWorkId === 'string' && obj.featuredAudioWorkId.trim()
        ? obj.featuredAudioWorkId.trim()
        : null,
    featuredPodcastEpisodeId:
      typeof obj.featuredPodcastEpisodeId === 'string' && obj.featuredPodcastEpisodeId.trim()
        ? obj.featuredPodcastEpisodeId.trim()
        : null,
    featuredVideoId:
      typeof obj.featuredVideoId === 'string' && obj.featuredVideoId.trim()
        ? obj.featuredVideoId.trim()
        : null,
    sectionOrder: order,
  };
}

export interface HomepageVideosConfigLike {
  enabled: boolean;
  limit: number;
}

export const DEFAULT_HOMEPAGE_VIDEOS_CONFIG: HomepageVideosConfigLike = {
  enabled: true,
  limit: 8,
};

export function normalizeHomepageVideosConfig(raw: unknown): HomepageVideosConfigLike {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_HOMEPAGE_VIDEOS_CONFIG };
  }
  const obj = raw as Partial<Record<keyof HomepageVideosConfigLike, unknown>>;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
  const parsedLimit = Number(obj.limit);
  const limit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1 && parsedLimit <= 24
      ? Math.round(parsedLimit)
      : DEFAULT_HOMEPAGE_VIDEOS_CONFIG.limit;
  return { enabled, limit };
}
