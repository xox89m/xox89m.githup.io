import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Upload,
  Music,
  X,
  Plus,
  Trash2,
  Disc3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Eye,
  GripVertical,
  AlertCircle,
  Search,
  Shuffle,
  Repeat,
  Repeat1,
  Sparkles,
  ListPlus,
  Shield,
  SlidersHorizontal,
  ExternalLink,
  Loader2,
  AlignLeft,
  Film,
  Link2,
  Radio,
  Globe
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMusic } from '../hooks/useMusic';
import {
  musicStore,
  MusicStoreService,
  PlaylistItem,
  DISCOVER_CATALOG,
  LYRICS_STARLOST,
  getTrackCoverUrl,
  getTrackAccentColor,
  isAdFreeTrack,
  getTrackSourceLabel,
  TrackCategory
} from '../services/musicStore';
import {
  AudiusTrack,
  AUDIUS_GENRE_CHIPS,
  searchAudiusTracks,
  getTrendingAudiusTracks,
  isAudiusUrl,
  resolveAudiusUrl
} from '../services/audiusService';
import {
  YouTubeSearchResult,
  YOUTUBE_QUICK_MOODS,
  searchYouTubeTracks
} from '../services/youtubeSearchService';
import { VideoToAudioConverter } from './VideoToAudioConverter';
import { loadCustomAudio, saveCustomAudio, deleteCustomAudio } from '../utils/audioStorage';
import { soundManager } from '../utils/audio';

interface Props {
  isGameActive?: boolean;
  isOpenModal?: boolean;
  onCloseModal?: () => void;
  onRequestOpenModal?: () => void;
  hideFloatingBar?: boolean;
  isAdmin?: boolean;
  currentUserName?: string;
  onAdminDeleteTrack?: (trackId: string) => Promise<{ ok: boolean; error?: string }>;
}

type ModalViewTab = 'now' | 'queue' | 'lyrics' | 'add';
type AddSubMode = 'convert' | 'url' | 'upload';
type FilterCategory = 'all' | 'adfree' | TrackCategory;

