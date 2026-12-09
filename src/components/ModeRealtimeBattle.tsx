import React, { useState, useEffect, useRef, useCallback } from 'react';
import { UserProfile, BattleRoomState, BattleLobbyState } from '../types';
import confetti from 'canvas-confetti';
import { soundManager } from '../utils/audio';
import { trackAnswerEvent } from '../services/analytics';
import { sanitizeDocId } from '../services/onlineAuthService';
import {
  subscribeToBattleLobby,
  startRandomMatchmakingFirestore,
  challengeWaitingPlayerFirestore,
  refreshQueueHeartbeatFirestore,
  cancelQueueEntryFirestore,
  subscribeToQueueMatch,
  createPrivateBattleRoomFirestore,
  joinPrivateBattleRoomFirestore,
  deleteWaitingPrivateRoomFirestore,
  subscribeToBattleRoom,
  submitBattleAnswerFirestore,
  leaveBattleRoomFirestore
} from '../services/onlineBattleService';
import {
  Swords,
  Clock,
  Zap,
  ArrowLeft,
  Flame,
  CheckCircle,
  XCircle,
  Users,
  Wifi,
  WifiOff,
  Copy,
  Check,
  KeyRound,
  Radio,
  AlertCircle,
  FlaskConical,
  Hourglass,
  Trophy,
  Handshake,
  Shield
} from 'lucide-react';
import { PlayerAvatar } from './AppIcons';

interface Props {
  user: UserProfile;
  onBackToMenu: () => void;
  onAddScore: (points: number, wonMatch?: boolean, combo?: number) => void;
  onRecordBattleWin?: (opponent: { id?: string; name?: string }) => void;
  onUpdateStatus?: (status: string) => void;
  onlineCount?: number;
}

