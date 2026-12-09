import { useState, useEffect, useRef, useCallback } from 'react';
import {
  collection,
  doc,
  query,
  orderBy,
  limit,
  onSnapshot,
  getDocs,
  setDoc,
  deleteDoc
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, testFirestoreConnection } from '../lib/firebase';
import { sanitizeDocId } from '../services/onlineAuthService';
import { LeaderboardEntry, OnlineUser, LiveScoreEvent, UserProfile } from '../types';

const PLAYERS_COLLECTION = 'players';
const PRESENCE_COLLECTION = 'online_presence';
const SCORE_EVENTS_COLLECTION = 'score_events';
const BATTLE_QUEUE_COLLECTION = 'battle_queue';

const PRESENCE_TTL_MS = 95_000;
const PRESENCE_HEARTBEAT_MS = 30_000;
const QUEUE_TTL_MS = 80_000;

const REMOVED_BOT_IDS = new Set([
  'bot-boss-3-1',
  'boss_3_1_id',
  'player-noon-3-1',
  'player-thankun-3-1',
  'player-fahsai-3-1',
  'player-taitan-top'
]);

const REMOVED_BOT_NAMES = new Set([
  'บอส3/1',
  'บอส',
  'น้องนุ่น ม.3/1',
  'น้องอิ่มใจ ม.3/1',
  'แทนคุณ เคมี',
  'ฟ้าใส สายวิทย์'
]);

function normalizeName(name?: string): string {
  return (name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function isRemovedBotEntry(id?: string, name?: string): boolean {
  const safeId = (id || '').trim().toLowerCase();
  const safeName = normalizeName(name);
  if (REMOVED_BOT_IDS.has(safeId) || safeId.startsWith('bot-') || safeId.startsWith('ai-bot')) {
    return true;
  }
  if (REMOVED_BOT_NAMES.has(safeName) || safeName.includes('บอส3/1')) {
    return true;
  }
  return false;
}

function dedupeLeaderboard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  const mapById = new Map<string, LeaderboardEntry>();
  for (const entry of entries) {
    if (!entry || !entry.id) continue;
    if (isRemovedBotEntry(entry.id, entry.name)) continue;
    const prev = mapById.get(entry.id);
    if (!prev || entry.totalPoints >= prev.totalPoints) {
      mapById.set(entry.id, entry);
    }
  }

  const sorted = Array.from(mapById.values()).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    return (b.accuracy || 0) - (a.accuracy || 0);
  });

  // Enforce unique names so no duplicate usernames appear on the leaderboard
  const seenNames = new Set<string>();
  const uniqueList: LeaderboardEntry[] = [];
  for (const item of sorted) {
    const norm = normalizeName(item.name);
    if (!norm || seenNames.has(norm)) continue;
    seenNames.add(norm);
    uniqueList.push(item);
  }

  return uniqueList.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

