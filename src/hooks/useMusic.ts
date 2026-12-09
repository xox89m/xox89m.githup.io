import { useState, useEffect } from 'react';
import { musicStore, MusicState, PlaylistItem } from '../services/musicStore';

export function useMusic() {
  const [state, setState] = useState<MusicState>(() => musicStore.getState());

  useEffect(() => {
    const unsubscribe = musicStore.subscribe(() => {
      setState({ ...musicStore.getState() });
    });
    return unsubscribe;
  }, []);

  const currentTrack: PlaylistItem = musicStore.getCurrentTrack();

  return {
    ...state,
    currentTrack,
    togglePlay: () => musicStore.togglePlay(),
    setIsPlaying: (playing: boolean) => musicStore.setIsPlaying(playing),
    nextTrack: (fromAutoEnd = false) => musicStore.nextTrack(fromAutoEnd),
    prevTrack: () => musicStore.prevTrack(),
    selectTrack: (idx: number) => musicStore.selectTrack(idx),
    selectTrackById: (id: string) => musicStore.selectTrackById(id),
    seekTo: (sec: number) => musicStore.seekTo(sec),
    clearSeekTarget: () => musicStore.clearSeekTarget(),
    jumpToBestPart: () => musicStore.jumpToBestPart(),
    setVolume: (vol: number) => musicStore.setVolume(vol),
    toggleMute: () => musicStore.toggleMute(),
    toggleShuffle: () => musicStore.toggleShuffle(),
    cycleRepeatMode: () => musicStore.cycleRepeatMode(),
    cycleCrossfade: () => musicStore.cycleCrossfade(),
    addToUpNext: (trackId: string) => musicStore.addToUpNext(trackId),
    removeFromUpNext: (trackId: string) => musicStore.removeFromUpNext(trackId),
    addCustomTrack: (
      track: Omit<PlaylistItem, 'id' | 'isCustom'> & { id?: string },
      options?: { syncOnline?: boolean; addedBy?: string; autoPlay?: boolean }
    ) => musicStore.addCustomTrack(track, options),
    removeCustomTrack: (id: string) => musicStore.removeCustomTrack(id),
    deleteTrackAsAdmin: (trackId: string, adminProof: string | null) =>
      musicStore.deleteTrackAsAdmin(trackId, adminProof),
    setProgress: (cur: number, dur?: number) => musicStore.setProgress(cur, dur)
  };
}
