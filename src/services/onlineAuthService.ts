import {
  doc,
  getDoc,
  setDoc,
  runTransaction
} from 'firebase/firestore';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User as FirebaseUser
} from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { UserProfile } from '../types';

export interface OnlineAuthResult {
  ok: boolean;
  error?: string;
  user?: UserProfile;
  isAdmin?: boolean;
  adminProof?: string;
}

export interface OnlineUsernameCheckResult {
  available: boolean;
  reason?: string;
}

export interface AdminLoginResult {
  ok: boolean;
  error?: string;
  adminProof?: string;
  user?: UserProfile;
}

const PLAYERS_COLLECTION = 'players';
const USERNAMES_COLLECTION = 'usernames';
const CREDENTIALS_COLLECTION = 'account_credentials';
const SCORE_EVENTS_COLLECTION = 'score_events';

// Strict single-owner Admin identity: ONLY verified Firebase Google Auth for this exact email
export const ADMIN_GOOGLE_EMAIL = 'xox89m97@gmail.com';
export const ADMIN_PLAYER_ID = 'admin_xox89m';
export const ADMIN_USERNAME_EXACT = 'XOX89m';

/**
 * Strictly verify that the live Firebase Auth user is signed in via Google with a verified
 * email matching the sole owner admin email (`xox89m97@gmail.com`).
 * Any other email, unverified email, guest, or password account ALWAYS returns false.
 */
export function isVerifiedFirebaseAdmin(fbUser: FirebaseUser | null | undefined): boolean {
  if (!fbUser) return false;
  const verifiedEmail = normalizeEmail(fbUser.email || '');
  const hasGoogleProvider = Array.isArray(fbUser.providerData)
    ? fbUser.providerData.some((p) => p?.providerId === 'google.com')
    : false;
  return fbUser.emailVerified === true && hasGoogleProvider && verifiedEmail === ADMIN_GOOGLE_EMAIL;
}

const REMOVED_BOT_NAMES = new Set([
  'บอส3/1',
  'บอส',
  'น้องนุ่น ม.3/1',
  'น้องอิ่มใจ ม.3/1',
  'แทนคุณ เคมี',
  'ฟ้าใส สายวิทย์'
]);

export function normalizeUsername(raw: string): string {
  return (raw || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeEmail(raw: string): string {
  return (raw || '').trim().toLowerCase();
}

export function isValidEmailFormat(raw: string): boolean {
  const clean = normalizeEmail(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean) && clean.length <= 120;
}

export function sanitizeDocId(raw: string, fallback = 'player'): string {
  const cleaned = (raw || fallback).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned || fallback;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function fallbackHexHash(input: string, length = 32): string {
  const bytes = new TextEncoder().encode(input);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (b + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (b * 31 + 7), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ ((b << 3) ^ i), 0x27d4eb2f) >>> 0;
  }
  const combined =
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0');
  return (combined + combined).slice(0, length);
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return bytesToHex(new Uint8Array(digest));
  }
  return fallbackHexHash(input, 64);
}

/**
 * Deterministic 32-char lowercase hex key from normalized username.
 */
export async function computeUsernameKey(username: string): Promise<string> {
  const norm = normalizeUsername(username);
  return (await sha256Hex(norm)).slice(0, 32);
}

/**
 * Deterministic 32-char lowercase hex key from normalized email (keeps raw email out of public docs).
 */
export async function computeEmailKey(email: string): Promise<string> {
  const norm = normalizeEmail(email);
  return (await sha256Hex(`email:${norm}`)).slice(0, 32);
}

function generateSaltHex(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    return bytesToHex(buf);
  }
  return fallbackHexHash(`salt:${Date.now()}:${Math.random()}`, 32);
}

async function derivePasswordHash(
  password: string,
  saltHex: string,
  iterations = 100000
): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const saltBytes = hexToBytes(saltHex);
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBytes.buffer as ArrayBuffer,
        iterations,
        hash: 'SHA-256'
      },
      keyMaterial,
      256
    );
    return bytesToHex(new Uint8Array(derivedBits));
  }
  return fallbackHexHash(`pbkdf2:${saltHex}:${password}`, 64);
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Admin access is restricted exclusively to verified Google Sign-In with the sole owner email.
 */
export async function verifyAdminCredentials(
  _username: string,
  _password: string
): Promise<AdminLoginResult> {
  return {
    ok: false,
    error: 'สิทธิ์แอดมินเปิดใช้งานเฉพาะบัญชี Google ของเจ้าของระบบเท่านั้น'
  };
}

