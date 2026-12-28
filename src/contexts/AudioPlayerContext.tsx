import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Radio } from 'lucide-react';
import { classifyAudioUrl, type AudioSourceKind } from '../lib/mediaMeta';
import {
  loadSoundCloudWidgetApi,
  resolveSoundCloudTrack,
  type SCWidgetInstance,
} from '../lib/soundcloud';
import type { PodcastEpisode } from '../types/database';

interface AudioContextValue {
  currentEpisode: PodcastEpisode | null;
  queue: PodcastEpisode[];
  queueTitle: string | null;
  currentIndex: number;
  hasPrev: boolean;
  hasNext: boolean;
  autoAdvance: boolean;
  isExpanded: boolean;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  sourceKind: AudioSourceKind;
  hasRealAudio: boolean;
  hasPlayableAudio: boolean;
  isSoundCloud: boolean;
  soundCloudExternalUrl: string | null;
  soundCloudError: string | null;
  playEpisode: (episode: PodcastEpisode, options?: { keepQueue?: boolean }) => void;
  playQueue: (episodes: PodcastEpisode[], startIndex?: number, title?: string) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  jumpToQueueIndex: (index: number) => void;
  removeFromQueue: (episodeId: string) => void;
  clearQueue: () => void;
  setAutoAdvance: (value: boolean) => void;
  setExpanded: (value: boolean) => void;
  toggleExpanded: () => void;
  togglePlay: () => void;
  pauseAudio: () => void;
  retryAudio: () => void;
  seek: (seconds: number) => void;
  skip: (deltaSeconds: number) => void;
  setVolume: (vol: number) => void;
  closePlayer: () => void;
}

const AudioPlayerContext = createContext<AudioContextValue | null>(null);
const POSITION_KEY = 'almasaha-audio-pos';
const QUEUE_KEY = 'almasaha-audio-queue-v1';

interface PersistedQueueState {
  currentEpisode: PodcastEpisode | null;
  queue: PodcastEpisode[];
  queueTitle: string | null;
  currentIndex: number;
  autoAdvance: boolean;
  volume: number;
}

function isPlayable(ep: PodcastEpisode | null | undefined): boolean {
  if (!ep) return false;
  const kind = classifyAudioUrl(ep.audio_url);
  return kind === 'storage' || kind === 'direct' || kind === 'soundcloud';
}

function readSavedPosition(episodeId: string): number {
  try {
    const map = JSON.parse(localStorage.getItem(POSITION_KEY) || '{}');
    const val = Number(map[episodeId] || 0);
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

function savePosition(episodeId: string, seconds: number) {
  try {
    const map = JSON.parse(localStorage.getItem(POSITION_KEY) || '{}');
    map[episodeId] = Math.floor(Math.max(0, seconds));
    localStorage.setItem(POSITION_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function readPersistedQueue(): PersistedQueueState | null {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedQueueState>;
    const queue = Array.isArray(parsed.queue)
      ? parsed.queue.filter((item): item is PodcastEpisode => Boolean(item && item.id && item.audio_url))
      : [];
    const currentEpisode =
      parsed.currentEpisode && parsed.currentEpisode.id && parsed.currentEpisode.audio_url
        ? parsed.currentEpisode
        : null;
    const idx =
      typeof parsed.currentIndex === 'number' && parsed.currentIndex >= 0 && parsed.currentIndex < queue.length
        ? parsed.currentIndex
        : currentEpisode
        ? queue.findIndex((item) => item.id === currentEpisode.id)
        : -1;
    return {
      currentEpisode,
      queue,
      queueTitle: typeof parsed.queueTitle === 'string' && parsed.queueTitle.trim() ? parsed.queueTitle.trim() : null,
      currentIndex: idx,
      autoAdvance: typeof parsed.autoAdvance === 'boolean' ? parsed.autoAdvance : true,
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.max(0, Math.min(1, parsed.volume))
          : 0.85,
    };
  } catch {
    return null;
  }
}

function persistQueueState(state: PersistedQueueState) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function resolveAudioArtist(episode: PodcastEpisode): string {
  const host = episode.show?.host_name?.trim() || '';
  const showTitle = episode.show?.title?.trim() || '';
  if (host && host !== showTitle && host !== 'الأغاني والشعر الصوتي') return host;
  return '';
}

function syncMediaSessionMetadata(episode: PodcastEpisode | null) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (!episode) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      return;
    }
    if (typeof MediaMetadata !== 'undefined') {
      // Strictly audio-only metadata (no artwork image)
      navigator.mediaSession.metadata = new MediaMetadata({
        title: episode.title,
        artist: resolveAudioArtist(episode) || 'مجلة المساحة | ALMASAHA',
        album: episode.show?.title?.trim() || 'مجلة المساحة',
      });
    }
  } catch {
    // Ignore unsupported browser implementations
  }
}

function syncMediaSessionPosition(durationVal: number, currentTimeVal: number) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  if (typeof navigator.mediaSession.setPositionState !== 'function') return;
  if (!Number.isFinite(durationVal) || durationVal <= 0) return;
  const clampedPos = Math.max(0, Math.min(currentTimeVal, durationVal));
  try {
    navigator.mediaSession.setPositionState({
      duration: durationVal,
      playbackRate: 1,
      position: clampedPos,
    });
  } catch {
    // Ignore range errors from partially buffered audio
  }
}

