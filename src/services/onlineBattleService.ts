import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  onSnapshot,
  runTransaction
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ELEMENTS } from '../data/elements';
import { sanitizeDocId } from './onlineAuthService';
import {
  BattlePlayer,
  BattleQuestion,
  BattleRoomState,
  UserProfile,
  WaitingBattlePlayer
} from '../types';

const BATTLE_QUEUE_COLLECTION = 'battle_queue';
const BATTLE_ROOMS_COLLECTION = 'battle_rooms';
const QUEUE_TTL_MS = 80_000;
const ACTIVE_ROOM_TTL_MS = 300_000;

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generate 5 periodic table 1v1 duel questions shared by both players in a battle room.
 */
export function generateDuelQuestions(count = 5): BattleQuestion[] {
  const pool = shuffleArray(ELEMENTS).slice(0, Math.min(count, ELEMENTS.length));
  return pool.map((target, idx) => {
    const distractors = shuffleArray(
      ELEMENTS.filter((el) => el.symbol !== target.symbol)
    ).slice(0, 3);

    const qType = idx % 4;
    let questionText = '';
    let correctVal = '';
    let distractorVals: string[] = [];
    let explanation = '';

    if (qType === 0) {
      questionText = `สัญลักษณ์ธาตุ "${target.symbol}" คือธาตุใดในตารางธาตุ?`;
      correctVal = target.nameTH;
      distractorVals = distractors.map((d) => d.nameTH);
      explanation = `${target.symbol} คือ ${target.nameTH} (${target.nameEN || target.symbol}) เลขอะตอม ${target.atomicNumber}`;
    } else if (qType === 1) {
      questionText = `ธาตุ "${target.nameTH}" มีสัญลักษณ์เคมีว่าอย่างไร?`;
      correctVal = target.symbol;
      distractorVals = distractors.map((d) => d.symbol);
      explanation = `${target.nameTH} ใช้สัญลักษณ์ว่า ${target.symbol} (หมู่ ${target.group} คาบ ${target.period})`;
    } else if (qType === 2) {
      questionText = `ธาตุ ${target.nameTH} (${target.symbol}) มีเลขอะตอมเท่าใด?`;
      correctVal = String(target.atomicNumber);
      distractorVals = distractors.map((d) => String(d.atomicNumber));
      explanation = `${target.nameTH} (${target.symbol}) มีเลขอะตอมเท่ากับ ${target.atomicNumber}`;
    } else {
      questionText = `ธาตุ ${target.nameTH} (${target.symbol}) อยู่ในหมู่และคาบใด?`;
      correctVal = `หมู่ ${target.group} คาบ ${target.period}`;
      const seen = new Set<string>([correctVal]);
      distractorVals = [];
      for (const d of distractors) {
        const label = `หมู่ ${d.group} คาบ ${d.period}`;
        if (!seen.has(label)) {
          seen.add(label);
          distractorVals.push(label);
        }
      }
      while (distractorVals.length < 3) {
        const g = Math.floor(Math.random() * 18) + 1;
        const p = Math.floor(Math.random() * 6) + 1;
        const label = `หมู่ ${g} คาบ ${p}`;
        if (!seen.has(label)) {
          seen.add(label);
          distractorVals.push(label);
        }
      }
      explanation = `${target.nameTH} (${target.symbol}) อยู่ในหมู่ ${target.group} คาบ ${target.period}`;
    }

    const options = shuffleArray([correctVal, ...distractorVals]);
    const correctIndex = options.indexOf(correctVal);

    return {
      id: `duel_${Date.now()}_${idx}_${target.symbol}`,
      question: questionText,
      options,
      correctIndex: correctIndex >= 0 ? correctIndex : 0,
      explanation,
      elementSymbol: target.symbol
    };
  });
}

