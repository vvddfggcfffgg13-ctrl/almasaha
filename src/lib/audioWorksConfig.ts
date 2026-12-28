import { classifyAudioUrl, type AudioSourceKind } from './mediaMeta';
import {
  DEFAULT_PLAYER_LOGO_ID,
  normalizePlayerLogoId,
  type PlayerLogoId,
} from './playerLogos';
import type { PodcastEpisode } from '../types/database';

export const AUDIO_WORKS_SHOW_SLUG = 'songs-and-audio-poetry';
export const AUDIO_WORKS_STORAGE_FOLDER = 'songs-and-poetry';

export type AudioWorkType =
  | 'songs'
  | 'audio_poems'
  | 'classical_poetry'
  | 'iraqi_popular_poetry'
  | 'recitals_evenings'
  | 'misc_audio';

export interface AudioWorkCategoryOption {
  id: AudioWorkType;
  label: string;
  shortLabel: string;
  description: string;
  poetHint: string;
  performerHint: string;
}

export const AUDIO_WORK_CATEGORIES: readonly AudioWorkCategoryOption[] = [
  {
    id: 'songs',
    label: 'الأغاني',
    shortLabel: 'أغانٍ',
    description: 'الأعمال الغنائية المرخّصة والمشاركات الصوتية الفنية.',
    poetHint: 'اسم كاتب الكلمات أو الشاعر (اختياري)',
    performerHint: 'اسم المغني أو المؤدي (اختياري)',
  },
  {
    id: 'audio_poems',
    label: 'القصائد الصوتية',
    shortLabel: 'قصائد صوتية',
    description: 'قصائد مسجلة بصوت أصحابها أو بأداء إذاعي فني.',
    poetHint: 'اسم الشاعر (اختياري)',
    performerHint: 'اسم المؤدي أو القارئ (اختياري)',
  },
  {
    id: 'classical_poetry',
    label: 'الشعر الفصيح المسموع',
    shortLabel: 'شعر فصيح',
    description: 'إلقاءات وقراءات صوتية لقصائد الشعر العربي الفصيح.',
    poetHint: 'اسم الشاعر (اختياري)',
    performerHint: 'اسم الملقي أو القارئ (اختياري)',
  },
  {
    id: 'iraqi_popular_poetry',
    label: 'الشعر الشعبي العراقي',
    shortLabel: 'شعر شعبي عراقي',
    description: 'مقاطع وقصائد صوتية من الشعر الشعبي العراقي والأبوذية والدارمي.',
    poetHint: 'اسم الشاعر الشعبي (اختياري)',
    performerHint: 'اسم المؤدي أو القارئ (اختياري)',
  },
  {
    id: 'recitals_evenings',
    label: 'الإلقاء والأمسيات الشعرية',
    shortLabel: 'إلقاء وأمسيات',
    description: 'تسجيلات الأمسيات الشعرية والملتقيات الأدبية والعروض المباشرة.',
    poetHint: 'اسم الشاعر أو المشاركين (اختياري)',
    performerHint: 'اسم المنشد أو مقدم الأمسية (اختياري)',
  },
  {
    id: 'misc_audio',
    label: 'أعمال صوتية متنوعة',
    shortLabel: 'منوعات صوتية',
    description: 'مقاطع موسيقية مرخّصة ومواد صوتية ثقافية وأدبية متنوعة.',
    poetHint: 'اسم المؤلف أو الشاعر إن وجد (اختياري)',
    performerHint: 'اسم المؤدي أو الجهة المنتجة (اختياري)',
  },
] as const;

export const VALID_AUDIO_WORK_TYPES: readonly AudioWorkType[] = AUDIO_WORK_CATEGORIES.map((c) => c.id);

export function getAudioWorkCategory(type?: string | null): AudioWorkCategoryOption {
  return AUDIO_WORK_CATEGORIES.find((c) => c.id === type) ?? AUDIO_WORK_CATEGORIES[AUDIO_WORK_CATEGORIES.length - 1];
}