export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const initial = useRef<PersistedQueueState | null>(null);
  if (initial.current === null && typeof window !== 'undefined') {
    initial.current = readPersistedQueue();
  }

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scIframeRef = useRef<HTMLIFrameElement | null>(null);
  const scWidgetRef = useRef<SCWidgetInstance | null>(null);
  const scReadyRef = useRef<boolean>(false);
  const scBoundIframeRef = useRef<HTMLIFrameElement | null>(null);
  const scPendingPlayRef = useRef<boolean>(false);
  const scPendingSeekRef = useRef<number>(0);
  const scRequestIdRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(
    initial.current?.currentEpisode ? readSavedPosition(initial.current.currentEpisode.id) : 0
  );
  const durationRef = useRef<number>(initial.current?.currentEpisode?.duration_seconds ?? 0);
  const volumeRef = useRef<number>(initial.current?.volume ?? 0.85);
  const currentEpisodeRef = useRef<PodcastEpisode | null>(initial.current?.currentEpisode ?? null);
  const queueRef = useRef<PodcastEpisode[]>(initial.current?.queue ?? []);
  const currentIndexRef = useRef<number>(initial.current?.currentIndex ?? -1);
  const autoAdvanceRef = useRef<boolean>(initial.current?.autoAdvance ?? true);
  const pendingSeekRef = useRef<number>(0);

  const [currentEpisode, setCurrentEpisode] = useState<PodcastEpisode | null>(
    initial.current?.currentEpisode ?? null
  );
  const [queue, setQueue] = useState<PodcastEpisode[]>(initial.current?.queue ?? []);
  const [queueTitle, setQueueTitle] = useState<string | null>(initial.current?.queueTitle ?? null);
  const [currentIndex, setCurrentIndex] = useState<number>(initial.current?.currentIndex ?? -1);
  const [autoAdvance, setAutoAdvanceState] = useState<boolean>(initial.current?.autoAdvance ?? true);
  const [isExpanded, setExpanded] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(() =>
    initial.current?.currentEpisode ? readSavedPosition(initial.current.currentEpisode.id) : 0
  );
  const [duration, setDuration] = useState(initial.current?.currentEpisode?.duration_seconds ?? 0);
  const [volume, setVolumeState] = useState(initial.current?.volume ?? 0.85);

  // Official SoundCloud Widget state (mounted once inside AudioPlayerProvider so routes never unmount it)
  const [scWidgetUrl, setScWidgetUrl] = useState<string | null>(null);
  const [scExternalUrl, setScExternalUrl] = useState<string | null>(null);
  const [scError, setScError] = useState<string | null>(null);
  const [scAuthorLabel, setScAuthorLabel] = useState<string | null>(null);

  const sourceKind = classifyAudioUrl(currentEpisode?.audio_url);
  const hasRealAudio = sourceKind === 'storage' || sourceKind === 'direct';
  const isSoundCloud = sourceKind === 'soundcloud';
  const hasPlayableAudio = hasRealAudio || isSoundCloud;
  const hasPrev = queue.length > 1 && currentIndex > 0;
  const hasNext = queue.length > 1 && currentIndex >= 0 && currentIndex < queue.length - 1;

  useEffect(() => {
    currentEpisodeRef.current = currentEpisode;
    syncMediaSessionMetadata(currentEpisode);
  }, [currentEpisode]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = currentEpisode
        ? isPlaying
          ? 'playing'
          : 'paused'
        : 'none';
    } catch {
      // ignore
    }
  }, [currentEpisode, isPlaying]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    autoAdvanceRef.current = autoAdvance;
  }, [autoAdvance]);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    persistQueueState({
      currentEpisode,
      queue,
      queueTitle,
      currentIndex,
      autoAdvance,
      volume,
    });
  }, [currentEpisode, queue, queueTitle, currentIndex, autoAdvance, volume]);

  const advanceQueueOnFinish = useCallback(() => {
    setIsPlaying(false);
    const ep = currentEpisodeRef.current;
    if (ep?.id) savePosition(ep.id, 0);

    if (autoAdvanceRef.current) {
      const list = queueRef.current;
      let nextIdx = currentIndexRef.current + 1;
      while (nextIdx < list.length && !isPlayable(list[nextIdx])) {
        nextIdx += 1;
      }
      if (nextIdx >= 0 && nextIdx < list.length) {
        setCurrentIndex(nextIdx);
        currentIndexRef.current = nextIdx;
        startPlaybackRef.current(list[nextIdx], true);
      }
    }
  }, []);

  const startPlaybackRef = useRef<(episode: PodcastEpisode, resetSavedPosition?: boolean, autoPlay?: boolean) => void>(
    () => undefined
  );

  const stopSoundCloud = useCallback((clearWidget: boolean) => {
    scRequestIdRef.current += 1;
    scPendingPlayRef.current = false;
    try {
      scWidgetRef.current?.pause();
    } catch {
      // Ignore cross-origin teardown race
    }
    if (clearWidget) {
      scReadyRef.current = false;
      scWidgetRef.current = null;
      scBoundIframeRef.current = null;
      setScWidgetUrl(null);
      setScExternalUrl(null);
      setScError(null);
      setScAuthorLabel(null);
    }
  }, []);

  const startPlayback = useCallback(
    (episode: PodcastEpisode, resetSavedPosition = false, autoPlay = true) => {
      const audio = audioRef.current;
      const kind = classifyAudioUrl(episode.audio_url);

      // Halt HTML5 audio before loading anything new
      if (audio) {
        audio.pause();
      }

      setCurrentEpisode(episode);
      currentEpisodeRef.current = episode;
      setDuration(episode.duration_seconds || 0);
      durationRef.current = episode.duration_seconds || 0;
      setError(null);
      setScError(null);
      syncMediaSessionMetadata(episode);

      if (kind === 'soundcloud') {
        if (audio) {
          audio.removeAttribute('src');
          audio.load();
        }
        const savedPos = resetSavedPosition ? 0 : readSavedPosition(episode.id);
        if (resetSavedPosition) savePosition(episode.id, 0);
        scPendingSeekRef.current = savedPos;
        scPendingPlayRef.current = autoPlay;
        setCurrentTime(savedPos);
        currentTimeRef.current = savedPos;
        setScExternalUrl(episode.audio_url);
        setIsPlaying(false);
        setIsLoading(autoPlay);

        const reqId = scRequestIdRef.current + 1;
        scRequestIdRef.current = reqId;

        void resolveSoundCloudTrack(episode.audio_url, { color: '#2563eb' }).then((resolved) => {
          if (scRequestIdRef.current !== reqId) return;

          if (!resolved.ok || !resolved.playable || !resolved.widgetUrl || !resolved.widgetTargetUrl) {
            const msg =
              resolved.error ||
              'لا يمكن تشغيل هذا المقطع من SoundCloud داخل الموقع. افتح المصدر الأصلي للاستماع.';
            scReadyRef.current = false;
            scWidgetRef.current = null;
            scBoundIframeRef.current = null;
            setScWidgetUrl(null);
            setScError(msg);
            setError(msg);
            setIsPlaying(false);
            setIsLoading(false);
            return;
          }

          setScAuthorLabel(resolved.authorName || 'SoundCloud');
          setScError(null);

          // If official widget iframe is already mounted & ready, load in-place smoothly
          if (scReadyRef.current && scWidgetRef.current && scIframeRef.current) {
            try {
              scWidgetRef.current.load(resolved.widgetTargetUrl, {
                auto_play: autoPlay,
                visual: false,
                show_artwork: false,
                hide_related: true,
                show_comments: false,
                show_user: true,
                show_reposts: false,
                show_teaser: false,
                buying: false,
                liking: false,
                sharing: false,
                download: false,
                callback: () => {
                  if (scRequestIdRef.current !== reqId) return;
                  try {
                    scWidgetRef.current?.setVolume(volumeRef.current * 100);
                    scWidgetRef.current?.getDuration((durMs) => {
                      if (scRequestIdRef.current !== reqId) return;
                      if (typeof durMs === 'number' && Number.isFinite(durMs) && durMs > 0) {
                        const sec = durMs / 1000;
                        setDuration(sec);
                        durationRef.current = sec;
                      }
                    });
                    if (scPendingSeekRef.current > 0) {
                      scWidgetRef.current?.seekTo(scPendingSeekRef.current * 1000);
                      scPendingSeekRef.current = 0;
                    }
                    if (scPendingPlayRef.current) {
                      scPendingPlayRef.current = false;
                      scWidgetRef.current?.play();
                    }
                  } catch {
                    // ignore widget callback error
                  }
                },
              });
            } catch {
              // Fallback: reload iframe src
              scReadyRef.current = false;
              scWidgetRef.current = null;
              scBoundIframeRef.current = null;
              setScWidgetUrl(resolved.widgetUrl);
            }
            return;
          }

          setScWidgetUrl(resolved.widgetUrl);
        });
        return;
      }

      // Switching away from SoundCloud — halt & hide official widget cleanly
      stopSoundCloud(true);

      if (kind === 'youtube') {
        if (audio) {
          audio.removeAttribute('src');
          audio.load();
        }
        setIsPlaying(false);
        setIsLoading(false);
        setError('هذا العمل مرفق برابط YouTube؛ افتح صفحته المستقلة لتشغيله عبر المشغل الرسمي.');
        return;
      }

      if (kind === 'invalid') {
        if (audio) {
          audio.removeAttribute('src');
          audio.load();
        }
        setIsPlaying(false);
        setIsLoading(false);
        setError('لا يوجد ملف صوتي مباشر صالح لهذا العمل.');
        return;
      }

      const savedPos = resetSavedPosition ? 0 : readSavedPosition(episode.id);
      if (resetSavedPosition) savePosition(episode.id, 0);
      pendingSeekRef.current = savedPos;
      setCurrentTime(savedPos);
      currentTimeRef.current = savedPos;

      if (audio) {
        if (audio.src !== episode.audio_url) {
          audio.src = episode.audio_url;
          audio.load();
        } else if (resetSavedPosition) {
          audio.currentTime = 0;
        }
        if (!autoPlay) {
          setIsPlaying(false);
          setIsLoading(false);
          return;
        }
        setIsLoading(true);
        audio
          .play()
          .then(() => {
            setIsPlaying(true);
            setIsLoading(false);
          })
          .catch((err) => {
            setIsPlaying(false);
            setIsLoading(false);
            if (err?.name !== 'AbortError') {
              setError('تعذّر بدء التشغيل تلقائياً. اضغط على زر التشغيل أو تحقق من صلاحية رابط الصوت.');
            }
          });
      }
    },
    [stopSoundCloud]
  );

  useEffect(() => {
    startPlaybackRef.current = startPlayback;
  }, [startPlayback]);

  // Bind official SoundCloud Widget API when persistent iframe mounts
  useEffect(() => {
    const iframe = scIframeRef.current;
    if (!scWidgetUrl || !iframe) return;
    if (scBoundIframeRef.current === iframe) return;

    let cancelled = false;
    scReadyRef.current = false;

    void loadSoundCloudWidgetApi().then((SC) => {
      if (cancelled || !SC?.Widget || !scIframeRef.current) return;
      const widget = SC.Widget(scIframeRef.current);
      scWidgetRef.current = widget;
      scBoundIframeRef.current = scIframeRef.current;
      const E = SC.Widget.Events;

      widget.bind(E.READY, () => {
        if (cancelled) return;
        scReadyRef.current = true;
        try {
          widget.setVolume(volumeRef.current * 100);
          widget.getDuration((durMs) => {
            if (cancelled) return;
            if (typeof durMs === 'number' && Number.isFinite(durMs) && durMs > 0) {
              const sec = durMs / 1000;
              setDuration(sec);
              durationRef.current = sec;
              syncMediaSessionPosition(sec, currentTimeRef.current);
            }
          });
          if (scPendingSeekRef.current > 0) {
            widget.seekTo(scPendingSeekRef.current * 1000);
            scPendingSeekRef.current = 0;
          }
          if (scPendingPlayRef.current) {
            scPendingPlayRef.current = false;
            widget.play();
          } else {
            setIsLoading(false);
          }
        } catch {
          setIsLoading(false);
        }
      });

      widget.bind(E.PLAY, () => {
        if (cancelled) return;
        audioRef.current?.pause();
        setIsLoading(false);
        setIsPlaying(true);
        setError(null);
        setScError(null);
        widget.getDuration((durMs) => {
          if (cancelled) return;
          if (typeof durMs === 'number' && Number.isFinite(durMs) && durMs > 0) {
            const sec = durMs / 1000;
            setDuration(sec);
            durationRef.current = sec;
          }
        });
      });

      widget.bind(E.PAUSE, () => {
        if (cancelled) return;
        setIsPlaying(false);
        setIsLoading(false);
      });

      widget.bind(E.PLAY_PROGRESS, (rawData?: unknown) => {
        if (cancelled) return;
        const data = rawData as { currentPosition?: number } | undefined;
        if (typeof data?.currentPosition === 'number' && Number.isFinite(data.currentPosition)) {
          const sec = data.currentPosition / 1000;
          setCurrentTime(sec);
          currentTimeRef.current = sec;
          const ep = currentEpisodeRef.current;
          if (ep?.id && sec > 0) {
            savePosition(ep.id, sec);
          }
          if (durationRef.current > 0) {
            syncMediaSessionPosition(durationRef.current, sec);
          }
        }
      });

      widget.bind(E.FINISH, () => {
        if (cancelled) return;
        advanceQueueOnFinish();
      });

      widget.bind(E.ERROR, () => {
        if (cancelled) return;
        const msg =
          'تعذّر تشغيل هذا المقطع عبر مشغّل SoundCloud الرسمي. قد يكون المقطع محمياً أو غير متاح للتضمين الخارجي.';
        setIsPlaying(false);
        setIsLoading(false);
        setScError(msg);
        setError(msg);
      });
    });

    return () => {
      cancelled = true;
    };
  }, [scWidgetUrl, advanceQueueOnFinish]);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = volume;
    audioRef.current = audio;

    // Preload saved episode metadata without auto-playing on initial page load
    const savedEp = currentEpisodeRef.current;
    if (savedEp && isPlayable(savedEp)) {
      const savedKind = classifyAudioUrl(savedEp.audio_url);
      if (savedKind === 'soundcloud') {
        startPlaybackRef.current(savedEp, false, false);
      } else {
        audio.src = savedEp.audio_url;
        pendingSeekRef.current = readSavedPosition(savedEp.id);
      }
    }

    const onTime = () => {
      setCurrentTime(audio.currentTime);
      const ep = currentEpisodeRef.current;
      if (ep?.id && audio.currentTime > 0) {
        savePosition(ep.id, audio.currentTime);
      }
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        syncMediaSessionPosition(audio.duration, audio.currentTime);
      }
    };
    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        syncMediaSessionPosition(audio.duration, audio.currentTime);
      }
      if (pendingSeekRef.current > 0 && audio.duration > pendingSeekRef.current) {
        audio.currentTime = pendingSeekRef.current;
        pendingSeekRef.current = 0;
      }
      setIsLoading(false);
      setError(null);
    };
    const onWaiting = () => setIsLoading(true);
    const onPlaying = () => {
      setIsLoading(false);
      setIsPlaying(true);
      setError(null);
    };
    const onPause = () => setIsPlaying(false);
    const onEnd = () => {
      advanceQueueOnFinish();
    };
    const onError = () => {
      setIsLoading(false);
      setIsPlaying(false);
      if (currentEpisodeRef.current?.audio_url) {
        setError('تعذّر تحميل الملف الصوتي. تحقق من صحة الرابط أو اتصال الشبكة ثم أعد المحاولة.');
      }
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('canplay', onLoaded);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnd);
    audio.addEventListener('error', onError);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('canplay', onLoaded);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnd);
      audio.removeEventListener('error', onError);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playEpisode = useCallback(
    (episode: PodcastEpisode, options?: { keepQueue?: boolean }) => {
      const existingIdx = queueRef.current.findIndex((item) => item.id === episode.id);
      if (options?.keepQueue && existingIdx >= 0) {
        setCurrentIndex(existingIdx);
        currentIndexRef.current = existingIdx;
      } else if (!options?.keepQueue) {
        if (existingIdx >= 0) {
          setCurrentIndex(existingIdx);
          currentIndexRef.current = existingIdx;
        } else {
          setQueue([episode]);
          queueRef.current = [episode];
          setQueueTitle(null);
          setCurrentIndex(0);
          currentIndexRef.current = 0;
        }
      }
      // If same episode is already loaded and paused, resume without jumping back to start
      if (currentEpisodeRef.current?.id === episode.id) {
        const kind = classifyAudioUrl(episode.audio_url);
        if (kind === 'soundcloud' && scReadyRef.current && scWidgetRef.current) {
          setError(null);
          setScError(null);
          setIsLoading(true);
          try {
            scWidgetRef.current.play();
          } catch {
            startPlayback(episode, false, true);
          }
          return;
        }
        if (
          audioRef.current &&
          audioRef.current.src === episode.audio_url &&
          audioRef.current.paused &&
          kind !== 'soundcloud'
        ) {
          setError(null);
          setIsLoading(true);
          audioRef.current
            .play()
            .then(() => {
              setIsPlaying(true);
              setIsLoading(false);
            })
            .catch(() => {
              setIsPlaying(false);
              setIsLoading(false);
            });
          return;
        }
      }
      startPlayback(episode, false, true);
    },
    [startPlayback]
  );

  const playQueue = useCallback(
    (episodes: PodcastEpisode[], startIndex = 0, title?: string) => {
      const playableList = episodes.filter((ep) => Boolean(ep && ep.id && isPlayable(ep)));
      if (playableList.length === 0) {
        setError('لا توجد أعمال صوتية مباشرة قابلة للتشغيل في هذه القائمة حالياً.');
        return;
      }
      const requested = episodes[startIndex];
      const mappedIdx = requested ? playableList.findIndex((ep) => ep.id === requested.id) : 0;
      const safeIndex = mappedIdx >= 0 ? mappedIdx : Math.max(0, Math.min(startIndex, playableList.length - 1));

      setQueue(playableList);
      queueRef.current = playableList;
      setQueueTitle(title?.trim() || null);
      setCurrentIndex(safeIndex);
      currentIndexRef.current = safeIndex;
      startPlayback(playableList[safeIndex], true);
    },
    [startPlayback]
  );

  const nextTrack = useCallback(() => {
    const list = queueRef.current;
    let nextIdx = currentIndexRef.current + 1;
    while (nextIdx < list.length && !isPlayable(list[nextIdx])) {
      nextIdx += 1;
    }
    if (nextIdx >= 0 && nextIdx < list.length) {
      setCurrentIndex(nextIdx);
      currentIndexRef.current = nextIdx;
      startPlayback(list[nextIdx], true);
    }
  }, [startPlayback]);

  const prevTrack = useCallback(() => {
    const ep = currentEpisodeRef.current;
    const isSC = classifyAudioUrl(ep?.audio_url) === 'soundcloud';
    if (currentTimeRef.current > 4) {
      if (isSC && scReadyRef.current && scWidgetRef.current) {
        scWidgetRef.current.seekTo(0);
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      setCurrentTime(0);
      currentTimeRef.current = 0;
      return;
    }
    const list = queueRef.current;
    let prevIdx = currentIndexRef.current - 1;
    while (prevIdx >= 0 && !isPlayable(list[prevIdx])) {
      prevIdx -= 1;
    }
    if (prevIdx >= 0) {
      setCurrentIndex(prevIdx);
      currentIndexRef.current = prevIdx;
      startPlayback(list[prevIdx], true);
    }
  }, [startPlayback]);

  const jumpToQueueIndex = useCallback(
    (index: number) => {
      const list = queueRef.current;
      if (index < 0 || index >= list.length) return;
      setCurrentIndex(index);
      currentIndexRef.current = index;
      startPlayback(list[index], true);
    },
    [startPlayback]
  );

  const removeFromQueue = useCallback((episodeId: string) => {
    setQueue((prev) => {
      const removeIdx = prev.findIndex((item) => item.id === episodeId);
      if (removeIdx < 0) return prev;
      const next = prev.filter((item) => item.id !== episodeId);
      queueRef.current = next;

      setCurrentIndex((currIdx) => {
        if (next.length === 0) return -1;
        if (removeIdx < currIdx) return currIdx - 1;
        if (removeIdx === currIdx) return Math.min(currIdx, next.length - 1);
        return currIdx;
      });
      return next;
    });
  }, []);

  const clearQueue = useCallback(() => {
    const curr = currentEpisodeRef.current;
    if (curr) {
      setQueue([curr]);
      queueRef.current = [curr];
      setCurrentIndex(0);
      currentIndexRef.current = 0;
    } else {
      setQueue([]);
      queueRef.current = [];
      setCurrentIndex(-1);
      currentIndexRef.current = -1;
    }
    setQueueTitle(null);
  }, []);

  const setAutoAdvance = useCallback((value: boolean) => {
    setAutoAdvanceState(value);
    autoAdvanceRef.current = value;
  }, []);

  const toggleExpanded = useCallback(() => {
    setExpanded((prev) => !prev);
  }, []);

  const togglePlay = useCallback(() => {
    const ep = currentEpisodeRef.current;
    if (!ep || !isPlayable(ep)) return;

    const kind = classifyAudioUrl(ep.audio_url);
    if (kind === 'soundcloud') {
      if (scReadyRef.current && scWidgetRef.current) {
        if (isPlaying) {
          try {
            scWidgetRef.current.pause();
          } catch {
            // ignore
          }
          setIsPlaying(false);
        } else {
          setError(null);
          setScError(null);
          setIsLoading(true);
          try {
            scWidgetRef.current.play();
          } catch {
            startPlayback(ep, false, true);
          }
        }
      } else {
        startPlayback(ep, false, true);
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      setError(null);
      setIsLoading(true);
      if (audio.src !== ep.audio_url) {
        audio.src = ep.audio_url;
        audio.load();
      }
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsLoading(false);
        })
        .catch((err) => {
          setIsPlaying(false);
          setIsLoading(false);
          if (err?.name !== 'AbortError') {
            setError('تعذّر تشغيل الملف الصوتي. تحقق من صحة الرابط أو اتصال الشبكة.');
          }
        });
    }
  }, [isPlaying, startPlayback]);

  const pauseAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    try {
      scWidgetRef.current?.pause();
    } catch {
      // ignore
    }
    scPendingPlayRef.current = false;
    setIsPlaying(false);
    setIsLoading(false);
  }, []);

  const retryAudio = useCallback(() => {
    const ep = currentEpisodeRef.current;
    if (!ep) return;
    const kind = classifyAudioUrl(ep.audio_url);
    if (kind === 'soundcloud') {
      stopSoundCloud(true);
      startPlayback(ep, false, true);
      return;
    }
    const audio = audioRef.current;
    if (audio) {
      audio.removeAttribute('src');
      audio.load();
    }
    startPlayback(ep, false, true);
  }, [startPlayback, stopSoundCloud]);

  const seek = useCallback(
    (seconds: number) => {
      const maxVal = durationRef.current || currentEpisodeRef.current?.duration_seconds || seconds;
      const clamped = Math.max(0, Math.min(seconds, maxVal));
      setCurrentTime(clamped);
      currentTimeRef.current = clamped;
      const kind = classifyAudioUrl(currentEpisodeRef.current?.audio_url);
      if (kind === 'soundcloud') {
        if (scReadyRef.current && scWidgetRef.current) {
          try {
            scWidgetRef.current.seekTo(clamped * 1000);
          } catch {
            // ignore
          }
        } else {
          scPendingSeekRef.current = clamped;
        }
        syncMediaSessionPosition(maxVal, clamped);
      } else if (audioRef.current && hasRealAudio) {
        audioRef.current.currentTime = clamped;
        syncMediaSessionPosition(maxVal, clamped);
      }
    },
    [hasRealAudio]
  );

  const skip = useCallback((delta: number) => seek(currentTimeRef.current + delta), [seek]);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    volumeRef.current = clamped;
    if (audioRef.current) audioRef.current.volume = clamped;
    if (scReadyRef.current && scWidgetRef.current) {
      try {
        scWidgetRef.current.setVolume(clamped * 100);
      } catch {
        // ignore
      }
    }
  }, []);

  const closePlayer = useCallback(() => {
    stopSoundCloud(true);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    setIsPlaying(false);
    setIsLoading(false);
    setError(null);
    setExpanded(false);
    setCurrentEpisode(null);
    currentEpisodeRef.current = null;
    setQueue([]);
    queueRef.current = [];
    setQueueTitle(null);
    setCurrentIndex(-1);
    currentIndexRef.current = -1;
    setCurrentTime(0);
    currentTimeRef.current = 0;
    setDuration(0);
    durationRef.current = 0;
    syncMediaSessionMetadata(null);
  }, [stopSoundCloud]);

  // Wire Media Session API lock-screen / notification / headset action handlers
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Browser may not support this specific action
      }
    };

    safeSet('play', () => {
      const ep = currentEpisodeRef.current;
      if (!ep || !isPlayable(ep)) return;
      if (classifyAudioUrl(ep.audio_url) === 'soundcloud') {
        if (scReadyRef.current && scWidgetRef.current) {
          scWidgetRef.current.play();
        } else {
          startPlaybackRef.current(ep, false, true);
        }
        return;
      }
      const audio = audioRef.current;
      if (!audio) return;
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsLoading(false);
        })
        .catch(() => undefined);
    });
    safeSet('pause', () => {
      audioRef.current?.pause();
      try {
        scWidgetRef.current?.pause();
      } catch {
        // ignore
      }
      setIsPlaying(false);
    });
    safeSet('previoustrack', hasPrev || currentTime > 4 ? () => prevTrack() : null);
    safeSet('nexttrack', hasNext ? () => nextTrack() : null);
    safeSet('seekbackward', (details) => {
      const offset = typeof details.seekOffset === 'number' ? details.seekOffset : 15;
      seek(currentTimeRef.current - offset);
    });
    safeSet('seekforward', (details) => {
      const offset = typeof details.seekOffset === 'number' ? details.seekOffset : 15;
      seek(currentTimeRef.current + offset);
    });
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seek(details.seekTime);
      }
    });
    safeSet('stop', () => closePlayer());

    return () => {
      safeSet('play', null);
      safeSet('pause', null);
      safeSet('previoustrack', null);
      safeSet('nexttrack', null);
      safeSet('seekbackward', null);
      safeSet('seekforward', null);
      safeSet('seekto', null);
      safeSet('stop', null);
    };
  }, [hasPrev, hasNext, currentTime, prevTrack, nextTrack, seek, closePlayer]);

  return (
    <AudioPlayerContext.Provider
      value={{
        currentEpisode,
        queue,
        queueTitle,
        currentIndex,
        hasPrev,
        hasNext,
        autoAdvance,
        isExpanded,
        isPlaying,
        isLoading,
        error,
        currentTime,
        duration,
        volume,
        sourceKind,
        hasRealAudio,
        hasPlayableAudio,
        isSoundCloud,
        soundCloudExternalUrl: scExternalUrl,
        soundCloudError: scError,
        playEpisode,
        playQueue,
        nextTrack,
        prevTrack,
        jumpToQueueIndex,
        removeFromQueue,
        clearQueue,
        setAutoAdvance,
        setExpanded,
        toggleExpanded,
        togglePlay,
        pauseAudio,
        retryAudio,
        seek,
        skip,
        setVolume,
        closePlayer,
      }}
    >
      {children}

      {/* Single persistent official SoundCloud Widget dock (audio-only: visual=false, show_artwork=false).
          Mounted at root provider level so route transitions and expand/collapse NEVER unmount or interrupt audio.
          Kept visibly rendered to honor SoundCloud required attribution & branding. */}
      {currentEpisode && isSoundCloud && scWidgetUrl && !scError && (
        <aside
          aria-label="مشغّل SoundCloud الرسمي"
          className="fixed bottom-[194px] sm:bottom-[178px] md:bottom-[146px] lg:bottom-[104px] left-3 right-3 lg:left-6 lg:right-6 max-w-5xl mx-auto z-40 glass-strong rounded-2xl border border-[var(--border-hairline)] overflow-hidden shadow-lg"
        >
          <div className="px-3.5 py-1.5 flex items-center justify-between gap-2 bg-surface-subtle/80 hairline-b text-[11px] text-ink-secondary">
            <span className="inline-flex items-center gap-1.5 font-semibold text-accent min-w-0 truncate">
              <Radio className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                المشغّل الرسمي · SoundCloud{scAuthorLabel ? ` — ${scAuthorLabel}` : ''}
              </span>
              {isLoading && <Loader2 className="w-3 h-3 animate-spin shrink-0" />}
            </span>
            <a
              href={scExternalUrl || currentEpisode.audio_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink hover:text-accent shrink-0"
            >
              <span>فتح المصدر</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <iframe
            ref={scIframeRef}
            title={`مشغّل SoundCloud الرسمي — ${currentEpisode.title}`}
            src={scWidgetUrl}
            allow="autoplay; encrypted-media"
            className="w-full h-[112px] border-0 bg-surface block"
          />
        </aside>
      )}
    </AudioPlayerContext.Provider>
  );
}

export function useAudioPlayer(): AudioContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) throw new Error('useAudioPlayer must be used inside AudioPlayerProvider');
  return ctx;
}
