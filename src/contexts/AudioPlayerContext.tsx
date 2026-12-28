import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { isYouTubePageUrl } from '../lib/mediaHelpers';
import { sanitizeUrl } from '../lib/utils';
import type { PodcastEpisode } from '../types/database';

interface AudioContextValue {
  currentEpisode: PodcastEpisode | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  hasRealAudio: boolean;
  isYouTubeEpisode: boolean;
  audioError: string | null;
  playEpisode: (episode: PodcastEpisode) => void;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  skip: (deltaSeconds: number) => void;
  setVolume: (vol: number) => void;
  closePlayer: () => void;
}

const AudioPlayerContext = createContext<AudioContextValue | null>(null);
const POSITION_KEY = 'almasaha-audio-pos';

export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentEpisodeRef = useRef<PodcastEpisode | null>(null);

  const [currentEpisode, setCurrentEpisode] = useState<PodcastEpisode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.85);
  const [audioError, setAudioError] = useState<string | null>(null);

  const safeAudioUrl = sanitizeUrl(currentEpisode?.audio_url);
  const isYouTubeEpisode = Boolean(safeAudioUrl && isYouTubePageUrl(safeAudioUrl));
  const hasRealAudio = Boolean(safeAudioUrl && !isYouTubeEpisode);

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
      const epId = currentEpisodeRef.current?.id;
      if (epId && audio.currentTime > 1) {
        try {
          const map = JSON.parse(localStorage.getItem(POSITION_KEY) || '{}');
          map[epId] = Math.floor(audio.currentTime);
          localStorage.setItem(POSITION_KEY, JSON.stringify(map));
        } catch {
          // ignore storage quota errors
        }
      }
    };
    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      setIsLoading(false);
      setAudioError(null);
    };
    const onWaiting = () => setIsLoading(true);
    const onCanPlay = () => setIsLoading(false);
    const onPlay = () => {
      setIsPlaying(true);
      setIsLoading(false);
      setAudioError(null);
    };
    const onPause = () => setIsPlaying(false);
    const onEnd = () => setIsPlaying(false);
    const onError = () => {
      setIsPlaying(false);
      setIsLoading(false);
      if (audio.src) {
        setAudioError('تعذّر تحميل الملف الصوتي. تحقق من صحة الرابط أو اتصال الإنترنت.');
      }
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnd);
    audio.addEventListener('error', onError);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnd);
      audio.removeEventListener('error', onError);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playEpisode = (episode: PodcastEpisode) => {
    // Only published episodes can play in the public player
    if (episode.is_published === false) {
      setAudioError('هذه الحلقة غير منشورة حالياً ولا يمكن تشغيلها للزوار.');
      return;
    }

    const audio = audioRef.current;
    const safeUrl = sanitizeUrl(episode.audio_url);
    currentEpisodeRef.current = episode;
    setCurrentEpisode(episode);
    setDuration(episode.duration_seconds || 0);
    setAudioError(null);

    if (!safeUrl) {
      setIsPlaying(false);
      setIsLoading(false);
      setAudioError('لا يوجد ملف صوتي مرفق بهذه الحلقة.');
      return;
    }

    if (isYouTubePageUrl(safeUrl)) {
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      setIsPlaying(false);
      setIsLoading(false);
      setAudioError('هذه الحلقة مضمّنة عبر YouTube — افتح صفحة تفاصيل الحلقة للاستماع والمشاهدة.');
      return;
    }

    let savedPos = 0;
    try {
      const map = JSON.parse(localStorage.getItem(POSITION_KEY) || '{}');
      savedPos = Number(map[episode.id] || 0);
    } catch {
      savedPos = 0;
    }

    if (audio) {
      if (audio.src !== safeUrl) {
        setIsLoading(true);
        audio.src = safeUrl;
        audio.load();
        if (savedPos > 0) {
          const restoreOnce = () => {
            if (savedPos < (audio.duration || Infinity) - 3) {
              audio.currentTime = savedPos;
            }
            audio.removeEventListener('loadedmetadata', restoreOnce);
          };
          audio.addEventListener('loadedmetadata', restoreOnce);
        }
      }
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsLoading(false);
          setAudioError(null);
        })
        .catch(() => {
          setIsPlaying(false);
          setIsLoading(false);
          setAudioError('تعذّر بدء التشغيل التلقائي. اضغط زر التشغيل مرة أخرى أو تحقق من رابط الصوت.');
        });
    }
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !hasRealAudio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      setAudioError(null);
      setIsLoading(true);
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setIsLoading(false);
        })
        .catch(() => {
          setIsPlaying(false);
          setIsLoading(false);
          setAudioError('تعذّر تشغيل الملف الصوتي. تأكد من أن الرابط مباشر ومتاح.');
        });
    }
  };

  const seek = (seconds: number) => {
    const clamped = Math.max(0, Math.min(seconds, duration || seconds));
    setCurrentTime(clamped);
    if (audioRef.current && hasRealAudio) {
      audioRef.current.currentTime = clamped;
    }
  };

  const skip = (delta: number) => seek(currentTime + delta);

  const setVolume = (vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (audioRef.current) audioRef.current.volume = clamped;
  };

  const closePlayer = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    currentEpisodeRef.current = null;
    setIsPlaying(false);
    setIsLoading(false);
    setAudioError(null);
    setCurrentEpisode(null);
    setCurrentTime(0);
  };

  return (
    <AudioPlayerContext.Provider
      value={{
        currentEpisode,
        isPlaying,
        isLoading,
        currentTime,
        duration,
        volume,
        hasRealAudio,
        isYouTubeEpisode,
        audioError,
        playEpisode,
        togglePlay,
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
