import { classifyAudioUrl } from './mediaMeta';
import {
  DEFAULT_PLAYER_LOGO_ID,
  normalizePlayerLogoId,
  type PlayerLogoId,
} from './playerLogos';
import type { PodcastEpisode } from '../types/database';

export interface PodcastVideoMeta {
  video_url?: string;
  show_video: boolean;
  player_logo_id: PlayerLogoId;
  allow_official_embed: boolean;
  show_source_link: boolean;
}

const PODCAST_META_REGEX = /\s*<!--ALMASAHA_PODCAST_META:(\{[\s\S]*?\})-->\s*$/;

/**
 * Parses optional podcast video & animated logo metadata stored inside
 * podcast_episodes.description so zero Supabase SQL/schema/RLS changes are needed.
 * show_video strictly defaults to false; player_logo_id defaults to 1.
 */
export function parsePodcastDescription(
  rawDescription: string | null | undefined
): { cleanDescription: string; meta: PodcastVideoMeta } {
  const raw = rawDescription ?? '';
  const match = raw.match(PODCAST_META_REGEX);
  if (!match) {
    return {
      cleanDescription: raw.trim(),
      meta: {
        show_video: false,
        player_logo_id: DEFAULT_PLAYER_LOGO_ID,
        allow_official_embed: true,
        show_source_link: true,
      },
    };
  }

  const cleanDescription = raw.replace(PODCAST_META_REGEX, '').trim();
  try {
    const parsed = JSON.parse(match[1]) as Partial<PodcastVideoMeta>;
    return {
      cleanDescription,
      meta: {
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
    return {
      cleanDescription,
      meta: {
        show_video: false,
        player_logo_id: DEFAULT_PLAYER_LOGO_ID,
        allow_official_embed: true,
        show_source_link: true,
      },
    };
  }
}

export function serializePodcastDescription(
  cleanDescription: string,
  meta: {
    video_url?: string | null;
    show_video?: boolean;
    player_logo_id?: number | null;
    allow_official_embed?: boolean;
    show_source_link?: boolean;
  }
): string {
  const trimmed = cleanDescription
    .trim()
    .replace(/<!--ALMASAHA_PODCAST_META:[\s\S]*?-->/g, '')
    .trim();

  const videoUrl = meta.video_url?.trim() || '';
  const showVideo = meta.show_video === true;
  const hasExplicitLogo = meta.player_logo_id !== undefined && meta.player_logo_id !== null;
  const logoId = normalizePlayerLogoId(meta.player_logo_id);
  const disableEmbed = meta.allow_official_embed === false;
  const hideSourceLink = meta.show_source_link === false;

  if (!videoUrl && !showVideo && !hasExplicitLogo && !disableEmbed && !hideSourceLink) {
    return trimmed;
  }

  const safeMeta: Record<string, string | number | boolean> = {};
  if (videoUrl) safeMeta.video_url = videoUrl;
  if (showVideo) safeMeta.show_video = true;
  if (hasExplicitLogo) safeMeta.player_logo_id = logoId;
  if (disableEmbed) safeMeta.allow_official_embed = false;
  if (hideSourceLink) safeMeta.show_source_link = false;

  const marker = `<!--ALMASAHA_PODCAST_META:${JSON.stringify(safeMeta)}-->`;
  return trimmed ? `${trimmed}\n\n${marker}` : marker;
}

export function hydratePodcastEpisode(ep: PodcastEpisode): PodcastEpisode {
  const { cleanDescription, meta } = parsePodcastDescription(ep.description);
  return {
    ...ep,
    description: cleanDescription,
    video_url: meta.video_url ?? null,
    show_video: meta.show_video === true,
    player_logo_id: normalizePlayerLogoId(meta.player_logo_id),
    allow_official_embed: meta.allow_official_embed !== false,
    show_source_link: meta.show_source_link !== false,
  };
}

/**
 * Returns the video URL ONLY when admin explicitly enabled video display (show_video === true).
 */
export function getVisiblePodcastVideoUrl(
  ep: Pick<PodcastEpisode, 'video_url' | 'show_video' | 'audio_url'>
): string | null {
  if (ep.show_video !== true) return null;
  if (ep.video_url?.trim()) return ep.video_url.trim();
  if (classifyAudioUrl(ep.audio_url) === 'youtube') {
    return ep.audio_url?.trim() || null;
  }
  return null;
}

export function isPodcastDirectlyPlayable(ep: Pick<PodcastEpisode, 'audio_url'>): boolean {
  const kind = classifyAudioUrl(ep.audio_url);
  return kind === 'storage' || kind === 'direct';
}

export function isPodcastPlayableInAudioPlayer(ep: Pick<PodcastEpisode, 'audio_url'>): boolean {
  const kind = classifyAudioUrl(ep.audio_url);
  return kind === 'storage' || kind === 'direct' || kind === 'soundcloud' || kind === 'spotify';
}
