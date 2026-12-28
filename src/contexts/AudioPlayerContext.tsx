import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { classifyAudioUrl } from '../lib/mediaMeta';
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
  hasRealAudio: boolean;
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
  return kind === 'storage' || kind === 'direct';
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

export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const initial = useRef<PersistedQueueState | null>(null);
  if (initial.current === null && typeof window !== 'undefined') {
    initial.current = readPersistedQueue();
  }

  const audioRef = useRef<HTMLAudioElement | null>(null);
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

  const sourceKind = classifyAudioUrl(currentEpisode?.audio_url);
  const hasRealAudio = sourceKind === 'storage' || sourceKind === 'direct';
  const hasPrev = queue.length > 1 && currentIndex > 0;
  const hasNext = queue.length > 1 && currentIndex >= 0 && currentIndex < queue.length - 1;

  useEffect(() => {
    currentEpisodeRef.current = currentEpisode;
  }, [currentEpisode]);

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
    persistQueueState({
      currentEpisode,
      queue,
      queueTitle,
      currentIndex,
      autoAdvance,
      volume,
    });
  }, [currentEpisode, queue, queueTitle, currentIndex, autoAdvance, volume]);

  const startPlayback = useCallback((episode: PodcastEpisode, resetSavedPosition = false) => {
    const audio = audioRef.current;
    const kind = classifyAudioUrl(episode.audio_url);

    // Always halt any previously playing audio cleanly before switching
    if (audio) {
      audio.pause();
    }

    setCurrentEpisode(episode);
    currentEpisodeRef.current = episode;
    setDuration(episode.duration_seconds || 0);
    setError(null);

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

    if (audio) {
      setIsLoading(true);
      if (audio.src !== episode.audio_url) {
        audio.src = episode.audio_url;
        audio.load();
      } else if (resetSavedPosition) {
        audio.currentTime = 0;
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
            setError('تعذّر بدء التشغيل تلقائياً. اضغط على زر التشغيل أو تحقق من صلاحية رابط الصوت.');
          }
        });
    }
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = volume;
    audioRef.current = audio;

    // Preload saved episode metadata without auto-playing
    const savedEp = currentEpisodeRef.current;
    if (savedEp && isPlayable(savedEp)) {
      audio.src = savedEp.audio_url;
      pendingSeekRef.current = readSavedPosition(savedEp.id);
    }

    const onTime = () => {
      setCurrentTime(audio.currentTime);
      const ep = currentEpisodeRef.current;
      if (ep?.id && audio.currentTime > 0) {
        savePosition(ep.id, audio.currentTime);
      }
    };
    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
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
      setIsPlaying(false);
      const ep = currentEpisodeRef.current;
      if (ep?.id) savePosition(ep.id, 0);

      // Auto-advance to the next playable item in the active queue
      if (autoAdvanceRef.current) {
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
      }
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
      startPlayback(episode, false);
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
    const audio = audioRef.current;
    // If more than 4 seconds played, restart current track first
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      setCurrentTime(0);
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
    const audio = audioRef.current;
    const ep = currentEpisodeRef.current;
    if (!audio || !ep) return;
    if (!isPlayable(ep)) return;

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
  }, [isPlaying]);

  const retryAudio = useCallback(() => {
    const ep = currentEpisodeRef.current;
    if (!ep) return;
    const audio = audioRef.current;
    if (audio) {
      audio.removeAttribute('src');
      audio.load();
    }
    startPlayback(ep, false);
  }, [startPlayback]);

  const seek = useCallback(
    (seconds: number) => {
      const maxVal = duration || currentEpisodeRef.current?.duration_seconds || seconds;
      const clamped = Math.max(0, Math.min(seconds, maxVal));
      setCurrentTime(clamped);
      if (audioRef.current && hasRealAudio) {
        audioRef.current.currentTime = clamped;
      }
    },
    [duration, hasRealAudio]
  );

  const skip = useCallback((delta: number) => seek(currentTime + delta), [seek, currentTime]);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (audioRef.current) audioRef.current.volume = clamped;
  }, []);

  const closePlayer = useCallback(() => {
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
    setDuration(0);
  }, []);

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
        hasRealAudio,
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
        retryAudio,
        seek,
        skip,
        setVolume,
        closePlayer,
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
