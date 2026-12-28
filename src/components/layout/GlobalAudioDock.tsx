import { MiniAudioPlayer } from './MiniAudioPlayer';
import { ExpandedAudioPlayer } from './ExpandedAudioPlayer';

/**
 * App-level persistent global audio player dock.
 * Mounted once outside <Routes> and <MainLayout> so internal navigation
 * never unmounts the player, interrupts audio, or resets playback position.
 */
export function GlobalAudioDock() {
  return (
    <>
      <MiniAudioPlayer />
      <ExpandedAudioPlayer />
    </>
  );
}
