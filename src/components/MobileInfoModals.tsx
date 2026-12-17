import React from 'react';
import {
  X,
  Sparkles,
  Lightbulb,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Sun,
  Moon,
  Music,
  BarChart3,
  Trophy,
  Award,
  Star,
  UserCircle2,
  SlidersHorizontal
} from 'lucide-react';
import { PeriodicElement, UserProfile, ReviewStats } from '../types';
import { CATEGORY_INFO, ELEMENTS } from '../data/elements';
import { ALL_ACHIEVEMENTS } from '../data/achievements';
import { soundManager } from '../utils/audio';
import { PlayerAvatar } from './AppIcons';

interface DailyElementModalProps {
  isOpen: boolean;
  onClose: () => void;
  element: PeriodicElement;
  index: number;
  onPrev: () => void;
  onNext: () => void;
  onOpenExplorer: () => void;
}

export const DailyElementModal: React.FC<DailyElementModalProps> = ({
  isOpen,
  onClose,
  element,
  index,
  onPrev,
  onNext,
  onOpenExplorer
}) => {
  if (!isOpen) return null;
  const cat = CATEGORY_INFO[element.category];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border-2 border-slate-900 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white p-5 shadow-[6px_6px_0px_#1e293b] dark:shadow-[6px_6px_0px_#000000] space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-950 border border-slate-900 dark:border-amber-700">
              <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <h3 className="text-base font-black leading-tight">ธาตุเด่นประจำวัน</h3>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                ลำดับที่ {index + 1} จาก {ELEMENTS.length} ธาตุ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              onClose();
            }}
            aria-label="ปิดหน้าต่าง"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-300 dark:border-zinc-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Element Showcase */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => soundManager.playElementSound(element.atomicNumber)}
            title="แตะเพื่อฟังคลื่นเสียงประจำธาตุ"
            className={`flex flex-col items-center justify-center h-20 w-20 rounded-2xl border-2 border-slate-900 dark:border-slate-700 ${cat.bg} shadow-[3px_3px_0px_#1e293b] dark:shadow-[3px_3px_0px_#020617] shrink-0 transition active:scale-95 cursor-pointer`}
          >
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">{element.atomicNumber}</span>
            <span className="text-3xl font-black text-slate-900 dark:text-white leading-none">{element.symbol}</span>
          </button>

          <div className="min-w-0 flex-1 space-y-1">
            <h4 className="text-xl font-black text-slate-900 dark:text-cyan-300 leading-tight">
              {element.nameTH}
            </h4>
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
              {element.nameEN || element.symbol}
              {element.atomicMass ? ` · มวลอะตอม ${element.atomicMass}` : ''}
            </p>
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              <span className="text-[11px] px-2 py-0.5 rounded-lg font-bold bg-slate-100 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-slate-300">
                หมู่ {element.group} · คาบ {element.period}
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-lg font-bold bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300">
                {cat.label}
              </span>
            </div>
          </div>
        </div>

        {/* Fun Fact / Hint Box */}
        <div className="rounded-2xl bg-amber-50 dark:bg-zinc-900 border-2 border-amber-200 dark:border-zinc-800 p-3.5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-black text-amber-800 dark:text-amber-300">
            <Lightbulb className="h-4 w-4 text-amber-500 shrink-0" />
            <span>เกร็ดน่ารู้และจุดสังเกต</span>
          </div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 leading-relaxed">
            {element.hint}
          </p>
        </div>

        {/* Controls Row */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              onPrev();
            }}
            className="flex items-center justify-center h-11 w-11 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border-2 border-slate-900 dark:border-zinc-700 cursor-pointer shrink-0"
            aria-label="ธาตุก่อนหน้า"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => soundManager.playElementSound(element.atomicNumber)}
            className="flex-1 flex items-center justify-center gap-2 h-11 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black border-2 border-slate-900 dark:border-zinc-700 shadow-[2px_2px_0px_#1e293b] active:translate-y-0.5 transition cursor-pointer"
          >
            <Volume2 className="h-4 w-4" />
            <span>ฟังเสียงสังเคราะห์ประจำธาตุ</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              onNext();
            }}
            className="flex items-center justify-center h-11 w-11 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border-2 border-slate-900 dark:border-zinc-700 cursor-pointer shrink-0"
            aria-label="ธาตุถัดไป"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            soundManager.playClick();
            onClose();
            onOpenExplorer();
          }}
          className="w-full flex items-center justify-center gap-2 h-11 rounded-xl bg-purple-100 dark:bg-purple-950/60 hover:bg-purple-200 dark:hover:bg-purple-900/60 text-purple-950 dark:text-purple-200 text-xs font-black border-2 border-slate-900 dark:border-zinc-700 transition cursor-pointer"
        >
          <BookOpen className="h-4 w-4" />
          <span>เปิดสารานุกรมตารางธาตุฉบับเต็ม</span>
        </button>
      </div>
    </div>
  );
};

interface MobileMenuModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile;
  onlineCount: number;
  theme: 'light' | 'dark';
  isMuted: boolean;
  isMusicPlaying: boolean;
  currentTrackTitle: string;
  reviewStats: ReviewStats;
  onToggleTheme: () => void;
  onOpenAudio: () => void;
  onOpenMusic: () => void;
  onOpenAnalytics: () => void;
  onOpenGuide: () => void;
  onOpenRating: () => void;
  onOpenLeaderboard: () => void;
  onOpenAuth: (tab: 'account' | 'achievements' | 'rating') => void;
}