const CATEGORY_TABS: Array<{ id: FilterCategory; label: string }> = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'adfree', label: 'ไม่มีโฆษณา' },
  { id: 'thai', label: 'เพลงไทย' },
  { id: 'indie', label: 'อินดี้' },
  { id: 'lofi', label: 'Lofi โฟกัส' },
  { id: 'science', label: 'เพลงวิทย์' },
  { id: 'custom', label: 'เพิ่มเอง' }
];

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function TrackArtwork({
  track,
  sizeClass = 'h-11 w-11',
  roundedClass = 'rounded-xl',
  isPlaying = false,
  large = false
}: {
  track: PlaylistItem;
  sizeClass?: string;
  roundedClass?: string;
  isPlaying?: boolean;
  large?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const coverUrl = getTrackCoverUrl(track);
  const accent = getTrackAccentColor(track);

  useEffect(() => {
    setImgFailed(false);
  }, [track.id, coverUrl]);

  if (coverUrl && !imgFailed) {
    return (
      <div
        className={`relative overflow-hidden shrink-0 ${sizeClass} ${roundedClass} bg-zinc-900 shadow-lg ring-1 ring-white/15`}
      >
        <img
          src={coverUrl}
          alt={track.title}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
        {large && (
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-white/10 pointer-events-none" />
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden shrink-0 flex items-center justify-center ${sizeClass} ${roundedClass} shadow-lg ring-1 ring-white/15`}
      style={{
        background: `linear-gradient(135deg, ${accent} 0%, #18181b 100%)`
      }}
    >
      <Disc3
        className={`${large ? 'h-16 w-16' : 'h-5 w-5'} text-white/90 ${isPlaying ? 'animate-spin' : ''}`}
        style={{ animationDuration: '6s' }}
      />
    </div>
  );
}

export const MusicPlayer: React.FC<Props> = ({
  isGameActive = false,
  isOpenModal = false,
  onCloseModal,
  onRequestOpenModal,
  hideFloatingBar = false,
  isAdmin = false,
  currentUserName = 'ผู้เล่น',
  onAdminDeleteTrack
}) => {
  const {
    playlist,
    currentTrackIndex,
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    seekTarget,
    isShuffle,
    repeatMode,
    crossfadeSec,
    upNextIds,
    togglePlay,
    setIsPlaying,
    nextTrack,
    prevTrack,
    selectTrack,
    selectTrackById,
    seekTo,
    clearSeekTarget,
    jumpToBestPart,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeatMode,
    cycleCrossfade,
    addToUpNext,
    removeFromUpNext,
    addCustomTrack,
    removeCustomTrack,
    setProgress
  } = useMusic();

  const [activeTab, setActiveTab] = useState<ModalViewTab>('queue');
  const [addSubMode, setAddSubMode] = useState<AddSubMode>('convert');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<FilterCategory>('all');

  // Audius live ad-free search & trending state
  const [audiusGenre, setAudiusGenre] = useState<string>('all');
  const [audiusTrending, setAudiusTrending] = useState<AudiusTrack[]>([]);
  const [audiusSearchResults, setAudiusSearchResults] = useState<AudiusTrack[]>([]);
  const [isLoadingAudius, setIsLoadingAudius] = useState<boolean>(false);
  const [audiusError, setAudiusError] = useState<string | null>(null);

  // Live YouTube Music Search state
  const [ytSearchResults, setYtSearchResults] = useState<YouTubeSearchResult[]>([]);
  const [isSearchingYt, setIsSearchingYt] = useState<boolean>(false);
  const [ytSearchError, setYtSearchError] = useState<string | null>(null);
  const [activeYtMood, setActiveYtMood] = useState<string | null>(null);

  // Built-in YouTube Ad-Guard (auto-mutes & reloads past ad segments + Chrome Adblock helper)
  const [adGuardEnabled, setAdGuardEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('chem_yt_adguard_v1');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [showAdblockGuide, setShowAdblockGuide] = useState<boolean>(false);
  const [ytReloadNonce, setYtReloadNonce] = useState<number>(0);
  const [ytResumeStartSec, setYtResumeStartSec] = useState<number>(0);
  const isAdDetectedRef = useRef<boolean>(false);
  const lastAdReloadRef = useRef<number>(0);

  // Admin & user inline delete confirmation states
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingTrackId, setDeletingTrackId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Toggle between compact draggable floating widget and full floating bottom bar
  const [isBarHidden, setIsBarHidden] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('chem_music_bar_hidden');
      if (saved === 'true') return true;
      if (saved === 'false') return false;
      return typeof window !== 'undefined' ? window.innerWidth <= 768 : false;
    } catch {
      return typeof window !== 'undefined' ? window.innerWidth <= 768 : false;
    }
  });

  const toggleBarHidden = () => {
    setIsBarHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('chem_music_bar_hidden', next ? 'true' : 'false');
      } catch {}
      return next;
    });
  };

  // Add custom song form state
  const [inputUrl, setInputUrl] = useState<string>('');
  const [inputTitle, setInputTitle] = useState<string>('');
  const [inputArtist, setInputArtist] = useState<string>('');
  const [shareOnline, setShareOnline] = useState<boolean>(true);
  const [isFetchingMeta, setIsFetchingMeta] = useState<boolean>(false);
  const [isUploadingFiles, setIsUploadingFiles] = useState<boolean>(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addSuccess, setAddSuccess] = useState<string | null>(null);
  const [audioPlaybackError, setAudioPlaybackError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  const localElapsedRef = useRef<number>(currentTime);
  const lastSyncTimeRef = useRef<number>(Date.now());
  const isDraggingRef = useRef<boolean>(false);

  // Lock background page scroll cleanly while modal sheet is open
  useEffect(() => {
    if (!isOpenModal || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpenModal]);

  // Reset scroll position to top when switching tabs
  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  // Load custom local audio from IndexedDB if stored
  useEffect(() => {
    let hasPerIdLocal = false;
    playlist.forEach((track) => {
      if (track.type === 'audio' && (!track.src || track.src.startsWith('blob:'))) {
        hasPerIdLocal = true;
        loadCustomAudio(track.id).then((res) => {
          if (res) {
            const url = URL.createObjectURL(res.blob);
            musicStore.updateTrackSrc(track.id, url);
          }
        });
      }
    });

    // Legacy single-slot compatibility
    if (!hasPerIdLocal) {
      loadCustomAudio().then((res) => {
        if (res) {
          const url = URL.createObjectURL(res.blob);
          const exists = musicStore.getState().playlist.some((t) => t.id === 'stored_offline_audio');
          if (!exists) {
            addCustomTrack(
              {
                id: 'stored_offline_audio',
                title: res.name || 'ไฟล์เพลงของฉัน (ออฟไลน์)',
                artist: 'ไฟล์ในเครื่อง',
                type: 'audio',
                src: url,
                duration: 240,
                isLocalFile: true,
                category: 'custom'
              },
              { syncOnline: false, autoPlay: false }
            );
          } else {
            musicStore.updateTrackSrc('stored_offline_audio', url);
          }
        }
      });
    }
  }, []);

  // Load Audius ad-free trending tracks when Queue/Search modal is open
  useEffect(() => {
    if (!isOpenModal || activeTab !== 'queue') return;
    if (searchQuery.trim().length > 0) return;

    let cancelled = false;
    setIsLoadingAudius(true);
    setAudiusError(null);
    getTrendingAudiusTracks(audiusGenre, 10)
      .then((tracks) => {
        if (cancelled) return;
        setAudiusTrending(tracks);
        if (tracks.length === 0) {
          setAudiusError('ไม่สามารถโหลดรายการเพลงจาก Audius ได้ในขณะนี้');
        }
      })
      .catch(() => {
        if (!cancelled) setAudiusError('ไม่สามารถเชื่อมต่อ Audius ได้ในขณะนี้');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingAudius(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpenModal, activeTab, audiusGenre, searchQuery]);

  // Debounced live Audius ad-free search as user types
  useEffect(() => {
    if (!isOpenModal || activeTab !== 'queue') return;
    const q = searchQuery.trim();
    if (q.length < 2 || /^https?:\/\//i.test(q) || MusicStoreService.extractYouTubeId(q)) {
      setAudiusSearchResults([]);
      return;
    }

    let cancelled = false;
    setIsLoadingAudius(true);
    setAudiusError(null);
    const timer = setTimeout(() => {
      searchAudiusTracks(q, 12)
        .then((tracks) => {
          if (cancelled) return;
          setAudiusSearchResults(tracks);
        })
        .catch(() => {
          if (!cancelled) setAudiusSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setIsLoadingAudius(false);
        });
    }, 420);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpenModal, activeTab, searchQuery]);

  // Debounced live YouTube search as user types (or when selecting a YouTube mood chip)
  useEffect(() => {
    if (!isOpenModal || activeTab !== 'queue') return;
    const typedQuery = searchQuery.trim();
    const moodObj = activeYtMood ? YOUTUBE_QUICK_MOODS.find((m) => m.id === activeYtMood) : null;
    const effectiveQuery = typedQuery.length >= 2 ? typedQuery : moodObj?.query || '';

    if (
      !effectiveQuery ||
      /^https?:\/\//i.test(effectiveQuery) ||
      MusicStoreService.extractYouTubeId(effectiveQuery)
    ) {
      setYtSearchResults([]);
      setYtSearchError(null);
      setIsSearchingYt(false);
      return;
    }

    let cancelled = false;
    setIsSearchingYt(true);
    setYtSearchError(null);

    const delay = typedQuery.length >= 2 ? 360 : 80;
    const timer = setTimeout(() => {
      searchYouTubeTracks(effectiveQuery, 12)
        .then((items) => {
          if (cancelled) return;
          setYtSearchResults(items);
          if (items.length === 0) {
            setYtSearchError('ไม่พบเพลงที่ตรงกัน ลองค้นด้วยชื่อเพลงหรือชื่อศิลปินอื่น');
          }
        })
        .catch(() => {
          if (!cancelled) {
            setYtSearchResults([]);
            setYtSearchError('ค้นหาเพลงไม่สำเร็จชั่วคราว กรุณาลองใหม่');
          }
        })
        .finally(() => {
          if (!cancelled) setIsSearchingYt(false);
        });
    }, delay);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpenModal, activeTab, searchQuery, activeYtMood]);

  // Auto-fetch YouTube or Audius metadata when pasting a link in Add URL form
  useEffect(() => {
    const trimmed = inputUrl.trim();
    if (!trimmed || inputTitle.trim().length > 0) return;

    const ytId = MusicStoreService.extractYouTubeId(trimmed);
    if (ytId) {
      let cancelled = false;
      setIsFetchingMeta(true);
      MusicStoreService.fetchYouTubeMetadata(ytId).then((meta) => {
        if (cancelled) return;
        setIsFetchingMeta(false);
        if (meta?.title && !inputTitle.trim()) setInputTitle(meta.title);
        if (meta?.artist && !inputArtist.trim()) setInputArtist(meta.artist);
      });
      return () => {
        cancelled = true;
      };
    }

    if (isAudiusUrl(trimmed)) {
      let cancelled = false;
      setIsFetchingMeta(true);
      resolveAudiusUrl(trimmed).then((track) => {
        if (cancelled) return;
        setIsFetchingMeta(false);
        if (track?.title && !inputTitle.trim()) setInputTitle(track.title);
        if (track?.artist && !inputArtist.trim()) setInputArtist(track.artist);
      });
      return () => {
        cancelled = true;
      };
    }
  }, [inputUrl]);

  const sendListeningHandshake = () => {
    if (ytIframeRef.current && ytIframeRef.current.contentWindow) {
      try {
        ytIframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'listening', id: 1 }),
          '*'
        );
      } catch {}
    }
  };

  const sendYtCommand = (command: string, args: any[] = []) => {
    if (ytPlayerRef.current && typeof ytPlayerRef.current[command] === 'function') {
      try {
        ytPlayerRef.current[command](...args);
      } catch {}
    }
    if (ytIframeRef.current && ytIframeRef.current.contentWindow) {
      try {
        ytIframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: command, args }),
          '*'
        );
      } catch {}
    }
  };

  // Compute effective volume with BitChord crossfade fade-in / fade-out envelope
  const getEffectiveVolume = () => {
    if (isMuted) return 0;
    if (crossfadeSec <= 0 || duration <= crossfadeSec * 2 + 4) return volume;
    if (currentTime < crossfadeSec) {
      return volume * Math.max(0.15, currentTime / crossfadeSec);
    }
    const remaining = duration - currentTime;
    if (remaining > 0 && remaining < crossfadeSec) {
      return volume * Math.max(0.15, remaining / crossfadeSec);
    }
    return volume;
  };

  // YouTube player state listener, accurate time sync & built-in Ad-Guard
  useEffect(() => {
    const handleWindowMessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      try {
        const data = JSON.parse(event.data);
        if (data.event === 'infoDelivery' && data.info) {
          // Built-in Ad-Guard: detect ad video_id mismatch inside YouTube IFrame
          const reportedVid = data.info?.videoData?.video_id;
          if (
            adGuardEnabled &&
            currentTrack.type === 'youtube' &&
            typeof reportedVid === 'string' &&
            reportedVid.length === 11 &&
            currentTrack.src.length === 11
          ) {
            if (reportedVid !== currentTrack.src) {
              if (!isAdDetectedRef.current) {
                isAdDetectedRef.current = true;
                sendYtCommand('mute');
                const now = Date.now();
                if (now - lastAdReloadRef.current > 8000) {
                  lastAdReloadRef.current = now;
                  setYtResumeStartSec(Math.max(0, Math.floor(localElapsedRef.current)));
                  setYtReloadNonce((n) => n + 1);
                }
              }
              return;
            } else if (isAdDetectedRef.current) {
              isAdDetectedRef.current = false;
              if (!isMuted) {
                sendYtCommand('unMute');
                sendYtCommand('setVolume', [Math.round(getEffectiveVolume() * 100)]);
              }
            }
          }

          if (typeof data.info.currentTime === 'number') {
            localElapsedRef.current = data.info.currentTime;
            lastSyncTimeRef.current = Date.now();
            const dur =
              typeof data.info.duration === 'number' && data.info.duration > 0
                ? data.info.duration
                : currentTrack.duration || 242;
            setProgress(data.info.currentTime, dur);
          }
          if (typeof data.info.playerState === 'number') {
            if (data.info.playerState === 0 && !isAdDetectedRef.current) {
              nextTrack(true);
            } else if (data.info.playerState === 1 && !isPlaying) {
              setIsPlaying(true);
            }
          }
        } else if (data.event === 'onStateChange') {
          if (data.info === 0 && !isAdDetectedRef.current) {
            nextTrack(true);
          } else if (data.info === 1 && !isPlaying) {
            setIsPlaying(true);
          }
        }
      } catch {}
    };

    window.addEventListener('message', handleWindowMessage);
    return () => window.removeEventListener('message', handleWindowMessage);
  }, [
    isPlaying,
    isMuted,
    adGuardEnabled,
    nextTrack,
    setProgress,
    setIsPlaying,
    currentTrack.duration,
    currentTrack.src,
    currentTrack.type
  ]);

  // High-frequency accurate time polling
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;

    if (isPlaying) {
      lastSyncTimeRef.current = Date.now();
      localElapsedRef.current = currentTime;

      interval = setInterval(() => {
        if (currentTrack.type === 'youtube') {
          let updatedFromInstance = false;
          if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === 'function') {
            try {
              const cur = ytPlayerRef.current.getCurrentTime();
              const dur = ytPlayerRef.current.getDuration();
              if (typeof cur === 'number' && !isNaN(cur) && cur >= 0) {
                localElapsedRef.current = cur;
                lastSyncTimeRef.current = Date.now();
                setProgress(cur, dur > 0 ? dur : currentTrack.duration || 242);
                updatedFromInstance = true;
              }
            } catch {}
          }

          if (!updatedFromInstance) {
            sendListeningHandshake();
            const now = Date.now();
            const deltaSec = (now - lastSyncTimeRef.current) / 1000;
            if (deltaSec >= 0.25) {
              localElapsedRef.current += deltaSec;
              lastSyncTimeRef.current = now;
              const dur = currentTrack.duration || 242;
              if (localElapsedRef.current >= dur) {
                nextTrack(true);
              } else {
                setProgress(localElapsedRef.current, dur);
              }
            }
          }
        } else if (currentTrack.type === 'audio' && audioRef.current) {
          const cur = audioRef.current.currentTime;
          const dur = audioRef.current.duration;
          if (typeof cur === 'number' && !isNaN(cur)) {
            setProgress(cur, dur > 0 ? dur : currentTrack.duration || 240);
          }
        } else if (currentTrack.type === 'synth' && currentTrack.id !== 'empty_placeholder') {
          const now = Date.now();
          const deltaSec = (now - lastSyncTimeRef.current) / 1000;
          localElapsedRef.current += deltaSec;
          lastSyncTimeRef.current = now;
          const dur = currentTrack.duration || 2400;
          setProgress(localElapsedRef.current, dur);
        }
      }, 250);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isPlaying, currentTrack.id, currentTrack.type, currentTrack.duration, nextTrack, setProgress]);

  // Handle track switches and play command
  useEffect(() => {
    localElapsedRef.current = 0;
    lastSyncTimeRef.current = Date.now();
    isAdDetectedRef.current = false;
    setYtResumeStartSec(0);

    if (currentTrack.type === 'youtube') {
      if (audioRef.current) audioRef.current.pause();
      soundManager.stopIdleSong();

      if (isPlaying) {
        sendYtCommand('setVolume', [Math.round(getEffectiveVolume() * 100)]);
        sendYtCommand('playVideo');
      } else {
        sendYtCommand('pauseVideo');
      }
    } else if (currentTrack.type === 'audio') {
      sendYtCommand('pauseVideo');
      soundManager.stopIdleSong();

      if (audioRef.current) {
        audioRef.current.volume = getEffectiveVolume();
        if (isPlaying) {
          const playPromise = audioRef.current.play();
          if (playPromise !== undefined) {
            playPromise
              .then(() => setAudioPlaybackError(null))
              .catch((err) => {
                if (err.name === 'NotAllowedError') {
                  setAudioPlaybackError('เบราว์เซอร์บล็อกการเล่นอัตโนมัติ กรุณากดปุ่มเล่นเพื่อเปิดเสียง');
                } else if (!currentTrack.src) {
                  setAudioPlaybackError('ไม่พบไฟล์เสียงหรือลิงก์ไม่ถูกต้อง');
                }
              });
          }
        } else {
          audioRef.current.pause();
        }
      }
    } else if (currentTrack.type === 'synth') {
      sendYtCommand('pauseVideo');
      if (audioRef.current) audioRef.current.pause();
      if (isPlaying && currentTrack.id !== 'empty_placeholder') {
        soundManager.startIdleSong();
      } else {
        soundManager.stopIdleSong();
      }
    }
  }, [currentTrack.id, currentTrack.src, isPlaying]);

  // Sync volume, mute, & crossfade ramp
  useEffect(() => {
    const effVol = getEffectiveVolume();
    if (currentTrack.type === 'youtube') {
      sendYtCommand('setVolume', [Math.round(effVol * 100)]);
    } else if (currentTrack.type === 'audio' && audioRef.current) {
      audioRef.current.volume = effVol;
    }
  }, [volume, isMuted, crossfadeSec, Math.floor(currentTime), currentTrack.type]);

  // Handle Seek requests
  useEffect(() => {
    if (seekTarget !== null) {
      localElapsedRef.current = seekTarget;
      lastSyncTimeRef.current = Date.now();
      if (currentTrack.type === 'youtube') {
        sendYtCommand('seekTo', [seekTarget, true]);
      } else if (currentTrack.type === 'audio' && audioRef.current) {
        audioRef.current.currentTime = seekTarget;
      }
      clearSeekTarget();
    }
  }, [seekTarget, currentTrack.type, clearSeekTarget]);

  // Auto-pause when playing timed quiz/battle, resume in menu
  useEffect(() => {
    if (isGameActive) {
      if (isPlaying) {
        sendYtCommand('pauseVideo');
        if (audioRef.current) audioRef.current.pause();
        soundManager.stopIdleSong();
      }
    } else {
      if (isPlaying) {
        if (currentTrack.type === 'youtube') {
          sendYtCommand('playVideo');
        } else if (currentTrack.type === 'audio' && audioRef.current) {
          audioRef.current.play().catch(() => {});
        }
      }
    }
  }, [isGameActive]);

  // Active lyric calculation & smooth auto-scroll in Lyrics tab
  const lyricsList =
    currentTrack.lyrics || (currentTrack.id === 'starlost_purpeech' ? LYRICS_STARLOST : null);
  const activeLyricIndex = useMemo(() => {
    if (!lyricsList || lyricsList.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < lyricsList.length; i++) {
      if (lyricsList[i].time <= currentTime) idx = i;
      else break;
    }
    return idx;
  }, [lyricsList, currentTime]);
  const activeLyric = activeLyricIndex >= 0 && lyricsList ? lyricsList[activeLyricIndex] : null;

  useEffect(() => {
    if (isOpenModal && activeTab === 'lyrics' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, activeTab, isOpenModal]);

  // Filtered playlist & searchable Discovery catalog
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const detectedSearchYtId = useMemo(
    () => (normalizedQuery.length >= 11 ? MusicStoreService.extractYouTubeId(searchQuery) : null),
    [searchQuery, normalizedQuery]
  );
  const detectedSearchAudiusUrl = useMemo(
    () => (!detectedSearchYtId && isAudiusUrl(searchQuery) ? searchQuery.trim() : null),
    [searchQuery, detectedSearchYtId]
  );
  const detectedSearchDirectUrl = useMemo(
    () =>
      !detectedSearchYtId && !detectedSearchAudiusUrl && /^https?:\/\/.+\..+/i.test(searchQuery.trim())
        ? searchQuery.trim()
        : null,
    [searchQuery, detectedSearchYtId, detectedSearchAudiusUrl]
  );

  const filteredPlaylist = useMemo(() => {
    return playlist
      .map((track, idx) => ({ track, idx }))
      .filter(({ track }) => {
        if (selectedCategory === 'adfree') {
          if (!isAdFreeTrack(track)) return false;
        } else if (selectedCategory !== 'all') {
          const cat = track.category || (track.isCustom ? 'custom' : 'thai');
          if (cat !== selectedCategory) return false;
        }
        if (!normalizedQuery) return true;
        return (
          track.title.toLowerCase().includes(normalizedQuery) ||
          track.artist.toLowerCase().includes(normalizedQuery) ||
          (track.addedBy || '').toLowerCase().includes(normalizedQuery)
        );
      });
  }, [playlist, selectedCategory, normalizedQuery]);

  const discoverMatches = useMemo(() => {
    if (selectedCategory === 'adfree') return [];
    const existingSrcs = new Set(playlist.map((t) => t.src));
    const existingIds = new Set(playlist.map((t) => t.id));
    return DISCOVER_CATALOG.filter((item) => {
      if (existingSrcs.has(item.src) || existingIds.has(item.id)) return false;
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!normalizedQuery) return false;
      return (
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.artist.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [playlist, selectedCategory, normalizedQuery]);

  const discoverSuggestions = useMemo(() => {
    if (selectedCategory === 'adfree') return [];
    if (normalizedQuery) return discoverMatches;
    const existingSrcs = new Set(playlist.map((t) => t.src));
    return DISCOVER_CATALOG.filter(
      (item) =>
        !existingSrcs.has(item.src) &&
        (selectedCategory === 'all' || item.category === selectedCategory)
    ).slice(0, 6);
  }, [playlist, selectedCategory, normalizedQuery, discoverMatches]);

  const upNextTracks = useMemo(() => {
    return upNextIds
      .map((id) => playlist.find((t) => t.id === id))
      .filter((t): t is PlaylistItem => Boolean(t));
  }, [upNextIds, playlist]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setActionFeedback({ type, text });
    setTimeout(() => {
      setActionFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  };

  const handlePlayYouTubeResult = (item: YouTubeSearchResult, queueOnly = false) => {
    soundManager.playClick();
    const added = addCustomTrack(
      {
        id: `yt_${item.id}`,
        title: item.title,
        artist: item.artist,
        type: 'youtube',
        src: item.id,
        duration: item.durationSec || 240,
        category: 'custom',
        coverUrl: item.thumbnailUrl,
        bestPartSec: Math.round((item.durationSec || 240) * 0.25)
      },
      { syncOnline: true, addedBy: currentUserName, autoPlay: !queueOnly }
    );
    setAudioPlaybackError(null);
    if (queueOnly) {
      addToUpNext(added.id);
      showToast('success', `เพิ่ม "${added.title}" เข้าคิวถัดไปแล้ว`);
    } else {
      showToast('success', `กำลังเล่น "${added.title}"`);
    }
  };

  const toggleAdGuard = () => {
    soundManager.playClick();
    setAdGuardEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('chem_yt_adguard_v1', next ? 'true' : 'false');
      } catch {}
      return next;
    });
  };

  const handlePlayAudiusTrack = (track: AudiusTrack, queueOnly = false) => {
    soundManager.playClick();
    const added = addCustomTrack(
      {
        id: `audius_${track.id}`,
        title: track.title,
        artist: track.artist,
        type: 'audio',
        src: track.streamUrl,
        duration: track.duration || 180,
        category: 'audius',
        coverUrl: track.coverUrl || undefined,
        bestPartSec: Math.round((track.duration || 180) * 0.28)
      },
      { syncOnline: true, addedBy: currentUserName, autoPlay: !queueOnly }
    );
    setAudioPlaybackError(null);
    if (queueOnly) {
      addToUpNext(added.id);
      showToast('success', `เพิ่ม "${added.title}" เข้าคิวถัดไปแล้ว`);
    } else {
      showToast('success', `กำลังเล่น "${added.title}"`);
    }
  };

  // Add custom track via link
  const handleAddTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    setAddSuccess(null);

    const trimmedUrl = inputUrl.trim();
    if (!trimmedUrl) {
      setAddError('กรุณาวางลิงก์เพลงที่ต้องการเพิ่ม');
      return;
    }

    const ytId = MusicStoreService.extractYouTubeId(trimmedUrl);
    if (ytId) {
      let resolvedTitle = inputTitle.trim();
      let resolvedArtist = inputArtist.trim();
      if (!resolvedTitle) {
        setIsFetchingMeta(true);
        const meta = await MusicStoreService.fetchYouTubeMetadata(ytId);
        setIsFetchingMeta(false);
        if (meta?.title) resolvedTitle = meta.title;
        if (meta?.artist && !resolvedArtist) resolvedArtist = meta.artist;
      }

      const added = addCustomTrack(
        {
          title: resolvedTitle || `เพลงออนไลน์ (${ytId})`,
          artist: resolvedArtist || 'เพลงออนไลน์',
          type: 'youtube',
          src: ytId,
          duration: 240,
          category: 'custom'
        },
        { syncOnline: shareOnline, addedBy: currentUserName, autoPlay: true }
      );
      setInputUrl('');
      setInputTitle('');
      setInputArtist('');
      setAddSuccess(`เพิ่มและเริ่มเล่น "${added.title}" แล้ว`);
      setTimeout(() => setAddSuccess(null), 3500);
      return;
    }

    if (isAudiusUrl(trimmedUrl)) {
      setIsFetchingMeta(true);
      const resolved = await resolveAudiusUrl(trimmedUrl);
      setIsFetchingMeta(false);
      if (!resolved) {
        setAddError('ไม่สามารถดึงข้อมูลเพลงจากลิงก์นี้ได้ กรุณาตรวจสอบลิงก์อีกครั้ง');
        return;
      }
      const added = addCustomTrack(
        {
          id: `audius_${resolved.id}`,
          title: inputTitle.trim() || resolved.title,
          artist: inputArtist.trim() || resolved.artist,
          type: 'audio',
          src: resolved.streamUrl,
          duration: resolved.duration || 180,
          category: 'audius',
          coverUrl: resolved.coverUrl || undefined
        },
        { syncOnline: shareOnline, addedBy: currentUserName, autoPlay: true }
      );
      setInputUrl('');
      setInputTitle('');
      setInputArtist('');
      setAddSuccess(`เพิ่มและเริ่มเล่น "${added.title}" แล้ว`);
      setTimeout(() => setAddSuccess(null), 3500);
      return;
    }

    if (/^https?:\/\//i.test(trimmedUrl)) {
      const guessedName = (() => {
        try {
          const p = new URL(trimmedUrl).pathname.split('/').pop() || '';
          return decodeURIComponent(p).replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
        } catch {
          return '';
        }
      })();
      const added = addCustomTrack(
        {
          title: inputTitle.trim() || guessedName || 'เพลงออนไลน์',
          artist: inputArtist.trim() || 'เพลงออนไลน์',
          type: 'audio',
          src: trimmedUrl,
          duration: 240,
          category: 'custom'
        },
        { syncOnline: shareOnline, addedBy: currentUserName, autoPlay: true }
      );
      setInputUrl('');
      setInputTitle('');
      setInputArtist('');
      setAddSuccess(`เพิ่มและเริ่มเล่น "${added.title}" แล้ว`);
      setTimeout(() => setAddSuccess(null), 3500);
      return;
    }

    setAddError('ลิงก์เพลงไม่ถูกต้อง กรุณาวางลิงก์ https:// ที่ใช้งานได้');
  };

  const handleQuickAddYoutubeFromSearch = async (ytId: string) => {
    soundManager.playClick();
    setIsFetchingMeta(true);
    const meta = await MusicStoreService.fetchYouTubeMetadata(ytId);
    setIsFetchingMeta(false);
    const added = addCustomTrack(
      {
        title: meta?.title || `เพลงออนไลน์ (${ytId})`,
        artist: meta?.artist || 'เพลงออนไลน์',
        type: 'youtube',
        src: ytId,
        duration: 240,
        category: 'custom'
      },
      { syncOnline: true, addedBy: currentUserName, autoPlay: true }
    );
    setSearchQuery('');
    setActiveTab('now');
    showToast('success', `เพิ่มและเริ่มเล่น "${added.title}" แล้ว`);
  };

  const handleQuickAddAudiusUrlFromSearch = async (url: string) => {
    soundManager.playClick();
    setIsFetchingMeta(true);
    const resolved = await resolveAudiusUrl(url);
    setIsFetchingMeta(false);
    if (!resolved) {
      showToast('error', 'ไม่สามารถดึงเพลงจากลิงก์นี้ได้');
      return;
    }
    handlePlayAudiusTrack(resolved, false);
    setSearchQuery('');
    setActiveTab('now');
  };

  const handleQuickAddDirectUrlFromSearch = (url: string) => {
    soundManager.playClick();
    let title = 'เพลงจากลิงก์เสียงตรง';
    try {
      const seg = new URL(url).pathname.split('/').pop() || '';
      const cleaned = decodeURIComponent(seg).replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (cleaned) title = cleaned.slice(0, 120);
    } catch {}
    const added = addCustomTrack(
      {
        title,
        artist: 'สตรีมเสียงตรง',
        type: 'audio',
        src: url,
        duration: 240,
        category: 'custom'
      },
      { syncOnline: true, addedBy: currentUserName, autoPlay: true }
    );
    setSearchQuery('');
    setActiveTab('now');
    showToast('success', `เพิ่มและเล่น "${added.title}" (ไม่มีโฆษณา) แล้ว`);
  };

  const handleAddCatalogTrack = (item: PlaylistItem) => {
    soundManager.playClick();
    addCustomTrack(
      {
        id: item.id,
        title: item.title,
        artist: item.artist,
        type: item.type,
        src: item.src,
        duration: item.duration,
        category: item.category || 'thai',
        accentColor: item.accentColor,
        bestPartSec: item.bestPartSec
      },
      { syncOnline: true, addedBy: currentUserName, autoPlay: true }
    );
    showToast('success', `เพิ่มเพลง "${item.title}" ลงเพลย์ลิสต์แล้ว`);
  };

  const detectAudioFileDuration = (blobUrl: string): Promise<number> => {
    return new Promise((resolve) => {
      const tmp = new Audio();
      const timeout = setTimeout(() => resolve(240), 3000);
      tmp.preload = 'metadata';
      tmp.onloadedmetadata = () => {
        clearTimeout(timeout);
        const dur = Number.isFinite(tmp.duration) && tmp.duration > 0 ? Math.round(tmp.duration) : 240;
        resolve(dur);
      };
      tmp.onerror = () => {
        clearTimeout(timeout);
        resolve(240);
      };
      tmp.src = blobUrl;
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;

    setAddError(null);
    setAddSuccess(null);
    setIsUploadingFiles(true);

    try {
      let addedCount = 0;
      let firstTitle = '';
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const trackId = `local_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`;
        await saveCustomAudio(file, file.name, trackId);

        const url = URL.createObjectURL(file);
        const realDuration = await detectAudioFileDuration(url);
        const added = addCustomTrack(
          {
            id: trackId,
            title: file.name.replace(/\.[^/.]+$/, ''),
            artist: 'ไฟล์ในเครื่อง (ไม่มีโฆษณา)',
            type: 'audio',
            src: url,
            duration: realDuration,
            isLocalFile: true,
            category: 'custom'
          },
          { syncOnline: false, addedBy: currentUserName, autoPlay: i === 0 }
        );
        if (i === 0) firstTitle = added.title;
        addedCount++;
      }

      setAudioPlaybackError(null);
      setAddSuccess(
        addedCount === 1
          ? `อัปโหลดและเล่น "${firstTitle}" (ไม่มีโฆษณา) เรียบร้อยแล้ว`
          : `อัปโหลด ${addedCount} เพลงลงเครื่องเรียบร้อยแล้ว และเริ่มเล่น "${firstTitle}"`
      );
      setTimeout(() => setAddSuccess(null), 4000);
    } catch {
      setAddError('เกิดข้อผิดพลาดในการบันทึกไฟล์เสียงลงในเครื่อง');
    } finally {
      setIsUploadingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmDeleteTrack = async (track: PlaylistItem) => {
    setDeletingTrackId(track.id);
    if (track.isLocalFile && !track.isShared) {
      deleteCustomAudio(track.id);
      if (track.id === 'stored_offline_audio') deleteCustomAudio();
      removeCustomTrack(track.id);
      setDeletingTrackId(null);
      setConfirmDeleteId(null);
      showToast('success', `ลบเพลง "${track.title}" ออกจากเครื่องแล้ว`);
      return;
    }

    if (isAdmin && onAdminDeleteTrack) {
      const res = await onAdminDeleteTrack(track.id);
      setDeletingTrackId(null);
      setConfirmDeleteId(null);
      if (res.ok) {
        soundManager.playClick();
        showToast('success', `แอดมินลบเพลง "${track.title}" ออกจากระบบแล้ว`);
      } else {
        showToast('error', res.error || 'ไม่สามารถลบเพลงได้');
      }
      return;
    }

    setDeletingTrackId(null);
    setConfirmDeleteId(null);
  };

  const currentAccent = getTrackAccentColor(currentTrack);
  const currentCover = getTrackCoverUrl(currentTrack);
  const remainingSec = Math.max(0, (duration || 0) - (currentTime || 0));

  return (
    <>
      {/* Hidden HTML5 Audio Element for Direct Audio URLs / Local Files */}
      {currentTrack.type === 'audio' && (
        <audio
          ref={audioRef}
          src={currentTrack.src}
          preload="auto"
          onCanPlay={() => {
            if (isPlaying && audioRef.current) {
              audioRef.current.play().catch((err) => {
                if (err.name === 'NotAllowedError') {
                  setAudioPlaybackError('เบราว์เซอร์บล็อกการเล่นอัตโนมัติ กรุณากดปุ่มเล่นเพลง');
                }
              });
            }
          }}
          onLoadedMetadata={() => {
            if (audioRef.current && audioRef.current.duration) {
              setProgress(audioRef.current.currentTime, audioRef.current.duration);
            }
          }}
          onError={() => {
            if (!currentTrack.src) {
              setAudioPlaybackError('กำลังโหลดไฟล์เสียงจากเครื่อง...');
            } else {
              setAudioPlaybackError('ไม่สามารถโหลดเสียงจากไฟล์หรือลิงก์นี้ได้');
            }
          }}
          onTimeUpdate={() => {
            if (audioRef.current) {
              setProgress(audioRef.current.currentTime, audioRef.current.duration || 240);
            }
          }}
          onEnded={() => nextTrack(true)}
        />
      )}

      {/* Off-screen YouTube IFrame Player (privacy-enhanced nocookie + Ad-Guard reload key) */}
      <div
        className="fixed -top-[9999px] -left-[9999px] w-48 h-48 opacity-0 pointer-events-none z-[-1] overflow-hidden"
        aria-hidden="true"
      >
        <iframe
          key={
            currentTrack.type === 'youtube'
              ? `${currentTrack.src}_${ytReloadNonce}`
              : 'yt-iframe-default'
          }
          ref={ytIframeRef}
          id="chem-game-yt-player"
          width="200"
          height="200"
          src={`https://www.youtube-nocookie.com/embed/${
            currentTrack.type === 'youtube' ? currentTrack.src : 'WtcKJtwMD2E'
          }?enablejsapi=1&origin=${encodeURIComponent(
            typeof window !== 'undefined' ? window.location.origin : ''
          )}&playsinline=1&autoplay=${isPlaying ? 1 : 0}&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1${
            ytResumeStartSec > 0 ? `&start=${ytResumeStartSec}` : ''
          }`}
          title={currentTrack.title}
          allow="autoplay; encrypted-media"
          onLoad={() => sendListeningHandshake()}
        />
      </div>

      {/* ========================================================================= */}
      {/* BITCHORD FLOATING MINI-PLAYER (DRAGGABLE ON MOBILE & DESKTOP)             */}
      {/* ========================================================================= */}
      {!hideFloatingBar &&
        (isBarHidden ? (
          <motion.div
            drag
            dragMomentum={false}
            dragElastic={0.15}
            onDragStart={() => {
              isDraggingRef.current = true;
            }}
            onDragEnd={() => {
              setTimeout(() => {
                isDraggingRef.current = false;
              }, 120);
            }}
            whileDrag={{ scale: 1.04, cursor: 'grabbing' }}
            className="music-floating-bar-root fixed bottom-[68px] md:bottom-4 right-3 md:right-4 z-40 touch-none select-none"
          >
            <div className="flex items-center gap-2 bg-zinc-950/92 text-white border border-white/15 rounded-2xl pl-1.5 pr-2 py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-xl cursor-grab active:cursor-grabbing">
              <div
                className="text-zinc-400 hover:text-white flex items-center justify-center cursor-grab active:cursor-grabbing"
                title="ลากเพื่อย้ายตำแหน่ง"
              >
                <GripVertical className="h-3.5 w-3.5" />
              </div>

              <button
                type="button"
                onClick={() => {
                  if (isDraggingRef.current) return;
                  soundManager.playClick();
                  onRequestOpenModal?.();
                }}
                className="flex items-center gap-2 cursor-pointer text-left"
                title="เปิดเครื่องเล่นเพลง"
              >
                <TrackArtwork
                  track={currentTrack}
                  sizeClass="h-8 w-8"
                  roundedClass="rounded-lg"
                  isPlaying={isPlaying}
                />
                <div className="flex flex-col pointer-events-none">
                  <span className="text-[11px] font-bold text-white max-w-[100px] sm:max-w-[136px] truncate leading-tight">
                    {currentTrack.title}
                  </span>
                  <span className="text-[10px] text-zinc-400 font-mono tabular-nums leading-tight">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  soundManager.playClick();
                  togglePlay();
                }}
                className={`h-8 w-8 rounded-xl flex items-center justify-center transition cursor-pointer shrink-0 ${
                  isPlaying
                    ? 'bg-rose-500 hover:bg-rose-600 text-white'
                    : 'bg-white hover:bg-zinc-200 text-zinc-950'
                }`}
                title={isPlaying ? 'หยุดชั่วคราว' : 'เล่นเพลง'}
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-zinc-950 ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  soundManager.playClick();
                  toggleBarHidden();
                }}
                className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                title="ขยายแถบควบคุมเพลง"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            drag
            dragMomentum={false}
            dragElastic={0.12}
            onDragStart={() => {
              isDraggingRef.current = true;
            }}
            onDragEnd={() => {
              setTimeout(() => {
                isDraggingRef.current = false;
              }, 120);
            }}
            className="music-floating-bar-root fixed bottom-[68px] md:bottom-3 left-3 right-3 max-w-xl mx-auto z-40 touch-none"
          >
            <div
              className="relative overflow-hidden bg-zinc-950/92 text-white border border-white/15 backdrop-blur-xl rounded-2xl p-2.5 shadow-[0_14px_36px_rgba(0,0,0,0.45)]"
              style={{
                backgroundImage: `linear-gradient(120deg, ${currentAccent}28 0%, rgba(9,9,11,0.94) 55%)`
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isDraggingRef.current) return;
                    soundManager.playClick();
                    onRequestOpenModal?.();
                  }}
                  className="flex items-center gap-2.5 cursor-pointer min-w-0 flex-1 text-left"
                >
                  <TrackArtwork
                    track={currentTrack}
                    sizeClass="h-10 w-10"
                    roundedClass="rounded-xl"
                    isPlaying={isPlaying}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-xs text-white truncate">
                      {currentTrack.title}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 truncate mt-0.5">
                      <span className="truncate">{currentTrack.artist}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[10px] text-zinc-300 tabular-nums shrink-0">
                        {formatTime(currentTime)} / {formatTime(duration)}
                      </span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      prevTrack();
                    }}
                    title="เพลงก่อนหน้า"
                    className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-zinc-200 transition cursor-pointer"
                  >
                    <SkipBack className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      togglePlay();
                    }}
                    title={isPlaying ? 'หยุดชั่วคราว' : 'เล่นเพลง'}
                    className={`h-9 w-9 rounded-xl flex items-center justify-center transition cursor-pointer ${
                      isPlaying
                        ? 'bg-rose-500 hover:bg-rose-600 text-white'
                        : 'bg-white hover:bg-zinc-200 text-zinc-950'
                    }`}
                  >
                    {isPlaying ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4 fill-zinc-950 ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      nextTrack();
                    }}
                    title="เพลงถัดไป"
                    className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-zinc-200 transition cursor-pointer"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setActiveTab('queue');
                      onRequestOpenModal?.();
                    }}
                    title="ค้นหาและดูคิวเพลง"
                    className="h-8 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1 text-zinc-200 text-[11px] font-bold transition cursor-pointer"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span className="tabular-nums">{playlist.length}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      toggleBarHidden();
                    }}
                    title="ย่อเป็นปุ่มลอย"
                    className="h-8 w-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-zinc-400 hover:text-white transition cursor-pointer"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Clean progress bar */}
              <div className="mt-2 px-0.5">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  step={1}
                  value={currentTime}
                  onChange={(e) => seekTo(parseFloat(e.target.value))}
                  aria-label="ตำแหน่งเวลาเพลง"
                  className="w-full h-1 bg-white/15 rounded-lg appearance-none cursor-pointer accent-rose-500"
                />
              </div>

              {audioPlaybackError && (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    if (audioRef.current) {
                      audioRef.current.play().then(() => setAudioPlaybackError(null)).catch(() => {});
                    }
                    if (!isPlaying) togglePlay();
                  }}
                  className="mt-1.5 w-full text-center py-1 px-2.5 bg-amber-500/20 border border-amber-500/40 rounded-xl cursor-pointer hover:bg-amber-500/30 transition flex items-center justify-center gap-1.5 text-amber-200 text-[11px] font-bold"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span className="truncate">{audioPlaybackError}</span>
                </button>
              )}
            </div>
          </motion.div>
        ))}

      {/* ========================================================================= */}
      {/* BITCHORD-INSPIRED FULL MUSIC PLAYER SHEET (MOBILE TOUCH SCROLL FIXED)     */}
      {/* ========================================================================= */}
      {isOpenModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4 overflow-hidden"
          onClick={() => {
            soundManager.playClick();
            onCloseModal?.();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full sm:max-w-xl h-[92dvh] sm:h-[86dvh] max-h-[820px] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-zinc-950 text-white shadow-2xl border-t sm:border border-white/15"
          >
            {/* Dynamic BitChord / Apple Music Ambient Artwork Backdrop */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
              {currentCover && (
                <img
                  src={currentCover}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover blur-3xl opacity-25 scale-125 transition-opacity duration-500"
                />
              )}
              <div
                className="absolute inset-0 transition-colors duration-500"
                style={{
                  background: `radial-gradient(circle at 50% 0%, ${currentAccent}44 0%, rgba(9,9,11,0.92) 55%, rgba(9,9,11,0.98) 100%)`
                }}
              />
            </div>

            {/* Mobile Grab Handle (Visual Affordance) */}
            <div className="relative z-10 flex justify-center pt-2.5 pb-1 sm:hidden shrink-0">
              <div className="w-10 h-1 rounded-full bg-white/25" />
            </div>

            {/* Fixed Top Header */}
            <div className="relative z-10 flex items-center justify-between gap-2 px-4 sm:px-5 pt-2 sm:pt-4 pb-3 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border border-white/15 shadow-sm"
                  style={{ background: `linear-gradient(135deg, ${currentAccent}, #18181b)` }}
                >
                  <Music className="h-4.5 w-4.5 text-white" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-black text-sm sm:text-base text-white tracking-tight truncate">
                      เครื่องเล่นเพลง
                    </h3>
                    {isAdmin && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300">
                        <Shield className="h-3 w-3" />
                        แอดมิน
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {playlist.length} เพลง · คิวถัดไป {upNextTracks.length}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    setShowAdblockGuide((prev) => !prev);
                  }}
                  title="ตั้งค่าตัวกันโฆษณา YouTube"
                  className={`h-9 px-2.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap border ${
                    adGuardEnabled
                      ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                      : 'bg-white/10 hover:bg-white/15 text-zinc-300 border-white/10'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">กันโฆษณา</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    toggleBarHidden();
                  }}
                  title={isBarHidden ? 'แสดงแถบเพลงเต็มด้านล่าง' : 'ย่อเป็นปุ่มลอย'}
                  className="h-9 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                >
                  {isBarHidden ? (
                    <Eye className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-zinc-400" />
                  )}
                  <span className="hidden sm:inline">{isBarHidden ? 'แสดงแถบล่าง' : 'ย่อเป็นปุ่มลอย'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    onCloseModal?.();
                  }}
                  aria-label="ปิดเครื่องเล่นเพลง"
                  className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center cursor-pointer transition"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Compact Collapsible YouTube Ad-Guard & Chrome Adblock Panel */}
            {showAdblockGuide && (
              <div className="relative z-20 mx-4 sm:mx-5 mt-2.5 p-3 rounded-2xl bg-zinc-900/95 border border-emerald-500/30 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-black text-white flex items-center gap-1.5">
                      <Shield className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      <span>โหมดกันโฆษณา YouTube ในแอป</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      ปิดเสียงและรีโหลดข้ามโฆษณาอัตโนมัติเมื่อตรวจพบ
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleAdGuard}
                    className={`px-3 py-1.5 rounded-xl font-black text-[11px] shrink-0 cursor-pointer transition ${
                      adGuardEnabled
                        ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                        : 'bg-white/10 text-zinc-300 hover:bg-white/20'
                    }`}
                  >
                    {adGuardEnabled ? 'เปิดอยู่' : 'ปิดอยู่'}
                  </button>
                </div>

                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-300 leading-snug">
                    บล็อกโฆษณา 100% บนเบราว์เซอร์ แนะนำติดตั้งส่วนเสริม Chrome
                  </span>
                  <a
                    href="https://chromewebstore.google.com/search/Adblock%20for%20YouTube"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 font-black text-[11px] flex items-center gap-1 shrink-0 whitespace-nowrap"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Adblock Chrome</span>
                  </a>
                </div>
              </div>
            )}

            {/* Segmented Navigation Bar (Fixed, Single-Line Controls) */}
            <div className="relative z-10 px-4 sm:px-5 pt-3 pb-2 shrink-0">
              <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-white/8 border border-white/10">
                {(
                  [
                    { id: 'now', label: 'กำลังเล่น', icon: Disc3 },
                    { id: 'queue', label: 'ค้นหา/คิว', icon: Search },
                    { id: 'lyrics', label: 'เนื้อเพลง', icon: AlignLeft },
                    { id: 'add', label: 'เพิ่มเพลง', icon: Plus }
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        setActiveTab(tab.id);
                      }}
                      className={`min-h-[38px] px-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white text-zinc-950 shadow-sm'
                          : 'text-zinc-300 hover:text-white hover:bg-white/8'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Action feedback banner */}
              {actionFeedback && (
                <div
                  className={`mt-2 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border ${
                    actionFeedback.type === 'success'
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                      : 'bg-rose-500/15 border-rose-500/35 text-rose-200'
                  }`}
                >
                  {actionFeedback.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  )}
                  <span className="truncate">{actionFeedback.text}</span>
                </div>
              )}
            </div>

            {/* ================================================================= */}
            {/* SINGLE DEDICATED TOUCH-SCROLLABLE BODY (FIXES MOBILE SCROLL BUG!) */}
            {/* ================================================================= */}
            <div
              ref={scrollBodyRef}
              className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-4 sm:px-5 pt-2 pb-6"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {/* TAB 1: BITCHORD NOW PLAYING STAGE */}
              {activeTab === 'now' && (
                <div className="flex flex-col items-center text-center space-y-5 py-2">
                  {/* Large Apple Music / BitChord Artwork with Best Part Quick Jump */}
                  <div className="relative group">
                    <div
                      className={`transition-transform duration-300 ${
                        isPlaying ? 'scale-100' : 'scale-95 opacity-90'
                      }`}
                    >
                      <TrackArtwork
                        track={currentTrack}
                        sizeClass="w-56 h-56 sm:w-64 sm:h-64"
                        roundedClass="rounded-3xl"
                        isPlaying={isPlaying}
                        large
                      />
                    </div>

                    {currentTrack.id !== 'empty_placeholder' && (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          jumpToBestPart();
                          showToast('success', 'ข้ามไปยังท่อนฮุกของเพลงแล้ว');
                        }}
                        title="ข้ามไปยังท่อนฮุก"
                        className="absolute bottom-3 right-3 px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 backdrop-blur-md border border-white/20 text-white text-[11px] font-bold flex items-center gap-1.5 shadow-lg cursor-pointer transition active:scale-95"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                        <span>ท่อนฮุก</span>
                      </button>
                    )}
                  </div>

                  {/* Track Title & Artist */}
                  <div className="w-full max-w-md space-y-1 px-2">
                    <h4 className="font-black text-lg sm:text-xl text-white leading-snug line-clamp-2">
                      {currentTrack.title}
                    </h4>
                    <p className="text-sm font-semibold text-zinc-300 truncate">
                      {currentTrack.artist}
                    </p>
                    <div className="flex items-center justify-center gap-2 text-[11px] text-zinc-400 pt-0.5">
                      <span className={isAdFreeTrack(currentTrack) ? 'text-emerald-300 font-semibold' : ''}>
                        {getTrackSourceLabel(currentTrack)}
                      </span>
                    </div>
                  </div>

                  {audioPlaybackError && (
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        if (audioRef.current) {
                          audioRef.current.play().then(() => setAudioPlaybackError(null)).catch(() => {});
                        }
                        if (!isPlaying) togglePlay();
                      }}
                      className="w-full max-w-md py-2.5 px-3 bg-amber-500/20 border border-amber-500/40 rounded-2xl cursor-pointer hover:bg-amber-500/30 transition flex items-center justify-center gap-2 text-amber-200 text-xs font-bold"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
                      <span>{audioPlaybackError}</span>
                    </button>
                  )}

                  {/* Scrubber Slider with Elapsed & Remaining Time */}
                  <div className="w-full max-w-md space-y-1.5">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, duration)}
                      step={1}
                      value={currentTime}
                      onChange={(e) => seekTo(parseFloat(e.target.value))}
                      aria-label="เลื่อนเวลาเพลง"
                      className="w-full h-2 bg-white/15 rounded-lg appearance-none cursor-pointer accent-white"
                    />
                    <div className="flex justify-between text-[11px] font-mono text-zinc-400 tabular-nums">
                      <span>{formatTime(currentTime)}</span>
                      <span>-{formatTime(remainingSec)}</span>
                    </div>
                  </div>

                  {/* Transport Controls: Shuffle / Prev / Play-Pause / Next / Repeat */}
                  <div className="flex items-center justify-center gap-3 sm:gap-5 w-full max-w-md">
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        toggleShuffle();
                      }}
                      title={isShuffle ? 'ปิดการสุ่มเพลง' : 'เปิดสุ่มเพลง (Shuffle)'}
                      className={`h-11 w-11 rounded-2xl flex items-center justify-center transition cursor-pointer ${
                        isShuffle
                          ? 'bg-rose-500/25 text-rose-300 border border-rose-500/40'
                          : 'text-zinc-400 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <Shuffle className="h-4.5 w-4.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        prevTrack();
                      }}
                      title="เพลงก่อนหน้า"
                      className="h-12 w-12 rounded-2xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition active:scale-95 cursor-pointer"
                    >
                      <SkipBack className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        togglePlay();
                      }}
                      title={isPlaying ? 'หยุดชั่วคราว' : 'เล่นเพลง'}
                      className="h-16 w-16 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 flex items-center justify-center shadow-xl transition active:scale-95 cursor-pointer"
                    >
                      {isPlaying ? (
                        <Pause className="h-7 w-7 fill-zinc-950" />
                      ) : (
                        <Play className="h-7 w-7 fill-zinc-950 ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        nextTrack();
                      }}
                      title="เพลงถัดไป"
                      className="h-12 w-12 rounded-2xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition active:scale-95 cursor-pointer"
                    >
                      <SkipForward className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        cycleRepeatMode();
                      }}
                      title={
                        repeatMode === 'one'
                          ? 'วนซ้ำเพลงนี้'
                          : repeatMode === 'all'
                          ? 'วนซ้ำทั้งเพลย์ลิสต์'
                          : 'ปิดการวนซ้ำ'
                      }
                      className={`h-11 w-11 rounded-2xl flex items-center justify-center transition cursor-pointer ${
                        repeatMode !== 'off'
                          ? 'bg-rose-500/25 text-rose-300 border border-rose-500/40'
                          : 'text-zinc-400 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {repeatMode === 'one' ? (
                        <Repeat1 className="h-4.5 w-4.5" />
                      ) : (
                        <Repeat className="h-4.5 w-4.5" />
                      )}
                    </button>
                  </div>

                  {/* Volume & BitChord Crossfade Row */}
                  <div className="w-full max-w-md space-y-3 pt-1">
                    <div className="flex items-center gap-3 px-1">
                      <button
                        type="button"
                        onClick={toggleMute}
                        aria-label={isMuted ? 'เปิดเสียง' : 'ปิดเสียง'}
                        className="h-9 w-9 rounded-xl hover:bg-white/10 flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
                      >
                        {isMuted ? (
                          <VolumeX className="h-4.5 w-4.5 text-rose-400" />
                        ) : (
                          <Volume2 className="h-4.5 w-4.5" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={isMuted ? 0 : volume}
                        onChange={(e) => setVolume(parseFloat(e.target.value))}
                        aria-label="ระดับเสียง"
                        className="w-full h-1.5 bg-white/15 rounded-lg appearance-none cursor-pointer accent-white"
                      />
                      <span className="text-[11px] font-mono text-zinc-400 tabular-nums w-9 text-right">
                        {Math.round((isMuted ? 0 : volume) * 100)}%
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          cycleCrossfade();
                        }}
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-bold text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 text-rose-400" />
                        <span>
                          เปลี่ยนเพลงนุ่มนวล: {crossfadeSec === 0 ? 'ปิด' : `${crossfadeSec} วิ`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setActiveTab('lyrics');
                        }}
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-bold text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        <AlignLeft className="h-3.5 w-3.5 text-sky-400" />
                        <span>{lyricsList ? 'เปิดเนื้อเพลงสด' : 'เนื้อเพลง'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: SEARCH, PLAYLIST & UP NEXT QUEUE */}
              {activeTab === 'queue' && (
                <div className="space-y-4">
                  {/* Search Input */}
                  <div className="sticky top-0 z-20 pt-0.5 pb-2 bg-zinc-950/90 backdrop-blur-md space-y-2.5 -mx-1 px-1">
                    <div className="relative">
                      <Search className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          if (e.target.value.trim().length > 0) setActiveYtMood(null);
                        }}
                        placeholder="ค้นหาเพลงจาก YouTube พิมพ์ชื่อเพลง ศิลปิน หรือวางลิงก์..."
                        className="w-full min-h-[44px] pl-10 pr-10 rounded-2xl bg-white/10 border border-white/15 text-sm text-white placeholder:text-zinc-400 focus:border-rose-400 focus:bg-white/12 focus:outline-hidden"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setActiveYtMood(null);
                          }}
                          aria-label="ล้างคำค้นหา"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-zinc-300 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Quick Live YouTube Mood Chips */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {YOUTUBE_QUICK_MOODS.map((mood) => {
                        const active = activeYtMood === mood.id && !normalizedQuery;
                        return (
                          <button
                            key={mood.id}
                            type="button"
                            onClick={() => {
                              soundManager.playClick();
                              setSearchQuery('');
                              setActiveYtMood((prev) => (prev === mood.id ? null : mood.id));
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                              active
                                ? 'bg-rose-500 text-white'
                                : 'bg-white/8 text-zinc-300 hover:bg-white/15 hover:text-white'
                            }`}
                          >
                            {mood.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Horizontal Category Filter Strip */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {CATEGORY_TABS.map((cat) => {
                        const active = selectedCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              soundManager.playClick();
                              setSelectedCategory(cat.id);
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                              active
                                ? cat.id === 'adfree'
                                  ? 'bg-emerald-500 text-zinc-950'
                                  : 'bg-rose-500 text-white'
                                : 'bg-white/8 text-zinc-300 hover:bg-white/15 hover:text-white'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Smart URL Auto-Detection */}
                  {detectedSearchYtId && (
                    <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Link2 className="h-5 w-5 text-rose-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            พบลิงก์เพลงพร้อมเล่น
                          </div>
                          <div className="text-[11px] text-zinc-300">
                            กดเพิ่มเพื่อเล่นทันที
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isFetchingMeta}
                        onClick={() => handleQuickAddYoutubeFromSearch(detectedSearchYtId)}
                        className="px-3 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                      >
                        {isFetchingMeta ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-white" />
                        )}
                        <span>เพิ่มและเล่น</span>
                      </button>
                    </div>
                  )}

                  {detectedSearchAudiusUrl && (
                    <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Radio className="h-5 w-5 text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            พบลิงก์เพลงพร้อมเล่น
                          </div>
                          <div className="text-[11px] text-zinc-300">
                            ไม่มีโฆษณา
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isFetchingMeta}
                        onClick={() => handleQuickAddAudiusUrlFromSearch(detectedSearchAudiusUrl)}
                        className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-zinc-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                      >
                        {isFetchingMeta ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-zinc-950" />
                        )}
                        <span>เล่นทันที</span>
                      </button>
                    </div>
                  )}

                  {detectedSearchDirectUrl && (
                    <div className="p-3.5 rounded-2xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Link2 className="h-5 w-5 text-sky-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            พบลิงก์ไฟล์เสียงพร้อมเล่น
                          </div>
                          <div className="text-[11px] text-zinc-300 truncate">
                            {detectedSearchDirectUrl}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleQuickAddDirectUrlFromSearch(detectedSearchDirectUrl)}
                        className="px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-zinc-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                      >
                        <Play className="h-3.5 w-3.5 fill-zinc-950" />
                        <span>เพิ่มและเล่น</span>
                      </button>
                    </div>
                  )}

                  {/* Up Next Queue Section */}
                  {upNextTracks.length > 0 && !normalizedQuery && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold text-zinc-300">
                          คิวเล่นถัดไป ({upNextTracks.length})
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {upNextTracks.map((t) => (
                          <div
                            key={`upnext_${t.id}`}
                            className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-white/8 border border-white/10"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                soundManager.playClick();
                                removeFromUpNext(t.id);
                                selectTrackById(t.id);
                              }}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <TrackArtwork track={t} sizeClass="h-9 w-9" roundedClass="rounded-lg" />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">{t.title}</div>
                                <div className="text-[11px] text-zinc-400 truncate">{t.artist}</div>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => removeFromUpNext(t.id)}
                              title="นำออกจากคิวถัดไป"
                              className="h-8 w-8 rounded-lg hover:bg-white/15 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Active Playlist Results */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-bold text-zinc-300">
                        {normalizedQuery
                          ? `พบในเพลย์ลิสต์ ${filteredPlaylist.length} เพลง`
                          : `รายการเพลงทั้งหมด (${filteredPlaylist.length})`}
                      </span>
                      {isAdmin && (
                        <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                          <Shield className="h-3 w-3" />
                          แอดมินลบเพลงได้ทุกเพลง
                        </span>
                      )}
                    </div>

                    {filteredPlaylist.length === 0 ? (
                      <div className="py-6 px-4 rounded-2xl bg-white/5 border border-white/10 text-center space-y-2">
                        <Music className="h-6 w-6 mx-auto text-zinc-500" />
                        <p className="text-xs font-bold text-zinc-300">
                          ไม่พบเพลงที่ตรงกับ "{searchQuery}" ในเพลย์ลิสต์ปัจจุบัน
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          ลองดูเพลงแนะนำด้านล่าง หรือวางลิงก์เพลงเพื่อเพิ่มได้เลย
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {filteredPlaylist.map(({ track, idx }) => {
                          const isCurrent = idx === currentTrackIndex;
                          const canDelete = isAdmin || (track.isLocalFile && !track.isShared);
                          const isConfirming = confirmDeleteId === track.id;
                          const isDeleting = deletingTrackId === track.id;

                          return (
                            <div
                              key={track.id}
                              className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2.5 transition ${
                                isCurrent
                                  ? 'bg-rose-500/20 border-rose-400/50 text-white'
                                  : 'bg-white/6 border-white/10 hover:bg-white/10 text-zinc-200'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  soundManager.playClick();
                                  selectTrack(idx);
                                }}
                                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer min-h-[44px]"
                              >
                                <div className="relative shrink-0">
                                  <TrackArtwork
                                    track={track}
                                    sizeClass="h-11 w-11"
                                    roundedClass="rounded-xl"
                                    isPlaying={isCurrent && isPlaying}
                                  />
                                  {isCurrent && (
                                    <div className="absolute inset-0 rounded-xl bg-black/45 flex items-center justify-center">
                                      {isPlaying ? (
                                        <span className="flex gap-0.5 items-end h-3.5">
                                          <span className="w-1 h-3 bg-rose-400 animate-bounce" />
                                          <span
                                            className="w-1 h-2 bg-white animate-bounce"
                                            style={{ animationDelay: '0.15s' }}
                                          />
                                          <span
                                            className="w-1 h-3.5 bg-rose-400 animate-bounce"
                                            style={{ animationDelay: '0.3s' }}
                                          />
                                        </span>
                                      ) : (
                                        <Play className="h-4 w-4 text-white fill-white" />
                                      )}
                                    </div>
                                  )}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-xs sm:text-sm text-white truncate">
                                    {track.title}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 truncate mt-0.5">
                                    <span className="truncate">{track.artist}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono text-[10px] tabular-nums shrink-0">
                                      {formatTime(track.duration || 240)}
                                    </span>
                                    {isAdFreeTrack(track) && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-emerald-300 shrink-0">ไม่มีโฆษณา</span>
                                      </>
                                    )}
                                    {track.isShared && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-sky-300 shrink-0">ออนไลน์</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </button>

                              {/* Row actions: Play Next + Admin/Owner Delete */}
                              <div className="flex items-center gap-1 shrink-0">
                                {isConfirming ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => handleConfirmDeleteTrack(track)}
                                      className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                                    >
                                      {isDeleting ? 'กำลังลบ...' : 'ยืนยันลบ'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-300 text-[11px] font-bold cursor-pointer"
                                    >
                                      ยกเลิก
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    {!isCurrent && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          soundManager.playClick();
                                          addToUpNext(track.id);
                                          showToast('success', `เพิ่ม "${track.title}" เข้าคิวถัดไปแล้ว`);
                                        }}
                                        title="เล่นเป็นเพลงถัดไป"
                                        className="h-9 w-9 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer transition"
                                      >
                                        <ListPlus className="h-4 w-4" />
                                      </button>
                                    )}

                                    {canDelete && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          soundManager.playClick();
                                          setConfirmDeleteId(track.id);
                                        }}
                                        title={isAdmin ? 'แอดมิน: ลบเพลงนี้ออกจากระบบ' : 'ลบไฟล์เพลงนี้'}
                                        className="h-9 w-9 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 flex items-center justify-center text-rose-300 hover:text-white cursor-pointer transition"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* LIVE YOUTUBE SEARCH RESULTS SECTION */}
                  {(normalizedQuery.length >= 2 || activeYtMood) &&
                    !detectedSearchYtId &&
                    !detectedSearchAudiusUrl &&
                    !detectedSearchDirectUrl && (
                      <div className="space-y-2.5 pt-2 border-t border-white/10">
                        <div className="flex items-center justify-between gap-2 px-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Search className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                            <span className="text-xs font-bold text-white truncate">
                              {normalizedQuery
                                ? `ผลการค้นหา YouTube: "${searchQuery.trim()}"`
                                : `YouTube · ${
                                    YOUTUBE_QUICK_MOODS.find((m) => m.id === activeYtMood)?.label || ''
                                  }`}
                            </span>
                          </div>
                          {isSearchingYt && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-400 shrink-0" />
                          )}
                        </div>

                        {isSearchingYt && ytSearchResults.length === 0 ? (
                          <div className="py-5 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin text-rose-400" />
                            <span>กำลังค้นหาเพลงบน YouTube...</span>
                          </div>
                        ) : ytSearchResults.length === 0 ? (
                          <div className="py-4 px-3 rounded-2xl bg-white/5 border border-white/10 text-center text-xs text-zinc-400">
                            {ytSearchError || 'ไม่พบเพลงที่ตรงกับคำค้นหานี้'}
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {ytSearchResults.map((item) => (
                              <div
                                key={`yt_search_${item.id}`}
                                className="p-2.5 rounded-2xl bg-white/6 border border-white/10 hover:bg-white/12 flex items-center justify-between gap-2.5 transition"
                              >
                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                  <img
                                    src={item.thumbnailUrl}
                                    alt={item.title}
                                    loading="lazy"
                                    className="h-10 w-10 rounded-xl object-cover shrink-0 bg-zinc-800 border border-white/10"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="font-bold text-xs text-white truncate">
                                      {item.title}
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 truncate mt-0.5">
                                      <span className="truncate">{item.artist}</span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono text-[10px] tabular-nums shrink-0">
                                        {formatTime(item.durationSec)}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handlePlayYouTubeResult(item, true)}
                                    title="เพิ่มเข้าคิวถัดไป"
                                    className="h-9 w-9 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer transition"
                                  >
                                    <ListPlus className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handlePlayYouTubeResult(item, false)}
                                    className="min-h-[36px] px-3 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black flex items-center gap-1 shrink-0 cursor-pointer transition"
                                  >
                                    <Play className="h-3.5 w-3.5 fill-white" />
                                    <span>เล่นเลย</span>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                  {/* LIVE AUDIUS AD-FREE STREAMING SECTION */}
                  <div className="space-y-2.5 pt-2 border-t border-white/10">
                    <div className="flex items-center justify-between gap-2 px-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Radio className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span className="text-xs font-bold text-white truncate">
                          {normalizedQuery
                            ? 'เพลงออนไลน์เพิ่มเติม (ไม่มีโฆษณา)'
                            : 'เพลงแนะนำ · ไม่มีโฆษณา'}
                        </span>
                      </div>
                      {isLoadingAudius && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400 shrink-0" />
                      )}
                    </div>

                    {!normalizedQuery && (
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {AUDIUS_GENRE_CHIPS.map((chip) => {
                          const active = audiusGenre === chip.id;
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              onClick={() => {
                                soundManager.playClick();
                                setAudiusGenre(chip.id);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                                active
                                  ? 'bg-emerald-500 text-zinc-950'
                                  : 'bg-white/8 text-zinc-300 hover:bg-white/15 hover:text-white'
                              }`}
                            >
                              {chip.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {(() => {
                      const activeAudiusList = normalizedQuery ? audiusSearchResults : audiusTrending;
                      if (isLoadingAudius && activeAudiusList.length === 0) {
                        return (
                          <div className="py-5 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                            <span>กำลังโหลดเพลง...</span>
                          </div>
                        );
                      }

                      if (activeAudiusList.length === 0) {
                        return (
                          <div className="py-4 px-3 rounded-2xl bg-white/5 border border-white/10 text-center text-xs text-zinc-400">
                            {audiusError ||
                              (normalizedQuery
                                ? `ไม่พบเพลง "${searchQuery.trim()}" ลองค้นคำอื่นหรือวางลิงก์เพลงได้เลย`
                                : 'ยังไม่มีรายการเพลงในหมวดนี้')}
                          </div>
                        );
                      }

                      return (
                        <div className="space-y-1.5">
                          {activeAudiusList.map((track) => (
                            <div
                              key={`audius_${track.id}`}
                              className="p-2.5 rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 flex items-center justify-between gap-2.5 transition"
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <TrackArtwork
                                  track={{
                                    id: `audius_${track.id}`,
                                    title: track.title,
                                    artist: track.artist,
                                    type: 'audio',
                                    src: track.streamUrl,
                                    coverUrl: track.coverUrl || undefined
                                  }}
                                  sizeClass="h-10 w-10"
                                  roundedClass="rounded-xl"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="font-bold text-xs text-white truncate">
                                    {track.title}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 truncate mt-0.5">
                                    <span className="truncate">{track.artist}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono text-[10px] tabular-nums shrink-0">
                                      {formatTime(track.duration)}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-emerald-300 shrink-0">ไม่มีโฆษณา</span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handlePlayAudiusTrack(track, true)}
                                  title="เพิ่มเข้าคิวถัดไป"
                                  className="h-9 w-9 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer transition"
                                >
                                  <ListPlus className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handlePlayAudiusTrack(track, false)}
                                  className="min-h-[36px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-zinc-950 text-xs font-black flex items-center gap-1 shrink-0 cursor-pointer transition"
                                >
                                  <Play className="h-3.5 w-3.5 fill-zinc-950" />
                                  <span>เล่นเลย</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Quick shortcut to Video-to-Audio Converter */}
                  <div className="p-3 rounded-2xl bg-white/6 border border-white/10 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Film className="h-5 w-5 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          แปลงคลิปวิดีโอเป็นเพลง
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          ดึงเสียงจากคลิปในเครื่องมาฟังได้เลย
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        setAddSubMode('convert');
                        setActiveTab('add');
                      }}
                      className="px-3 py-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition"
                    >
                      แปลงคลิป
                    </button>
                  </div>

                  {/* Searchable Discovery Catalog Section */}
                  {discoverSuggestions.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold text-zinc-300">
                          {normalizedQuery
                            ? `เพลงที่เกี่ยวข้อง (${discoverSuggestions.length})`
                            : 'เพลงแนะนำเพิ่มเติม'}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {discoverSuggestions.map((item) => (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 flex items-center justify-between gap-2.5 transition"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <TrackArtwork track={item} sizeClass="h-10 w-10" roundedClass="rounded-xl" />
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-xs text-white truncate">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-zinc-400 truncate">
                                  {item.artist} · {formatTime(item.duration || 240)}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleAddCatalogTrack(item)}
                              className="px-3 py-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer transition"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>เล่นเลย</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Helpful External Search Link when query is typed */}
                  {normalizedQuery && !detectedSearchYtId && !detectedSearchAudiusUrl && !detectedSearchDirectUrl && (
                    <div className="p-3 rounded-2xl bg-white/6 border border-white/10 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          ค้นหา "{searchQuery.trim()}" เพิ่มเติม
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          คัดลอกลิงก์เพลงมาวางเพื่อเปิดฟังได้ทันที
                        </div>
                      </div>
                      <a
                        href={`https://music.youtube.com/search?q=${encodeURIComponent(searchQuery.trim())}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>ค้นหา</span>
                      </a>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: BITCHORD / APPLE MUSIC SYNCED LYRICS */}
              {activeTab === 'lyrics' && (
                <div className="py-2 space-y-2">
                  {lyricsList ? (
                    <>
                      <p className="text-[11px] text-zinc-400 text-center pb-2">
                        แตะบรรทัดเนื้อเพลงเพื่อข้ามไปยังช่วงเวลานั้นทันที
                      </p>
                      <div className="space-y-2.5 pb-6">
                        {lyricsList.map((line, idx) => {
                          const isCurrent = idx === activeLyricIndex;
                          const isPassed = idx < activeLyricIndex;
                          return (
                            <button
                              key={`${line.time}_${idx}`}
                              ref={isCurrent ? activeLyricRef : undefined}
                              type="button"
                              onClick={() => {
                                soundManager.playClick();
                                seekTo(line.time);
                                if (!isPlaying) setIsPlaying(true);
                              }}
                              className={`w-full text-left px-3.5 py-2.5 rounded-2xl transition-all cursor-pointer ${
                                isCurrent
                                  ? 'text-white font-black text-base sm:text-lg bg-white/12 shadow-sm'
                                  : isPassed
                                  ? 'text-zinc-400 font-semibold text-sm hover:text-zinc-200 hover:bg-white/5'
                                  : 'text-zinc-500 font-semibold text-sm hover:text-zinc-300 hover:bg-white/5'
                              }`}
                            >
                              {line.text}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="py-14 px-4 text-center space-y-2">
                      <AlignLeft className="h-8 w-8 mx-auto text-zinc-600" />
                      <p className="text-sm font-bold text-zinc-300">
                        ยังไม่มีเนื้อเพลงซิงก์สำหรับเพลงนี้
                      </p>
                      <p className="text-xs text-zinc-500 leading-relaxed max-w-xs mx-auto">
                        เพลงที่มีเนื้อเพลงซิงก์สด: ดาวหางฮัลเลย์, จากกันโดยสมบูรณ์, ภาพถ่ายวันวาน และ ไม่มีวันไหนที่ไม่คิดถึง
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: ADD ANY SONG (VIDEO-TO-AUDIO CONVERTER / ANY URL / MULTI-FILE UPLOAD) */}
              {activeTab === 'add' && (
                <div className="space-y-4 py-1">
                  {/* 3-Way Studio Switcher */}
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white/8 border border-white/10">
                    {(
                      [
                        { id: 'convert', label: 'แปลงคลิปเป็นเพลง', icon: Film },
                        { id: 'url', label: 'วางลิงก์เพลง', icon: Link2 },
                        { id: 'upload', label: 'อัปโหลดไฟล์', icon: Upload }
                      ] as const
                    ).map((mode) => {
                      const Icon = mode.icon;
                      const active = addSubMode === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            soundManager.playClick();
                            setAddSubMode(mode.id);
                            setAddError(null);
                            setAddSuccess(null);
                          }}
                          className={`min-h-[40px] px-2 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
                            active
                              ? mode.id === 'convert'
                                ? 'bg-emerald-500 text-zinc-950 shadow-sm'
                                : 'bg-white text-zinc-950 shadow-sm'
                              : 'text-zinc-300 hover:text-white hover:bg-white/8'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{mode.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* SUB-MODE 1: VIDEO-TO-AUDIO CONVERTER STUDIO */}
                  {addSubMode === 'convert' && (
                    <VideoToAudioConverter
                      onTrackAdded={(converted) => {
                        addCustomTrack(
                          {
                            id: converted.id,
                            title: converted.title,
                            artist: converted.artist,
                            type: 'audio',
                            src: converted.src,
                            duration: converted.duration,
                            isLocalFile: true,
                            category: 'custom'
                          },
                          { syncOnline: false, addedBy: currentUserName, autoPlay: true }
                        );
                        setAudioPlaybackError(null);
                        showToast('success', `แปลงและเริ่มเล่น "${converted.title}" (ไม่มีโฆษณา) แล้ว`);
                      }}
                    />
                  )}

                  {/* SUB-MODE 2: ADD VIA LINK */}
                  {addSubMode === 'url' && (
                    <div className="space-y-3.5">
                      <div className="p-3 rounded-2xl bg-white/6 border border-white/10">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <Link2 className="h-4 w-4 text-rose-400 shrink-0" />
                          <span>เพิ่มเพลงด้วยลิงก์</span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          วางลิงก์เพลงออนไลน์หรือลิงก์ไฟล์เสียง ระบบจะดึงชื่อเพลงให้อัตโนมัติ
                        </p>
                      </div>

                      <form onSubmit={handleAddTrack} className="space-y-3">
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                            ลิงก์เพลง:
                          </label>
                          <input
                            type="text"
                            placeholder="วางลิงก์เพลง https://..."
                            value={inputUrl}
                            onChange={(e) => {
                              setInputUrl(e.target.value);
                              setAddError(null);
                            }}
                            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-white/8 border border-white/15 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-rose-400 focus:outline-hidden"
                          />
                          {isFetchingMeta && (
                            <p className="mt-1 text-[11px] text-zinc-400 flex items-center gap-1.5">
                              <Loader2 className="h-3 w-3 animate-spin" />
                              <span>กำลังดึงข้อมูลเพลง...</span>
                            </p>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                              ชื่อเพลง (ถ้ามี):
                            </label>
                            <input
                              type="text"
                              placeholder="ชื่อเพลง"
                              value={inputTitle}
                              onChange={(e) => setInputTitle(e.target.value)}
                              className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-white/8 border border-white/15 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-rose-400 focus:outline-hidden"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                              ศิลปิน:
                            </label>
                            <input
                              type="text"
                              placeholder="ชื่อศิลปิน"
                              value={inputArtist}
                              onChange={(e) => setInputArtist(e.target.value)}
                              className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-white/8 border border-white/15 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-rose-400 focus:outline-hidden"
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setShareOnline((v) => !v)}
                          className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition ${
                            shareOnline
                              ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                              : 'bg-white/6 border-white/10 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Globe className="h-4 w-4 shrink-0" />
                            <span>
                              {shareOnline
                                ? 'แชร์ให้ผู้เล่นอื่นฟังด้วย'
                                : 'เก็บไว้ฟังเฉพาะเครื่องนี้'}
                            </span>
                          </span>
                          <span className="text-[11px] font-black shrink-0">
                            {shareOnline ? 'สาธารณะ' : 'ส่วนตัว'}
                          </span>
                        </button>

                        {addError && (
                          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs font-bold text-rose-200 flex items-center gap-2">
                            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                            <span>{addError}</span>
                          </div>
                        )}

                        {addSuccess && (
                          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-bold text-emerald-200 flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                            <span>{addSuccess}</span>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={isFetchingMeta}
                          className="w-full min-h-[44px] py-2.5 rounded-2xl bg-rose-500 hover:bg-rose-600 disabled:opacity-50 font-bold text-xs sm:text-sm text-white transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 shadow-lg"
                        >
                          {isFetchingMeta ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Plus className="h-4 w-4" />
                          )}
                          <span>เพิ่มและเล่นเพลงนี้</span>
                        </button>
                      </form>
                    </div>
                  )}

                  {/* SUB-MODE 3: MULTI-FILE LOCAL AUDIO UPLOAD */}
                  {addSubMode === 'upload' && (
                    <div className="space-y-3.5">
                      <div className="p-3 rounded-2xl bg-white/6 border border-white/10">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <Upload className="h-4 w-4 text-rose-400 shrink-0" />
                          <span>นำเข้าไฟล์เพลงจากเครื่อง</span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          เลือกได้ทีละหลายไฟล์ บันทึกไว้ฟังซ้ำในเครื่องได้ทันที
                        </p>
                      </div>

                      <input
                        type="file"
                        ref={fileInputRef}
                        accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac"
                        multiple
                        onChange={handleFileUpload}
                        className="hidden"
                      />

                      <button
                        type="button"
                        disabled={isUploadingFiles}
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full min-h-[120px] p-5 rounded-2xl border border-dashed border-white/25 bg-white/5 hover:bg-white/10 hover:border-rose-400/60 transition flex flex-col items-center justify-center gap-2 text-center cursor-pointer disabled:opacity-50"
                      >
                        <div className="h-11 w-11 rounded-2xl bg-rose-500/20 border border-rose-400/30 flex items-center justify-center text-rose-300">
                          {isUploadingFiles ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : (
                            <Upload className="h-5 w-5" />
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-white">
                          {isUploadingFiles
                            ? 'กำลังบันทึกไฟล์เพลง...'
                            : 'แตะเพื่อเลือกไฟล์เพลงจากเครื่อง'}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          เลือกพร้อมกันได้หลายไฟล์
                        </div>
                      </button>

                      {addError && (
                        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs font-bold text-rose-200 flex items-center gap-2">
                          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                          <span>{addError}</span>
                        </div>
                      )}

                      {addSuccess && (
                        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-bold text-emerald-200 flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                          <span>{addSuccess}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Pinned Bottom Mini-Player Inside Modal when browsing Queue/Lyrics/Add */}
            {activeTab !== 'now' && (
              <div className="relative z-10 shrink-0 border-t border-white/10 bg-zinc-950/95 backdrop-blur-xl px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setActiveTab('now');
                    }}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <TrackArtwork
                      track={currentTrack}
                      sizeClass="h-10 w-10"
                      roundedClass="rounded-xl"
                      isPlaying={isPlaying}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white truncate">
                        {currentTrack.title}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {activeLyric && isPlaying ? activeLyric.text : currentTrack.artist}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        togglePlay();
                      }}
                      className="h-10 w-10 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 flex items-center justify-center cursor-pointer transition"
                      aria-label={isPlaying ? 'หยุดชั่วคราว' : 'เล่นเพลง'}
                    >
                      {isPlaying ? (
                        <Pause className="h-4.5 w-4.5 fill-zinc-950" />
                      ) : (
                        <Play className="h-4.5 w-4.5 fill-zinc-950 ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        nextTrack();
                      }}
                      className="h-10 w-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition"
                      aria-label="เพลงถัดไป"
                    >
                      <SkipForward className="h-4.5 w-4.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