function validateUsernameText(raw: string, allowAdminAccount = false): string | null {
  const trimmed = (raw || '').trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2 || trimmed.length > 24) {
    return 'ชื่อผู้ใช้ต้องมีความยาว 2–24 ตัวอักษร';
  }
  const norm = normalizeUsername(trimmed);
  if (!allowAdminAccount && norm === normalizeUsername(ADMIN_USERNAME_EXACT)) {
    return 'ชื่อผู้ใช้นี้สงวนไว้สำหรับผู้ดูแลระบบ กรุณาตั้งชื่ออื่น';
  }
  if (REMOVED_BOT_NAMES.has(norm) || norm.includes('บอส3/1')) {
    return 'ไม่สามารถใช้ชื่อนี้ได้ กรุณาตั้งชื่ออื่น';
  }
  return null;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function buildPlayerDocPayload(profile: UserProfile, nameKey: string) {
  const safeId = sanitizeDocId(profile.id, `player_${Date.now()}`);
  const safeName = (profile.name || 'นักทดลองเคมี').trim().replace(/\s+/g, ' ').slice(0, 40) || 'นักทดลองเคมี';
  const safeAvatar = (typeof profile.avatar === 'string' && profile.avatar.trim() ? profile.avatar.trim() : 'flask').slice(0, 64);
  const totalPoints = clamp(profile.totalPoints || 0, 0, 10000000);
  const level = clamp(Math.max(profile.level || 1, Math.floor(totalPoints / 500) + 1), 1, 9999);
  const unlockedAchievements = Array.isArray(profile.unlockedAchievements)
    ? Array.from(new Set(profile.unlockedAchievements.filter((a): a is string => typeof a === 'string' && a.length > 0))).slice(0, 50)
    : [];
  const modesPlayed = Array.isArray(profile.modesPlayed)
    ? Array.from(new Set(profile.modesPlayed.filter((m): m is string => typeof m === 'string' && m.length > 0))).slice(0, 20)
    : [];

  return {
    id: safeId,
    name: safeName,
    nameKey,
    avatar: safeAvatar,
    totalPoints,
    level,
    gamesPlayed: clamp(profile.gamesPlayed || 0, 0, 1000000),
    wins: clamp(profile.wins || 0, 0, 1000000),
    highestCombo: clamp(profile.highestCombo || 0, 0, 10000),
    accuracy: clamp(profile.accuracy ?? 0, 0, 100),
    totalAnswered: clamp(profile.totalAnswered ?? 0, 0, 1000000),
    isGuest: Boolean(profile.isGuest),
    hasPassword: Boolean(profile.hasPassword),
    unlockedAchievements,
    modesPlayed,
    updatedAt: Date.now()
  };
}

function docToUserProfile(data: Record<string, unknown>, fallbackId: string): UserProfile {
  const totalPoints = typeof data.totalPoints === 'number' ? data.totalPoints : 0;
  return {
    id: typeof data.id === 'string' ? data.id : fallbackId,
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'นักทดลองเคมี',
    avatar: typeof data.avatar === 'string' && data.avatar.trim() ? data.avatar.trim() : 'flask',
    totalPoints,
    level: typeof data.level === 'number' ? Math.max(1, data.level) : Math.max(1, Math.floor(totalPoints / 500) + 1),
    gamesPlayed: typeof data.gamesPlayed === 'number' ? data.gamesPlayed : 0,
    wins: typeof data.wins === 'number' ? data.wins : 0,
    highestCombo: typeof data.highestCombo === 'number' ? data.highestCombo : 0,
    accuracy: typeof data.accuracy === 'number' ? data.accuracy : 0,
    totalAnswered: typeof data.totalAnswered === 'number' ? data.totalAnswered : 0,
    isGuest: typeof data.isGuest === 'boolean' ? data.isGuest : false,
    hasPassword: Boolean(data.hasPassword),
    unlockedAchievements: Array.isArray(data.unlockedAchievements) ? (data.unlockedAchievements as string[]) : [],
    modesPlayed: Array.isArray(data.modesPlayed) ? (data.modesPlayed as string[]) : []
  };
}

/**
 * Check globally in Firestore whether a username is available.
 */
