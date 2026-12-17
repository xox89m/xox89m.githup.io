import { useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { UserProfile } from '../types';
import { getLocalBackupLogs } from '../services/analytics';
import {
  checkUsernameAvailabilityFirestore,
  hydratePlayerFromFirestore,
  hydrateOrCreateGoogleUserFirestore,
  registerAccountFirestore,
  loginAccountFirestore,
  signInWithGoogleEmailFirestore,
  signOutFirebaseAuth,
  isVerifiedFirebaseAdmin,
  changePasswordFirestore,
  updateProfileFirestore,
  syncScoreToFirestore,
  verifyAdminCredentials,
  sanitizeDocId
} from '../services/onlineAuthService';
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
  isAdmin?: boolean;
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
  const [hasActiveSession, setHasActiveSession] = useState<boolean>(false);

  // Admin state and action proof are held strictly in memory (never written to localStorage/sessionStorage)
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const adminProofRef = useRef<string | null>(null);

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
            id: sanitizeDocId(typeof parsed.id === 'string' ? parsed.id : `guest-${Date.now()}`),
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

  // Hydrate latest cloud stats from Firebase Firestore on mount
  useEffect(() => {
    let active = true;
    hydratePlayerFromFirestore(user).then((cloudUser) => {
      if (!active || !cloudUser) return;
      setUser((prev) => ({
        ...prev,
        ...cloudUser,
        name: sanitizeUserName(cloudUser.name, prev.name)
      }));
      if (cloudUser.hasPassword) {
        setHasActiveSession(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Listen to real Firebase Authentication state (restores real Google Sign-In & strict sole-owner Admin)
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (!fbUser) {
        adminProofRef.current = null;
        setIsAdmin(false);
        return;
      }

      // Strictly verify sole-owner Google email via live Firebase Auth token state
      const adminVerified = isVerifiedFirebaseAdmin(fbUser);
      adminProofRef.current = null;
      setIsAdmin(adminVerified);

      const expectedUid = sanitizeDocId(`google_${fbUser.uid}`);
      const res = await hydrateOrCreateGoogleUserFirestore(fbUser, user);
      if (!active || !res.ok || !res.user) return;
      setHasActiveSession(true);
      setUser((prev) => {
        if (prev.hasPassword && prev.id !== expectedUid && !adminVerified) {
          return prev;
        }
        return {
          ...prev,
          ...res.user!,
          id: expectedUid,
          email: fbUser.email || res.user!.email,
          photoUrl: fbUser.photoURL || res.user!.photoUrl,
          authProvider: 'google',
          isGuest: false
        };
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const checkUsernameAvailability = useCallback(async (username: string): Promise<UsernameCheckResult> => {
    return checkUsernameAvailabilityFirestore(username, user.id);
  }, [user.id]);

  const registerWithPassword = useCallback(async (
    username: string,
    password: string,
    avatar?: string,
    email?: string
  ): Promise<AuthActionResult> => {
    const res = await registerAccountFirestore(
      username,
      password,
      avatar || user.avatar || 'flask',
      user,
      email
    );
    if (res.ok && res.user) {
      adminProofRef.current = null;
      setIsAdmin(false);
      void signOutFirebaseAuth();
      setHasActiveSession(true);
      setUser((prev) => ({
        ...prev,
        ...res.user!,
        name: sanitizeUserName(res.user!.name, username.trim()),
        authProvider: 'password',
        photoUrl: undefined,
        isGuest: false,
        hasPassword: true
      }));
    }
    return res;
  }, [user]);

  const loginWithPassword = useCallback(async (
    identifier: string,
    password: string
  ): Promise<AuthActionResult> => {
    const res = await loginAccountFirestore(identifier, password);
    if (res.ok && res.user) {
      adminProofRef.current = null;
      setIsAdmin(false);
      void signOutFirebaseAuth();
      setHasActiveSession(true);
      setUser({
        ...res.user,
        name: sanitizeUserName(res.user.name, identifier.trim()),
        authProvider: 'password',
        photoUrl: undefined,
        isGuest: false,
        hasPassword: true,
        unlockedAchievements: Array.isArray(res.user.unlockedAchievements) ? res.user.unlockedAchievements : [],
        modesPlayed: Array.isArray(res.user.modesPlayed) ? res.user.modesPlayed : [],
        achievementsProgress: {},
        exploredElements: []
      });
    }
    return { ok: res.ok, error: res.error, user: res.user, isAdmin: false };
  }, []);

  const signInWithGooglePopup = useCallback(async (): Promise<AuthActionResult> => {
    const res = await signInWithGoogleEmailFirestore(user);
    if (res.ok && res.user) {
      const adminVerified = isVerifiedFirebaseAdmin(auth.currentUser);
      adminProofRef.current = null;
      setIsAdmin(adminVerified);
      setHasActiveSession(true);
      setUser((prev) => ({
        ...prev,
        ...res.user!,
        authProvider: 'google',
        isGuest: false
      }));
      return { ...res, isAdmin: adminVerified };
    }
    return res;
  }, [user]);

  const loginAsAdmin = useCallback(async (
    username: string,
    password: string
  ): Promise<AuthActionResult> => {
    const res = await verifyAdminCredentials(username, password);
    if (res.ok && res.adminProof && res.user) {
      adminProofRef.current = res.adminProof;
      setIsAdmin(true);
      setHasActiveSession(true);
      setUser({
        ...res.user,
        isGuest: false,
        hasPassword: true,
        unlockedAchievements: Array.isArray(res.user.unlockedAchievements) ? res.user.unlockedAchievements : [],
        modesPlayed: Array.isArray(res.user.modesPlayed) ? res.user.modesPlayed : [],
        achievementsProgress: {},
        exploredElements: []
      });
      return { ok: true, user: res.user, isAdmin: true };
    }
    return { ok: false, error: res.error || 'ชื่อผู้ใช้หรือรหัสผ่านแอดมินไม่ถูกต้อง' };
  }, []);

  const logoutAdmin = useCallback(() => {
    adminProofRef.current = null;
    setIsAdmin(false);
  }, []);

  const getAdminProof = useCallback(() => adminProofRef.current, []);

  const setAccountPassword = useCallback(async (
    newPassword: string,
    currentPassword?: string
  ): Promise<AuthActionResult> => {
    const res = await changePasswordFirestore(user, newPassword, currentPassword);
    if (res.ok && res.user) {
      setHasActiveSession(true);
      setUser((prev) => ({
        ...prev,
        ...res.user!,
        isGuest: false,
        hasPassword: true
      }));
    }
    return res;
  }, [user]);

  const logout = useCallback(() => {
    adminProofRef.current = null;
    setIsAdmin(false);
    setHasActiveSession(false);
    void signOutFirebaseAuth();
    const guestUser = createFreshGuestProfile();
    setUser(guestUser);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const updateProfile = useCallback(async (name: string, avatar?: string): Promise<AuthActionResult> => {
    const cleanName = sanitizeUserName(name, user.name);
    const cleanAvatar = typeof avatar === 'string' && avatar.trim() ? avatar : (user.avatar || 'flask');

    const res = await updateProfileFirestore(user, cleanName, cleanAvatar);
    if (res.ok && res.user) {
      setUser((prev) => ({
        ...prev,
        ...res.user!,
        name: sanitizeUserName(res.user!.name, cleanName),
        avatar: res.user!.avatar || cleanAvatar
      }));
    }
    return res;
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
    const userLogs = localLogs.filter((l) => l.userId === user.id);
    const userTotalAnswered = stats?.totalAnswered ?? (userLogs.length > 0 ? userLogs.length : 1);
    const userTotalCorrect = stats?.totalCorrect ?? (userLogs.length > 0 ? userLogs.filter((l) => l.isCorrect).length : (wonMatch ? 1 : 0));
    const userAccuracy = stats?.accuracy ?? (userTotalAnswered > 0 ? Math.round((userTotalCorrect / userTotalAnswered) * 100) : undefined);

    const newTotal = user.totalPoints + points;
    const newLevel = Math.max(1, Math.floor(newTotal / 500) + 1);
    const newWins = wonMatch ? user.wins + 1 : user.wins;
    const newHighest = Math.max(user.highestCombo, combo);

    let nextUser: UserProfile = {
      ...user,
      totalPoints: newTotal,
      level: newLevel,
      gamesPlayed: user.gamesPlayed + 1,
      wins: newWins,
      highestCombo: newHighest,
      accuracy: userAccuracy ?? user.accuracy,
      totalAnswered: (user.totalAnswered || 0) + (stats?.totalAnswered || 1)
    };

    if (newTotal >= 1000) {
      nextUser = checkScoreMilestones(nextUser);
    }

    setUser(nextUser);
    await syncScoreToFirestore(nextUser, points, gameMode);
  }, [user]);

  // Achievement Trigger Actions
  const recordStreak = useCallback((streak: number) => {
    setUser((prev) => checkStreakAchievements(prev, streak, addScore));
  }, [addScore]);

  const recordMode = useCallback((modeName: 'quiz' | 'battle' | 'grid' | 'match' | 'explorer') => {
    setUser((prev) => recordModePlayed(prev, modeName, addScore));
  }, [addScore]);

  const recordBattleWin = useCallback((opponent: { id?: string; name?: string }) => {
    setUser((prev) => recordBattleWinUtil(prev, opponent, addScore));
  }, [addScore]);

  const recordGridPlacement = useCallback(() => {
    setUser((prev) => recordGridPlacementSuccess(prev, addScore));
  }, [addScore]);

  const recordPropertyMatch = useCallback(() => {
    setUser((prev) => recordPropertyMatchSuccess(prev, addScore));
  }, [addScore]);

  const recordExplorerElement = useCallback((symbol: string) => {
    setUser((prev) => recordExplorerElementView(prev, symbol, addScore));
  }, [addScore]);

  const recordExplorer = useCallback((symbol?: string) => {
    setUser((prev) => recordExplorerElementView(prev, symbol || 'H', addScore));
  }, [addScore]);

  const recordReview = useCallback(() => {
    setUser((prev) => recordReviewSuccess(prev, addScore));
  }, [addScore]);

  const unlockById = useCallback((achievementId: string) => {
    setUser((prev) => unlockAchievement(prev, achievementId, addScore));
  }, [addScore]);

  return {
    user,
    hasActiveSession,
    isAdmin,
    setUser,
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
    recordExplorerElement,
    recordReview,
    unlockById
  };
}