export function audioWorkTypeLabel(type?: string | null): string {
  return getAudioWorkCategory(type).label;
}

export function isAudioWorkEpisode(episode?: { show?: { slug?: string | null } | null } | null): boolean {
  return episode?.show?.slug === AUDIO_WORKS_SHOW_SLUG;
}

export interface AudioWorkMeta {
  work_type: AudioWorkType;
  poet_name: string;
  performer_name: string;
  composer_name?: string;
  guest_name?: string;
  production_year?: string;
  lyrics?: string;
  source_kind: AudioSourceKind;
  source_file_name?: string;
  source_file_size?: number;
  source_name?: string;
  source_url?: string;
  video_url?: string;
  show_video?: boolean;
  player_logo_id?: PlayerLogoId;
  allow_official_embed?: boolean;
  show_source_link?: boolean;
}

export interface AudioWork {
  id: string;
  show_id: string;
  slug: string;
  title: string;
  description: string; // clean human description (metadata marker stripped)
  audio_url: string;
  cover_image_url: string | null;
  duration_seconds: number;
  published_at: string;
  is_published: boolean;
  work_type: AudioWorkType;
  poet_name: string;
  performer_name: string;
  composer_name?: string;
  guest_name?: string;
  production_year?: string;
  lyrics?: string;
  source_kind: AudioSourceKind;
  source_file_name?: string;
  source_file_size?: number;
  source_name?: string;
  source_url?: string;
  video_url?: string;
  show_video: boolean;
  player_logo_id: PlayerLogoId;
  allow_official_embed: boolean;
  show_source_link: boolean;
}

const META_REGEX = /\s*<!--ALMASAHA_AUDIO_META:(\{[\s\S]*?\})-->\s*$/;

export function parseAudioWorkDescription(
  rawDescription: string | null | undefined,
  audioUrl?: string | null
): { cleanDescription: string; meta: AudioWorkMeta } {
  const raw = rawDescription ?? '';
  const detectedKind = classifyAudioUrl(audioUrl);
  const fallback: AudioWorkMeta = {
    work_type: 'misc_audio',
    poet_name: '',
    performer_name: '',
    source_kind: detectedKind === 'invalid' ? 'direct' : detectedKind,
    player_logo_id: DEFAULT_PLAYER_LOGO_ID,
    allow_official_embed: true,
    show_source_link: true,
  };

  const match = raw.match(META_REGEX);
  if (!match) {
    return { cleanDescription: raw.trim(), meta: fallback };
  }

  const cleanDescription = raw.replace(META_REGEX, '').trim();
  try {
    const parsed = JSON.parse(match[1]) as Partial<AudioWorkMeta>;
    const validType = VALID_AUDIO_WORK_TYPES.includes(parsed.work_type as AudioWorkType)
      ? (parsed.work_type as AudioWorkType)
      : 'misc_audio';
    const validKind: AudioSourceKind =
      parsed.source_kind === 'storage' ||
      parsed.source_kind === 'direct' ||
      parsed.source_kind === 'youtube' ||
      parsed.source_kind === 'soundcloud' ||
      parsed.source_kind === 'spotify'
        ? parsed.source_kind
        : fallback.source_kind;

    return {
      cleanDescription,
      meta: {
        work_type: validType,
        poet_name: typeof parsed.poet_name === 'string' ? parsed.poet_name.trim() : '',
        performer_name: typeof parsed.performer_name === 'string' ? parsed.performer_name.trim() : '',
        composer_name:
          typeof parsed.composer_name === 'string' && parsed.composer_name.trim()
            ? parsed.composer_name.trim()
            : undefined,
        guest_name:
          typeof parsed.guest_name === 'string' && parsed.guest_name.trim()
            ? parsed.guest_name.trim()
            : undefined,
        production_year:
          typeof parsed.production_year === 'string' && parsed.production_year.trim()
            ? parsed.production_year.trim()
            : undefined,
        lyrics:
          typeof parsed.lyrics === 'string' && parsed.lyrics.trim()
            ? parsed.lyrics.trim()
            : undefined,
        source_kind: validKind,
        source_file_name:
          typeof parsed.source_file_name === 'string' && parsed.source_file_name.trim()
            ? parsed.source_file_name.trim()
            : undefined,
        source_file_size:
          typeof parsed.source_file_size === 'number' && Number.isFinite(parsed.source_file_size) && parsed.source_file_size > 0
            ? parsed.source_file_size
            : undefined,
        source_name:
          typeof parsed.source_name === 'string' && parsed.source_name.trim()
            ? parsed.source_name.trim()
            : undefined,
        source_url:
          typeof parsed.source_url === 'string' && parsed.source_url.trim()
            ? parsed.source_url.trim()
            : undefined,
        video_url:
          typeof parsed.video_url === 'string' && parsed.video_url.trim()
            ? parsed.video_url.trim()
            : undefined,
        show_video: parsed.show_video === true,
        player_logo_id: normalizePlayerLogoId(parsed.player_logo_id),
        allow_official_embed: parsed.allow_official_embed !== false,
        show_source_link: parsed.show_source_link !== false,
      },
    };
  } catch {
    return { cleanDescription, meta: fallback };
  }
}