export async function checkUsernameAvailabilityFirestore(
  username: string,
  excludePlayerId?: string
): Promise<OnlineUsernameCheckResult> {
  const validationErr = validateUsernameText(username);
  if (validationErr) {
    return { available: false, reason: validationErr };
  }

  try {
    const key = await computeUsernameKey(username);
    const snap = await getDoc(doc(db, USERNAMES_COLLECTION, key));
    if (!snap.exists()) {
      return { available: true };
    }
    const data = snap.data();
    const safeExclude = excludePlayerId ? sanitizeDocId(excludePlayerId) : '';
    if (safeExclude && data.playerId === safeExclude) {
      return { available: true };
    }
    return { available: false, reason: 'ชื่อผู้ใช้นี้มีคนใช้แล้ว กรุณาตั้งชื่ออื่น' };
  } catch (err) {
    console.warn('checkUsernameAvailabilityFirestore failed:', err);
    return { available: true };
  }
}

/**
 * Sync returning user with Firestore on app mount to pull latest cloud score/achievements.
 */
export async function hydratePlayerFromFirestore(localUser: UserProfile): Promise<UserProfile | null> {
  const safeId = sanitizeDocId(localUser.id);
  try {
    const snap = await getDoc(doc(db, PLAYERS_COLLECTION, safeId));
    if (!snap.exists()) return null;
    const cloud = docToUserProfile(snap.data() as Record<string, unknown>, safeId);
    return {
      ...localUser,
      ...cloud,
      email: localUser.email,
      totalPoints: Math.max(localUser.totalPoints, cloud.totalPoints),
      level: Math.max(localUser.level, cloud.level),
      gamesPlayed: Math.max(localUser.gamesPlayed, cloud.gamesPlayed),
      wins: Math.max(localUser.wins, cloud.wins),
      highestCombo: Math.max(localUser.highestCombo, cloud.highestCombo),
      unlockedAchievements: Array.from(
        new Set([...(localUser.unlockedAchievements || []), ...(cloud.unlockedAchievements || [])])
      ),
      modesPlayed: Array.from(
        new Set([...(localUser.modesPlayed || []), ...(cloud.modesPlayed || [])])
      )
    };
  } catch (err) {
    console.warn('hydratePlayerFromFirestore failed:', err);
    return null;
  }
}

/**
 * Register a unique username + optional/recommended email with PBKDF2-salted password directly in Firestore.
 * Keeps raw email out of public leaderboard documents (PII isolation).
 */
