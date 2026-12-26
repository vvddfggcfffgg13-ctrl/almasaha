import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { PodcastEpisode } from '../types/database';

interface AudioContextValue {
  currentEpisode: PodcastEpisode | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  hasRealAudio: boolean;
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
  const [currentEpisode, setCurrentEpisode] = useState<PodcastEpisode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.85);

  const hasRealAudio = Boolean(currentEpisode?.audio_url);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = volume;
    audioRef.current = audio;

    const onTime = () => {
      setCurrentTime(audio.currentTime);
      if (currentEpisode?.id) {
        try {
          const map = JSON.parse(localStorage.getItem(POSITION_KEY) || '{}');
          map[currentEpisode.id] = Math.floor(audio.currentTime);
          localStorage.setItem(POSITION_KEY, JSON.stringify(map));
        } catch {
          // ignore
        }
      }
    };
    const onLoaded = () => setDuration(audio.duration || 0);
    const onEnd = () => setIsPlaying(false);

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('ended', onEnd);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('ended', onEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playEpisode = (episode: PodcastEpisode) => {
    const audio = audioRef.current;
    setCurrentEpisode(episode);
    setDuration(episode.duration_seconds || 0);

    let savedPos = 0;
    try {
      const map = JSON.parse(localStorage.getItem(POSITION_KEY) || '{}');
      savedPos = Number(map[episode.id] || 0);
    } catch {
      savedPos = 0;
    }

    if (audio && episode.audio_url) {
      if (audio.src !== episode.audio_url) {
        audio.src = episode.audio_url;
        audio.currentTime = savedPos;
      }
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      setCurrentTime(savedPos);
      setIsPlaying(false);
    }
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !currentEpisode?.audio_url) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const seek = (seconds: number) => {
    const clamped = Math.max(0, Math.min(seconds, duration || seconds));
    setCurrentTime(clamped);
    if (audioRef.current && currentEpisode?.audio_url) {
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
      audioRef.current.src = '';
    }
    setIsPlaying(false);
    setCurrentEpisode(null);
    setCurrentTime(0);
  };

  return (
    <AudioPlayerContext.Provider
      value={{
        currentEpisode,
        isPlaying,
        currentTime,
        duration,
        volume,
        hasRealAudio,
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
