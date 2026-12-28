import { classifyAudioUrl } from './mediaMeta';
import type { PodcastEpisode } from '../types/database';

export interface PodcastVideoMeta {
  video_url?: string;
  show_video: boolean;
}

const PODCAST_META_REGEX = /\s*<!--ALMASAHA_PODCAST_META:(\{[\s\S]*?\})-->\s*$/;

/**
 * Parses optional podcast video metadata stored inside podcast_episodes.description
 * so zero Supabase SQL/schema/RLS changes are needed.
 * show_video strictly defaults to false.
 */
export function parsePodcastDescription(
  rawDescription: string | null | undefined
): { cleanDescription: string; meta: PodcastVideoMeta } {
  const raw = rawDescription ?? '';
  const match = raw.match(PODCAST_META_REGEX);
  if (!match) {
    return {
      cleanDescription: raw.trim(),
      meta: { show_video: false },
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
      },
    };
  } catch {
    return {
      cleanDescription,
      meta: { show_video: false },
    };
  }
}

export function serializePodcastDescription(
  cleanDescription: string,
  meta: { video_url?: string | null; show_video?: boolean }
): string {
  const trimmed = cleanDescription
    .trim()
    .replace(/<!--ALMASAHA_PODCAST_META:[\s\S]*?-->/g, '')
    .trim();

  const videoUrl = meta.video_url?.trim() || '';
  const showVideo = meta.show_video === true;

  if (!videoUrl && !showVideo) {
    return trimmed;
  }

  const safeMeta: Record<string, string | boolean> = {};
  if (videoUrl) safeMeta.video_url = videoUrl;
  if (showVideo) safeMeta.show_video = true;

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
  return kind === 'storage' || kind === 'direct' || kind === 'soundcloud';
}
