import {
  AUDIO_WORK_CATEGORIES,
  audioWorkToPlayerEpisode,
  type AudioWork,
  type AudioWorkType,
} from './audioWorksConfig';
import { classifyAudioUrl } from './mediaMeta';
import type { PodcastEpisode } from '../types/database';

export interface MediaPlaylist {
  id: string;
  title: string;
  subtitle: string;
  kind: 'audio' | 'podcast';
  tracks: PodcastEpisode[];
}

export function isPlayableInGlobalPlayer(episode: Pick<PodcastEpisode, 'audio_url'>): boolean {
  const kind = classifyAudioUrl(episode.audio_url);
  return kind === 'storage' || kind === 'direct' || kind === 'soundcloud';
}

const PRESET_AUDIO_PLAYLIST_META: Record<
  AudioWorkType,
  { id: string; title: string; subtitle: string }
> = {
  iraqi_popular_poetry: {
    id: 'iraqi-poetry',
    title: 'قصائد عراقية',
    subtitle: 'مختارات مسموعة من الشعر الشعبي العراقي',
  },
  classical_poetry: {
    id: 'classical-poetry',
    title: 'شعر فصيح مسموع',
    subtitle: 'إلقاءات وقراءات من الشعر العربي الفصيح',
  },
  songs: {
    id: 'selected-songs',
    title: 'أغاني مختارة',
    subtitle: 'الأعمال الغنائية المرخّصة المنشورة في المساحة',
  },
  audio_poems: {
    id: 'audio-poems',
    title: 'القصائد الصوتية',
    subtitle: 'قصائد مسجّلة بأصوات أصحابها وبأداء فني',
  },
  recitals_evenings: {
    id: 'recitals',
    title: 'الأمسيات والإلقاء',
    subtitle: 'تسجيلات الأمسيات والملتقيات الشعرية',
  },
  misc_audio: {
    id: 'misc-audio',
    title: 'مختارات صوتية متنوعة',
    subtitle: 'مواد ثقافية وأدبية صوتية مختارة',
  },
};

/**
 * Builds dynamic, ready-to-play playlists strictly from real published items.
 * Never returns empty playlists or fabricated tracks.
 */
export function buildRealPlaylists(
  audioWorks: AudioWork[],
  podcastEpisodes: PodcastEpisode[]
): MediaPlaylist[] {
  const playlists: MediaPlaylist[] = [];

  for (const cat of AUDIO_WORK_CATEGORIES) {
    const playable = audioWorks
      .filter((w) => w.work_type === cat.id && w.is_published)
      .map(audioWorkToPlayerEpisode)
      .filter(isPlayableInGlobalPlayer);

    if (playable.length > 0) {
      const meta = PRESET_AUDIO_PLAYLIST_META[cat.id];
      playlists.push({
        id: meta.id,
        title: meta.title,
        subtitle: meta.subtitle,
        kind: 'audio',
        tracks: playable,
      });
    }
  }

  const playablePodcasts = podcastEpisodes.filter(
    (ep) => ep.is_published && isPlayableInGlobalPlayer(ep)
  );
  if (playablePodcasts.length > 0) {
    playlists.push({
      id: 'cultural-podcast',
      title: 'بودكاست ثقافي',
      subtitle: 'أحدث حلقات بودكاست المساحة القابلة للتشغيل المتواصل',
      kind: 'podcast',
      tracks: playablePodcasts,
    });
  }

  return playlists;
}