function dedupeOnlineUsers(users: OnlineUser[]): OnlineUser[] {
  const now = Date.now();
  const map = new Map<string, OnlineUser>();
  for (const u of users) {
    if (!u || !u.id) continue;
    if (isRemovedBotEntry(u.id, u.name)) continue;
    if (now - (u.lastActive || 0) > PRESENCE_TTL_MS) continue;
    const prev = map.get(u.id);
    if (!prev || (u.lastActive || 0) >= (prev.lastActive || 0)) {
      map.set(u.id, {
        ...u,
        totalPoints: Math.max(u.totalPoints || 0, prev?.totalPoints || 0)
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.totalPoints - a.totalPoints);
}

export function useRealtimeLeaderboard(user: UserProfile) {
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [latestEvent, setLatestEvent] = useState<LiveScoreEvent | null>(null);
  const [battleWaitingCount, setBattleWaitingCount] = useState<number>(0);
  const [isConnected, setIsConnected] = useState(false);

  const statusRef = useRef<string>('พร้อมลุยเกมเคมี');
  const userRef = useRef<UserProfile>(user);
  userRef.current = user;

  const buildUserEntry = useCallback((): LeaderboardEntry => ({
    id: sanitizeDocId(user.id),
    name: user.name,
    avatar: user.avatar,
    totalPoints: user.totalPoints,
    level: Math.max(1, user.level),
    wins: user.wins,
    accuracy: user.accuracy ?? 0,
    totalAnswered: user.totalAnswered ?? 0
  }), [user.id, user.name, user.avatar, user.totalPoints, user.level, user.wins, user.accuracy, user.totalAnswered]);

  // Boot connection check per Firebase integration best practice
  useEffect(() => {
    testFirestoreConnection().then((ok) => {
      if (ok) setIsConnected(true);
    });
  }, []);

  // Keep current real user reflected smoothly on leaderboard when they have points or an account
  useEffect(() => {
    setLeaderboard((prev) => {
      const safeId = sanitizeDocId(user.id);
      const alreadyOnBoard = prev.some((e) => e.id === safeId);
      const shouldIncludeUser = alreadyOnBoard || user.totalPoints > 0 || !user.isGuest;
      const others = prev.filter((e) => e.id !== safeId && !isRemovedBotEntry(e.id, e.name));
      if (!shouldIncludeUser) {
        return dedupeLeaderboard(others);
      }
      return dedupeLeaderboard([...others, buildUserEntry()]);
    });
  }, [user.id, user.name, user.avatar, user.totalPoints, user.level, user.wins, user.accuracy, user.totalAnswered, user.isGuest, buildUserEntry]);

  // One-time refresh helper for manual pull-to-refresh buttons
  const fetchLeaderboard = useCallback(async () => {
    try {
      const q = query(
        collection(db, PLAYERS_COLLECTION),
        orderBy('totalPoints', 'desc'),
        limit(50)
      );
      const snapshot = await getDocs(q);
      const list: LeaderboardEntry[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        if (isRemovedBotEntry(docSnap.id, String(d.name || ''))) return;
        list.push({
          id: docSnap.id,
          name: String(d.name || 'ผู้เล่น'),
          avatar: String(d.avatar || 'flask'),
          totalPoints: Number(d.totalPoints || 0),
          level: Math.max(1, Number(d.level || 1)),
          wins: Number(d.wins || 0),
          accuracy: Number(d.accuracy || 0),
          totalAnswered: Number(d.totalAnswered || 0),
          unlockedAchievements: Array.isArray(d.unlockedAchievements) ? d.unlockedAchievements : []
        });
      });
      const safeId = sanitizeDocId(userRef.current.id);
      const exists = list.some((e) => e.id === safeId);
      const shouldInclude = exists || userRef.current.totalPoints > 0 || !userRef.current.isGuest;
      const merged = shouldInclude
        ? [...list.filter((e) => e.id !== safeId), buildUserEntry()]
        : list;
      setLeaderboard(dedupeLeaderboard(merged));
      setIsConnected(true);
    } catch (err) {
      console.warn('fetchLeaderboard Firestore failed:', err);
    }
  }, [buildUserEntry]);

  // 1. Real-Time Leaderboard Listener (Firestore onSnapshot, bounded limit 50)
  useEffect(() => {
    const q = query(
      collection(db, PLAYERS_COLLECTION),
      orderBy('totalPoints', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        setIsConnected(true);
        const remoteList: LeaderboardEntry[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          if (isRemovedBotEntry(docSnap.id, String(d.name || ''))) return;
          remoteList.push({
            id: docSnap.id,
            name: String(d.name || 'ผู้เล่น'),
            avatar: String(d.avatar || 'flask'),
            totalPoints: Number(d.totalPoints || 0),
            level: Math.max(1, Number(d.level || 1)),
            wins: Number(d.wins || 0),
            accuracy: Number(d.accuracy || 0),
            totalAnswered: Number(d.totalAnswered || 0),
            unlockedAchievements: Array.isArray(d.unlockedAchievements) ? d.unlockedAchievements : []
          });
        });
        const cur = userRef.current;
        const safeId = sanitizeDocId(cur.id);
        const exists = remoteList.some((e) => e.id === safeId);
        const shouldInclude = exists || cur.totalPoints > 0 || !cur.isGuest;
        const merged = shouldInclude
          ? [
              ...remoteList.filter((e) => e.id !== safeId),
              {
                id: safeId,
                name: cur.name,
                avatar: cur.avatar,
                totalPoints: Math.max(cur.totalPoints, remoteList.find((e) => e.id === safeId)?.totalPoints || 0),
                level: Math.max(1, cur.level),
                wins: cur.wins,
                accuracy: cur.accuracy ?? 0,
                totalAnswered: cur.totalAnswered ?? 0
              }
            ]
          : remoteList;
        setLeaderboard(dedupeLeaderboard(merged));
      },
      (err) => {
        setIsConnected(false);
        try {
          handleFirestoreError(err, OperationType.LIST, PLAYERS_COLLECTION);
        } catch {
          // keep graceful UI
        }
      }
    );
    return unsub;
  }, []);

  // 2. Real-Time Live Score Events Ticker (bounded limit 1 -> ultra-low read cost)
  useEffect(() => {
    const q = query(
      collection(db, SCORE_EVENTS_COLLECTION),
      orderBy('timestamp', 'desc'),
      limit(1)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty) return;
        const d = snapshot.docs[0].data();
        const ts = Number(d.timestamp || 0);
        // Show ticker only for recent events (within last 5 minutes)
        if (Date.now() - ts <= 300_000) {
          setLatestEvent({
            id: String(d.id || snapshot.docs[0].id),
            userId: String(d.userId || ''),
            userName: String(d.userName || 'ผู้เล่น'),
            avatar: String(d.avatar || 'flask'),
            pointsAdded: Number(d.pointsAdded || 0),
            gameMode: String(d.gameMode || 'เกมตารางธาตุ'),
            totalPoints: Number(d.totalPoints || 0),
            timestamp: ts
          });
        }
      },
      (err) => {
        console.warn('score_events listener warning:', err);
      }
    );
    return unsub;
  }, []);

  // 3. Real-Time Online Presence Listener + Own Presence Heartbeat
  const writeOwnPresence = useCallback(async (overrideStatus?: string) => {
    const cur = userRef.current;
    const safeId = sanitizeDocId(cur.id);
    const nextStatus = (overrideStatus ?? statusRef.current).slice(0, 80) || 'พร้อมลุยเกมเคมี';
    statusRef.current = nextStatus;

    try {
      await setDoc(doc(db, PRESENCE_COLLECTION, safeId), {
        id: safeId,
        name: (cur.name || 'นักทดลองเคมี').trim().slice(0, 40) || 'นักทดลองเคมี',
        avatar: (cur.avatar || 'flask').trim().slice(0, 64) || 'flask',
        totalPoints: Math.max(0, Math.min(10000000, Math.round(cur.totalPoints || 0))),
        level: Math.max(1, Math.min(9999, Math.round(cur.level || 1))),
        status: nextStatus,
        isGuest: Boolean(cur.isGuest),
        lastActive: Date.now()
      });
    } catch (err) {
      console.warn('writeOwnPresence warning:', err);
    }
  }, []);

  useEffect(() => {
    const safeId = sanitizeDocId(user.id);
    writeOwnPresence();

    const heartbeat = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        writeOwnPresence();
      }
    }, PRESENCE_HEARTBEAT_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        writeOwnPresence();
      }
    };

    const handleUnload = () => {
      deleteDoc(doc(db, PRESENCE_COLLECTION, safeId)).catch(() => {});
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('beforeunload', handleUnload);
      deleteDoc(doc(db, PRESENCE_COLLECTION, safeId)).catch(() => {});
    };
  }, [user.id, writeOwnPresence]);

  // Refresh presence document when player profile fields change
  useEffect(() => {
    writeOwnPresence();
  }, [user.name, user.avatar, user.totalPoints, user.level, user.isGuest, writeOwnPresence]);

  // Subscribe to online_presence (bounded limit 40)
  useEffect(() => {
    const q = query(
      collection(db, PRESENCE_COLLECTION),
      orderBy('lastActive', 'desc'),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        setIsConnected(true);
        const list: OnlineUser[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          list.push({
            id: docSnap.id,
            name: String(d.name || 'ผู้เล่น'),
            avatar: String(d.avatar || 'flask'),
            totalPoints: Number(d.totalPoints || 0),
            level: Math.max(1, Number(d.level || 1)),
            status: String(d.status || 'พร้อมลุยเกมเคมี'),
            lastActive: Number(d.lastActive || 0),
            isGuest: Boolean(d.isGuest)
          });
        });
        setOnlineUsers(dedupeOnlineUsers(list));
      },
      (err) => {
        console.warn('online_presence listener warning:', err);
      }
    );

    // Prune stale presence entries locally every 20s even if no Firestore write happened
    const pruneInterval = setInterval(() => {
      setOnlineUsers((prev) => dedupeOnlineUsers(prev));
    }, 20_000);

    return () => {
      unsub();
      clearInterval(pruneInterval);
    };
  }, []);

  // 4. Real-Time 1v1 Battle Queue Waiting Count (for Home Mode Badge)
  useEffect(() => {
    const q = query(
      collection(db, BATTLE_QUEUE_COLLECTION),
      orderBy('lastActive', 'desc'),
      limit(20)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const now = Date.now();
        let count = 0;
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          if (d.status === 'waiting' && now - Number(d.lastActive || 0) <= QUEUE_TTL_MS) {
            count++;
          }
        });
        setBattleWaitingCount(count);
      },
      () => {
        // ignore
      }
    );
    return unsub;
  }, []);

  const updatePresenceStatus = useCallback((status: string) => {
    writeOwnPresence(status);
  }, [writeOwnPresence]);

  return {
    leaderboard,
    onlineUsers,
    onlineCount: Math.max(onlineUsers.length, 1),
    battleWaitingCount,
    latestEvent,
    isConnected,
    fetchLeaderboard,
    updatePresenceStatus
  };
}
