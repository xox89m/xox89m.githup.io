import React, { useState, useEffect } from 'react';
import { useAuth } from './hooks/useAuth';
import { useRealtimeLeaderboard } from './hooks/useRealtimeLeaderboard';
import { useAudio } from './hooks/useAudio';
import { Navbar } from './components/Navbar';
import { ModePeriodicQuiz } from './components/ModePeriodicQuiz';
import { ModeGridPlacement } from './components/ModeGridPlacement';
import { ModePropertyMatch } from './components/ModePropertyMatch';
import { ModeRealtimeBattle } from './components/ModeRealtimeBattle';
import { ModePeriodicExplorer } from './components/ModePeriodicExplorer';
import { LeaderboardModal } from './components/LeaderboardModal';
import { AuthModal } from './components/AuthModal';
import { AudioSettingsModal } from './components/AudioSettingsModal';
import { AnalyticsModal } from './components/AnalyticsModal';
import { RatingReviewModal } from './components/RatingReviewModal';
import { deleteGameReviewAsAdmin } from './services/reviewService';
import { musicStore } from './services/musicStore';
import { MusicPlayer } from './components/MusicPlayer';
import { AchievementUnlockToast } from './components/AchievementUnlockToast';
import { GuideModal } from './components/GuideModal';
import { DailyElementModal, MobileMenuModal } from './components/MobileInfoModals';
import { AssessmentModal } from './components/AssessmentModal';
import { POST_TEST_DELAY_SECONDS } from './data/assessmentQuestions';
import {
  AssessmentResultRecord,
  LocalAssessmentProgress,
  loadAssessmentProgress,
  saveAssessmentProgress
} from './services/assessmentService';
import { ALL_ACHIEVEMENTS, RARITY_INFO } from './data/achievements';
import { soundManager } from './utils/audio';
import { useMusic } from './hooks/useMusic';
import { subscribeToGameReviews } from './services/reviewService';
import { ReviewStats } from './types';
import { ELEMENTS, CATEGORY_INFO } from './data/elements';
import {
  ChevronLeft,
  ChevronRight,
  Sparkles,
  WifiOff,
  Zap,
  Trophy,
  BarChart3,
  Music,
  Star,
  Award,
  BookOpen,
  FlaskConical,
  Lightbulb,
  Lock,
  Check,
  Brain,
  Swords,
  Puzzle,
  Link2,
  Volume2
} from 'lucide-react';
import { PlayerAvatar, AchievementIcon } from './components/AppIcons';