export async function registerAccountFirestore(
  username: string,
  password: string,
  avatar: string,
  currentUser: UserProfile,
  email?: string
): Promise<OnlineAuthResult> {
  const cleanName = (username || '').trim().replace(/\s+/g, ' ');
  const validationErr = validateUsernameText(cleanName);
  if (validationErr) {
    return { ok: false, error: validationErr };
  }
  const cleanEmail = normalizeEmail(email || '');
  if (cleanEmail && !isValidEmailFormat(cleanEmail)) {
    return { ok: false, error: 'รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง' };
  }
  if (cleanEmail && cleanEmail === ADMIN_GOOGLE_EMAIL) {
    return {
      ok: false,
      error: 'อีเมลนี้สงวนไว้สำหรับผู้ดูแลระบบ กรุณาเข้าสู่ระบบผ่านปุ่ม Google'
    };
  }
  if (typeof password !== 'string' || password.length < 4 || password.length > 64) {
    return { ok: false, error: 'รหัสผ่านต้องมีความยาว 4–64 ตัวอักษร' };
  }

  try {
    const nameKey = await computeUsernameKey(cleanName);
    const emailKey = cleanEmail ? await computeEmailKey(cleanEmail) : null;
    const salt = generateSaltHex();
    const passwordHash = await derivePasswordHash(password, salt);

    const oldPlayerId = sanitizeDocId(currentUser.id);
    const oldNameKey = await computeUsernameKey(currentUser.name);
    const isMigratingGuest = Boolean(currentUser.isGuest && !currentUser.hasPassword);
    const newPlayerId = isMigratingGuest
      ? sanitizeDocId(`member_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
      : oldPlayerId;

    const newProfile: UserProfile = {
      ...currentUser,
      id: newPlayerId,
      name: cleanName,
      email: cleanEmail || currentUser.email,
      avatar: avatar || currentUser.avatar || 'flask',
      isGuest: false,
      hasPassword: true
    };
    const playerPayload = buildPlayerDocPayload(newProfile, nameKey);
    const now = Date.now();

    await runTransaction(db, async (tx) => {
      const unameRef = doc(db, USERNAMES_COLLECTION, nameKey);
      const credRef = doc(db, CREDENTIALS_COLLECTION, nameKey);
      const emailUnameRef = emailKey ? doc(db, USERNAMES_COLLECTION, emailKey) : null;
      const emailCredRef = emailKey ? doc(db, CREDENTIALS_COLLECTION, emailKey) : null;
      const newPlayerRef = doc(db, PLAYERS_COLLECTION, newPlayerId);
      const oldPlayerRef = isMigratingGuest ? doc(db, PLAYERS_COLLECTION, oldPlayerId) : null;
      const oldUnameRef =
        isMigratingGuest && oldNameKey !== nameKey ? doc(db, USERNAMES_COLLECTION, oldNameKey) : null;

      const [unameSnap, credSnap, emailUnameSnap, emailCredSnap, oldPlayerSnap, oldUnameSnap] = await Promise.all([
        tx.get(unameRef),
        tx.get(credRef),
        emailUnameRef ? tx.get(emailUnameRef) : Promise.resolve(null),
        emailCredRef ? tx.get(emailCredRef) : Promise.resolve(null),
        oldPlayerRef ? tx.get(oldPlayerRef) : Promise.resolve(null),
        oldUnameRef ? tx.get(oldUnameRef) : Promise.resolve(null)
      ]);

      if (unameSnap.exists()) {
        const ownerId = unameSnap.data().playerId;
        if (ownerId !== oldPlayerId && ownerId !== newPlayerId) {
          throw new Error('USERNAME_TAKEN');
        }
      }
      if (credSnap.exists()) {
        throw new Error('USERNAME_TAKEN');
      }
      if (emailUnameSnap?.exists() && emailUnameSnap.data().playerId !== oldPlayerId && emailUnameSnap.data().playerId !== newPlayerId) {
        throw new Error('EMAIL_TAKEN');
      }
      if (emailCredSnap?.exists()) {
        throw new Error('EMAIL_TAKEN');
      }

      tx.set(unameRef, {
        playerId: newPlayerId,
        displayName: cleanName,
        hasPassword: true,
        updatedAt: now
      });

      tx.set(credRef, {
        playerId: newPlayerId,
        salt,
        passwordHash,
        updatedAt: now
      });

      if (emailUnameRef && emailCredRef) {
        tx.set(emailUnameRef, {
          playerId: newPlayerId,
          displayName: cleanName,
          hasPassword: true,
          updatedAt: now
        });
        tx.set(emailCredRef, {
          playerId: newPlayerId,
          salt,
          passwordHash,
          updatedAt: now
        });
      }

      tx.set(newPlayerRef, playerPayload);

      if (oldPlayerRef && oldPlayerSnap?.exists() && oldPlayerSnap.data().isGuest === true && !oldPlayerSnap.data().hasPassword) {
        tx.delete(oldPlayerRef);
      }
      if (oldUnameRef && oldUnameSnap?.exists() && oldUnameSnap.data().playerId === oldPlayerId && !oldUnameSnap.data().hasPassword) {
        tx.delete(oldUnameRef);
      }
    });

    return {
      ok: true,
      user: {
        ...newProfile,
        ...playerPayload,
        email: cleanEmail || currentUser.email
      }
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'USERNAME_TAKEN') {
      return { ok: false, error: 'ชื่อผู้ใช้นี้มีคนใช้แล้ว กรุณาตั้งชื่ออื่น' };
    }
    if (err instanceof Error && err.message === 'EMAIL_TAKEN') {
      return { ok: false, error: 'อีเมลนี้ถูกใช้สมัครบัญชีแล้ว กรุณาเข้าสู่ระบบด้วยอีเมลนี้' };
    }
    try {
      handleFirestoreError(err, OperationType.WRITE, `${PLAYERS_COLLECTION}/register`);
    } catch {
      // handled below
    }
    return { ok: false, error: 'ไม่สามารถเชื่อมต่อระบบออนไลน์เพื่อสร้างบัญชีได้ กรุณาลองใหม่อีกครั้ง' };
  }
}

/**
 * Login with either Email OR Username + Password directly via Firestore.
 */
export async function loginAccountFirestore(
  identifier: string,
  password: string
): Promise<OnlineAuthResult> {
  const rawInput = (identifier || '').trim();
  if (!rawInput || !password) {
    return { ok: false, error: 'กรุณากรอกอีเมลหรือชื่อผู้ใช้ และรหัสผ่านให้ครบถ้วน' };
  }

  // Admin access is strictly via verified Google Sign-In only (never via password login)
  if (
    normalizeUsername(rawInput) === normalizeUsername(ADMIN_USERNAME_EXACT) ||
    normalizeEmail(rawInput) === ADMIN_GOOGLE_EMAIL
  ) {
    return {
      ok: false,
      error: 'บัญชีผู้ดูแลระบบเข้าสู่ระบบผ่านปุ่ม Google เท่านั้น'
    };
  }

  try {
    const looksLikeEmail = rawInput.includes('@');
    const primaryKey = looksLikeEmail
      ? await computeEmailKey(rawInput)
      : await computeUsernameKey(rawInput);

    let credSnap = await getDoc(doc(db, CREDENTIALS_COLLECTION, primaryKey));

    // Fallback check if user entered email as username or vice versa
    if (!credSnap.exists() && looksLikeEmail) {
      const altKey = await computeUsernameKey(rawInput);
      credSnap = await getDoc(doc(db, CREDENTIALS_COLLECTION, altKey));
    }

    if (!credSnap.exists()) {
      return { ok: false, error: 'ไม่พบบัญชีจากอีเมลหรือชื่อผู้ใช้นี้ กรุณาตรวจสอบอีกครั้ง' };
    }

    const cred = credSnap.data();
    const expectedHash = typeof cred.passwordHash === 'string' ? cred.passwordHash : '';
    const salt = typeof cred.salt === 'string' ? cred.salt : '';
    const playerId = typeof cred.playerId === 'string' ? cred.playerId : '';

    if (!expectedHash || !salt || !playerId) {
      return { ok: false, error: 'ข้อมูลบัญชีไม่สมบูรณ์ กรุณาลองใหม่อีกครั้ง' };
    }

    const candidateHash = await derivePasswordHash(password, salt);
    if (!timingSafeEqualHex(candidateHash, expectedHash)) {
      return { ok: false, error: 'รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง' };
    }

    const playerSnap = await getDoc(doc(db, PLAYERS_COLLECTION, playerId));
    if (!playerSnap.exists()) {
      return { ok: false, error: 'ไม่พบข้อมูลโปรไฟล์ของบัญชีนี้' };
    }

    const restored = docToUserProfile(playerSnap.data() as Record<string, unknown>, playerId);
    return {
      ok: true,
      user: {
        ...restored,
        email: looksLikeEmail ? normalizeEmail(rawInput) : undefined,
        isGuest: false,
        hasPassword: true
      }
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, `${CREDENTIALS_COLLECTION}/login`);
    } catch {
      // handled below
    }
    return { ok: false, error: 'ไม่สามารถเชื่อมต่อระบบออนไลน์เพื่อเข้าสู่ระบบได้ กรุณาลองใหม่' };
  }
}

/**
 * Hydrate or create a Firestore player profile for a verified Firebase Authentication Google user.
 */
export async function hydrateOrCreateGoogleUserFirestore(
  fbUser: FirebaseUser,
  currentUser: UserProfile
): Promise<OnlineAuthResult> {
  const uid = sanitizeDocId(`google_${fbUser.uid}`);
  const email = normalizeEmail(fbUser.email || '');
  const adminVerified = isVerifiedFirebaseAdmin(fbUser);
  const photoUrl = fbUser.photoURL || undefined;
  const rawDisplay = (fbUser.displayName || email.split('@')[0] || 'นักเคมี')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 24);
  const fallbackName = rawDisplay.length >= 2 ? rawDisplay : `นักเคมี_${uid.slice(-4)}`;

  try {
    const existingSnap = await getDoc(doc(db, PLAYERS_COLLECTION, uid));
    if (existingSnap.exists()) {
      const restored = docToUserProfile(existingSnap.data() as Record<string, unknown>, uid);
      return {
        ok: true,
        isAdmin: adminVerified,
        user: {
          ...restored,
          email: email || undefined,
          photoUrl,
          authProvider: 'google',
          isGuest: false
        }
      };
    }

    // Create new linked player profile preserving guest points earned prior to login
    let chosenName = fallbackName;
    if (normalizeUsername(chosenName) === normalizeUsername(ADMIN_USERNAME_EXACT)) {
      chosenName = `Player_${uid.slice(-4)}`;
    }
    let nameKey = await computeUsernameKey(chosenName);
    const unameRef = doc(db, USERNAMES_COLLECTION, nameKey);
    const unameSnap = await getDoc(unameRef);
    let canReserveName = !unameSnap.exists() || unameSnap.data().playerId === uid;

    if (!canReserveName) {
      chosenName = `${chosenName.slice(0, 17)}_${uid.slice(-5)}`;
      nameKey = await computeUsernameKey(chosenName);
      const retrySnap = await getDoc(doc(db, USERNAMES_COLLECTION, nameKey));
      canReserveName = !retrySnap.exists() || retrySnap.data().playerId === uid;
    }

    const newProfile: UserProfile = {
      ...currentUser,
      id: uid,
      name: chosenName,
      email: email || undefined,
      photoUrl,
      authProvider: 'google',
      avatar: currentUser.avatar || 'atom',
      isGuest: false,
      hasPassword: false
    };
    const payload = buildPlayerDocPayload(newProfile, nameKey);
    await setDoc(doc(db, PLAYERS_COLLECTION, uid), payload);

    if (canReserveName) {
      try {
        await setDoc(doc(db, USERNAMES_COLLECTION, nameKey), {
          playerId: uid,
          displayName: chosenName,
          hasPassword: false,
          updatedAt: Date.now()
        });
      } catch {
        // Non-blocking: player profile is already saved
      }
    }

    return {
      ok: true,
      isAdmin: adminVerified,
      user: {
        ...newProfile,
        ...payload,
        email: email || undefined,
        photoUrl,
        authProvider: 'google',
        isGuest: false
      }
    };
  } catch (err) {
    console.warn('Firestore Google profile sync fallback:', err);
    return {
      ok: true,
      isAdmin: adminVerified,
      user: {
        ...currentUser,
        id: uid,
        name: fallbackName,
        email: email || undefined,
        photoUrl,
        authProvider: 'google',
        isGuest: false,
        hasPassword: false
      }
    };
  }
}

/**
 * Real Google Sign-In via Firebase Authentication popup (`signInWithPopup`).
 */
export async function signInWithGoogleEmailFirestore(
  currentUser: UserProfile
): Promise<OnlineAuthResult> {
  try {
    const provider = new GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');
    provider.setCustomParameters({ prompt: 'select_account' });

    const credential = await signInWithPopup(auth, provider);
    return await hydrateOrCreateGoogleUserFirestore(credential.user, currentUser);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    console.error('Firebase Google Sign-In error:', code, err);

    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, error: 'คุณปิดหน้าต่างเลือกบัญชี Google ก่อนเข้าสู่ระบบสำเร็จ' };
    }
    if (code === 'auth/popup-blocked') {
      return {
        ok: false,
        error: 'เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป Google กรุณาอนุญาตป๊อปอัปของเว็บนี้แล้วกดลองใหม่อีกครั้ง'
      };
    }
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return {
        ok: false,
        error: `โดเมน "${host}" ยังไม่ได้รับอนุญาตใน Firebase Authentication (กรุณาเพิ่มใน Authorized domains)`
      };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        ok: false,
        error: 'ยังไม่ได้เปิดใช้งานผู้ให้บริการ Google ใน Firebase Authentication Console'
      };
    }
    if (code === 'auth/network-request-failed') {
      return {
        ok: false,
        error: 'การเชื่อมต่ออินเทอร์เน็ตขัดข้อง ไม่สามารถติดต่อเซิร์ฟเวอร์ Google ได้'
      };
    }
    return {
      ok: false,
      error: `ไม่สามารถเข้าสู่ระบบด้วย Google ได้ (${code || 'unknown'}) กรุณาลองใหม่อีกครั้ง`
    };
  }
}

/**
 * Sign out from Firebase Authentication session cleanly.
 */
export async function signOutFirebaseAuth(): Promise<void> {
  try {
    if (auth.currentUser) {
      await signOut(auth);
    }
  } catch (err) {
    console.warn('Firebase signOut error:', err);
  }
}

/**
 * Change password on an existing password-protected account (updates both username & email keys if linked).
 */
export async function changePasswordFirestore(
  currentUser: UserProfile,
  newPassword: string,
  currentPassword?: string
): Promise<OnlineAuthResult> {
  if (typeof newPassword !== 'string' || newPassword.length < 4 || newPassword.length > 64) {
    return { ok: false, error: 'รหัสผ่านใหม่ต้องมีความยาว 4–64 ตัวอักษร' };
  }

  if (!currentUser.hasPassword) {
    return registerAccountFirestore(
      currentUser.name,
      newPassword,
      currentUser.avatar,
      currentUser,
      currentUser.email
    );
  }

  try {
    const nameKey = await computeUsernameKey(currentUser.name);
    const emailKey = currentUser.email ? await computeEmailKey(currentUser.email) : null;
    const credRef = doc(db, CREDENTIALS_COLLECTION, nameKey);
    const credSnap = await getDoc(credRef);
    if (!credSnap.exists()) {
      return { ok: false, error: 'ไม่พบข้อมูลรหัสผ่านเดิมของบัญชีนี้' };
    }

    const cred = credSnap.data();
    if (!currentPassword) {
      return { ok: false, error: 'กรุณากรอกรหัสผ่านเดิมเพื่อยืนยันตัวตน' };
    }

    const oldCandidate = await derivePasswordHash(currentPassword, String(cred.salt || ''));
    if (!timingSafeEqualHex(oldCandidate, String(cred.passwordHash || ''))) {
      return { ok: false, error: 'รหัสผ่านเดิมไม่ถูกต้อง' };
    }

    const newSalt = generateSaltHex();
    const newHash = await derivePasswordHash(newPassword, newSalt);
    const now = Date.now();
    const pid = String(cred.playerId || sanitizeDocId(currentUser.id));

    await setDoc(
      credRef,
      {
        playerId: pid,
        salt: newSalt,
        passwordHash: newHash,
        updatedAt: now
      },
      { merge: true }
    );

    if (emailKey) {
      const emailCredRef = doc(db, CREDENTIALS_COLLECTION, emailKey);
      const emailCredSnap = await getDoc(emailCredRef);
      if (emailCredSnap.exists() && emailCredSnap.data().playerId === pid) {
        await setDoc(
          emailCredRef,
          {
            playerId: pid,
            salt: newSalt,
            passwordHash: newHash,
            updatedAt: now
          },
          { merge: true }
        );
      }
    }

    return {
      ok: true,
      user: {
        ...currentUser,
        isGuest: false,
        hasPassword: true
      }
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, `${CREDENTIALS_COLLECTION}/change-password`);
    } catch {
      // handled below
    }
    return { ok: false, error: 'ไม่สามารถเปลี่ยนรหัสผ่านได้ในขณะนี้ กรุณาลองใหม่' };
  }
}

/**
 * Update display name and avatar in Firestore while guaranteeing global username uniqueness.
 */
export async function updateProfileFirestore(
  currentUser: UserProfile,
  newName: string,
  newAvatar: string
): Promise<OnlineAuthResult> {
  const isAdminAccount = sanitizeDocId(currentUser.id) === ADMIN_PLAYER_ID;
  const cleanName = isAdminAccount
    ? ADMIN_USERNAME_EXACT
    : (newName || '').trim().replace(/\s+/g, ' ');
  const validationErr = validateUsernameText(cleanName, isAdminAccount);
  if (validationErr) {
    return { ok: false, error: validationErr };
  }

  const safeId = sanitizeDocId(currentUser.id);
  const cleanAvatar = (newAvatar || currentUser.avatar || 'flask').trim().slice(0, 64);

  try {
    const oldKey = await computeUsernameKey(currentUser.name);
    const newKey = await computeUsernameKey(cleanName);
    const now = Date.now();

    const updatedProfile: UserProfile = {
      ...currentUser,
      id: safeId,
      name: cleanName,
      avatar: cleanAvatar
    };
    const playerPayload = buildPlayerDocPayload(updatedProfile, newKey);

    await runTransaction(db, async (tx) => {
      const newUnameRef = doc(db, USERNAMES_COLLECTION, newKey);
      const oldUnameRef = oldKey !== newKey ? doc(db, USERNAMES_COLLECTION, oldKey) : null;
      const playerRef = doc(db, PLAYERS_COLLECTION, safeId);
      const oldCredRef = currentUser.hasPassword && oldKey !== newKey ? doc(db, CREDENTIALS_COLLECTION, oldKey) : null;
      const newCredRef = currentUser.hasPassword && oldKey !== newKey ? doc(db, CREDENTIALS_COLLECTION, newKey) : null;

      const [newUnameSnap, oldUnameSnap, oldCredSnap, newCredSnap] = await Promise.all([
        tx.get(newUnameRef),
        oldUnameRef ? tx.get(oldUnameRef) : Promise.resolve(null),
        oldCredRef ? tx.get(oldCredRef) : Promise.resolve(null),
        newCredRef ? tx.get(newCredRef) : Promise.resolve(null)
      ]);

      if (newUnameSnap.exists() && newUnameSnap.data().playerId !== safeId) {
        throw new Error('USERNAME_TAKEN');
      }
      if (newCredSnap?.exists() && newCredSnap.data().playerId !== safeId) {
        throw new Error('USERNAME_TAKEN');
      }

      tx.set(newUnameRef, {
        playerId: safeId,
        displayName: cleanName,
        hasPassword: Boolean(currentUser.hasPassword),
        updatedAt: now
      });

      if (newCredRef && oldCredSnap?.exists() && oldCredSnap.data().playerId === safeId) {
        tx.set(newCredRef, {
          playerId: safeId,
          salt: oldCredSnap.data().salt,
          passwordHash: oldCredSnap.data().passwordHash,
          updatedAt: now
        });
      }

      if (oldUnameRef && oldUnameSnap?.exists() && oldUnameSnap.data().playerId === safeId && !oldUnameSnap.data().hasPassword) {
        tx.delete(oldUnameRef);
      }

      tx.set(playerRef, playerPayload);
    });

    return {
      ok: true,
      user: {
        ...updatedProfile,
        ...playerPayload,
        email: currentUser.email
      }
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'USERNAME_TAKEN') {
      return { ok: false, error: 'ชื่อผู้ใช้นี้มีผู้เล่นอื่นใช้แล้ว กรุณาตั้งชื่ออื่น' };
    }
    try {
      handleFirestoreError(err, OperationType.UPDATE, `${PLAYERS_COLLECTION}/${safeId}`);
    } catch {
      // handled below
    }
    return { ok: false, error: 'ไม่สามารถบันทึกชื่อบนระบบออนไลน์ได้ กรุณาลองใหม่' };
  }
}

/**
 * Sync updated score/level/wins/achievements to Firestore leaderboard and emit a live ticker event.
 */
export async function syncScoreToFirestore(
  updatedProfile: UserProfile,
  pointsAdded: number,
  gameMode: string
): Promise<void> {
  const safeId = sanitizeDocId(updatedProfile.id);
  const safePointsAdded = clamp(pointsAdded, 1, 100000);
  const safeMode = (gameMode || 'เกมตารางธาตุ').trim().slice(0, 80) || 'เกมตารางธาตุ';

  try {
    let finalName = (updatedProfile.name || 'นักทดลองเคมี').trim().replace(/\s+/g, ' ').slice(0, 32);
    let nameKey = await computeUsernameKey(finalName);

    const unameRef = doc(db, USERNAMES_COLLECTION, nameKey);
    const unameSnap = await getDoc(unameRef);
    if (unameSnap.exists() && unameSnap.data().playerId !== safeId) {
      finalName = `${finalName.slice(0, 22)}_${safeId.slice(-4)}`;
      nameKey = await computeUsernameKey(finalName);
    }

    const payload = buildPlayerDocPayload(
      { ...updatedProfile, id: safeId, name: finalName },
      nameKey
    );

    const playerRef = doc(db, PLAYERS_COLLECTION, safeId);
    await setDoc(playerRef, payload);

    const finalUnameRef = doc(db, USERNAMES_COLLECTION, nameKey);
    const finalUnameSnap = await getDoc(finalUnameRef);
    if (!finalUnameSnap.exists()) {
      await setDoc(finalUnameRef, {
        playerId: safeId,
        displayName: finalName,
        hasPassword: Boolean(updatedProfile.hasPassword),
        updatedAt: Date.now()
      });
    }

    const eventId = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await setDoc(doc(db, SCORE_EVENTS_COLLECTION, eventId), {
      id: eventId,
      userId: safeId,
      userName: finalName,
      avatar: payload.avatar,
      pointsAdded: safePointsAdded,
      gameMode: safeMode,
      totalPoints: payload.totalPoints,
      timestamp: Date.now()
    });
  } catch (err) {
    console.warn('syncScoreToFirestore failed (will remain saved locally):', err);
    try {
      handleFirestoreError(err, OperationType.WRITE, `${PLAYERS_COLLECTION}/${safeId}`);
    } catch {
      // Do not interrupt gameplay
    }
  }
}