export function serializeAudioWorkDescription(
  cleanDescription: string,
  meta: AudioWorkMeta
): string {
  const safeMeta: Record<string, string | number | boolean> = {
    work_type: meta.work_type,
    source_kind: meta.source_kind,
  };
  if (meta.poet_name.trim()) safeMeta.poet_name = meta.poet_name.trim();
  if (meta.performer_name.trim()) safeMeta.performer_name = meta.performer_name.trim();
  if (meta.composer_name?.trim()) safeMeta.composer_name = meta.composer_name.trim();
  if (meta.guest_name?.trim()) safeMeta.guest_name = meta.guest_name.trim();
  if (meta.production_year?.trim()) safeMeta.production_year = meta.production_year.trim();
  if (meta.lyrics?.trim()) safeMeta.lyrics = meta.lyrics.trim();
  if (meta.source_file_name?.trim()) safeMeta.source_file_name = meta.source_file_name.trim();
  if (meta.source_file_size && meta.source_file_size > 0) {
    safeMeta.source_file_size = Math.round(meta.source_file_size);
  }
  if (meta.source_name?.trim()) safeMeta.source_name = meta.source_name.trim();
  if (meta.source_url?.trim()) safeMeta.source_url = meta.source_url.trim();
  if (meta.video_url?.trim()) safeMeta.video_url = meta.video_url.trim();
  if (meta.show_video === true) safeMeta.show_video = true;
  if (meta.player_logo_id !== undefined) {
    safeMeta.player_logo_id = normalizePlayerLogoId(meta.player_logo_id);
  }
  if (meta.allow_official_embed === false) safeMeta.allow_official_embed = false;
  if (meta.show_source_link === false) safeMeta.show_source_link = false;

  const trimmed = cleanDescription.trim().replace(/<!--ALMASAHA_AUDIO_META:[\s\S]*?-->/g, '').trim();
  const marker = `<!--ALMASAHA_AUDIO_META:${JSON.stringify(safeMeta)}-->`;
  return trimmed ? `${trimmed}\n\n${marker}` : marker;
}

