import React from 'react';
import { UserProfile, ReviewStats } from '../types';
import {
  Trophy,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  BarChart3,
  Music,
  Star,
  Award,
  BookOpen,
  FlaskConical,
  Menu,
  Shield
} from 'lucide-react';
import { useAudio } from '../hooks/useAudio';
import { useMusic } from '../hooks/useMusic';
import { PlayerAvatar } from './AppIcons';

interface Props {
  user: UserProfile;
  isAdmin?: boolean;
  onlineCount?: number;
  isConnected?: boolean;
  onGoHome?: () => void;
  onOpenLeaderboard: () => void;
  onOpenAuth: (initialTab?: 'account' | 'rating' | 'achievements') => void;
  onOpenAudio: () => void;
  onOpenAnalytics: () => void;
  onOpenMusic?: () => void;
  onOpenRating?: () => void;
  onOpenGuide?: () => void;
  onOpenMobileMenu?: () => void;
  reviewStats?: ReviewStats;
}

export const Navbar: React.FC<Props> = ({
  user,
  isAdmin = false,
  onlineCount = 1,
  isConnected = true,
  onGoHome,
  onOpenLeaderboard,
  onOpenAuth,
  onOpenAudio,
  onOpenAnalytics,
  onOpenMusic,
  onOpenGuide,
  onOpenMobileMenu,
  reviewStats
}) => {
  const { isMuted, playClick, theme, toggleTheme } = useAudio();
  const { currentTrack, isPlaying: isPlayingMusic } = useMusic();
  const unlockedCount = (user.unlockedAchievements || []).length;

  return (
    <header className="navbar-header sticky top-0 z-40 w-full border-b-2 border-slate-900 dark:border-zinc-800 bg-white/95 dark:bg-black/95 backdrop-blur-md shadow-sm transition-colors duration-200">
      {/* ================================================================= */}
      {/* MOBILE HEADER (<= 768px): Minimalist — Logo/Title, Lv/Score, Menu */}
      {/* ================================================================= */}
      <div className="navbar-inner mobile-only-flex items-center justify-between gap-2">
        {/* Essential 1: Logo & Title */}
        <button
          type="button"
          onClick={() => {
            playClick();
            if (onGoHome) onGoHome();
          }}
          className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white border-2 border-slate-900 dark:border-zinc-700 shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a]">
            <FlaskConical className="h-4.5 w-4.5 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-black text-slate-900 dark:text-white leading-tight truncate">
              เกมเกี่ยวกับตารางธาตุ
            </h1>
            <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
              <span className="relative flex h-1.5 w-1.5 shrink-0">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${isConnected ? 'bg-emerald-400' : 'bg-amber-400'} opacity-75`}></span>
                <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${isConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
              </span>
              <span className="truncate">{onlineCount} คนออนไลน์</span>
            </div>
          </div>
        </button>

        {/* Essential 2 & 3: Level/Score Chip + Compact Settings/Menu Button */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenLeaderboard();
            }}
            title="ดูอันดับคะแนนและเลเวล"
            className="flex items-center gap-1.5 min-h-[38px] px-2.5 py-1 rounded-xl bg-amber-100 dark:bg-zinc-900 hover:bg-amber-200 dark:hover:bg-zinc-800 border-2 border-slate-900 dark:border-zinc-700 shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a] transition active:translate-y-0.5 cursor-pointer"
          >
            <Trophy className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="flex items-baseline gap-1 whitespace-nowrap">
              <span className="text-[11px] font-black text-amber-900 dark:text-amber-300">
                Lv.{user.level}
              </span>
              <span className="text-[10px] font-bold text-slate-500 dark:text-zinc-500">·</span>
              <span className="text-xs font-black text-slate-900 dark:text-white tabular-nums">
                {user.totalPoints.toLocaleString()}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              if (onOpenMobileMenu) onOpenMobileMenu();
            }}
            aria-label="เปิดเมนูและการตั้งค่า"
            title="เมนูและการตั้งค่า"
            className="flex items-center justify-center h-[38px] w-[38px] rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-900 dark:text-white border-2 border-slate-900 dark:border-zinc-700 shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a] transition active:translate-y-0.5 cursor-pointer"
          >
            <Menu className="h-4.5 w-4.5" />
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* DESKTOP HEADER (>= 769px): Clean Single-Row Top Navigation Bar    */}
      {/* ================================================================= */}
      <div className="navbar-inner desktop-only-flex items-center justify-between gap-4">
        {/* Left: Brand Identity */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              playClick();
              if (onGoHome) onGoHome();
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white font-black border-2 border-slate-900 dark:border-zinc-700 shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a] group-hover:scale-105 transition-transform">
              <FlaskConical className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-black text-slate-900 dark:text-white leading-tight whitespace-nowrap">
                เกมเกี่ยวกับตารางธาตุ
              </h1>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${isConnected ? 'bg-emerald-400' : 'bg-amber-400'} opacity-75`}></span>
                    <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${isConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
                  </span>
                  <span>ออนไลน์ {onlineCount} คน</span>
                </span>
                <span className="text-slate-300 dark:text-zinc-700">|</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 dark:text-cyan-300">
                  {theme === 'dark' ? (
                    <>
                      <Moon className="h-2.5 w-2.5 text-cyan-300" />
                      <span>Cyber Lab</span>
                    </>
                  ) : (
                    <>
                      <Sun className="h-2.5 w-2.5 text-amber-600" />
                      <span>Day Lab</span>
                    </>
                  )}
                </span>
              </div>
            </div>
          </button>
        </div>

        {/* Center: Clean Single-Row Navigation Links */}
        <nav className="flex items-center gap-1.5 min-w-0">
          {onOpenGuide && (
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenGuide();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200 dark:hover:bg-amber-900/60 border-2 border-slate-900 dark:border-zinc-700 text-amber-950 dark:text-amber-200 text-xs font-black shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a] transition active:translate-y-0.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
              <span>คู่มือ</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenLeaderboard();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 hover:bg-amber-50 dark:hover:bg-zinc-800 border-2 border-slate-900 dark:border-zinc-700 text-slate-900 dark:text-amber-300 text-xs font-black shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a] transition active:translate-y-0.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trophy className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>อันดับสด</span>
            <span className="text-[11px] font-black text-amber-700 dark:text-amber-300 tabular-nums">
              {user.totalPoints.toLocaleString()}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenAuth('achievements');
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 hover:bg-amber-50 dark:hover:bg-zinc-800 border-2 border-slate-900 dark:border-zinc-700 text-slate-900 dark:text-amber-200 text-xs font-black shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a] transition active:translate-y-0.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Award className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>ความสำเร็จ</span>
            <span className="text-[11px] text-amber-700 dark:text-amber-300">{unlockedCount}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenAnalytics();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-100 dark:bg-violet-950/70 hover:bg-violet-200 dark:hover:bg-violet-900/60 border-2 border-slate-900 dark:border-zinc-700 text-violet-950 dark:text-violet-200 text-xs font-black shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a] transition active:translate-y-0.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <BarChart3 className="h-3.5 w-3.5 text-violet-700 dark:text-violet-400" />
            <span>วิเคราะห์</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              if (onOpenMusic) onOpenMusic();
            }}
            title={`เครื่องเล่นเพลง: ${currentTrack.title} (${currentTrack.artist})`}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 text-xs font-black transition active:translate-y-0.5 cursor-pointer max-w-[160px] shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a] shrink-0 ${
              isPlayingMusic
                ? 'bg-pink-500 hover:bg-pink-600 text-white border-pink-700 dark:border-pink-500 shadow-[2px_2px_0px_#be185d]'
                : 'bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-700 dark:text-slate-300 border-slate-900 dark:border-zinc-700'
            }`}
          >
            <Music className={`h-3.5 w-3.5 shrink-0 ${isPlayingMusic ? 'animate-bounce text-pink-100' : 'text-slate-500 dark:text-slate-400'}`} />
            <span className="truncate">
              {isPlayingMusic ? currentTrack.title : 'เพลง'}
            </span>
          </button>
        </nav>

        {/* Right: Utilities & Account */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => toggleTheme()}
            title={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
            className={`flex items-center justify-center h-9 w-9 rounded-xl border-2 transition active:translate-y-0.5 cursor-pointer ${
              theme === 'dark'
                ? 'bg-zinc-900 hover:bg-zinc-800 text-amber-300 border-zinc-700 shadow-[2px_2px_0px_#27272a]'
                : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border-slate-900 shadow-[2px_2px_0px_#1e293b]'
            }`}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4 text-slate-800" />}
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenAudio();
            }}
            title={isMuted ? 'เปิดเสียง / ตั้งค่าเสียง' : 'ตั้งค่าเสียง'}
            className={`flex items-center justify-center h-9 w-9 rounded-xl border-2 border-slate-900 dark:border-zinc-700 shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a] transition active:translate-y-0.5 cursor-pointer ${
              isMuted
                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 hover:bg-rose-200'
                : 'bg-indigo-50 dark:bg-zinc-900 text-indigo-900 dark:text-indigo-200 hover:bg-indigo-100'
            }`}
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <div className="flex items-center shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a] rounded-xl border-2 border-slate-900 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenAuth('account');
              }}
              title={user.isGuest ? 'เข้าสู่ระบบ / จัดการโปรไฟล์' : `โปรไฟล์ผู้เล่น: ${user.name}`}
              className="flex items-center gap-1.5 py-1.5 px-2.5 bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-800 dark:text-slate-200 text-xs font-black transition cursor-pointer"
            >
              <PlayerAvatar avatar={user.avatar} name={user.name} size="xs" />
              <span className="max-w-[90px] truncate">
                {user.isGuest ? 'เข้าสู่ระบบ' : user.name}
              </span>
              {isAdmin && (
                <Shield className="h-3.5 w-3.5 text-amber-500 shrink-0" aria-label="บัญชีแอดมิน" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenAuth('rating');
              }}
              title="ให้คะแนนและรีวิวเกม"
              className="flex items-center gap-1 py-1.5 px-2 border-l-2 border-slate-900 dark:border-zinc-700 bg-amber-400 hover:bg-amber-500 dark:bg-amber-500 dark:hover:bg-amber-600 text-slate-950 text-xs font-black transition cursor-pointer"
            >
              <Star className="h-3.5 w-3.5 fill-slate-950 text-slate-950" />
              <span>
                {reviewStats && reviewStats.totalReviews > 0 ? reviewStats.averageRating.toFixed(1) : 'รีวิว'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
