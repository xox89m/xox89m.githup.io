import { useState, useEffect, useCallback, useRef } from 'react';
import { UserProfile } from '../types';
import { getLocalBackupLogs } from '../services/analytics';
import {
  unlockAchievement,
  checkStreakAchievements,
  recordModePlayed,
  recordBattleWin as recordBattleWinUtil,
  recordGridPlacementSuccess,
  recordPropertyMatchSuccess,
  recordExplorerElementView,
  recordReviewSuccess,
  checkScoreMilestones
} from '../utils/achievementSystem';

const STORAGE_KEY = 'periodic_game_user_v1';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  user?: UserProfile;
}

export interface UsernameCheckResult {
  available: boolean;
  reason?: string;
}

function sanitizeUserName(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  if (value && typeof value === 'object' && 'name' in value) {
    const nested = (value as { name?: unknown }).name;
    if (typeof nested === 'string' && nested.trim().length > 0) return nested.trim();
  }
  return fallback;
}

function createFreshGuestProfile(): UserProfile {
  const randomSuffix = Math.floor(Math.random() * 9000 + 1000);
  return {
    id: `guest-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: `นักทดลองเคมี_${randomSuffix}`,
    avatar: 'flask',
    totalPoints: 0,
    level: 1,
    gamesPlayed: 0,
    wins: 0,
    highestCombo: 0,
    isGuest: true,
    hasPassword: false,
    unlockedAchievements: [],
    modesPlayed: [],
    achievementsProgress: {},
    exploredElements: []
  };
}

export function useAuth() {
  // Keep signed auth token strictly in memory (never written to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);

  const updateMemoryToken = useCallback((token: string | null) => {
    authTokenRef.current = token;
    setAuthToken(token);
  }, []);

  const [user, setUser] = useState<UserProfile>(() => {
    const randomSuffix = Math.floor(Math.random() * 9000 + 1000);
    const defaultName = `นักทดลองเคมี_${randomSuffix}`;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return {
            ...parsed,
            name: sanitizeUserName(parsed.name, defaultName),
            avatar: typeof parsed.avatar === 'string' && parsed.avatar.trim() ? parsed.avatar : 'flask'
          };
        }
      }
    } catch {
      // ignore
    }
    return createFreshGuestProfile();
  });

  // Sync non-sensitive display profile to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    } catch {
      // ignore
    }
  }, [user]);

  // Sync to server on mount and adopt server-enforced unique username / password status
  useEffect(() => {
    fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(user)
    })
      .then(res => res.json())
      .then(data => {
        if (data.user) {
          setUser(prev => ({
            ...prev,
            name: sanitizeUserName(data.user.name, prev.name),
            hasPassword: Boolean(data.user.hasPassword),
            isGuest: typeof data.user.isGuest === 'boolean' ? data.user.isGuest : prev.isGuest,
            totalPoints: Math.max(prev.totalPoints, data.user.totalPoints || 0),
            level: Math.max(prev.level, data.user.level || 1),
            gamesPlayed: Math.max(prev.gamesPlayed, data.user.gamesPlayed || 0),
            wins: Math.max(prev.wins, data.user.wins || 0),
            unlockedAchievements: Array.from(new Set([...(prev.unlockedAchievements || []), ...(data.user.unlockedAchievements || [])])),
            modesPlayed: Array.from(new Set([...(prev.modesPlayed || []), ...(data.user.modesPlayed || [])]))
          }));
        }
      })
      .catch(() => {
        // offline or loading
      });
  }, []);

  const checkUsernameAvailability = useCallback(async (username: string): Promise<UsernameCheckResult> => {
    const trimmed = username.trim();
    if (trimmed.length < 2) {
      return { available: false, reason: 'ชื่อผู้ใช้ต้องมีอย่างน้อย 2 ตัวอักษร' };
    }
    try {
      const params = new URLSearchParams({
        username: trimmed,
        excludeUserId: user.id
      });
      const res = await fetch(`/api/auth/check-username?${params.toString()}`);
      if (!res.ok) {
        return { available: true };
      }
      const data = await res.json();
      return {
        available: Boolean(data.available),
        reason: typeof data.reason === 'string' ? data.reason : undefined
      };
    } catch {
      return { available: true };
    }
  }, [user.id]);

  const registerWithPassword = useCallback(async (
    username: string,
    password: string,
    avatar?: string
  ): Promise<AuthActionResult> => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
          avatar: avatar || user.avatar || 'flask',
          currentGuestId: user.isGuest ? user.id : undefined,
          guestStats: user.isGuest
            ? {
                totalPoints: user.totalPoints,
                wins: user.wins,
                gamesPlayed: user.gamesPlayed,
                highestCombo: user.highestCombo,
                accuracy: user.accuracy,
                totalAnswered: user.totalAnswered,
                unlockedAchievements: user.unlockedAchievements || [],
                modesPlayed: user.modesPlayed || []
              }
            : undefined
        })
      });
      const data = await res.json();
      if (!res.ok || !data.user) {
        return {
          ok: false,
          error: data.error || 'ไม่สามารถสมัครสมาชิกได้ กรุณาลองใหม่'
        };
      }

      if (typeof data.token === 'string') {
        updateMemoryToken(data.token);
      }

      const registeredUser: UserProfile = {
        ...data.user,
        name: sanitizeUserName(data.user.name, username.trim()),
        isGuest: false,
        hasPassword: true
      };
      setUser(registeredUser);
      return { ok: true, user: registeredUser };
    } catch {
      return { ok: false, error: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง' };
    }
  }, [user, updateMemoryToken]);

  const loginWithPassword = useCallback(async (
    username: string,
    password: string
  ): Promise<AuthActionResult> => {
    try {
      const res = await fetch('/api/auth/login-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password
        })
      });
      const data = await res.json();
      if (!res.ok || !data.user) {
        return {
          ok: false,
          error: data.error || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'
        };
      }

      if (typeof data.token === 'string') {
        updateMemoryToken(data.token);
      }

      const restoredUser: UserProfile = {
        ...data.user,
        name: sanitizeUserName(data.user.name, username.trim()),
        isGuest: false,
        hasPassword: true,
        unlockedAchievements: Array.isArray(data.user.unlockedAchievements) ? data.user.unlockedAchievements : [],
        modesPlayed: Array.isArray(data.user.modesPlayed) ? data.user.modesPlayed : []
      };
      setUser(restoredUser);
      return { ok: true, user: restoredUser };
    } catch {
      return { ok: false, error: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง' };
    }
  }, [updateMemoryToken]);

  const setAccountPassword = useCallback(async (
    newPassword: string,
    currentPassword?: string
  ): Promise<AuthActionResult> => {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch('/api/auth/set-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userId: user.id,
          currentPassword,
          newPassword
        })
      });
      const data = await res.json();
      if (!res.ok || !data.user) {
        return {
          ok: false,
          error: data.error || 'ไม่สามารถตั้งรหัสผ่านได้'
        };
      }

      if (typeof data.token === 'string') {
        updateMemoryToken(data.token);
      }

      const updatedUser: UserProfile = {
        ...user,
        ...data.user,
        name: sanitizeUserName(data.user.name, user.name),
        isGuest: false,
        hasPassword: true
      };
      setUser(updatedUser);
      return { ok: true, user: updatedUser };
    } catch {
      return { ok: false, error: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง' };
    }
  }, [user, updateMemoryToken]);

  const loginWithGoogle = useCallback(async (googleData: { name: string; email: string; avatar?: string; id?: string }) => {
    const userId = googleData.id || `google-${googleData.email.replace(/[^a-zA-Z0-9]/g, '_')}`;
    const updatedUser: UserProfile = {
      ...user,
      id: userId,
      name: googleData.name,
      email: googleData.email,
      avatar: googleData.avatar || 'atom',
      isGuest: false
    };

    setUser(updatedUser);

    try {
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: userId,
          name: googleData.name,
          email: googleData.email,
          avatar: googleData.avatar || 'atom'
        })
      });
      const data = await res.json();
      if (data.user) {
        setUser(prev => ({
          ...data.user,
          name: sanitizeUserName(data.user.name, prev.name),
          unlockedAchievements: Array.from(new Set([...(prev.unlockedAchievements || []), ...(data.user.unlockedAchievements || [])])),
          modesPlayed: Array.from(new Set([...(prev.modesPlayed || []), ...(data.user.modesPlayed || [])]))
        }));
      }
    } catch (e) {
      console.error('Error logging in with Google on server:', e);
    }
  }, [user]);

  const logout = useCallback(() => {
    updateMemoryToken(null);
    const guestUser = createFreshGuestProfile();
    setUser(guestUser);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }, [updateMemoryToken]);

  const updateProfile = useCallback(async (name: string, avatar?: string): Promise<AuthActionResult> => {
    const cleanName = sanitizeUserName(name, user.name);
    const cleanAvatar = typeof avatar === 'string' && avatar.trim() ? avatar : (user.avatar || 'flask');

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch('/api/auth/profile', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userId: user.id,
          name: cleanName,
          avatar: cleanAvatar
        })
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.status === 404 || !contentType.includes('application/json')) {
        // Static hosting fallback (e.g., GitHub Pages without Express backend)
        const localUpdated: UserProfile = {
          ...user,
          name: cleanName,
          avatar: cleanAvatar
        };
        setUser(localUpdated);
        return { ok: true, user: localUpdated };
      }

      const data = await res.json();
      if (!res.ok || !data.user) {
        return {
          ok: false,
          error: data.error || 'ไม่สามารถเปลี่ยนชื่อได้ กรุณาลองชื่ออื่น'
        };
      }

      const updated: UserProfile = {
        ...user,
        ...data.user,
        name: sanitizeUserName(data.user.name, cleanName),
        avatar: data.user.avatar || cleanAvatar
      };
      setUser(updated);
      return { ok: true, user: updated };
    } catch {
      return {
        ok: false,
        error: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อตรวจสอบชื่อซ้ำได้ กรุณาลองใหม่'
      };
    }
  }, [user]);

  const addScore = useCallback(async (
    points: number,
    wonMatch = false,
    combo = 0,
    gameMode = 'เกมตารางธาตุ',
    stats?: { totalAnswered?: number; totalCorrect?: number; accuracy?: number }
  ) => {
    if (points <= 0) return;

    const localLogs = getLocalBackupLogs();
    const userLogs = localLogs.filter(l => l.userId === user.id);
    const userTotalAnswered = stats?.totalAnswered ?? (userLogs.length > 0 ? userLogs.length : 1);
    const userTotalCorrect = stats?.totalCorrect ?? (userLogs.length > 0 ? userLogs.filter(l => l.isCorrect).length : (wonMatch ? 1 : 0));
    const userAccuracy = stats?.accuracy ?? (userTotalAnswered > 0 ? Math.round((userTotalCorrect / userTotalAnswered) * 100) : undefined);

    let nextUser: UserProfile = { ...user };

    setUser(prev => {
      const newTotal = prev.totalPoints + points;
      const newLevel = Math.max(1, Math.floor(newTotal / 500) + 1);
      const newWins = wonMatch ? prev.wins + 1 : prev.wins;
      const newHighest = Math.max(prev.highestCombo, combo);

      let updated: UserProfile = {
        ...prev,
        totalPoints: newTotal,
        level: newLevel,
        gamesPlayed: prev.gamesPlayed + 1,
        wins: newWins,
        highestCombo: newHighest,
        accuracy: userAccuracy ?? prev.accuracy,
        totalAnswered: (prev.totalAnswered || 0) + (stats?.totalAnswered || 1)
      };

      if (newTotal >= 1000) {
        updated = checkScoreMilestones(updated);
      }

      nextUser = updated;
      return updated;
    });

    try {
      await fetch('/api/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          name: user.name,
          avatar: user.avatar,
          pointsAdded: points,
          wonMatch,
          combo,
          gameMode,
          accuracy: userAccuracy,
          totalAnswered: stats?.totalAnswered || 1,
          totalCorrect: stats?.totalCorrect || (wonMatch ? 1 : 0),
          unlockedAchievements: nextUser.unlockedAchievements || user.unlockedAchievements || [],
          modesPlayed: nextUser.modesPlayed || user.modesPlayed || []
        })
      });
    } catch (e) {
      console.error('Error recording score:', e);
    }
  }, [user]);

  // Achievement Trigger Actions
  const recordStreak = useCallback((streak: number) => {
    setUser(prev => checkStreakAchievements(prev, streak, addScore));
  }, [addScore]);

  const recordMode = useCallback((modeName: 'quiz' | 'battle' | 'grid' | 'match' | 'explorer') => {
    setUser(prev => recordModePlayed(prev, modeName, addScore));
  }, [addScore]);

  const recordBattleWin = useCallback((opponent: { id?: string; name?: string }) => {
    setUser(prev => recordBattleWinUtil(prev, opponent, addScore));
  }, [addScore]);

  const recordGridPlacement = useCallback(() => {
    setUser(prev => recordGridPlacementSuccess(prev, addScore));
  }, [addScore]);

  const recordPropertyMatch = useCallback(() => {
    setUser(prev => recordPropertyMatchSuccess(prev, addScore));
  }, [addScore]);

  const recordExplorerElement = useCallback((symbol: string) => {
    setUser(prev => recordExplorerElementView(prev, symbol, addScore));
  }, [addScore]);

  const recordExplorer = useCallback((symbol?: string) => {
    setUser(prev => recordExplorerElementView(prev, symbol || 'H', addScore));
  }, [addScore]);

  const recordReview = useCallback(() => {
    setUser(prev => recordReviewSuccess(prev, addScore));
  }, [addScore]);

  const unlockById = useCallback((achievementId: string) => {
    setUser(prev => unlockAchievement(prev, achievementId, addScore));
  }, [addScore]);

  return {
    user,
    hasActiveSession: Boolean(authToken),
    setUser,
    registerWithPassword,
    loginWithPassword,
    setAccountPassword,
    checkUsernameAvailability,
    loginWithGoogle,
    logout,
    updateProfile,
    addScore,
    recordStreak,
    recordMode,
    recordBattleWin,
    recordGridPlacement,
    recordPropertyMatch,
    recordExplorer,
    recordExplorerElement,
    recordReview,
    unlockById
  };
}
