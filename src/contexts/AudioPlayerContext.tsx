import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { classifyAudioUrl, type AudioSourceKind } from '../lib/mediaMeta';
import type { PodcastEpisode } from '../types/database';

export interface ExternalEmbedController {
  togglePlay?: () => void;
  pause?: () => void;
  seek?: (seconds: number) => void;
  setVolume?: (volume: number) => void;
}

export interface ExternalPlaybackReport {
  isPlaying?: boolean;
  isLoading?: boolean;
  currentTime?: number;
  duration?: number;
  error?: string | null;
}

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
  isExternalOnly: boolean;
  externalSourceUrl: string | null;
  isRealAudioReactive: boolean;
  shouldAutoPlayEmbed: boolean;
  embedPlayNonce: number;
  canToggleCurrent: boolean;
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
  reportExternalPlaybackState: (state: ExternalPlaybackReport) => void;
  registerExternalController: (controller: ExternalEmbedController | null) => void;
}

const AudioPlayerContext = createContext<AudioContextValue | null>(null);
const POSITION_KEY = 'almasaha-audio-pos';
const QUEUE_KEY = 'almasaha-audio-queue-v1';

const EXTERNAL_SOURCE_NOTICE =
  'يتطلب هذا المصدر مشغّله الرسمي ولا يسمح بالتشغيل المباشر داخل مشغّل المساحة المخصص. يمكنك فتحه في مصدره الأصلي للاستماع.';

interface PersistedQueueState {
  currentEpisode: PodcastEpisode | null;
  queue: PodcastEpisode[];
  queueTitle: string | null;
  currentIndex: number;
  autoAdvance: boolean;
  volume: number;
}

function isDirectPlayable(ep: PodcastEpisode | null | undefined): boolean {
  if (!ep) return false;
  const kind = classifyAudioUrl(ep.audio_url);
  return kind === 'storage' || kind === 'direct';
}

function isExternalOnlyKind(kind: AudioSourceKind): boolean {
  return kind === 'soundcloud' || kind === 'youtube' || kind === 'spotify';
}

function isSameOriginAudioUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof window === 'undefined') return false;
  try {
    const resolved = new URL(rawUrl, window.location.origin);
    return resolved.origin === window.location.origin;
  } catch {
    return false;
  }
}