function makeBattlePlayer(user: {
  id: string;
  name: string;
  avatar: string;
  level?: number;
}): BattlePlayer {
  return {
    id: sanitizeDocId(user.id),
    name: (user.name || 'ผู้เล่น').trim().slice(0, 40) || 'ผู้เล่น',
    avatar: (user.avatar || 'flask').trim().slice(0, 64) || 'flask',
    score: 0,
    currentQuestionIndex: 0,
    isReady: true,
    finished: false,
    combo: 0,
    level: Math.max(1, Math.min(9999, Math.round(user.level || 1)))
  };
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function parseBattleRoomDoc(data: Record<string, unknown>, roomId: string): BattleRoomState {
  const rawWinner = typeof data.winnerId === 'string' && data.winnerId.length > 0 ? data.winnerId : null;
  const rawCode = typeof data.roomCode === 'string' && data.roomCode.length > 0 ? data.roomCode : undefined;
  return {
    roomId: typeof data.roomId === 'string' ? data.roomId : roomId,
    status: (data.status as BattleRoomState['status']) || 'waiting',
    players: (data.players as Record<string, BattlePlayer>) || {},
    questions: Array.isArray(data.questions) ? (data.questions as BattleQuestion[]) : [],
    startTime: typeof data.startTime === 'number' ? data.startTime : Date.now(),
    winnerId: rawWinner,
    isPvP: true,
    roomCode: rawCode,
    opponentLeft: Boolean(data.opponentLeft)
  };
}

/**
 * Subscribe to live 1v1 matchmaking waiting queue and active battle room count.
 */
export function subscribeToBattleLobby(
  onUpdate: (data: { waitingPlayers: WaitingBattlePlayer[]; activeBattleCount: number }) => void,
  onConnectionChange?: (connected: boolean) => void
): () => void {
  let latestWaiting: WaitingBattlePlayer[] = [];
  let latestActiveCount = 0;

  const emit = () => {
    const now = Date.now();
    const freshWaiting = latestWaiting.filter((p) => now - p.waitingSince <= QUEUE_TTL_MS * 15);
    onUpdate({
      waitingPlayers: freshWaiting,
      activeBattleCount: latestActiveCount
    });
  };

  const queueQuery = query(
    collection(db, BATTLE_QUEUE_COLLECTION),
    orderBy('lastActive', 'desc'),
    limit(20)
  );
  const roomsQuery = query(
    collection(db, BATTLE_ROOMS_COLLECTION),
    orderBy('updatedAt', 'desc'),
    limit(20)
  );

  const unsubQueue = onSnapshot(
    queueQuery,
    (snapshot) => {
      onConnectionChange?.(true);
      const now = Date.now();
      const list: WaitingBattlePlayer[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.status !== 'waiting') return;
        const lastActive = Number(d.lastActive || 0);
        if (now - lastActive > QUEUE_TTL_MS) return;
        list.push({
          queueId: String(d.queueId || docSnap.id),
          userId: String(d.userId || ''),
          name: String(d.name || 'ผู้เล่น'),
          avatar: String(d.avatar || 'flask'),
          level: Math.max(1, Number(d.level || 1)),
          waitingSince: Number(d.waitingSince || lastActive)
        });
      });
      latestWaiting = list;
      emit();
    },
    (err) => {
      onConnectionChange?.(false);
      console.warn('battle_queue listener error:', err);
    }
  );

  const unsubRooms = onSnapshot(
    roomsQuery,
    (snapshot) => {
      const now = Date.now();
      let active = 0;
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.status === 'playing' && now - Number(d.updatedAt || 0) <= ACTIVE_ROOM_TTL_MS) {
          active++;
        }
      });
      latestActiveCount = active;
      emit();
    },
    (err) => {
      console.warn('battle_rooms lobby count error:', err);
    }
  );

  return () => {
    unsubQueue();
    unsubRooms();
  };
}

/**
 * Atomically challenge a specific waiting player by queueId.
 * Returns the newly created playing BattleRoomState on success, or null if player is no longer waiting.
 */