export function episodeToAudioWork(ep: PodcastEpisode): AudioWork {
  const { cleanDescription, meta } = parseAudioWorkDescription(ep.description, ep.audio_url);
  return {
    id: ep.id,
    show_id: ep.show_id,
    slug: ep.slug,
    title: ep.title,
    description: cleanDescription,
    audio_url: ep.audio_url,
    cover_image_url: ep.cover_image_url,
    duration_seconds: ep.duration_seconds || 0,
    published_at: ep.published_at,
    is_published: ep.is_published,
    work_type: meta.work_type,
    poet_name: meta.poet_name,
    performer_name: meta.performer_name,
    composer_name: meta.composer_name,
    guest_name: meta.guest_name,
    production_year: meta.production_year,
    lyrics: meta.lyrics,
    source_kind: meta.source_kind,
    source_file_name: meta.source_file_name,
    source_file_size: meta.source_file_size,
    source_name: meta.source_name,
    source_url: meta.source_url,
    video_url: meta.video_url,
    show_video: meta.show_video === true,
    player_logo_id: normalizePlayerLogoId(meta.player_logo_id),
    allow_official_embed: meta.allow_official_embed !== false,
    show_source_link: meta.show_source_link !== false,
  };
}

/**
 * Resolves the video URL for an audio work ONLY when admin explicitly enabled video display.
 * Supports either the dedicated optional video_url field or a legacy YouTube audio_url.
 */
export function getVisibleAudioWorkVideoUrl(
  work: Pick<AudioWork, 'video_url' | 'show_video' | 'audio_url' | 'source_kind'>
): string | null {
  if (work.show_video !== true) return null;
  if (work.video_url?.trim()) return work.video_url.trim();
  if (work.source_kind === 'youtube' || classifyAudioUrl(work.audio_url) === 'youtube') {
    return work.audio_url?.trim() || null;
  }
  return null;
}

export function hasDirectPlayableAudio(
  work: Pick<AudioWork, 'audio_url' | 'source_kind'>
): boolean {
  const kind = classifyAudioUrl(work.audio_url);
  return kind === 'storage' || kind === 'direct';
}

export function isSoundCloudAudioWork(
  work: Pick<AudioWork, 'audio_url' | 'source_kind'>
): boolean {
  return work.source_kind === 'soundcloud' || classifyAudioUrl(work.audio_url) === 'soundcloud';
}

/**
 * Returns true if the audio work can be played directly inside the centralized ALMASAHA audio player
 * (uploaded storage file, direct audio URL, or official embeddable SoundCloud track).
 */
export function hasPlayableAudio(
  work: Pick<AudioWork, 'audio_url' | 'source_kind'>
): boolean {
  const kind = classifyAudioUrl(work.audio_url);
  return kind === 'storage' || kind === 'direct' || kind === 'soundcloud' || kind === 'spotify';
}

export function audioWorkAttribution(work: Pick<AudioWork, 'poet_name' | 'performer_name'>): string {
  const parts: string[] = [];
  if (work.poet_name?.trim()) parts.push(`كلمات: ${work.poet_name.trim()}`);
  if (work.performer_name?.trim()) parts.push(`أداء: ${work.performer_name.trim()}`);
  return parts.join(' · ');
}

export function audioWorkToPlayerEpisode(work: AudioWork): PodcastEpisode {
  const attribution = audioWorkAttribution(work);
  return {
    id: work.id,
    show_id: work.show_id,
    slug: work.slug,
    title: work.title,
    description: work.description,
    audio_url: work.audio_url,
    cover_image_url: work.cover_image_url,
    duration_seconds: work.duration_seconds,
    episode_number: null,
    published_at: work.published_at,
    is_published: work.is_published,
    player_logo_id: normalizePlayerLogoId(work.player_logo_id),
    allow_official_embed: work.allow_official_embed !== false,
    show_source_link: work.show_source_link !== false,
    show: {
      id: work.show_id,
      slug: AUDIO_WORKS_SHOW_SLUG,
      title: audioWorkTypeLabel(work.work_type),
      description: '',
      host_name: attribution || 'الأغاني والشعر الصوتي',
      cover_image_url: work.cover_image_url,
      category_id: null,
      is_active: true,
    },
  };
}