function setGlobalAudioEnergy(value: number) {
  if (typeof document === 'undefined') return;
  const clamped = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  document.documentElement.style.setProperty('--almasaha-audio-energy', clamped.toFixed(3));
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
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const energyRafRef = useRef<number | null>(null);
  const externalControllerRef = useRef<ExternalEmbedController | null>(null);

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
  const [isRealAudioReactive, setIsRealAudioReactive] = useState(false);
  const [shouldAutoPlayEmbed, setShouldAutoPlayEmbed] = useState(false);
  const [embedPlayNonce, setEmbedPlayNonce] = useState(0);

  const sourceKind = classifyAudioUrl(currentEpisode?.audio_url);
  const hasRealAudio = sourceKind === 'storage' || sourceKind === 'direct';
  const isExternalOnly = isExternalOnlyKind(sourceKind);
  const externalSourceUrl = isExternalOnly ? currentEpisode?.audio_url ?? null : null;
  const hasPlayableAudio = hasRealAudio;
  const canToggleCurrent =
    hasRealAudio ||
    (sourceKind === 'soundcloud' && currentEpisode?.allow_official_embed !== false);
  const hasPrev = queue.length > 1 && currentIndex > 0;
  const hasNext = queue.length > 1 && currentIndex >= 0 && currentIndex < queue.length - 1;

  // Safely attach Web Audio API analyser ONLY for same-origin audio URLs.
  // Never force crossOrigin="anonymous" on arbitrary external MP3 URLs because missing CORS headers break playback.
  const ensureSameOriginAnalyser = useCallback((url: string | null | undefined) => {
    const audio = audioRef.current;
    if (!audio || !url || !isSameOriginAudioUrl(url)) {
      setIsRealAudioReactive(false);
      return false;
    }
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        setIsRealAudioReactive(false);
        return false;
      }
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      if (!mediaSourceRef.current) {
        const source = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.78;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        mediaSourceRef.current = source;
        analyserRef.current = analyser;
      }
      setIsRealAudioReactive(Boolean(analyserRef.current));
      return Boolean(analyserRef.current);
    } catch {
      setIsRealAudioReactive(false);
      return false;
    }
  }, []);

  // Drive CSS variable --almasaha-audio-energy via requestAnimationFrame when playing
  useEffect(() => {
    if (!isPlaying || !isRealAudioReactive || !analyserRef.current) {
      if (energyRafRef.current !== null) {
        cancelAnimationFrame(energyRafRef.current);
        energyRafRef.current = null;
      }
      setGlobalAudioEnergy(0);
      return;
    }

    const analyser = analyserRef.current;
    const bins = new Uint8Array(analyser.frequencyBinCount);
    let active = true;

    const tick = () => {
      if (!active) return;
      analyser.getByteFrequencyData(bins);
      let weightedSum = 0;
      let weightTotal = 0;
      const count = Math.min(bins.length, 16);
      for (let i = 0; i < count; i += 1) {
        const weight = i < 6 ? 1.5 : 1;
        weightedSum += (bins[i] / 255) * weight;
        weightTotal += weight;
      }
      const energy = weightTotal > 0 ? weightedSum / weightTotal : 0;
      setGlobalAudioEnergy(Math.min(1, energy * 1.25));
      energyRafRef.current = requestAnimationFrame(tick);
    };

    energyRafRef.current = requestAnimationFrame(tick);
    return () => {
      active = false;
      if (energyRafRef.current !== null) {
        cancelAnimationFrame(energyRafRef.current);
        energyRafRef.current = null;
      }
      setGlobalAudioEnergy(0);
    };
  }, [isPlaying, isRealAudioReactive]);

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

  const startPlaybackRef = useRef<(episode: PodcastEpisode, resetSavedPosition?: boolean, autoPlay?: boolean) => void>(
    () => undefined
  );

  const advanceQueueOnFinish = useCallback(() => {
    setIsPlaying(false);
    const ep = currentEpisodeRef.current;
    if (ep?.id) savePosition(ep.id, 0);

    if (autoAdvanceRef.current) {
      const list = queueRef.current;
      let nextIdx = currentIndexRef.current + 1;
      while (nextIdx < list.length && !isDirectPlayable(list[nextIdx])) {
        nextIdx += 1;
      }
      if (nextIdx >= 0 && nextIdx < list.length) {
        setCurrentIndex(nextIdx);
        currentIndexRef.current = nextIdx;
        startPlaybackRef.current(list[nextIdx], true);
      }
    }
  }, []);

  const startPlayback = useCallback(
    (episode: PodcastEpisode, resetSavedPosition = false, autoPlay = true) => {
      const audio = audioRef.current;
      const kind = classifyAudioUrl(episode.audio_url);

      // Always stop any active HTML5 or official-embed playback first so two tracks never play simultaneously
      if (audio) {
        audio.pause();
      }
      if (externalControllerRef.current?.pause) {
        externalControllerRef.current.pause();
      }

      setCurrentEpisode(episode);
      currentEpisodeRef.current = episode;
      setDuration(episode.duration_seconds || 0);
      durationRef.current = episode.duration_seconds || 0;
      setError(null);
      syncMediaSessionMetadata(episode);

      // Official external embed sources (SoundCloud / Spotify / YouTube) are mounted visibly inside the persistent dock.
      // Never extract audio streams or hide mandatory platform branding/controls.
      if (isExternalOnlyKind(kind)) {
        if (audio) {
          audio.removeAttribute('src');
          audio.load();
        }
        setIsRealAudioReactive(false);
        setCurrentTime(0);
        currentTimeRef.current = 0;
        setIsPlaying(false);
        setShouldAutoPlayEmbed(autoPlay);
        if (autoPlay) setEmbedPlayNonce((n) => n + 1);

        if (episode.allow_official_embed === false) {
          setIsLoading(false);
          setError(EXTERNAL_SOURCE_NOTICE);
        } else {
          setIsLoading(kind === 'soundcloud' && autoPlay);
          setError(null);
        }
        return;
      }

      setShouldAutoPlayEmbed(false);

      if (kind === 'invalid') {
        if (audio) {
          audio.removeAttribute('src');
          audio.load();
        }
        setIsRealAudioReactive(false);
        setCurrentTime(0);
        currentTimeRef.current = 0;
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
        ensureSameOriginAnalyser(episode.audio_url);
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
    [ensureSameOriginAnalyser]
  );

  useEffect(() => {
    startPlaybackRef.current = startPlayback;
  }, [startPlayback]);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = volume;
    audioRef.current = audio;

    // Restore saved episode metadata without auto-playing on initial page load
    const savedEp = currentEpisodeRef.current;
    if (savedEp) {
      const savedKind = classifyAudioUrl(savedEp.audio_url);
      if (isDirectPlayable(savedEp)) {
        audio.src = savedEp.audio_url;
        pendingSeekRef.current = readSavedPosition(savedEp.id);
      } else if (isExternalOnlyKind(savedKind)) {
        setShouldAutoPlayEmbed(false);
        if (savedEp.allow_official_embed === false) {
          setError(EXTERNAL_SOURCE_NOTICE);
        }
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
      if (currentEpisodeRef.current && isDirectPlayable(currentEpisodeRef.current)) {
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
      setGlobalAudioEnergy(0);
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

      const kind = classifyAudioUrl(episode.audio_url);
      if (isExternalOnlyKind(kind)) {
        // Same official embed already loaded in the persistent dock: toggle playback without reloading
        if (
          currentEpisodeRef.current?.id === episode.id &&
          externalControllerRef.current?.togglePlay &&
          episode.allow_official_embed !== false
        ) {
          setCurrentEpisode(episode);
          currentEpisodeRef.current = episode;
          externalControllerRef.current.togglePlay();
          return;
        }
        startPlayback(episode, false, episode.allow_official_embed !== false);
        return;
      }

      // If same direct episode is already loaded and paused, resume smoothly without restarting
      if (
        currentEpisodeRef.current?.id === episode.id &&
        audioRef.current &&
        audioRef.current.src === episode.audio_url &&
        audioRef.current.paused
      ) {
        // Keep latest episode metadata (e.g. updated player_logo_id) in sync
        setCurrentEpisode(episode);
        currentEpisodeRef.current = episode;
        setError(null);
        setIsLoading(true);
        ensureSameOriginAnalyser(episode.audio_url);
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

      startPlayback(episode, false, true);
    },
    [ensureSameOriginAnalyser, startPlayback]
  );

  const playQueue = useCallback(
    (episodes: PodcastEpisode[], startIndex = 0, title?: string) => {
      const playableList = episodes.filter((ep) => Boolean(ep && ep.id && isDirectPlayable(ep)));
      if (playableList.length === 0) {
        // If user clicked an official-embed item directly, launch it in the persistent dock
        const requested = episodes[startIndex] || episodes[0];
        if (requested && isExternalOnlyKind(classifyAudioUrl(requested.audio_url))) {
          setQueue([requested]);
          queueRef.current = [requested];
          setQueueTitle(title?.trim() || null);
          setCurrentIndex(0);
          currentIndexRef.current = 0;
          startPlayback(requested, false, requested.allow_official_embed !== false);
          return;
        }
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
    while (nextIdx < list.length && !isDirectPlayable(list[nextIdx])) {
      nextIdx += 1;
    }
    if (nextIdx >= 0 && nextIdx < list.length) {
      setCurrentIndex(nextIdx);
      currentIndexRef.current = nextIdx;
      startPlayback(list[nextIdx], true);
    }
  }, [startPlayback]);

  const prevTrack = useCallback(() => {
    if (currentTimeRef.current > 4 && hasRealAudio) {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      setCurrentTime(0);
      currentTimeRef.current = 0;
      return;
    }
    const list = queueRef.current;
    let prevIdx = currentIndexRef.current - 1;
    while (prevIdx >= 0 && !isDirectPlayable(list[prevIdx])) {
      prevIdx -= 1;
    }
    if (prevIdx >= 0) {
      setCurrentIndex(prevIdx);
      currentIndexRef.current = prevIdx;
      startPlayback(list[prevIdx], true);
    }
  }, [hasRealAudio, startPlayback]);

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
    if (!ep) return;

    if (!isDirectPlayable(ep)) {
      if (externalControllerRef.current?.togglePlay) {
        externalControllerRef.current.togglePlay();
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
      ensureSameOriginAnalyser(ep.audio_url);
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
  }, [ensureSameOriginAnalyser, isPlaying]);

  const pauseAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    if (externalControllerRef.current?.pause) {
      externalControllerRef.current.pause();
    }
    setIsPlaying(false);
    setIsLoading(false);
  }, []);

  const retryAudio = useCallback(() => {
    const ep = currentEpisodeRef.current;
    if (!ep || !isDirectPlayable(ep)) return;
    const audio = audioRef.current;
    if (audio) {
      audio.removeAttribute('src');
      audio.load();
    }
    startPlayback(ep, false, true);
  }, [startPlayback]);

  const seek = useCallback(
    (seconds: number) => {
      const maxVal = durationRef.current || currentEpisodeRef.current?.duration_seconds || seconds;
      const clamped = Math.max(0, Math.min(seconds, maxVal));
      if (!hasRealAudio) {
        if (externalControllerRef.current?.seek) {
          setCurrentTime(clamped);
          currentTimeRef.current = clamped;
          externalControllerRef.current.seek(clamped);
        }
        return;
      }
      setCurrentTime(clamped);
      currentTimeRef.current = clamped;
      if (audioRef.current) {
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
    if (externalControllerRef.current?.setVolume) {
      externalControllerRef.current.setVolume(clamped);
    }
  }, []);

  const reportExternalPlaybackState = useCallback((state: ExternalPlaybackReport) => {
    if (typeof state.isPlaying === 'boolean') setIsPlaying(state.isPlaying);
    if (typeof state.isLoading === 'boolean') setIsLoading(state.isLoading);
    if (typeof state.currentTime === 'number' && Number.isFinite(state.currentTime)) {
      setCurrentTime(state.currentTime);
      currentTimeRef.current = state.currentTime;
    }
    if (typeof state.duration === 'number' && Number.isFinite(state.duration) && state.duration > 0) {
      setDuration(state.duration);
      durationRef.current = state.duration;
    }
    if (state.error !== undefined) setError(state.error);
  }, []);

  const registerExternalController = useCallback((controller: ExternalEmbedController | null) => {
    externalControllerRef.current = controller;
  }, []);

  const closePlayer = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    if (externalControllerRef.current?.pause) {
      externalControllerRef.current.pause();
    }
    externalControllerRef.current = null;
    setShouldAutoPlayEmbed(false);
    setIsRealAudioReactive(false);
    setGlobalAudioEnergy(0);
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
  }, []);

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
      if (!ep || !isDirectPlayable(ep)) return;
      const audio = audioRef.current;
      if (!audio) return;
      ensureSameOriginAnalyser(ep.audio_url);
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
  }, [hasPrev, hasNext, currentTime, ensureSameOriginAnalyser, prevTrack, nextTrack, seek, closePlayer]);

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
        isExternalOnly,
        externalSourceUrl,
        isRealAudioReactive,
        shouldAutoPlayEmbed,
        embedPlayNonce,
        canToggleCurrent,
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
        reportExternalPlaybackState,
        registerExternalController,
      }}
    >
      {children}
    </AudioPlayerContext.Provider>
  );
}

export function useAudioPlayer(): AudioContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) throw new Error('useAudioPlayer must be used inside AudioPlayerProvider');
  return ctx;
}
