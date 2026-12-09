import { useState, useEffect, useRef, useCallback } from 'react';
import { LeaderboardEntry, OnlineUser, LiveScoreEvent, UserProfile } from '../types';

const DEFAULT_LEADERBOARD: LeaderboardEntry[] = [];

const DEFAULT_ONLINE: OnlineUser[] = [];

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
  const map = new Map<string, OnlineUser>();
  for (const u of users) {
    if (!u || !u.id) continue;
    if (isRemovedBotEntry(u.id, u.name)) continue;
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
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(DEFAULT_LEADERBOARD);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>(DEFAULT_ONLINE);
  const [latestEvent, setLatestEvent] = useState<LiveScoreEvent | null>(null);
  const [battleWaitingCount, setBattleWaitingCount] = useState<number>(0);
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const buildUserEntry = useCallback((): LeaderboardEntry => ({
    id: user.id,
    name: user.name,
    avatar: user.avatar,
    totalPoints: user.totalPoints,
    level: Math.max(1, user.level),
    wins: user.wins,
    accuracy: user.accuracy ?? 0,
    totalAnswered: user.totalAnswered ?? 0
  }), [user.id, user.name, user.avatar, user.totalPoints, user.level, user.wins, user.accuracy, user.totalAnswered]);

  // Sync current real user into leaderboard when they have points, are registered, or already on board
  useEffect(() => {
    setLeaderboard(prev => {
      const alreadyOnBoard = prev.some(e => e.id === user.id);
      const shouldIncludeUser = alreadyOnBoard || user.totalPoints > 0 || !user.isGuest;
      const others = prev.filter(e => e.id !== user.id && !isRemovedBotEntry(e.id, e.name));
      if (!shouldIncludeUser) {
        return dedupeLeaderboard(others);
      }
      return dedupeLeaderboard([...others, buildUserEntry()]);
    });
  }, [user.id, user.name, user.avatar, user.totalPoints, user.level, user.wins, user.accuracy, user.totalAnswered, user.isGuest, buildUserEntry]);

  // Fetch live leaderboard via REST (real players only)
  const fetchLeaderboard = useCallback(async () => {
    try {
      const res = await fetch('/api/leaderboard');
      if (!res.ok) throw new Error('Network response was not ok');
      const data = await res.json();
      if (Array.isArray(data.leaderboard)) {
        const serverList: LeaderboardEntry[] = data.leaderboard.filter(
          (e: LeaderboardEntry) => !isRemovedBotEntry(e.id, e.name)
        );
        const exists = serverList.some(e => e.id === user.id);
        const shouldIncludeUser = exists || user.totalPoints > 0 || !user.isGuest;
        const merged = shouldIncludeUser
          ? [...serverList.filter(e => e.id !== user.id), buildUserEntry()]
          : serverList;
        setLeaderboard(dedupeLeaderboard(merged));
      }
    } catch {
      // Offline fallback: keep existing real players without injecting bots
      setLeaderboard(prev => {
        const others = prev.filter(e => e.id !== user.id && !isRemovedBotEntry(e.id, e.name));
        if (user.totalPoints > 0 || !user.isGuest) {
          return dedupeLeaderboard([...others, buildUserEntry()]);
        }
        return dedupeLeaderboard(others);
      });
    }
  }, [user.id, user.totalPoints, user.isGuest, buildUserEntry]);

  const fetchOnlineUsers = useCallback(async () => {
    try {
      const res = await fetch('/api/online-users');
      if (!res.ok) throw new Error('Network response was not ok');
      const data = await res.json();
      if (Array.isArray(data.onlineUsers)) {
        setOnlineUsers(dedupeOnlineUsers(data.onlineUsers));
      }
    } catch {
      // Keep current real online users
    }
  }, []);

  useEffect(() => {
    fetchLeaderboard();
    fetchOnlineUsers();

    // Continuous polling fallback every 3.5 seconds to guarantee live real-time score sync
    const livePoll = setInterval(() => {
      fetchLeaderboard();
    }, 3500);

    return () => clearInterval(livePoll);
  }, [fetchLeaderboard, fetchOnlineUsers]);

  // Connect WebSocket for real-time live sync
  useEffect(() => {
    let isMounted = true;

    function connectWs() {
      if (typeof window === 'undefined') return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      try {
        const socket = new WebSocket(wsUrl);
        wsRef.current = socket;

        socket.onopen = () => {
          if (!isMounted) return;
          setIsConnected(true);
          // Register presence
          socket.send(JSON.stringify({
            type: 'presence:join',
            user: {
              id: user.id,
              name: user.name,
              avatar: user.avatar,
              email: user.email,
              totalPoints: user.totalPoints,
              level: user.level,
              isGuest: user.isGuest
            },
            status: 'พร้อมลุยเกมเคมี'
          }));
        };

        socket.onmessage = (event) => {
          if (!isMounted) return;
          try {
            const data = JSON.parse(event.data);

            if (data.type === 'init:data') {
              if (data.leaderboard) setLeaderboard(dedupeLeaderboard(data.leaderboard));
              if (data.onlineUsers) setOnlineUsers(dedupeOnlineUsers(data.onlineUsers));
              if (data.battleLobby && Array.isArray(data.battleLobby.waitingPlayers)) {
                setBattleWaitingCount(data.battleLobby.waitingPlayers.length);
              }
            } else if (data.type === 'leaderboard:update') {
              if (data.leaderboard) setLeaderboard(dedupeLeaderboard(data.leaderboard));
              if (data.recentEvent) {
                setLatestEvent(data.recentEvent);
              }
            } else if (data.type === 'presence:update') {
              if (data.onlineUsers) setOnlineUsers(dedupeOnlineUsers(data.onlineUsers));
            } else if (data.type === 'battle:lobby') {
              if (data.lobby && Array.isArray(data.lobby.waitingPlayers)) {
                setBattleWaitingCount(data.lobby.waitingPlayers.length);
              }
            }
          } catch (e) {
            console.error('Error parsing live WS message', e);
          }
        };

        socket.onclose = () => {
          if (!isMounted) return;
          setIsConnected(false);
          // Auto-reconnect after 3 seconds
          reconnectTimeoutRef.current = setTimeout(() => {
            if (isMounted) connectWs();
          }, 3000);
        };

        socket.onerror = () => {
          socket.close();
        };
      } catch (err) {
        console.warn('Live WebSocket connection failed, retrying in 3s', err);
        reconnectTimeoutRef.current = setTimeout(() => {
          if (isMounted) connectWs();
        }, 3000);
      }
    }

    connectWs();

    // Heartbeat ping interval
    const pingInterval = setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'presence:ping' }));
      }
    }, 20000);

    return () => {
      isMounted = false;
      clearInterval(pingInterval);
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [user.id]);

  // Keep server updated if user's name or avatar changes
  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'presence:join',
        user: {
          id: user.id,
          name: user.name,
          avatar: user.avatar,
          email: user.email,
          totalPoints: user.totalPoints,
          level: user.level,
          isGuest: user.isGuest
        }
      }));
    }
  }, [user.name, user.avatar, user.totalPoints, user.level, user.isGuest, user.id, user.email]);

  const updatePresenceStatus = useCallback((status: string) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'presence:status',
        status
      }));
    }
  }, []);

  return {
    leaderboard,
    onlineUsers,
    onlineCount: onlineUsers.length,
    battleWaitingCount,
    latestEvent,
    isConnected,
    fetchLeaderboard,
    updatePresenceStatus
  };
}