export const ModeRealtimeBattle: React.FC<Props> = ({
  user,
  onBackToMenu,
  onAddScore,
  onRecordBattleWin,
  onUpdateStatus,
  onlineCount = 1
}) => {
  const safeMyId = sanitizeDocId(user.id);
  const [matchStatus, setMatchStatus] = useState<'idle' | 'searching' | 'playing' | 'ended'>('idle');
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [roomState, setRoomState] = useState<BattleRoomState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string>(safeMyId);
  const [myQueueId, setMyQueueId] = useState<string | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [lobbyState, setLobbyState] = useState<BattleLobbyState>({
    waitingPlayers: [],
    activeBattleCount: 0,
    onlineCount
  });

  // Private room code states
  const [createdRoomCode, setCreatedRoomCode] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Searching timer
  const [waitSeconds, setWaitSeconds] = useState(0);

  // Active question states
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null);
  const [timeLeft, setTimeLeft] = useState(15);
  const [matchResultHandled, setMatchResultHandled] = useState(false);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const nextQuestionTimerRef = useRef<NodeJS.Timeout | null>(null);
  const questionStartTimeRef = useRef<number>(Date.now());
  const matchStatusRef = useRef(matchStatus);
  const myQueueIdRef = useRef<string | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);

  useEffect(() => {
    matchStatusRef.current = matchStatus;
  }, [matchStatus]);

  useEffect(() => {
    myQueueIdRef.current = myQueueId;
  }, [myQueueId]);

  useEffect(() => {
    activeRoomIdRef.current = activeRoomId;
  }, [activeRoomId]);

  useEffect(() => {
    setMyPlayerId(safeMyId);
  }, [safeMyId]);

  const enterPlayingRoom = useCallback((room: BattleRoomState) => {
    if (nextQuestionTimerRef.current) clearTimeout(nextQuestionTimerRef.current);
    if (timerRef.current) clearInterval(timerRef.current);

    setMyPlayerId(safeMyId);
    setActiveRoomId(room.roomId);
    setRoomState(room);
    setMyQueueId(null);
    setCreatedRoomCode(null);
    setErrorMsg(null);
    setMatchResultHandled(false);
    setCurrentQIndex(0);
    setSelectedOption(null);
    setIsAnswered(false);
    setFeedback(null);
    setTimeLeft(15);
    setMatchStatus('playing');
    soundManager.playBattleStart();
    onUpdateStatus?.('กำลังดวลสด 1v1');
  }, [safeMyId, onUpdateStatus]);

  // 1. Subscribe to Firebase Firestore real-time Battle Lobby (waiting queue + active rooms)
  useEffect(() => {
    const unsubLobby = subscribeToBattleLobby(
      ({ waitingPlayers, activeBattleCount }) => {
        setLobbyState({
          waitingPlayers,
          activeBattleCount,
          onlineCount
        });
      },
      (connected) => {
        setWsStatus(connected ? 'connected' : 'disconnected');
      }
    );

    return () => {
      unsubLobby();
    };
  }, [onlineCount]);

  // 2. When waiting in random queue, send heartbeat every 20s and listen for instant match
  useEffect(() => {
    if (!myQueueId) return;

    const unsubMatch = subscribeToQueueMatch(myQueueId, (matchedRoomId) => {
      setMyQueueId(null);
      setActiveRoomId(matchedRoomId);
    });

    const heartbeat = setInterval(() => {
      refreshQueueHeartbeatFirestore(myQueueId);
    }, 20_000);

    return () => {
      unsubMatch();
      clearInterval(heartbeat);
    };
  }, [myQueueId]);

  // 3. Subscribe to active battle room (both waiting private rooms and playing matches)
  useEffect(() => {
    if (!activeRoomId) return;

    const unsubRoom = subscribeToBattleRoom(activeRoomId, (room) => {
      setRoomState(room);

      if (room.status === 'playing' && matchStatusRef.current !== 'playing' && matchStatusRef.current !== 'ended') {
        enterPlayingRoom(room);
      } else if (room.status === 'ended') {
        if (timerRef.current) clearInterval(timerRef.current);
        if (nextQuestionTimerRef.current) clearTimeout(nextQuestionTimerRef.current);
        setMatchStatus('ended');
      }
    });

    return () => {
      unsubRoom();
    };
  }, [activeRoomId, enterPlayingRoom]);

  // Cleanup queue / active room on unmount or tab close
  useEffect(() => {
    const cleanupOnExit = () => {
      if (myQueueIdRef.current) {
        cancelQueueEntryFirestore(myQueueIdRef.current);
      }
      if (activeRoomIdRef.current && (matchStatusRef.current === 'searching' || matchStatusRef.current === 'playing')) {
        leaveBattleRoomFirestore(activeRoomIdRef.current, safeMyId);
      }
    };

    window.addEventListener('beforeunload', cleanupOnExit);
    return () => {
      window.removeEventListener('beforeunload', cleanupOnExit);
      if (timerRef.current) clearInterval(timerRef.current);
      if (nextQuestionTimerRef.current) clearTimeout(nextQuestionTimerRef.current);
      cleanupOnExit();
      onUpdateStatus?.('พร้อมลุยเกมเคมี');
    };
  }, [safeMyId, onUpdateStatus]);

  // Live elapsed timer while waiting in real queue / room
  useEffect(() => {
    if (matchStatus !== 'searching') {
      setWaitSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setWaitSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [matchStatus]);

  // Format mm:ss
  const formatWaitTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Start real online random matchmaking (Firebase Firestore atomic pairing)
  const handleStartMatchmaking = async () => {
    soundManager.playClick();
    setErrorMsg(null);
    setCreatedRoomCode(null);
    setActiveRoomId(null);
    setRoomState(null);
    setMatchStatus('searching');
    setWaitSeconds(0);
    setMatchResultHandled(false);
    setSelectedOption(null);
    setIsAnswered(false);
    setFeedback(null);
    setCurrentQIndex(0);
    setTimeLeft(15);
    onUpdateStatus?.('กำลังหาคู่ดวลสด');

    const res = await startRandomMatchmakingFirestore(user);
    if ('error' in res) {
      setMatchStatus('idle');
      setErrorMsg(res.error);
      onUpdateStatus?.('พร้อมลุยเกมเคมี');
      return;
    }

    if ('room' in res) {
      enterPlayingRoom(res.room);
    } else if ('queueId' in res) {
      setMyQueueId(res.queueId);
    }
  };

  // Challenge a specific real player currently waiting in the lobby
  const handleChallengePlayer = async (targetQueueId: string) => {
    soundManager.playClick();
    setErrorMsg(null);
    setMatchStatus('searching');

    const res = await challengeWaitingPlayerFirestore(targetQueueId, user);
    if (res.ok && res.room) {
      enterPlayingRoom(res.room);
    } else {
      setMatchStatus('idle');
      setErrorMsg(res.error || 'ไม่สามารถท้าดวลได้ กรุณาลองใหม่');
    }
  };

  // Create a 4-character private room code to play with a friend
  const handleCreatePrivateRoom = async () => {
    soundManager.playClick();
    setErrorMsg(null);
    setMyQueueId(null);
    setMatchStatus('searching');
    setWaitSeconds(0);

    const res = await createPrivateBattleRoomFirestore(user);
    if (res.ok && res.roomId && res.roomCode) {
      setActiveRoomId(res.roomId);
      setCreatedRoomCode(res.roomCode);
      onUpdateStatus?.(`รอเพื่อนในห้อง ${res.roomCode}`);
    } else {
      setMatchStatus('idle');
      setErrorMsg(res.error || 'ไม่สามารถสร้างห้องส่วนตัวได้');
    }
  };

  // Join a friend's private room by 4-character code
  const handleJoinPrivateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase();
    if (cleaned.length < 4) {
      setErrorMsg('กรุณากรอกรหัสห้อง 4 ตัวอักษร');
      return;
    }
    soundManager.playClick();
    setErrorMsg(null);

    const res = await joinPrivateBattleRoomFirestore(cleaned, user);
    if (res.ok && res.room) {
      setJoinCodeInput('');
      enterPlayingRoom(res.room);
    } else {
      setErrorMsg(res.error || 'ไม่สามารถเข้าห้องได้ กรุณาตรวจสอบรหัส');
    }
  };

  // Cancel matchmaking / close waiting room
  const handleCancelSearch = async () => {
    soundManager.playClick();
    const qId = myQueueIdRef.current;
    const rId = activeRoomIdRef.current;
    setMatchStatus('idle');
    setMyQueueId(null);
    setActiveRoomId(null);
    setCreatedRoomCode(null);
    setRoomState(null);
    setErrorMsg(null);

    if (qId) {
      await cancelQueueEntryFirestore(qId);
    }
    if (rId) {
      await deleteWaitingPrivateRoomFirestore(rId);
    }
    onUpdateStatus?.('พร้อมลุยเกมเคมี');
  };

  const handleCopyCode = () => {
    if (!createdRoomCode) return;
    soundManager.playClick();
    navigator.clipboard?.writeText(createdRoomCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleBackClick = async () => {
    soundManager.playClick();
    if (myQueueIdRef.current) {
      await cancelQueueEntryFirestore(myQueueIdRef.current);
      setMyQueueId(null);
    }
    if (activeRoomIdRef.current && (matchStatusRef.current === 'searching' || matchStatusRef.current === 'playing')) {
      await leaveBattleRoomFirestore(activeRoomIdRef.current, safeMyId);
      setActiveRoomId(null);
    }
    onUpdateStatus?.('พร้อมลุยเกมเคมี');
    onBackToMenu();
  };

  const handleAnswerOption = useCallback((index: number) => {
    if (isAnswered || !roomState || !roomState.questions[currentQIndex]) return;
    if (timerRef.current) clearInterval(timerRef.current);

    setIsAnswered(true);
    setSelectedOption(index);

    const q = roomState.questions[currentQIndex];
    const isCorrect = index === q.correctIndex;
    setFeedback(isCorrect ? 'correct' : 'wrong');

    if (isCorrect) {
      soundManager.playCorrect();
    } else {
      soundManager.playWrong();
    }

    const timeSpentSec = Math.floor((Date.now() - questionStartTimeRef.current) / 1000);

    // Optimistic local score & combo update so player feels 0ms local delay
    setRoomState((prev) => {
      if (!prev || !prev.players[myPlayerId]) return prev;
      const curP = prev.players[myPlayerId];
      const nextCombo = isCorrect ? (curP.combo || 0) + 1 : 0;
      const speedBonus = isCorrect ? Math.max(0, Math.min(50, Math.round((15 - Math.min(15, Math.max(0, timeSpentSec))) * 3))) : 0;
      const comboBonus = isCorrect && nextCombo >= 2 ? nextCombo * 15 : 0;
      const gained = isCorrect ? 100 + speedBonus + comboBonus : 0;
      return {
        ...prev,
        players: {
          ...prev.players,
          [myPlayerId]: {
            ...curP,
            score: (curP.score || 0) + gained,
            combo: nextCombo,
            currentQuestionIndex: Math.max(curP.currentQuestionIndex || 0, currentQIndex + 1)
          }
        }
      };
    });

    trackAnswerEvent({
      userId: user.id || user.name || 'guest',
      questionId: q.id || `battle_q_${currentQIndex}`,
      elementSymbol: q.elementSymbol,
      gameMode: 'battle',
      isCorrect,
      answerTime: Math.max(0.5, timeSpentSec)
    });

    // Sync atomically to Firebase Firestore battle room
    submitBattleAnswerFirestore(
      roomState.roomId,
      myPlayerId,
      currentQIndex,
      isCorrect,
      timeSpentSec
    );

    // Advance to next question (or beyond totalQuestions to show waiting-for-opponent state)
    nextQuestionTimerRef.current = setTimeout(() => {
      setSelectedOption(null);
      setIsAnswered(false);
      setFeedback(null);
      setCurrentQIndex((prev) => prev + 1);
    }, 1100);
  }, [isAnswered, roomState, currentQIndex, user.id, user.name, myPlayerId]);

  // Timer loop for active question (stops when all questions are answered)
  const totalQuestions = roomState?.questions?.length || 5;
  useEffect(() => {
    if (matchStatus === 'playing' && !isAnswered && currentQIndex < totalQuestions) {
      questionStartTimeRef.current = Date.now();
      setTimeLeft(15);

      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            handleAnswerOption(-1);
            return 0;
          }
          if (prev <= 5) {
            soundManager.playTick(true);
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [matchStatus, currentQIndex, isAnswered, totalQuestions, handleAnswerOption]);

  // Handle Battle Finished & Award Points
  useEffect(() => {
    if (matchStatus === 'ended' && roomState && !matchResultHandled) {
      setMatchResultHandled(true);
      const isWinner = roomState.winnerId === myPlayerId;
      const isDraw = roomState.winnerId === 'draw';

      if (isWinner) {
        soundManager.playVictory();
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 }
        });
        onAddScore(250, true, 3);
        const oppId = Object.keys(roomState.players).find((id) => id !== myPlayerId);
        const opp = oppId ? roomState.players[oppId] : null;
        onRecordBattleWin?.({ id: oppId, name: opp?.name });
      } else if (isDraw) {
        soundManager.playClick();
        onAddScore(120, false, 1);
      } else {
        soundManager.playWrong();
        onAddScore(80, false, 0);
      }
      onUpdateStatus?.('พร้อมลุยเกมเคมี');
    }
  }, [matchStatus, roomState, matchResultHandled, myPlayerId, onAddScore, onRecordBattleWin, onUpdateStatus]);

  // Identify players
  const myPlayer = roomState ? roomState.players[myPlayerId] : null;
  const opponentId = roomState
    ? Object.keys(roomState.players).find((id) => id !== myPlayerId)
    : null;
  const opponentPlayer = opponentId && roomState ? roomState.players[opponentId] : null;

  // Real players currently waiting in queue (excluding self)
  const otherWaitingPlayers = lobbyState.waitingPlayers.filter(
    (p) => p.queueId !== myQueueId && p.userId !== safeMyId
  );
  const displayOnlineCount = Math.max(onlineCount, lobbyState.onlineCount, 1);

  return (
    <div
      className="w-full max-w-lg mx-auto p-4 flex flex-col min-h-[85vh] justify-between gap-4"
      style={{ fontFamily: "'Mali', 'Sarabun', sans-serif" }}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-2 border-slate-900 dark:border-zinc-800 bg-white dark:bg-black p-3 rounded-2xl shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] transition-colors">
        <button
          onClick={handleBackClick}
          className="flex items-center gap-1 py-1.5 px-3 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-300 dark:border-zinc-700 font-bold text-xs text-slate-700 dark:text-slate-200 transition cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>กลับเมนู</span>
        </button>

        <div className="flex items-center gap-1.5 text-sm font-black text-rose-600 dark:text-rose-400">
          <Swords className="h-5 w-5" />
          <span>ศึกดวลสดเรียลไทม์ 1v1</span>
        </div>

        <div
          className={`flex items-center gap-1 text-[11px] font-black py-1 px-2.5 rounded-xl border ${
            wsStatus === 'connected'
              ? 'bg-emerald-100 dark:bg-emerald-950/70 border-emerald-400 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
              : 'bg-amber-100 dark:bg-amber-950/70 border-amber-400 dark:border-amber-700 text-amber-800 dark:text-amber-300'
          }`}
        >
          {wsStatus === 'connected' ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span>{wsStatus === 'connected' ? 'LIVE' : 'เชื่อม...'}</span>
        </div>
      </div>

      {/* Error Toast / Banner */}
      {errorMsg && (
        <div className="flex items-center gap-2 bg-rose-100 dark:bg-rose-950/80 border-2 border-rose-500 text-rose-900 dark:text-rose-200 rounded-2xl px-3.5 py-2.5 text-xs font-bold">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span className="flex-1">{errorMsg}</span>
          <button
            onClick={() => setErrorMsg(null)}
            className="text-rose-700 dark:text-rose-300 font-black px-1 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* STATE 1: IDLE / LIVE MULTIPLAYER LOBBY */}
      {matchStatus === 'idle' && (
        <div className="flex-1 flex flex-col justify-between space-y-4 bg-white dark:bg-black border-3 border-slate-900 dark:border-zinc-800 rounded-3xl p-5 shadow-[6px_6px_0px_#1e293b] dark:shadow-[6px_6px_0px_#27272a] transition-colors">
          {/* Top Hero & Live Stats */}
          <div className="text-center space-y-3">
            <div className="relative inline-block">
              <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-tr from-rose-500 to-orange-400 shadow-lg border-2 border-slate-900 dark:border-zinc-700">
                <Swords className="h-10 w-10 text-white" />
              </div>
              <div className="absolute -bottom-2 -right-2 bg-emerald-400 border-2 border-slate-900 rounded-full px-2 py-0.5 text-[10px] font-black text-slate-950">
                PvP จริง
              </div>
            </div>

            <div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white">
                ดวลตารางธาตุกับผู้เล่นออนไลน์จริง
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                สุ่มจับคู่ผู้เล่นจริงแบบเรียลไทม์ ท้าดวลคนที่รอคิว หรือสร้างรหัสห้องเล่นกับเพื่อน
              </p>
            </div>

            {/* Real-time Server Stats Strip */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-xl p-2 text-center">
                <div className="text-base font-black text-emerald-700 dark:text-emerald-300">
                  {displayOnlineCount}
                </div>
                <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400">ออนไลน์ตอนนี้</div>
              </div>
              <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-300 dark:border-blue-800 rounded-xl p-2 text-center">
                <div className="text-base font-black text-blue-700 dark:text-cyan-300">
                  {otherWaitingPlayers.length}
                </div>
                <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400">กำลังรอคู่ดวล</div>
              </div>
              <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-xl p-2 text-center">
                <div className="text-base font-black text-rose-700 dark:text-rose-300">
                  {lobbyState.activeBattleCount}
                </div>
                <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400">กำลังดวลสด</div>
              </div>
            </div>
          </div>

          {/* Live Waiting Players List (Instant Real PvP Challenge!) */}
          <div className="bg-slate-50 dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-black text-slate-800 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-emerald-500 animate-pulse" />
                ผู้เล่นจริงที่กำลังรอคู่ดวล
              </span>
              <span className="text-[10px] font-bold text-slate-500">อัปเดตสด</span>
            </div>

            {otherWaitingPlayers.length > 0 ? (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {otherWaitingPlayers.map((p) => (
                  <div
                    key={p.queueId}
                    className="flex items-center justify-between bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 rounded-xl p-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <PlayerAvatar avatar={p.avatar} name={p.name} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                          {p.name}
                        </div>
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                          Lv.{p.level} • พร้อมดวลทันที
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => handleChallengePlayer(p.queueId)}
                      className="shrink-0 py-1.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black border border-slate-900 shadow-[2px_2px_0px_#1e293b] active:translate-y-0.5 transition cursor-pointer flex items-center gap-1"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      <span>ดวลเลย!</span>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                ยังไม่มีผู้เล่นรอในคิว กดปุ่มด้านล่างเพื่อเข้าคิวรอจับคู่ผู้เล่นจริงได้เลย!
              </div>
            )}
          </div>

          {/* Primary Action: Real Online Random Matchmaking */}
          <div className="space-y-2.5">
            <button
              onClick={handleStartMatchmaking}
              className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-600 hover:to-orange-600 active:scale-98 text-white font-black text-base shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] border-2 border-slate-900 dark:border-zinc-700 transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Swords className="h-5 w-5" />
              <span>
                {otherWaitingPlayers.length > 0
                  ? `สุ่มจับคู่ผู้เล่นจริงทันที (${otherWaitingPlayers.length} คนรออยู่!)`
                  : 'สุ่มจับคู่ผู้เล่นออนไลน์จริง'}
              </span>
            </button>

            {/* Private Room Code Section for Friends */}
            <div className="bg-blue-50/70 dark:bg-zinc-950 border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-cyan-300">
                <KeyRound className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400" />
                <span>ชวนเพื่อนดวลด้วยรหัสห้อง 4 หลัก</span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCreatePrivateRoom}
                  className="shrink-0 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black border border-slate-900 transition cursor-pointer"
                >
                  สร้างห้อง
                </button>
                <form onSubmit={handleJoinPrivateRoom} className="flex-1 flex gap-1.5">
                  <input
                    type="text"
                    maxLength={4}
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="กรอกรหัส 4 หลัก"
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-400 dark:border-zinc-700 text-xs font-black uppercase tracking-widest text-center text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="submit"
                    className="shrink-0 py-2 px-3 rounded-xl bg-slate-900 dark:bg-zinc-800 hover:bg-slate-800 text-white text-xs font-black transition cursor-pointer"
                  >
                    เข้าห้อง
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STATE 2: SEARCHING FOR REAL ONLINE PLAYER */}
      {matchStatus === 'searching' && (
        <div className="flex-1 flex flex-col items-center justify-center text-center space-y-5 bg-white dark:bg-black border-3 border-slate-900 dark:border-zinc-800 rounded-3xl p-6 shadow-[6px_6px_0px_#1e293b] dark:shadow-[6px_6px_0px_#27272a] transition-colors">
          <div className="relative">
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-blue-100 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 animate-spin">
              <FlaskConical className="h-10 w-10 text-blue-600 dark:text-cyan-400" />
            </div>
          </div>

          {createdRoomCode ? (
            <div className="space-y-3 w-full max-w-xs">
              <h3 className="text-xl font-black text-slate-900 dark:text-white">
                สร้างห้องส่วนตัวเรียบร้อย!
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                ส่งรหัสห้องนี้ให้เพื่อนกรอกในโหมดประลองเรียลไทม์ เพื่อเริ่มดวลสดทันที
              </p>

              <div className="bg-amber-50 dark:bg-zinc-900 border-2 border-slate-900 dark:border-amber-500 rounded-2xl p-4 flex flex-col items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">รหัสห้องของคุณ</span>
                <div className="text-4xl font-black tracking-[0.25em] text-slate-900 dark:text-amber-300 pl-2">
                  {createdRoomCode}
                </div>
                <button
                  onClick={handleCopyCode}
                  className="mt-1 inline-flex items-center gap-1.5 py-1.5 px-3.5 rounded-xl bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 text-xs font-black transition active:scale-95 cursor-pointer"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedCode ? 'คัดลอกรหัสแล้ว!' : 'คัดลอกรหัสห้อง'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <h3 className="text-xl font-black text-slate-900 dark:text-white">
                กำลังรอผู้เล่นออนไลน์จริง...
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                ระบบจะสุ่มจับคู่เฉพาะผู้เล่นออนไลน์จริงเท่านั้น เมื่อมีผู้เล่นออนไลน์อีกคนกดค้นหาหรือท้าดวล เกมจะเริ่มขึ้นทันที
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold">
            <span className="flex items-center gap-1.5 text-blue-700 dark:text-cyan-300 bg-blue-50 dark:bg-cyan-950/70 px-3.5 py-1.5 rounded-full border border-blue-200 dark:border-cyan-800">
              <Clock className="h-3.5 w-3.5" />
              <span>รอมาแล้ว {formatWaitTime(waitSeconds)}</span>
            </span>
            <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 px-3.5 py-1.5 rounded-full border border-emerald-200 dark:border-emerald-800">
              <Users className="h-3.5 w-3.5" />
              <span>ออนไลน์ {displayOnlineCount} คน</span>
            </span>
          </div>

          <div className="w-full max-w-xs space-y-2 pt-2">
            <button
              onClick={handleCancelSearch}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 text-xs font-black text-slate-700 dark:text-slate-200 border-2 border-slate-300 dark:border-zinc-700 cursor-pointer"
            >
              ยกเลิกการค้นหา
            </button>
          </div>
        </div>
      )}

      {/* STATE 3: PLAYING */}
      {matchStatus === 'playing' && roomState && (
        <div className="flex-1 flex flex-col space-y-3.5">
          {/* Match Mode Banner */}
          <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-zinc-900 text-white text-[11px] font-black border border-slate-800">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              ดวลสดผู้เล่นออนไลน์จริง (LIVE PvP)
            </span>
            {roomState.roomCode && (
              <span className="text-amber-300">ห้อง {roomState.roomCode}</span>
            )}
          </div>

          {/* Live Opponent vs You Scoreboard HUD */}
          <div className="grid grid-cols-2 gap-3 bg-white dark:bg-black border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3.5 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] transition-colors">
            {/* YOU */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 min-w-0">
                  <PlayerAvatar avatar={myPlayer?.avatar || user.avatar} name={user.name} size="sm" />
                  <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                    คุณ
                  </span>
                </div>
                <div className="font-black text-blue-600 dark:text-cyan-400 text-base shrink-0">
                  {myPlayer?.score || 0}
                </div>
              </div>
              <div className="w-full bg-slate-100 dark:bg-zinc-900 h-2.5 rounded-full overflow-hidden border border-slate-300 dark:border-zinc-700">
                <div
                  className="bg-blue-500 dark:bg-cyan-500 h-full transition-all duration-300"
                  style={{ width: `${((myPlayer?.currentQuestionIndex || 0) / totalQuestions) * 100}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                <span>
                  {myPlayer?.finished
                    ? 'ตอบครบแล้ว ✓'
                    : `ข้อ ${Math.min((myPlayer?.currentQuestionIndex || 0) + 1, totalQuestions)}/${totalQuestions}`}
                </span>
                {myPlayer && myPlayer.combo > 1 && (
                  <span className="text-amber-500 flex items-center">
                    <Flame className="h-3 w-3" /> x{myPlayer.combo}
                  </span>
                )}
              </div>
            </div>

            {/* OPPONENT */}
            <div className="space-y-1 border-l-2 border-slate-200 dark:border-zinc-800 pl-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 min-w-0">
                  <PlayerAvatar avatar={opponentPlayer?.avatar || 'flask'} name={opponentPlayer?.name} size="sm" />
                  <span className="font-bold text-xs text-rose-800 dark:text-rose-300 truncate">
                    {opponentPlayer?.name || 'คู่แข่ง'}
                  </span>
                </div>
                <div className="font-black text-rose-600 dark:text-rose-400 text-base shrink-0">
                  {opponentPlayer?.score || 0}
                </div>
              </div>
              <div className="w-full bg-slate-100 dark:bg-zinc-900 h-2.5 rounded-full overflow-hidden border border-slate-300 dark:border-zinc-700">
                <div
                  className="bg-rose-500 h-full transition-all duration-300"
                  style={{ width: `${((opponentPlayer?.currentQuestionIndex || 0) / totalQuestions) * 100}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                <span>
                  {opponentPlayer?.finished
                    ? 'ตอบครบแล้ว ✓'
                    : `ข้อ ${Math.min((opponentPlayer?.currentQuestionIndex || 0) + 1, totalQuestions)}/${totalQuestions}`}
                </span>
                {opponentPlayer && opponentPlayer.combo > 1 && (
                  <span className="text-orange-500 flex items-center">
                    <Flame className="h-3 w-3" /> x{opponentPlayer.combo}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Question Card */}
          {currentQIndex < totalQuestions && roomState.questions[currentQIndex] ? (
            <div className="flex-1 flex flex-col justify-between bg-white dark:bg-black border-2 border-slate-900 dark:border-zinc-800 rounded-3xl p-5 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] space-y-4 transition-colors">
              {/* Question Header & Timer */}
              <div className="flex items-center justify-between">
                <span className="bg-yellow-300 border-2 border-slate-900 text-slate-900 text-xs font-black px-2.5 py-1 rounded-xl">
                  คำถามข้อที่ {currentQIndex + 1} / {totalQuestions}
                </span>

                <div
                  className={`flex items-center gap-1 text-sm font-black px-3 py-1 rounded-xl border-2 border-slate-900 dark:border-zinc-700 ${
                    timeLeft <= 5
                      ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-400 animate-pulse border-rose-500'
                      : 'bg-slate-100 dark:bg-zinc-900 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Clock className="h-4 w-4" />
                  <span>{timeLeft}s</span>
                </div>
              </div>

              {/* Question text */}
              <div className="text-center py-3">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white leading-snug">
                  {roomState.questions[currentQIndex].question}
                </h3>
              </div>

              {/* Options */}
              <div className="grid grid-cols-2 gap-3">
                {roomState.questions[currentQIndex].options.map((opt, idx) => {
                  const isSelected = selectedOption === idx;
                  const isCorrect = idx === roomState.questions[currentQIndex].correctIndex;

                  let btnStyle =
                    'bg-white dark:bg-zinc-950 hover:bg-slate-50 dark:hover:bg-zinc-900 border-slate-900 dark:border-zinc-700 text-slate-800 dark:text-slate-100';
                  if (isAnswered) {
                    if (isCorrect) {
                      btnStyle =
                        'bg-emerald-100 dark:bg-emerald-950/80 border-emerald-600 dark:border-emerald-500 text-emerald-900 dark:text-emerald-200 font-black';
                    } else if (isSelected && !isCorrect) {
                      btnStyle =
                        'bg-rose-100 dark:bg-rose-950/80 border-rose-600 dark:border-rose-500 text-rose-900 dark:text-rose-200 animate-shake';
                    } else {
                      btnStyle =
                        'opacity-50 border-slate-300 dark:border-zinc-800 text-slate-400 dark:text-zinc-600';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      disabled={isAnswered}
                      onClick={() => handleAnswerOption(idx)}
                      className={`p-3.5 rounded-2xl border-2 font-bold text-sm shadow-[3px_3px_0px_#1e293b] dark:shadow-[3px_3px_0px_#27272a] transition active:scale-98 flex items-center justify-center text-center cursor-pointer ${btnStyle}`}
                    >
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              {/* Feedback toast */}
              <div className="h-6 flex items-center justify-center text-xs font-bold">
                {feedback === 'correct' && (
                  <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle className="h-4 w-4" /> ถูกต้อง! +คะแนนความเร็ว
                  </span>
                )}
                {feedback === 'wrong' && (
                  <span className="text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <XCircle className="h-4 w-4" /> ยังไม่ถูกต้อง!
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center bg-white dark:bg-black border-2 border-slate-900 dark:border-zinc-800 rounded-3xl p-6 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] transition-colors">
              <div className="text-center space-y-2.5">
                <Hourglass className="h-12 w-12 text-amber-500 mx-auto animate-bounce" />
                <p className="font-black text-base text-slate-900 dark:text-white">
                  คุณตอบครบทั้ง {totalQuestions} ข้อแล้ว!
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  กำลังรอ <span className="font-bold text-rose-600 dark:text-rose-400">{opponentPlayer?.name || 'คู่แข่ง'}</span> ตอบข้อที่เหลือ...
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STATE 4: ENDED (Match Result) */}
      {matchStatus === 'ended' && roomState && (
        <div className="flex-1 flex flex-col items-center justify-center text-center space-y-5 bg-white dark:bg-black border-3 border-slate-900 dark:border-zinc-800 rounded-3xl p-6 shadow-[6px_6px_0px_#1e293b] dark:shadow-[6px_6px_0px_#27272a] transition-colors">
          {roomState.winnerId === myPlayerId ? (
            <div className="space-y-2">
              <div className="inline-flex items-center justify-center p-4 bg-yellow-100 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 rounded-3xl animate-bounce shadow-md">
                <Trophy className="h-12 w-12 text-amber-500" />
              </div>
              <h2 className="text-2xl font-black text-amber-600 dark:text-amber-400">
                ยินดีด้วย! คุณเป็นฝ่ายชนะ
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {roomState.opponentLeft
                  ? 'คู่แข่งออกจากห้องการแข่งขันก่อนจบเกม · ได้รับ +250 EXP'
                  : 'ได้รับแต้มสะสม +250 EXP'}
              </p>
            </div>
          ) : roomState.winnerId === 'draw' ? (
            <div className="space-y-2">
              <div className="inline-flex items-center justify-center p-4 bg-blue-100 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 rounded-3xl shadow-md">
                <Handshake className="h-12 w-12 text-blue-500" />
              </div>
              <h2 className="text-2xl font-black text-blue-600 dark:text-cyan-400">เสมอกันอย่างสูสี!</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">ได้รับแต้มสะสม +120 EXP</p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="inline-flex items-center justify-center p-4 bg-slate-100 dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 rounded-3xl shadow-md">
                <Shield className="h-12 w-12 text-slate-600 dark:text-slate-300" />
              </div>
              <h2 className="text-2xl font-black text-slate-700 dark:text-slate-200">พ่ายแพ้ในศึกนี้</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                ได้รับแต้มปลอบใจ +80 EXP สู้ใหม่อีกครั้ง!
              </p>
            </div>
          )}

          {/* Final Score Comparison */}
          <div className="w-full grid grid-cols-2 gap-3 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 text-center">
            <div className="space-y-1">
              <PlayerAvatar avatar={myPlayer?.avatar || user.avatar} name={user.name} size="md" className="mx-auto" />
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">คุณ</div>
              <div className="text-2xl font-black text-blue-600 dark:text-cyan-400">{myPlayer?.score || 0}</div>
            </div>
            <div className="space-y-1 border-l border-slate-200 dark:border-zinc-800">
              <PlayerAvatar avatar={opponentPlayer?.avatar || 'flask'} name={opponentPlayer?.name} size="md" className="mx-auto" />
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {opponentPlayer?.name || 'คู่แข่ง'}
              </div>
              <div className="text-2xl font-black text-rose-600 dark:text-rose-400">
                {opponentPlayer?.score || 0}
              </div>
            </div>
          </div>

          <div className="w-full space-y-2 pt-2">
            <button
              onClick={handleStartMatchmaking}
              className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-600 hover:to-orange-600 text-white font-black text-sm shadow-md border-2 border-slate-900 dark:border-zinc-700 transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Swords className="h-4 w-4" />
              <span>สุ่มจับคู่ผู้เล่นออนไลน์อีกรอบ</span>
            </button>
            <button
              onClick={() => {
                soundManager.playClick();
                setRoomState(null);
                setMatchStatus('idle');
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-50 dark:bg-zinc-900 hover:bg-blue-100 dark:hover:bg-zinc-800 text-blue-700 dark:text-cyan-300 font-bold text-xs border border-blue-300 dark:border-zinc-700 transition cursor-pointer"
            >
              กลับไปหน้าล็อบบี้ดวลสด
            </button>
            <button
              onClick={handleBackClick}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-700 dark:text-slate-200 font-bold text-xs border border-slate-300 dark:border-zinc-700 transition cursor-pointer"
            >
              กลับหน้าหลัก
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