export async function challengeWaitingPlayerFirestore(
  targetQueueId: string,
  challenger: UserProfile
): Promise<{ ok: boolean; room?: BattleRoomState; error?: string }> {
  const safeChallengerId = sanitizeDocId(challenger.id);
  const safeTargetQueueId = sanitizeDocId(targetQueueId);
  const roomId = sanitizeDocId(`battle_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const questions = generateDuelQuestions(5);

  try {
    let createdRoom: BattleRoomState | null = null;

    await runTransaction(db, async (tx) => {
      const qRef = doc(db, BATTLE_QUEUE_COLLECTION, safeTargetQueueId);
      const qSnap = await tx.get(qRef);

      if (!qSnap.exists()) {
        throw new Error('PLAYER_GONE');
      }
      const qData = qSnap.data();
      if (qData.status !== 'waiting' || Date.now() - Number(qData.lastActive || 0) > QUEUE_TTL_MS) {
        throw new Error('PLAYER_GONE');
      }
      const opponentId = sanitizeDocId(String(qData.userId || ''));
      if (!opponentId || opponentId === safeChallengerId) {
        throw new Error('SELF_CHALLENGE');
      }

      const now = Date.now();
      const playerA = makeBattlePlayer({
        id: opponentId,
        name: String(qData.name || 'คู่แข่ง'),
        avatar: String(qData.avatar || 'flask'),
        level: Number(qData.level || 1)
      });
      const playerB = makeBattlePlayer({
        id: safeChallengerId,
        name: challenger.name,
        avatar: challenger.avatar,
        level: challenger.level
      });

      const roomPayload = {
        roomId,
        status: 'playing' as const,
        isPvP: true,
        roomCode: '',
        hostId: opponentId,
        players: {
          [playerA.id]: playerA,
          [playerB.id]: playerB
        },
        questions,
        startTime: now,
        winnerId: '',
        opponentLeft: false,
        updatedAt: now
      };

      tx.set(doc(db, BATTLE_ROOMS_COLLECTION, roomId), roomPayload);
      tx.update(qRef, {
        status: 'matched',
        matchedRoomId: roomId,
        lastActive: now
      });

      createdRoom = parseBattleRoomDoc(roomPayload as unknown as Record<string, unknown>, roomId);
    });

    if (createdRoom) {
      return { ok: true, room: createdRoom };
    }
    return { ok: false, error: 'ผู้เล่นคนนี้ได้เริ่มดวลกับคนอื่นไปแล้ว' };
  } catch (err) {
    if (err instanceof Error && err.message === 'PLAYER_GONE') {
      return { ok: false, error: 'ผู้เล่นคนนี้ได้จับคู่ไปแล้ว หรือออกจากคิวแล้ว' };
    }
    if (err instanceof Error && err.message === 'SELF_CHALLENGE') {
      return { ok: false, error: 'ไม่สามารถท้าดวลกับตัวเองได้' };
    }
    try {
      handleFirestoreError(err, OperationType.WRITE, `${BATTLE_QUEUE_COLLECTION}/${safeTargetQueueId}`);
    } catch {
      // handled below
    }
    return { ok: false, error: 'ไม่สามารถเชื่อมต่อระบบจับคู่ได้ กรุณาลองใหม่' };
  }
}

/**
 * Start random matchmaking against real online players only.
 * If another real player is already waiting, pairs immediately via atomic transaction.
 * Otherwise, joins the live queue and waits for another real player.
 */
export async function startRandomMatchmakingFirestore(
  user: UserProfile
): Promise<
  | { ok: true; matched: true; room: BattleRoomState }
  | { ok: true; matched: false; queueId: string }
  | { ok: false; error: string }
> {
  const safeUserId = sanitizeDocId(user.id);

  try {
    // 1. Look for a real waiting opponent currently in battle_queue
    const q = query(
      collection(db, BATTLE_QUEUE_COLLECTION),
      orderBy('lastActive', 'desc'),
      limit(15)
    );
    const snap = await getDocs(q);
    const now = Date.now();
    const candidates: string[] = [];

    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (
        d.status === 'waiting' &&
        String(d.userId || '') !== safeUserId &&
        now - Number(d.lastActive || 0) <= QUEUE_TTL_MS
      ) {
        candidates.push(docSnap.id);
      }
    });

    // Try atomically pairing with the freshest available real player
    for (const candidateQueueId of candidates) {
      const res = await challengeWaitingPlayerFirestore(candidateQueueId, user);
      if (res.ok && res.room) {
        return { ok: true, matched: true, room: res.room };
      }
    }

    // 2. No real opponent waiting right now -> enqueue ourselves cleanly
    const queueId = sanitizeDocId(`q_${safeUserId.slice(-12)}_${Date.now()}`);
    await setDoc(doc(db, BATTLE_QUEUE_COLLECTION, queueId), {
      queueId,
      userId: safeUserId,
      name: (user.name || 'ผู้เล่น').trim().slice(0, 40) || 'ผู้เล่น',
      avatar: (user.avatar || 'flask').trim().slice(0, 64) || 'flask',
      level: Math.max(1, Math.min(9999, Math.round(user.level || 1))),
      status: 'waiting',
      matchedRoomId: '',
      waitingSince: now,
      lastActive: now
    });

    return { ok: true, matched: false, queueId };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, BATTLE_QUEUE_COLLECTION);
    } catch {
      // handled below
    }
    return { ok: false, error: 'ไม่สามารถเข้าสู่คิวจับคู่ออนไลน์ได้ กรุณาลองใหม่' };
  }
}

export async function refreshQueueHeartbeatFirestore(queueId: string): Promise<void> {
  const safeId = sanitizeDocId(queueId);
  try {
    await updateDoc(doc(db, BATTLE_QUEUE_COLLECTION, safeId), {
      lastActive: Date.now()
    });
  } catch {
    // Queue entry may already be matched or deleted
  }
}

export async function cancelQueueEntryFirestore(queueId: string): Promise<void> {
  const safeId = sanitizeDocId(queueId);
  try {
    await deleteDoc(doc(db, BATTLE_QUEUE_COLLECTION, safeId));
  } catch {
    // ignore if already removed
  }
}

/**
 * Listen to our own queue entry so the instant another real player claims us,
 * we receive matchedRoomId and enter the live match immediately (~100-250ms).
 */
export function subscribeToQueueMatch(
  queueId: string,
  onMatched: (roomId: string) => void
): () => void {
  const safeId = sanitizeDocId(queueId);
  return onSnapshot(
    doc(db, BATTLE_QUEUE_COLLECTION, safeId),
    (docSnap) => {
      if (!docSnap.exists()) return;
      const d = docSnap.data();
      if (d.status === 'matched' && typeof d.matchedRoomId === 'string' && d.matchedRoomId.length > 0) {
        const targetRoomId = d.matchedRoomId;
        // Clean up our matched queue doc in background
        deleteDoc(doc(db, BATTLE_QUEUE_COLLECTION, safeId)).catch(() => {});
        onMatched(targetRoomId);
      }
    },
    (err) => {
      console.warn('subscribeToQueueMatch error:', err);
    }
  );
}

/**
 * Create a 4-character private battle room code so friends can duel directly on GitHub Pages.
 */
export async function createPrivateBattleRoomFirestore(
  user: UserProfile
): Promise<{ ok: boolean; roomId?: string; roomCode?: string; error?: string }> {
  const safeHostId = sanitizeDocId(user.id);

  for (let attempt = 0; attempt < 4; attempt++) {
    const roomCode = generateRoomCode();
    const roomId = `code_${roomCode}`;
    const now = Date.now();

    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, BATTLE_ROOMS_COLLECTION, roomId);
        const snap = await tx.get(ref);
        if (snap.exists()) {
          const existingData = snap.data();
          const isStale = now - Number(existingData.updatedAt || 0) > ACTIVE_ROOM_TTL_MS;
          if (!isStale && existingData.status !== 'ended') {
            throw new Error('CODE_COLLISION');
          }
        }

        const hostPlayer = makeBattlePlayer({
          id: safeHostId,
          name: user.name,
          avatar: user.avatar,
          level: user.level
        });

        tx.set(ref, {
          roomId,
          status: 'waiting',
          isPvP: true,
          roomCode,
          hostId: safeHostId,
          players: {
            [hostPlayer.id]: hostPlayer
          },
          questions: [],
          startTime: 0,
          winnerId: '',
          opponentLeft: false,
          updatedAt: now
        });
      });

      return { ok: true, roomId, roomCode };
    } catch (err) {
      if (err instanceof Error && err.message === 'CODE_COLLISION') {
        continue;
      }
      try {
        handleFirestoreError(err, OperationType.CREATE, `${BATTLE_ROOMS_COLLECTION}/${roomId}`);
      } catch {
        // handled below
      }
      return { ok: false, error: 'ไม่สามารถสร้างห้องส่วนตัวได้ กรุณาลองใหม่' };
    }
  }

  return { ok: false, error: 'ไม่สามารถสุ่มรหัสห้องได้ กรุณาลองอีกครั้ง' };
}

/**
 * Join a friend's 4-character private battle room atomically and start the match.
 */
export async function joinPrivateBattleRoomFirestore(
  roomCode: string,
  user: UserProfile
): Promise<{ ok: boolean; room?: BattleRoomState; error?: string }> {
  const cleanedCode = roomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (cleanedCode.length < 4) {
    return { ok: false, error: 'กรุณากรอกรหัสห้อง 4 ตัวอักษร' };
  }

  const roomId = `code_${cleanedCode}`;
  const safeJoinerId = sanitizeDocId(user.id);
  const questions = generateDuelQuestions(5);

  try {
    let joinedRoom: BattleRoomState | null = null;

    await runTransaction(db, async (tx) => {
      const ref = doc(db, BATTLE_ROOMS_COLLECTION, roomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('ROOM_NOT_FOUND');
      }

      const d = snap.data();
      if (d.status !== 'waiting') {
        throw new Error('ROOM_FULL');
      }
      if (String(d.hostId || '') === safeJoinerId) {
        throw new Error('SELF_JOIN');
      }

      const existingPlayers = (d.players as Record<string, BattlePlayer>) || {};
      if (Object.keys(existingPlayers).length >= 2) {
        throw new Error('ROOM_FULL');
      }

      const now = Date.now();
      const joinerPlayer = makeBattlePlayer({
        id: safeJoinerId,
        name: user.name,
        avatar: user.avatar,
        level: user.level
      });

      const mergedPlayers: Record<string, BattlePlayer> = {
        ...existingPlayers,
        [joinerPlayer.id]: joinerPlayer
      };

      tx.update(ref, {
        status: 'playing',
        players: mergedPlayers,
        questions,
        startTime: now,
        updatedAt: now
      });

      joinedRoom = {
        roomId,
        status: 'playing',
        players: mergedPlayers,
        questions,
        startTime: now,
        winnerId: null,
        isPvP: true,
        roomCode: cleanedCode,
        opponentLeft: false
      };
    });

    if (joinedRoom) {
      return { ok: true, room: joinedRoom };
    }
    return { ok: false, error: 'ไม่สามารถเข้าร่วมห้องนี้ได้' };
  } catch (err) {
    if (err instanceof Error && err.message === 'ROOM_NOT_FOUND') {
      return { ok: false, error: `ไม่พบห้องรหัส "${cleanedCode}" กรุณาตรวจสอบรหัสอีกครั้ง` };
    }
    if (err instanceof Error && err.message === 'ROOM_FULL') {
      return { ok: false, error: 'ห้องนี้เริ่มเกมไปแล้วหรือเต็มแล้ว' };
    }
    if (err instanceof Error && err.message === 'SELF_JOIN') {
      return { ok: false, error: 'คุณเป็นเจ้าของห้องนี้อยู่แล้ว ส่งรหัสให้เพื่อนเข้าได้เลย' };
    }
    try {
      handleFirestoreError(err, OperationType.UPDATE, `${BATTLE_ROOMS_COLLECTION}/${roomId}`);
    } catch {
      // handled below
    }
    return { ok: false, error: 'เกิดข้อผิดพลาดในการเข้าห้อง กรุณาลองใหม่' };
  }
}

export async function deleteWaitingPrivateRoomFirestore(roomId: string): Promise<void> {
  const safeId = sanitizeDocId(roomId);
  try {
    await deleteDoc(doc(db, BATTLE_ROOMS_COLLECTION, safeId));
  } catch {
    // ignore if already started or deleted
  }
}

/**
 * Subscribe to real-time battle room updates (scores, combo, progress, match end).
 */
export function subscribeToBattleRoom(
  roomId: string,
  onUpdate: (room: BattleRoomState) => void
): () => void {
  const safeId = sanitizeDocId(roomId);
  return onSnapshot(
    doc(db, BATTLE_ROOMS_COLLECTION, safeId),
    (docSnap) => {
      if (!docSnap.exists()) return;
      onUpdate(parseBattleRoomDoc(docSnap.data() as Record<string, unknown>, safeId));
    },
    (err) => {
      console.warn('subscribeToBattleRoom error:', err);
    }
  );
}

/**
 * Atomically record a player's answer in the battle room via Firestore transaction.
 * Automatically finalizes the match and computes winnerId when both players finish.
 */
export async function submitBattleAnswerFirestore(
  roomId: string,
  playerId: string,
  questionIndex: number,
  isCorrect: boolean,
  timeSpentSec: number
): Promise<void> {
  const safeRoomId = sanitizeDocId(roomId);
  const safePlayerId = sanitizeDocId(playerId);

  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, BATTLE_ROOMS_COLLECTION, safeRoomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;

      const d = snap.data();
      if (d.status !== 'playing') return;

      const players: Record<string, BattlePlayer> = { ...((d.players as Record<string, BattlePlayer>) || {}) };
      const player = players[safePlayerId];
      if (!player) return;

      const totalQ = Array.isArray(d.questions) ? d.questions.length : 5;
      const nextCombo = isCorrect ? (player.combo || 0) + 1 : 0;
      const speedBonus = isCorrect ? Math.max(0, Math.min(50, Math.round((15 - Math.min(15, Math.max(0, timeSpentSec))) * 3))) : 0;
      const comboBonus = isCorrect && nextCombo >= 2 ? nextCombo * 15 : 0;
      const gained = isCorrect ? 100 + speedBonus + comboBonus : 0;
      const nextIndex = Math.max(player.currentQuestionIndex || 0, questionIndex + 1);
      const finished = nextIndex >= totalQ;

      players[safePlayerId] = {
        ...player,
        score: (player.score || 0) + gained,
        combo: nextCombo,
        currentQuestionIndex: nextIndex,
        finished
      };

      const allPlayers = Object.values(players);
      const everyoneFinished = allPlayers.length >= 2 && allPlayers.every((p) => p.finished);

      let nextStatus: 'playing' | 'ended' = 'playing';
      let winnerId = '';

      if (everyoneFinished) {
        nextStatus = 'ended';
        const sorted = [...allPlayers].sort((a, b) => b.score - a.score);
        if (sorted.length >= 2 && sorted[0].score === sorted[1].score) {
          winnerId = 'draw';
        } else {
          winnerId = sorted[0]?.id || 'draw';
        }
      }

      tx.update(ref, {
        players,
        status: nextStatus,
        winnerId,
        updatedAt: Date.now()
      });
    });
  } catch (err) {
    console.warn('submitBattleAnswerFirestore error:', err);
  }
}

/**
 * Mark that a player left an active battle room early so the opponent wins immediately.
 */
export async function leaveBattleRoomFirestore(roomId: string, leavingPlayerId: string): Promise<void> {
  const safeRoomId = sanitizeDocId(roomId);
  const safeLeavingId = sanitizeDocId(leavingPlayerId);

  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, BATTLE_ROOMS_COLLECTION, safeRoomId);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;

      const d = snap.data();
      if (d.status === 'waiting') {
        tx.delete(ref);
        return;
      }
      if (d.status !== 'playing') return;

      const players: Record<string, BattlePlayer> = { ...((d.players as Record<string, BattlePlayer>) || {}) };
      if (players[safeLeavingId]) {
        players[safeLeavingId] = {
          ...players[safeLeavingId],
          disconnected: true,
          finished: true
        };
      }

      const remainingId = Object.keys(players).find((id) => id !== safeLeavingId) || 'draw';
      tx.update(ref, {
        status: 'ended',
        winnerId: remainingId,
        opponentLeft: true,
        players,
        updatedAt: Date.now()
      });
    });
  } catch {
    // ignore if match already ended
  }
}
