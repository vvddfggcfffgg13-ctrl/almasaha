import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { classifyAudioUrl } from '../lib/mediaMeta';
import type { PodcastEpisode } from '../types/database';

interface AudioContextValue {
  currentEpisode: PodcastEpisode | null;
  isPlaying: boolean;
  isLoading: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  hasRealAudio: boolean;
  playEpisode: (episode: PodcastEpisode) => void;
  togglePlay: () => void;
  retryAudio: () => void;
  seek: (seconds: number) => void;
  skip: (deltaSeconds: number) => void;
  setVolume: (vol: number) => void;
  closePlayer: () => void;
}

const AudioPlayerContext = createContext<AudioContextValue | null>(null);
const POSITION_KEY = 'almasaha-audio-pos';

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

export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentEpisodeRef = useRef<PodcastEpisode | null>(null);
  const pendingSeekRef = useRef<number>(0);

  const [currentEpisode, setCurrentEpisode] = useState<PodcastEpisode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.85);

  const sourceKind = classifyAudioUrl(currentEpisode?.audio_url);
  const hasRealAudio = sourceKind === 'storage' || sourceKind === 'direct';

  useEffect(() => {
    currentEpisodeRef.current = currentEpisode;
  }, [currentEpisode]);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = volume;
    audioRef.current = audio;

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

  const playEpisode = useCallback((episode: PodcastEpisode) => {
    const audio = audioRef.current;
    const kind = classifyAudioUrl(episode.audio_url);

    setCurrentEpisode(episode);
    currentEpisodeRef.current = episode;
    setDuration(episode.duration_seconds || 0);
    setError(null);

    if (kind === 'youtube') {
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      setIsPlaying(false);
      setIsLoading(false);
      setError('هذه الحلقة مرفقة برابط YouTube؛ افتح صفحة تفاصيل الحلقة لتشغيلها عبر المشغل الرسمي.');
      return;
    }

    if (kind === 'invalid') {
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      setIsPlaying(false);
      setIsLoading(false);
      setError('لا يوجد ملف صوتي مباشر صالح لهذه الحلقة.');
      return;
    }

    const savedPos = readSavedPosition(episode.id);
    pendingSeekRef.current = savedPos;
    setCurrentTime(savedPos);

    if (audio) {
      setIsLoading(true);
      if (audio.src !== episode.audio_url) {
        audio.src = episode.audio_url;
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
            setError('تعذّر بدء التشغيل تلقائياً. اضغط على زر التشغيل أو تحقق من صلاحية رابط الصوت.');
          }
        });
    }
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    const ep = currentEpisodeRef.current;
    if (!audio || !ep) return;
    const kind = classifyAudioUrl(ep.audio_url);
    if (kind !== 'storage' && kind !== 'direct') return;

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
    playEpisode(ep);
  }, [playEpisode]);

  const seek = useCallback(
    (seconds: number) => {
      const clamped = Math.max(0, Math.min(seconds, duration || seconds));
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
    setCurrentEpisode(null);
    currentEpisodeRef.current = null;
    setCurrentTime(0);
  }, []);

  return (
    <AudioPlayerContext.Provider
      value={{
        currentEpisode,
        isPlaying,
        isLoading,
        error,
        currentTime,
        duration,
        volume,
        hasRealAudio,
        playEpisode,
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