export const MobileMenuModal: React.FC<MobileMenuModalProps> = ({
  isOpen,
  onClose,
  user,
  onlineCount,
  theme,
  isMuted,
  isMusicPlaying,
  currentTrackTitle,
  reviewStats,
  onToggleTheme,
  onOpenAudio,
  onOpenMusic,
  onOpenAnalytics,
  onOpenGuide,
  onOpenRating,
  onOpenLeaderboard,
  onOpenAuth
}) => {
  if (!isOpen) return null;

  const unlockedCount = (user.unlockedAchievements || []).length;

  const runAction = (fn: () => void) => {
    soundManager.playClick();
    onClose();
    fn();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs p-2.5 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border-2 border-slate-900 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-white p-4 shadow-[0_-6px_30px_rgba(0,0,0,0.3)] space-y-3.5 max-h-[88dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle & Header */}
        <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-zinc-700 mx-auto" />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4.5 w-4.5 text-blue-600 dark:text-cyan-400" />
            <h3 className="text-base font-black">เมนูและการตั้งค่า</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              onClose();
            }}
            aria-label="ปิดเมนู"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Player Profile Quick Card */}
        <button
          type="button"
          onClick={() => runAction(() => onOpenAuth('account'))}
          className="w-full flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#000000] text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <PlayerAvatar avatar={user.photoUrl || user.avatar} name={user.name} size="sm" />
            <div className="min-w-0">
              <div className="text-sm font-black truncate">{user.name}</div>
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-400">
                Lv.{user.level} · {user.totalPoints.toLocaleString()} แต้ม · {user.isGuest ? 'แตะเพื่อเข้าสู่ระบบ' : 'บัญชีผู้เล่น'}
              </div>
            </div>
          </div>
          <UserCircle2 className="h-5 w-5 text-blue-600 dark:text-cyan-400 shrink-0" />
        </button>

        {/* Quick System Controls: Theme & Sound */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onToggleTheme();
            }}
            className="flex items-center justify-center gap-2 min-h-[46px] px-3 rounded-2xl bg-amber-100 dark:bg-zinc-900 text-slate-900 dark:text-amber-300 border-2 border-slate-900 dark:border-zinc-700 text-xs font-black shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#000000] active:translate-y-0.5 cursor-pointer"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4 text-amber-300" />
                <span>สลับโหมดสว่าง</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-slate-800" />
                <span>สลับโหมดมืด</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => runAction(onOpenAudio)}
            className={`flex items-center justify-center gap-2 min-h-[46px] px-3 rounded-2xl border-2 border-slate-900 dark:border-zinc-700 text-xs font-black shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#000000] active:translate-y-0.5 cursor-pointer ${
              isMuted
                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                : 'bg-indigo-50 dark:bg-zinc-900 text-indigo-950 dark:text-indigo-200'
            }`}
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span>ตั้งค่าเสียง</span>
          </button>
        </div>

        {/* Secondary Features Grid */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => runAction(onOpenMusic)}
            className="flex items-center gap-2.5 min-h-[54px] p-2.5 rounded-2xl bg-pink-50 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 text-left cursor-pointer"
          >
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${isMusicPlaying ? 'bg-pink-500 text-white' : 'bg-pink-200 dark:bg-pink-950 text-pink-700 dark:text-pink-300'}`}>
              <Music className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black truncate">เครื่องเล่นเพลง</div>
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
                {isMusicPlaying ? currentTrackTitle : 'เปิดเพลย์ลิสต์'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => runAction(onOpenAnalytics)}
            className="flex items-center gap-2.5 min-h-[54px] p-2.5 rounded-2xl bg-violet-50 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 text-left cursor-pointer"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-200 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black truncate">วิเคราะห์ผู้เรียน</div>
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
                สถิติและกราฟสด
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => runAction(onOpenLeaderboard)}
            className="flex items-center gap-2.5 min-h-[54px] p-2.5 rounded-2xl bg-emerald-50 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 text-left cursor-pointer"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-200 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
              <Trophy className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black truncate">อันดับคะแนนสด</div>
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
                ออนไลน์ {onlineCount} คน
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => runAction(() => onOpenAuth('achievements'))}
            className="flex items-center gap-2.5 min-h-[54px] p-2.5 rounded-2xl bg-amber-50 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 text-left cursor-pointer"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-200 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
              <Award className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black truncate">ความสำเร็จ</div>
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
                ปลดล็อก {unlockedCount}/{ALL_ACHIEVEMENTS.length} เหรียญ
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => runAction(onOpenGuide)}
            className="flex items-center gap-2.5 min-h-[54px] p-2.5 rounded-2xl bg-blue-50 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 text-left cursor-pointer"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-200 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
              <BookOpen className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black truncate">คู่มือการเล่น</div>
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
                วิธีเล่นและเทคนิค
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => runAction(onOpenRating)}
            className="flex items-center gap-2.5 min-h-[54px] p-2.5 rounded-2xl bg-amber-50 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 text-left cursor-pointer"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-400/25 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300">
              <Star className="h-4.5 w-4.5 fill-amber-400 text-amber-500" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black truncate">ให้คะแนนรีวิว</div>
              <div className="text-[10px] font-bold text-slate-700 dark:text-slate-400 truncate">
                เฉลี่ย {reviewStats.averageRating.toFixed(1)} ดาว
              </div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