export default function App() {
  const {
    user,
    isAdmin,
    registerWithPassword,
    loginWithPassword,
    signInWithGooglePopup,
    loginAsAdmin,
    logoutAdmin,
    getAdminProof,
    setAccountPassword,
    checkUsernameAvailability,
    logout,
    updateProfile,
    addScore,
    recordStreak,
    recordMode,
    recordBattleWin,
    recordGridPlacement,
    recordPropertyMatch,
    recordExplorer,
    recordReview
  } = useAuth();

  const handleDeleteReview = (reviewId: string) => {
    return deleteGameReviewAsAdmin(reviewId, getAdminProof());
  };

  const handleDeleteTrack = (trackId: string) => {
    return musicStore.deleteTrackAsAdmin(trackId, getAdminProof());
  };
  const {
    leaderboard,
    onlineUsers,
    onlineCount,
    battleWaitingCount,
    latestEvent,
    isConnected,
    fetchLeaderboard,
    updatePresenceStatus
  } = useRealtimeLeaderboard(user);

  const {
    theme,
    isMuted,
    toggleTheme,
    isIdleSongEnabled,
    startIdleSong,
    stopIdleSong
  } = useAudio();

  const [activeScreen, setActiveScreen] = useState<'home' | 'quiz' | 'grid' | 'match' | 'battle' | 'explorer'>('home');
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'account' | 'rating' | 'achievements'>('account');
  const [authModalSubTab, setAuthModalSubTab] = useState<'login' | 'register' | undefined>(undefined);
  const [showAudioSettings, setShowAudioSettings] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [analyticsInitialUserId, setAnalyticsInitialUserId] = useState<string>('all');
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [showMusicPlayerModal, setShowMusicPlayerModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [showDailyElementModal, setShowDailyElementModal] = useState(false);
  const [showMobileMenuModal, setShowMobileMenuModal] = useState(false);
  const [assessmentProgress, setAssessmentProgress] = useState<LocalAssessmentProgress>(() =>
    loadAssessmentProgress()
  );
  const [showPostTest, setShowPostTest] = useState<boolean>(() => {
    const init = loadAssessmentProgress();
    return Boolean(
      init.preTestResult &&
      !init.postTestResult &&
      init.playSecondsAfterPreTest >= POST_TEST_DELAY_SECONDS
    );
  });
  const { currentTrack, isPlaying: isMusicPlaying, togglePlay: toggleMusicPlay } = useMusic();

  const isPreTestMandatory = !assessmentProgress.preTestResult;

  const openAuthModal = (
    tab: 'account' | 'rating' | 'achievements' = 'account',
    subTab?: 'login' | 'register'
  ) => {
    setAuthModalTab(tab);
    setAuthModalSubTab(subTab);
    setShowAuth(true);
  };

  const [reviewStats, setReviewStats] = useState<ReviewStats>({
    averageRating: 5.0,
    totalReviews: 0,
    ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  });

  // Subscribe to real-time review statistics
  useEffect(() => {
    const unsub = subscribeToGameReviews((_, stats) => {
      setReviewStats(stats);
    });
    return () => {
      unsub();
    };
  }, []);

  // Spotlight carousel
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  // Sync theme to root html element for dark: variant styles
  useEffect(() => {
    if (typeof document !== 'undefined') {
      if (theme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
  }, [theme]);

  // Lock body scroll on mobile home screen only (via CSS media query @media (max-width: 768px))
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (activeScreen === 'home') {
      document.documentElement.classList.add('mobile-home-lock');
    } else {
      document.documentElement.classList.remove('mobile-home-lock');
    }
    return () => {
      document.documentElement.classList.remove('mobile-home-lock');
    };
  }, [activeScreen]);

  // Idle song: play softly in home screen if enabled, pause during active gameplay
  useEffect(() => {
    if (activeScreen === 'home') {
      if (isIdleSongEnabled) {
        startIdleSong();
      }
    } else {
      stopIdleSong();
    }
  }, [activeScreen, isIdleSongEnabled, startIdleSong, stopIdleSong]);

  // Unlock audio context on first user click/touch anywhere on screen
  useEffect(() => {
    const handleFirstInteraction = () => {
      soundManager.initContext();
      if (activeScreen === 'home' && isIdleSongEnabled && !soundManager.isIdleSongPlaying) {
        soundManager.startIdleSong();
      }
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };

    window.addEventListener('pointerdown', handleFirstInteraction, { once: true });
    window.addEventListener('keydown', handleFirstInteraction, { once: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, [activeScreen, isIdleSongEnabled]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Spotlight auto-rotation (pause while modal is open so user can read comfortably)
  useEffect(() => {
    if (activeScreen !== 'home' || showDailyElementModal) return;
    const interval = setInterval(() => {
      setSpotlightIndex((prev) => (prev + 1) % ELEMENTS.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [activeScreen, showDailyElementModal]);

  // Record game mode visited for the 'all_modes' achievement
  useEffect(() => {
    if (activeScreen !== 'home') {
      recordMode(activeScreen);
    }
  }, [activeScreen, recordMode]);

  // Track active play time after Pre-Test; pop up repeat Post-Test automatically at 10 minutes (600s)
  useEffect(() => {
    if (!assessmentProgress.preTestResult || assessmentProgress.postTestResult || showPostTest) {
      return;
    }

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      setAssessmentProgress((prev) => {
        if (!prev.preTestResult || prev.postTestResult) return prev;
        const nextSeconds = prev.playSecondsAfterPreTest + 1;
        const updated: LocalAssessmentProgress = {
          ...prev,
          playSecondsAfterPreTest: nextSeconds
        };
        if (nextSeconds % 5 === 0 || nextSeconds >= POST_TEST_DELAY_SECONDS) {
          saveAssessmentProgress(updated);
        }
        if (nextSeconds >= POST_TEST_DELAY_SECONDS) {
          setShowPostTest(true);
        }
        return updated;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [assessmentProgress.preTestResult, assessmentProgress.postTestResult, showPostTest]);

  // Auto-open game guide on first visit (after mandatory Pre-Test is completed)
  useEffect(() => {
    if (isPreTestMandatory) return;
    try {
      const hasSeen = localStorage.getItem('hasSeenPeriodicTableGuide');
      if (!hasSeen) {
        const timer = setTimeout(() => {
          setShowGuideModal(true);
        }, 600);
        return () => clearTimeout(timer);
      }
    } catch {
      // ignore
    }
  }, [isPreTestMandatory]);

  const handleOptionalAssessmentName = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return { ok: true };
    const result = await updateProfile(trimmed, user.avatar || 'flask');
    if (result.ok) {
      setAssessmentProgress((prev) => {
        const updated = { ...prev, optionalName: trimmed };
        saveAssessmentProgress(updated);
        return updated;
      });
    }
    return result;
  };

  const handleAssessmentComplete = (result: AssessmentResultRecord) => {
    if (result.phase === 'pre') {
      setAssessmentProgress((prev) => {
        const updated: LocalAssessmentProgress = {
          ...prev,
          preTestResult: result,
          preTestCompletedAt: Date.now(),
          playSecondsAfterPreTest: 0
        };
        saveAssessmentProgress(updated);
        return updated;
      });
    } else {
      setAssessmentProgress((prev) => {
        const updated: LocalAssessmentProgress = {
          ...prev,
          postTestResult: result
        };
        saveAssessmentProgress(updated);
        return updated;
      });
      setShowPostTest(false);
    }
  };

  const currentSpotlight = ELEMENTS[spotlightIndex] || ELEMENTS[0];
  const cat = CATEGORY_INFO[currentSpotlight.category];
  const unlockedCount = (user.unlockedAchievements || []).length;

  const handlePrevSpotlight = () => {
    setSpotlightIndex((prev) => (prev - 1 + ELEMENTS.length) % ELEMENTS.length);
  };

  const handleNextSpotlight = () => {
    setSpotlightIndex((prev) => (prev + 1) % ELEMENTS.length);
  };

  return (
    <div
      className={`app-shell ${activeScreen === 'home' ? 'app-shell--home-mobile' : ''} bg-[#dce5f0] dark:bg-black text-slate-950 dark:text-slate-100 selection:bg-blue-200 dark:selection:bg-blue-900 transition-colors duration-200`}
      style={{ fontFamily: "'Mali', 'Sarabun', sans-serif" }}
    >
      {/* Responsive Navbar (Distinct Mobile & Desktop Bars via CSS Media Queries) */}
      <Navbar
        user={user}
        isAdmin={isAdmin}
        onlineCount={onlineCount}
        isConnected={isConnected}
        onGoHome={() => setActiveScreen('home')}
        onOpenLeaderboard={() => setShowLeaderboard(true)}
        onOpenAuth={(tab?: 'account' | 'rating' | 'achievements') => openAuthModal(tab || 'account')}
        onOpenAudio={() => setShowAudioSettings(true)}
        onOpenAnalytics={() => {
          setAnalyticsInitialUserId('all');
          setShowAnalytics(true);
        }}
        onOpenMusic={() => setShowMusicPlayerModal(true)}
        onOpenRating={() => openAuthModal('rating')}
        onOpenGuide={() => setShowGuideModal(true)}
        onOpenMobileMenu={() => setShowMobileMenuModal(true)}
        reviewStats={reviewStats}
      />

      {/* Main Content Area */}
      <main className={activeScreen === 'home' ? 'main-container--home' : 'main-container--game'}>
        {/* ================================================================= */}
        {/* SCREEN 1: HOME (DISTINCT MOBILE & DESKTOP LAYOUTS)                */}
        {/* ================================================================= */}
        {activeScreen === 'home' && (
          <>
            {/* ------------------------------------------------------------- */}
            {/* MOBILE HOME LAYOUT (<= 768px): 100dvh, ZERO VERTICAL SCROLL   */}
            {/* ------------------------------------------------------------- */}
            <div className="mobile-only mobile-home-stage">
              {/* Compact Top Welcome & Live Activity Strip */}
              <div className="px-3 pt-2 pb-1 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    openAuthModal('account');
                  }}
                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                >
                  <PlayerAvatar avatar={user.avatar} name={user.name} size="xs" />
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                      สวัสดี, {user.name}
                    </div>
                    <div className="text-[10px] font-bold text-slate-700 dark:text-slate-400 truncate">
                      เลือกโหมดที่ต้องการฝึกเล่นได้เลย
                    </div>
                  </div>
                </button>

                {latestEvent ? (
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setShowLeaderboard(true);
                    }}
                    className="flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-900 dark:bg-zinc-900 text-yellow-300 border border-slate-800 dark:border-zinc-700 text-[10px] font-black shrink-0 max-w-[140px] cursor-pointer"
                  >
                    <Zap className="h-3 w-3 shrink-0" />
                    <span className="truncate">{latestEvent.userName} +{latestEvent.pointsAdded}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      openAuthModal('achievements');
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-100 dark:bg-zinc-900 text-amber-950 dark:text-amber-300 border border-slate-900 dark:border-zinc-700 text-[10px] font-black shrink-0 cursor-pointer"
                  >
                    <Award className="h-3 w-3 text-amber-700 dark:text-amber-400 shrink-0" />
                    <span>{unlockedCount}/{ALL_ACHIEVEMENTS.length} เหรียญ</span>
                  </button>
                )}
              </div>

              {/* Vertical Full-Width Game Mode Cards (Scrollable with Bottom Padding above Fixed Bottom Nav) */}
              <div className="mobile-modes-list">
                <div className="flex items-center justify-between px-1 pt-0.5">
                  <h3 className="text-xs font-black text-slate-900 dark:text-slate-200 tracking-wide">
                    เลือกโหมดการเล่น
                  </h3>
                  <span className="text-[11px] text-blue-800 dark:text-cyan-400 font-bold">
                    5 โหมดพร้อมเล่น
                  </span>
                </div>

                {/* Card 1: Periodic Quiz */}
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    setActiveScreen('quiz');
                  }}
                  className="w-full flex items-center justify-between gap-3.5 p-4 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 text-white border-2 border-slate-900 dark:border-zinc-700 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#000000] active:translate-y-0.5 transition text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white border-2 border-slate-900 shadow-sm">
                      <Brain className="h-6 w-6 text-indigo-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-base font-black leading-snug">โหมดตอบคำถามตารางธาตุ</span>
                        <span className="bg-amber-300 text-amber-950 text-[10px] font-black px-2 py-0.5 rounded-md border border-slate-900 shrink-0">
                          ยอดนิยม
                        </span>
                      </div>
                      <p className="text-xs text-blue-100 font-semibold leading-snug mt-0.5">
                        แบบทดสอบสัญลักษณ์ เลขอะตอม หมู่-คาบ และสะสมคอมโบ
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-white/80 shrink-0" />
                </button>

                {/* Card 2: Realtime 1v1 Battle */}
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playBattleStart();
                    setActiveScreen('battle');
                  }}
                  className="w-full flex items-center justify-between gap-3.5 p-4 rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white border-2 border-slate-900 dark:border-zinc-700 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#000000] active:translate-y-0.5 transition text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white border-2 border-slate-900 shadow-sm">
                      <Swords className="h-6 w-6 text-rose-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-base font-black leading-snug">ศึกดวลสดเรียลไทม์ 1v1</span>
                        <span className="bg-yellow-300 text-slate-900 text-[10px] font-black px-2 py-0.5 rounded-md border border-slate-900 shrink-0">
                          LIVE 1v1
                        </span>
                        {battleWaitingCount > 0 && (
                          <span className="inline-flex items-center gap-1 bg-emerald-300 text-emerald-950 text-[10px] font-black px-2 py-0.5 rounded-md border border-slate-900 animate-pulse shrink-0">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-700" />
                            <span>รอดวล {battleWaitingCount} คน</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-rose-100 font-semibold leading-snug mt-0.5">
                        สุ่มจับคู่ผู้เล่นออนไลน์แข่งสปีดตอบคำถามสดๆ ชนะรับ +250 แต้ม
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-white/80 shrink-0" />
                </button>

                {/* Card 3: Grid Placement */}
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    setActiveScreen('grid');
                  }}
                  className="w-full flex items-center justify-between gap-3.5 p-4 rounded-2xl bg-emerald-200/85 dark:bg-zinc-950 text-emerald-950 dark:text-emerald-200 border-2 border-slate-900 dark:border-zinc-700 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#000000] active:translate-y-0.5 transition text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 shadow-sm">
                      <Puzzle className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-base font-black text-slate-950 dark:text-white leading-snug">
                          โหมดจัดเรียงตารางธาตุ
                        </span>
                        <span className="bg-emerald-300/90 dark:bg-emerald-950 text-emerald-950 dark:text-emerald-300 text-[10px] font-black px-2 py-0.5 rounded-md border border-emerald-600/60 dark:border-emerald-700 shrink-0">
                          ฝึกหมู่-คาบ
                        </span>
                      </div>
                      <p className="text-xs text-slate-800 dark:text-slate-300 font-semibold leading-snug mt-0.5">
                        ลากหรือแตะวางธาตุลงในตารางให้ตรงหมู่และคาบ
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-slate-800 dark:text-slate-300 shrink-0" />
                </button>

                {/* Card 4: Property Match */}
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    setActiveScreen('match');
                  }}
                  className="w-full flex items-center justify-between gap-3.5 p-4 rounded-2xl bg-sky-200/85 dark:bg-zinc-950 text-blue-950 dark:text-blue-200 border-2 border-slate-900 dark:border-zinc-700 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#000000] active:translate-y-0.5 transition text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 shadow-sm">
                      <Link2 className="h-6 w-6 text-blue-700 dark:text-blue-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-base font-black text-slate-950 dark:text-white leading-snug">
                          โหมดจับคู่ธาตุ-คุณสมบัติ
                        </span>
                        <span className="bg-sky-300/90 dark:bg-blue-950 text-blue-950 dark:text-cyan-300 text-[10px] font-black px-2 py-0.5 rounded-md border border-blue-600/60 dark:border-blue-700 shrink-0">
                          จับคู่ไว
                        </span>
                      </div>
                      <p className="text-xs text-slate-800 dark:text-slate-300 font-semibold leading-snug mt-0.5">
                        จับคู่สัญลักษณ์ธาตุกับคุณสมบัติและการใช้งานจริง
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-slate-800 dark:text-slate-300 shrink-0" />
                </button>

                {/* Card 5: Periodic Explorer */}
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    setActiveScreen('explorer');
                  }}
                  className="w-full flex items-center justify-between gap-3.5 p-4 rounded-2xl bg-purple-200/85 dark:bg-zinc-950 text-purple-950 dark:text-purple-200 border-2 border-slate-900 dark:border-zinc-700 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#000000] active:translate-y-0.5 transition text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 shadow-sm">
                      <BookOpen className="h-6 w-6 text-purple-700 dark:text-purple-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-base font-black text-slate-950 dark:text-white leading-snug">
                          สารานุกรมตารางธาตุ
                        </span>
                        <span className="bg-purple-300/90 dark:bg-purple-950 text-purple-950 dark:text-purple-300 text-[10px] font-black px-2 py-0.5 rounded-md border border-purple-600/60 dark:border-purple-700 shrink-0">
                          {ELEMENTS.length} ธาตุ
                        </span>
                      </div>
                      <p className="text-xs text-slate-800 dark:text-slate-300 font-semibold leading-snug mt-0.5">
                        ดูข้อมูลธาตุทั้งหมดพร้อมเกร็ดความรู้
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-slate-800 dark:text-slate-300 shrink-0" />
                </button>

                {/* Card 6: Rating & Reviews (Soft Organic Integrated Style) */}
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    setShowRatingModal(true);
                  }}
                  className="w-full flex items-center justify-between gap-3.5 p-4 rounded-3xl bg-gradient-to-r from-amber-50 via-white to-orange-50 dark:from-zinc-900 dark:via-zinc-900 dark:to-amber-950/30 text-slate-950 dark:text-white border-2 border-amber-400/90 dark:border-amber-600/50 shadow-sm hover:shadow-md active:scale-[0.99] transition text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-400/20 dark:bg-amber-400/15">
                      <Star className="h-6 w-6 fill-amber-400 text-amber-500 drop-shadow-[0_2px_4px_rgba(245,158,11,0.4)]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-black text-slate-950 dark:text-white leading-snug">
                          ให้คะแนนและรีวิวเกม
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`h-3.5 w-3.5 ${
                                s <= Math.round(reviewStats.averageRating)
                                  ? 'fill-amber-400 text-amber-500'
                                  : 'fill-transparent text-slate-300 dark:text-zinc-700'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-black text-amber-800 dark:text-amber-300 tabular-nums">
                          {reviewStats.averageRating.toFixed(1)}
                        </span>
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-400">
                          {reviewStats.totalReviews > 0 ? `(${reviewStats.totalReviews} รีวิว)` : '· แตะเพื่อให้ดาว'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-amber-700 dark:text-amber-300 shrink-0" />
                </button>
              </div>

              {/* Compact Bottom Navigation Bar (Secondary Info & Popups in Thumb Zone) */}
              <nav
                aria-label="แถบเครื่องมือเสริม"
                className="mobile-bottom-bar w-full border-t-2 border-slate-900 dark:border-zinc-800 bg-white/95 dark:bg-black/95 backdrop-blur-md px-2 pt-1.5"
              >
                <div className="grid grid-cols-5 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setShowDailyElementModal(true);
                    }}
                    className="flex flex-col items-center justify-center min-h-[48px] rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-900 active:scale-95 transition cursor-pointer"
                  >
                    <span className={`flex h-6 min-w-[26px] px-1 items-center justify-center rounded-md border border-slate-900 dark:border-zinc-600 text-[11px] font-black leading-none ${cat.bg} text-slate-900 dark:text-white`}>
                      {currentSpotlight.symbol}
                    </span>
                    <span className="text-[10px] font-black text-slate-800 dark:text-slate-200 mt-1 leading-none">
                      ธาตุวันนี้
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setShowLeaderboard(true);
                    }}
                    className="flex flex-col items-center justify-center min-h-[48px] rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-900 active:scale-95 transition cursor-pointer"
                  >
                    <Trophy className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                    <span className="text-[10px] font-black text-slate-800 dark:text-slate-200 mt-1 leading-none">
                      อันดับสด
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      openAuthModal('achievements');
                    }}
                    className="relative flex flex-col items-center justify-center min-h-[48px] rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-900 active:scale-95 transition cursor-pointer"
                  >
                    <Award className="h-5 w-5 text-blue-600 dark:text-cyan-400" />
                    <span className="text-[10px] font-black text-slate-800 dark:text-slate-200 mt-1 leading-none">
                      เหรียญ ({unlockedCount})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setShowMusicPlayerModal(true);
                    }}
                    className={`flex flex-col items-center justify-center min-h-[48px] rounded-xl active:scale-95 transition cursor-pointer ${
                      isMusicPlaying
                        ? 'bg-pink-100 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300'
                        : 'hover:bg-slate-100 dark:hover:bg-zinc-900 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <Music className={`h-5 w-5 ${isMusicPlaying ? 'text-pink-600 dark:text-pink-400' : 'text-slate-600 dark:text-slate-300'}`} />
                    <span className="text-[10px] font-black mt-1 leading-none">
                      {isMusicPlaying ? 'กำลังเล่น' : 'เพลง'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setShowGuideModal(true);
                    }}
                    className="flex flex-col items-center justify-center min-h-[48px] rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-900 active:scale-95 transition cursor-pointer"
                  >
                    <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-[10px] font-black text-slate-800 dark:text-slate-200 mt-1 leading-none">
                      คู่มือ
                    </span>
                  </button>
                </div>
              </nav>
            </div>

            {/* ------------------------------------------------------------- */}
            {/* DESKTOP / LAPTOP LAYOUT (>= 769px): SPACIOUS DASHBOARD        */}
            {/* ------------------------------------------------------------- */}
            <div className="desktop-only space-y-6 animate-in fade-in duration-300">
              {/* Top Spacious Overview & Quick Stats Card */}
              <section className="bg-white dark:bg-black border-2 border-slate-900 dark:border-zinc-800 rounded-3xl p-6 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-6">
                  {/* Left: Brand Hero Copy */}
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    <div className="h-16 w-16 flex items-center justify-center rounded-2xl bg-amber-100 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 shadow-[3px_3px_0px_#1e293b] dark:shadow-[3px_3px_0px_#27272a] shrink-0">
                      {theme === 'dark' ? (
                        <Sparkles className="h-8 w-8 text-cyan-400" />
                      ) : (
                        <FlaskConical className="h-8 w-8 text-blue-600" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-cyan-400 mb-0.5">
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>เกมของไตตั้น · สวัสดี {user.name}</span>
                      </div>
                      <h2 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight leading-tight">
                        เกมเกี่ยวกับตารางธาตุ
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 font-medium">
                        ตอบคำถาม จัดเรียงตาราง ดวลเรียลไทม์ 1v1 และแข่งขันขึ้นกระดานคะแนนสด
                      </p>
                    </div>
                  </div>

                  {/* Right: 4 Clean Metric Cards */}
                  <div className="grid grid-cols-4 gap-3 shrink-0">
                    <div className="bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 rounded-2xl px-4 py-3 text-center min-w-[104px]">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">ธาตุในเกม</span>
                      <span className="text-lg font-black text-blue-600 dark:text-cyan-400">{ELEMENTS.length}+</span>
                    </div>
                    <div className="bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 rounded-2xl px-4 py-3 text-center min-w-[104px]">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">เลเวล</span>
                      <span className="text-lg font-black text-amber-600 dark:text-amber-400">Lv.{user.level}</span>
                    </div>
                    <div className="bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 rounded-2xl px-4 py-3 text-center min-w-[104px]">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">คะแนนสะสม</span>
                      <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {user.totalPoints.toLocaleString()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        openAuthModal('achievements');
                      }}
                      className="bg-amber-50 dark:bg-zinc-950 hover:bg-amber-100 dark:hover:bg-zinc-900 border-2 border-amber-200 dark:border-zinc-800 rounded-2xl px-4 py-3 text-center min-w-[104px] transition cursor-pointer"
                    >
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">ความสำเร็จ</span>
                      <span className="text-lg font-black text-amber-700 dark:text-amber-300">
                        {unlockedCount}/{ALL_ACHIEVEMENTS.length}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Live Music Quick Strip inside Overview */}
                <div className="mt-4 pt-3.5 border-t border-dashed border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-4">
                  <div
                    onClick={() => setShowMusicPlayerModal(true)}
                    className="flex items-center gap-2.5 text-xs cursor-pointer hover:opacity-80 transition min-w-0 flex-1"
                  >
                    <span className="flex h-2.5 w-2.5 relative shrink-0">
                      {isMusicPlaying && (
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-pink-400 opacity-75"></span>
                      )}
                      <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${isMusicPlaying ? 'bg-pink-500' : 'bg-slate-300 dark:bg-zinc-700'}`}></span>
                    </span>
                    <Music className="h-4 w-4 text-pink-500 shrink-0" />
                    <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                      {currentTrack.title}
                    </span>
                    <span className="text-slate-400 dark:text-zinc-600">·</span>
                    <span className="text-slate-500 dark:text-slate-400 truncate">
                      {currentTrack.artist}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowMusicPlayerModal(true)}
                      className="px-3 py-1 rounded-xl text-xs font-black border border-slate-900 dark:border-zinc-700 bg-pink-100 dark:bg-pink-950/60 text-pink-800 dark:text-pink-300 hover:bg-pink-200 transition cursor-pointer"
                    >
                      จัดการเพลย์ลิสต์
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        toggleMusicPlay();
                      }}
                      className={`px-3.5 py-1 rounded-xl text-xs font-black border border-slate-900 dark:border-zinc-700 transition cursor-pointer ${
                        isMusicPlaying
                          ? 'bg-pink-600 text-white hover:bg-pink-700'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-600'
                      }`}
                    >
                      {isMusicPlaying ? 'หยุดเพลง' : 'เล่นเพลง'}
                    </button>
                  </div>
                </div>
              </section>

              {/* Main 2-Column Spacious Dashboard Grid */}
              <div className="desktop-dashboard-grid">
                {/* LEFT COLUMN: Game Modes Grid + Achievements Showcase */}
                <div className="space-y-6">
                  {/* Section: Game Modes */}
                  <section className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-sm font-black text-slate-900 dark:text-slate-200 tracking-wide">
                        เลือกโหมดการเล่น
                      </h3>
                      <span className="text-xs text-blue-800 dark:text-cyan-400 font-bold">
                        5 โหมดพร้อมเล่น
                      </span>
                    </div>

                    <div className="desktop-modes-grid">
                      {/* MODE 1: PERIODIC QUIZ */}
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setActiveScreen('quiz');
                        }}
                        className="w-full bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 hover:brightness-105 text-white rounded-3xl p-4 sm:p-5 border-2 border-slate-900 dark:border-zinc-700 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] flex items-center justify-between gap-4 transition active:translate-y-0.5 text-left cursor-pointer group"
                      >
                        <div className="flex items-center gap-4 min-w-0 flex-1">
                          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-white border-2 border-slate-900 shadow-sm group-hover:scale-105 transition">
                            <Brain className="h-6 w-6 text-indigo-600" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-lg leading-snug">โหมดตอบคำถามตารางธาตุ</span>
                              <span className="bg-amber-300 text-amber-950 text-[11px] font-black px-2.5 py-0.5 rounded-lg border border-slate-900 shrink-0">
                                ยอดนิยม
                              </span>
                            </div>
                            <p className="text-xs text-blue-100 font-semibold mt-1 leading-relaxed">
                              แบบทดสอบสัญลักษณ์ เลขอะตอม หมู่-คาบ และสะสมสตรีคคอมโบ 10 ข้อติด
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="h-5 w-5 text-white/80 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </button>

                      {/* MODE 2: REALTIME 1v1 BATTLE */}
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playBattleStart();
                          setActiveScreen('battle');
                        }}
                        className="w-full bg-gradient-to-br from-rose-500 to-orange-500 hover:brightness-105 text-white rounded-3xl p-4 sm:p-5 border-2 border-slate-900 dark:border-zinc-700 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] flex items-center justify-between gap-4 transition active:translate-y-0.5 text-left cursor-pointer group"
                      >
                        <div className="flex items-center gap-4 min-w-0 flex-1">
                          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-white border-2 border-slate-900 shadow-sm group-hover:scale-105 transition">
                            <Swords className="h-6 w-6 text-rose-600" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-lg leading-snug">ศึกดวลสดเรียลไทม์ 1v1</span>
                              <span className="bg-yellow-300 text-slate-900 text-[11px] font-black px-2 py-0.5 rounded-lg border border-slate-900 shrink-0">
                                LIVE
                              </span>
                              {battleWaitingCount > 0 && (
                                <span className="inline-flex items-center gap-1 bg-emerald-300 text-emerald-950 text-[11px] font-black px-2 py-0.5 rounded-lg border border-slate-900 animate-pulse shrink-0">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-700" />
                                  <span>รอดวล {battleWaitingCount} คน</span>
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-rose-100 font-semibold mt-1 leading-relaxed">
                              สุ่มจับคู่ผู้เล่นออนไลน์แข่งสปีดตอบคำถามสดๆ ชนะรับ +250 แต้ม
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="h-5 w-5 text-white/80 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </button>

                      {/* MODE 3: GRID PLACEMENT */}
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setActiveScreen('grid');
                        }}
                        className="w-full bg-emerald-200/85 dark:bg-black hover:bg-emerald-200 dark:hover:bg-zinc-950 text-emerald-950 dark:text-emerald-200 rounded-3xl p-4 sm:p-5 border-2 border-slate-900 dark:border-zinc-800 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] flex items-center justify-between gap-4 transition active:translate-y-0.5 text-left cursor-pointer group"
                      >
                        <div className="flex items-center gap-4 min-w-0 flex-1">
                          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-white dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 shadow-sm group-hover:scale-105 transition">
                            <Puzzle className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-base text-slate-950 dark:text-white leading-snug">
                                โหมดจัดเรียงตารางธาตุ
                              </span>
                              <span className="bg-emerald-300/90 dark:bg-emerald-950 text-emerald-950 dark:text-emerald-300 text-[11px] font-black px-2 py-0.5 rounded-lg border border-emerald-600/60 dark:border-emerald-700 shrink-0">
                                ฝึกหมู่-คาบ
                              </span>
                            </div>
                            <p className="text-xs text-slate-800 dark:text-slate-300 font-semibold mt-1 leading-relaxed">
                              ลากหรือแตะวางธาตุลงในตารางให้ตรงหมู่และคาบ
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="h-5 w-5 text-slate-800 dark:text-slate-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </button>

                      {/* MODE 4: PROPERTY MATCH */}
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setActiveScreen('match');
                        }}
                        className="w-full bg-sky-200/85 dark:bg-black hover:bg-sky-200 dark:hover:bg-zinc-950 text-blue-950 dark:text-blue-200 rounded-3xl p-4 sm:p-5 border-2 border-slate-900 dark:border-zinc-800 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] flex items-center justify-between gap-4 transition active:translate-y-0.5 text-left cursor-pointer group"
                      >
                        <div className="flex items-center gap-4 min-w-0 flex-1">
                          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-white dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 shadow-sm group-hover:scale-105 transition">
                            <Link2 className="h-6 w-6 text-blue-700 dark:text-blue-400" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-base text-slate-950 dark:text-white leading-snug">
                                โหมดจับคู่ธาตุ-คุณสมบัติ
                              </span>
                              <span className="bg-sky-300/90 dark:bg-blue-950 text-blue-950 dark:text-cyan-300 text-[11px] font-black px-2 py-0.5 rounded-lg border border-blue-600/60 dark:border-blue-700 shrink-0">
                                จับคู่ไว
                              </span>
                            </div>
                            <p className="text-xs text-slate-800 dark:text-slate-300 font-semibold mt-1 leading-relaxed">
                              จับคู่สัญลักษณ์ธาตุกับคุณสมบัติและการใช้งานจริง
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="h-5 w-5 text-slate-800 dark:text-slate-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </button>

                      {/* MODE 5: PERIODIC EXPLORER */}
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setActiveScreen('explorer');
                        }}
                        className="w-full bg-purple-200/85 dark:bg-black hover:bg-purple-200 dark:hover:bg-zinc-950 text-purple-950 dark:text-purple-200 rounded-3xl p-4 sm:p-5 border-2 border-slate-900 dark:border-zinc-800 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] flex items-center justify-between gap-4 transition active:translate-y-0.5 text-left cursor-pointer group"
                      >
                        <div className="flex items-center gap-4 min-w-0 flex-1">
                          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-white dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 shadow-sm group-hover:scale-105 transition">
                            <BookOpen className="h-6 w-6 text-purple-700 dark:text-purple-400" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-base text-slate-950 dark:text-white leading-snug">
                                สารานุกรมตารางธาตุ
                              </span>
                              <span className="bg-purple-300/90 dark:bg-purple-950 text-purple-950 dark:text-purple-300 text-[11px] font-black px-2 py-0.5 rounded-lg border border-purple-600/60 dark:border-purple-700 shrink-0">
                                {ELEMENTS.length} ธาตุ
                              </span>
                            </div>
                            <p className="text-xs text-slate-800 dark:text-slate-300 font-semibold mt-1 leading-relaxed">
                              ดูข้อมูลธาตุทั้งหมดพร้อมเกร็ดความรู้
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="h-5 w-5 text-slate-800 dark:text-slate-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </button>

                      {/* CARD 6: RATING & REVIEWS (Soft Integrated Design) */}
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setShowRatingModal(true);
                        }}
                        className="w-full bg-gradient-to-r from-amber-50 via-white to-orange-50 dark:from-zinc-900 dark:via-zinc-900 dark:to-amber-950/30 hover:from-amber-100/80 hover:to-orange-100/80 dark:hover:bg-zinc-900 text-slate-950 dark:text-white rounded-3xl p-4 sm:p-5 border-2 border-amber-400/90 dark:border-amber-600/50 shadow-sm hover:shadow-md flex items-center justify-between gap-4 transition active:scale-[0.99] text-left cursor-pointer group"
                      >
                        <div className="flex items-center gap-4 min-w-0 flex-1">
                          <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-amber-400/20 dark:bg-amber-400/15 group-hover:scale-105 transition">
                            <Star className="h-6 w-6 fill-amber-400 text-amber-500 drop-shadow-[0_2px_4px_rgba(245,158,11,0.4)]" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-base text-slate-950 dark:text-white leading-snug">
                                ให้คะแนนและรีวิวเกม
                              </span>
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <div className="flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((s) => (
                                  <Star
                                    key={s}
                                    className={`h-3.5 w-3.5 ${
                                      s <= Math.round(reviewStats.averageRating)
                                        ? 'fill-amber-400 text-amber-500'
                                        : 'fill-transparent text-slate-300 dark:text-zinc-700'
                                    }`}
                                  />
                                ))}
                              </div>
                              <span className="text-xs font-black text-amber-800 dark:text-amber-300 tabular-nums">
                                {reviewStats.averageRating.toFixed(1)}
                              </span>
                              <span className="text-xs text-slate-700 dark:text-slate-400 font-semibold">
                                {reviewStats.totalReviews > 0
                                  ? `จาก ${reviewStats.totalReviews} รีวิว`
                                  : 'แตะเพื่อให้คะแนนและเขียนรีวิว'}
                              </span>
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="h-5 w-5 text-amber-700 dark:text-amber-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </button>
                    </div>
                  </section>

                  {/* Section: Player Achievements Showcase Card */}
                  <section className="bg-white dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-800 rounded-3xl p-5 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] space-y-3.5 transition-colors">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-black border-2 border-slate-900 shadow-xs">
                          <Trophy className="h-5 w-5 text-slate-950" />
                        </div>
                        <div>
                          <div className="text-sm font-black text-slate-950 dark:text-white flex items-center gap-2">
                            <span>ความสำเร็จผู้เล่น</span>
                            <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-amber-200 dark:bg-amber-950 text-amber-950 dark:text-amber-300 border border-amber-400 dark:border-amber-700">
                              {unlockedCount}/{ALL_ACHIEVEMENTS.length} เหรียญ
                            </span>
                          </div>
                          <p className="text-xs text-slate-700 dark:text-slate-400 font-bold">
                            ตอบถูก 10 ข้อติด, เล่นครบ 5 โหมด และชนะศึกดวลออนไลน์
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          openAuthModal('achievements');
                        }}
                        className="py-2 px-3.5 rounded-xl bg-slate-900 dark:bg-zinc-800 hover:bg-slate-800 dark:hover:bg-zinc-700 text-white font-black text-xs transition shadow-xs flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <span>ดูเหรียญทั้งหมด</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap pt-1">
                      {ALL_ACHIEVEMENTS.map((ach) => {
                        const isUnlocked = (user.unlockedAchievements || []).includes(ach.id);
                        const rarity = RARITY_INFO[ach.rarity];
                        return (
                          <button
                            key={ach.id}
                            type="button"
                            onClick={() => {
                              soundManager.playClick();
                              openAuthModal('achievements');
                            }}
                            title={`${ach.title} (${isUnlocked ? 'ปลดล็อกแล้ว' : 'ยังไม่ปลดล็อก'})`}
                            className={`relative flex items-center justify-center h-12 w-12 rounded-xl border-2 transition-transform active:scale-95 cursor-pointer ${
                              isUnlocked
                                ? `${rarity.border} ${rarity.bg} shadow-xs hover:scale-105`
                                : 'border-slate-300 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900/60 opacity-45 hover:opacity-75'
                            }`}
                          >
                            <AchievementIcon icon={ach.icon} className="h-5 w-5" />
                            {!isUnlocked ? (
                              <span className="absolute -bottom-1 -right-1 bg-slate-800 text-white rounded-full p-0.5 border border-slate-700 flex items-center justify-center">
                                <Lock className="h-2.5 w-2.5" />
                              </span>
                            ) : (
                              <span className="absolute -bottom-1 -right-1 bg-emerald-600 text-white rounded-full p-0.5 shadow-xs flex items-center justify-center">
                                <Check className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                </div>

                {/* RIGHT SIDEBAR COLUMN: Live Presence, Daily Element, Guide, Analytics */}
                <aside className="space-y-4">
                  {/* 1. Real-time Online Presence & Leaderboard Card */}
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setShowLeaderboard(true);
                    }}
                    className="w-full bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 dark:from-zinc-900 dark:via-indigo-950 dark:to-zinc-900 text-white rounded-3xl p-4 border-2 border-slate-900 dark:border-zinc-700 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#020617] flex flex-col gap-3 transition cursor-pointer hover:brightness-110 text-left"
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <div className="flex items-center gap-2.5">
                        <div className="relative flex h-3 w-3 shrink-0">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                        </div>
                        <span className="text-sm font-black">ผู้เล่นออนไลน์สด {onlineCount} คน</span>
                      </div>
                      <span className="text-[10px] bg-emerald-700/80 px-2 py-0.5 rounded-md font-black">
                        LIVE
                      </span>
                    </div>

                    <div className="text-xs text-slate-300">
                      {latestEvent ? (
                        <span className="flex items-center gap-1.5 text-yellow-300 font-bold">
                          <Zap className="h-3.5 w-3.5 shrink-0" />
                          <span>{latestEvent.userName} เพิ่งได้ +{latestEvent.pointsAdded} แต้ม</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <Trophy className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                          <span>เปิดดูกระดานคะแนนและเพื่อนที่กำลังออนไลน์</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/10">
                      <div className="flex items-center -space-x-2">
                        {onlineUsers.slice(0, 4).map((u, i) => (
                          <PlayerAvatar
                            key={u.id || i}
                            avatar={u.avatar}
                            name={u.name}
                            size="xs"
                            className="rounded-full border-2 border-white dark:border-slate-900 shadow-xs"
                          />
                        ))}
                        {onlineUsers.length > 4 && (
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 border-2 border-white dark:border-slate-900 text-[10px] font-black text-white">
                            +{onlineUsers.length - 4}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-black text-blue-300 flex items-center gap-1">
                        <span>กระดานผู้นำ</span>
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </div>
                  </button>

                  {/* 2. Daily Element Spotlight Card */}
                  <div className="bg-white dark:bg-black border-2 border-slate-900 dark:border-zinc-800 rounded-3xl p-4 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] space-y-3 transition-colors">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-black text-slate-700 dark:text-slate-300">
                        <Sparkles className="h-4 w-4 text-amber-500" />
                        <span>ธาตุเด่นประจำวัน</span>
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playClick();
                            handlePrevSpotlight();
                          }}
                          aria-label="ธาตุก่อนหน้า"
                          className="h-7 w-7 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-300 dark:border-zinc-700 cursor-pointer"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span className="text-[11px] font-mono font-bold px-1.5 text-slate-500 dark:text-slate-400">
                          {spotlightIndex + 1}/{ELEMENTS.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playClick();
                            handleNextSpotlight();
                          }}
                          aria-label="ธาตุถัดไป"
                          className="h-7 w-7 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-300 dark:border-zinc-700 cursor-pointer"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => soundManager.playElementSound(currentSpotlight.atomicNumber)}
                        className={`flex flex-col items-center justify-center h-16 w-16 rounded-2xl border-2 border-slate-900 dark:border-slate-700 ${cat.bg} shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#020617] shrink-0 transition-transform cursor-pointer hover:scale-105 active:scale-95`}
                        title="แตะเพื่อฟังคลื่นเสียงสังเคราะห์ประจำธาตุ"
                      >
                        <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
                          {currentSpotlight.atomicNumber}
                        </span>
                        <span className="text-2xl font-black text-slate-900 dark:text-white leading-none">
                          {currentSpotlight.symbol}
                        </span>
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="font-black text-base text-slate-900 dark:text-cyan-300 truncate">
                          {currentSpotlight.nameTH}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                          {currentSpotlight.nameEN} · หมู่ {currentSpotlight.group} · คาบ {currentSpotlight.period}
                        </div>
                        <div className="text-[11px] font-bold text-blue-700 dark:text-blue-300 mt-0.5">
                          {cat.label}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-3 text-xs text-slate-700 dark:text-slate-300 font-semibold flex items-start gap-2 leading-relaxed">
                      <Lightbulb className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                      <span>{currentSpotlight.hint}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => soundManager.playElementSound(currentSpotlight.atomicNumber)}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-blue-50 dark:bg-zinc-900 hover:bg-blue-100 dark:hover:bg-zinc-800 text-blue-800 dark:text-cyan-300 border border-slate-300 dark:border-zinc-700 text-xs font-black cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>ฟังเสียงธาตุ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setShowDailyElementModal(true);
                        }}
                        className="py-2 px-3 rounded-xl bg-slate-900 dark:bg-zinc-800 hover:bg-slate-800 dark:hover:bg-zinc-700 text-white text-xs font-black cursor-pointer"
                      >
                        รายละเอียด
                      </button>
                    </div>
                  </div>

                  {/* 3. Beginner Game Guide Card */}
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setShowGuideModal(true);
                    }}
                    className="w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white border-2 border-slate-900 dark:border-zinc-800 rounded-3xl p-4 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] flex items-center justify-between gap-3 transition cursor-pointer hover:brightness-105 active:translate-y-0.5 text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-11 w-11 rounded-2xl bg-white text-indigo-700 flex items-center justify-center border-2 border-slate-900 shadow-sm shrink-0">
                        <BookOpen className="h-5 w-5 text-indigo-700" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-black">คู่มือการเล่นเกมตารางธาตุ</span>
                          <span className="text-[10px] bg-amber-400 text-slate-950 font-black px-1.5 py-0.5 rounded-md border border-slate-900">
                            ผู้เล่นใหม่
                          </span>
                        </div>
                        <p className="text-[11px] text-blue-100 font-semibold mt-0.5 leading-snug">
                          วิธีเล่นทั้ง 5 โหมด คอมโบ 10 ข้อติด และเคล็ดลับจำธาตุ
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 text-white/80 shrink-0" />
                  </button>

                  {/* 4. Analytics Dashboard Banner */}
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setAnalyticsInitialUserId('all');
                      setShowAnalytics(true);
                    }}
                    className="w-full bg-gradient-to-r from-violet-600 to-purple-700 text-white border-2 border-slate-900 dark:border-zinc-800 rounded-3xl p-4 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] flex items-center justify-between gap-3 transition cursor-pointer hover:brightness-105 active:translate-y-0.5 text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-11 w-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 border border-white/30">
                        <BarChart3 className="h-5 w-5 text-white" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-sm text-white">แดชบอร์ดวิเคราะห์ผู้เรียน</span>
                        </div>
                        <p className="text-[11px] text-purple-100 mt-0.5 leading-snug">
                          กราฟสถิติพัฒนาการและธาตุที่ตอบผิดบ่อย
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 text-white/80 shrink-0" />
                  </button>
                </aside>
              </div>
            </div>
          </>
        )}

        {/* SCREEN 2: PERIODIC QUIZ */}
        {activeScreen === 'quiz' && (
          <ModePeriodicQuiz
            user={user}
            onBack={() => setActiveScreen('home')}
            onAddScore={addScore}
            onOpenLeaderboard={() => setShowLeaderboard(true)}
            onUpdateStatus={updatePresenceStatus}
            onRecordStreak={recordStreak}
          />
        )}

        {/* SCREEN 3: GRID PLACEMENT */}
        {activeScreen === 'grid' && (
          <ModeGridPlacement
            user={user}
            onBackToMenu={() => setActiveScreen('home')}
            onAddScore={addScore}
            onRecordGridPlacement={recordGridPlacement}
          />
        )}

        {/* SCREEN 4: PROPERTY MATCH */}
        {activeScreen === 'match' && (
          <ModePropertyMatch
            user={user}
            onBackToMenu={() => setActiveScreen('home')}
            onAddScore={addScore}
            onRecordPropertyMatch={recordPropertyMatch}
          />
        )}

        {/* SCREEN 5: REAL-TIME BATTLE */}
        {activeScreen === 'battle' && (
          <ModeRealtimeBattle
            user={user}
            onBackToMenu={() => setActiveScreen('home')}
            onAddScore={addScore}
            onRecordBattleWin={recordBattleWin}
            onUpdateStatus={updatePresenceStatus}
            onlineCount={onlineCount}
          />
        )}

        {/* SCREEN 6: PERIODIC EXPLORER */}
        {activeScreen === 'explorer' && (
          <ModePeriodicExplorer
            onBackToMenu={() => setActiveScreen('home')}
            onRecordExplorer={recordExplorer}
          />
        )}
      </main>

      {/* Offline Toast */}
      {!isOnline && (
        <div className="fixed bottom-16 md:bottom-4 left-4 right-4 max-w-sm mx-auto z-50 flex items-center justify-center gap-2 bg-amber-600 text-white text-xs font-bold py-2.5 px-4 rounded-2xl shadow-xl border-2 border-slate-900">
          <WifiOff className="h-4 w-4" />
          <span>โหมดออฟไลน์: กำลังเล่นด้วยข้อมูลที่แคชไว้ในเครื่อง</span>
        </div>
      )}

      {/* Mobile Secondary Info Popups */}
      <DailyElementModal
        isOpen={showDailyElementModal}
        onClose={() => setShowDailyElementModal(false)}
        element={currentSpotlight}
        index={spotlightIndex}
        onPrev={handlePrevSpotlight}
        onNext={handleNextSpotlight}
        onOpenExplorer={() => setActiveScreen('explorer')}
      />

      <MobileMenuModal
        isOpen={showMobileMenuModal}
        onClose={() => setShowMobileMenuModal(false)}
        user={user}
        onlineCount={onlineCount}
        theme={theme}
        isMuted={isMuted}
        isMusicPlaying={isMusicPlaying}
        currentTrackTitle={currentTrack.title}
        reviewStats={reviewStats}
        onToggleTheme={toggleTheme}
        onOpenAudio={() => setShowAudioSettings(true)}
        onOpenMusic={() => setShowMusicPlayerModal(true)}
        onOpenAnalytics={() => {
          setAnalyticsInitialUserId('all');
          setShowAnalytics(true);
        }}
        onOpenGuide={() => setShowGuideModal(true)}
        onOpenRating={() => setShowRatingModal(true)}
        onOpenLeaderboard={() => setShowLeaderboard(true)}
        onOpenAuth={(tab) => openAuthModal(tab)}
      />

      {/* Modals */}
      <LeaderboardModal
        isOpen={showLeaderboard}
        onClose={() => setShowLeaderboard(false)}
        currentUser={user}
        leaderboard={leaderboard}
        onlineUsers={onlineUsers}
        latestEvent={latestEvent}
        onRefresh={fetchLeaderboard}
        isConnected={isConnected}
        isAdmin={isAdmin}
        onViewAnalytics={(targetUserId) => {
          soundManager.playClick();
          setShowLeaderboard(false);
          setAnalyticsInitialUserId(isAdmin ? targetUserId : user.id);
          setShowAnalytics(true);
        }}
      />

      <AuthModal
        isOpen={showAuth}
        onClose={() => setShowAuth(false)}
        user={user}
        isAdmin={isAdmin}
        onRegisterPassword={registerWithPassword}
        onLoginPassword={loginWithPassword}
        onSignInGoogle={signInWithGooglePopup}
        onLoginAdmin={loginAsAdmin}
        onLogoutAdmin={logoutAdmin}
        onSetPassword={setAccountPassword}
        onCheckUsername={checkUsernameAvailability}
        onLogout={logout}
        onUpdateProfile={updateProfile}
        onDeleteReview={handleDeleteReview}
        initialTab={authModalTab}
        initialSubTab={authModalSubTab}
        onRecordReview={recordReview}
      />

      <AudioSettingsModal
        isOpen={showAudioSettings}
        onClose={() => setShowAudioSettings(false)}
        onOpenMusicPlayer={() => setShowMusicPlayerModal(true)}
      />

      <AnalyticsModal
        isOpen={showAnalytics}
        onClose={() => setShowAnalytics(false)}
        currentUserId={user.id}
        currentUser={user}
        leaderboard={leaderboard}
        initialSelectedUserId={isAdmin ? analyticsInitialUserId : user.id}
        isAdmin={isAdmin}
        onOpenAdminLogin={() => openAuthModal('account', 'login')}
      />

      {/* Rating and Review System Modal */}
      <RatingReviewModal
        isOpen={showRatingModal}
        onClose={() => setShowRatingModal(false)}
        user={user}
        isAdmin={isAdmin}
        onDeleteReview={handleDeleteReview}
      />

      {/* Persistent & Floating Music Player */}
      <MusicPlayer
        isGameActive={activeScreen === 'quiz' || activeScreen === 'battle'}
        isOpenModal={showMusicPlayerModal}
        onCloseModal={() => setShowMusicPlayerModal(false)}
        onRequestOpenModal={() => setShowMusicPlayerModal(true)}
        hideFloatingBar={isPreTestMandatory || showPostTest}
        isAdmin={isAdmin}
        currentUserName={user.name}
        onAdminDeleteTrack={handleDeleteTrack}
      />

      {/* Beginner & Game Guide Modal */}
      <GuideModal
        isOpen={showGuideModal && !isPreTestMandatory && !showPostTest}
        onClose={() => setShowGuideModal(false)}
        onOpenAchievements={() => {
          setShowGuideModal(false);
          openAuthModal('achievements');
        }}
      />

      {/* Entry Account Gate & Mandatory Pre-Test (first visit) + 10-Minute Repeat Post-Test */}
      <AssessmentModal
        isOpen={isPreTestMandatory || showPostTest}
        phase={isPreTestMandatory ? 'pre' : 'post'}
        user={user}
        sessionId={assessmentProgress.sessionId}
        elapsedPlaySec={isPreTestMandatory ? 0 : assessmentProgress.playSecondsAfterPreTest}
        previousPreResult={assessmentProgress.preTestResult}
        onUpdateOptionalName={handleOptionalAssessmentName}
        onLoginPassword={loginWithPassword}
        onRegisterPassword={registerWithPassword}
        onSignInGoogle={signInWithGooglePopup}
        onCheckUsername={checkUsernameAvailability}
        onComplete={handleAssessmentComplete}
      />

      {/* Global Achievement Unlock Notification Toast */}
      <AchievementUnlockToast />
    </div>
  );
}
