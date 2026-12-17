import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import { ELEMENTS } from "./src/data/elements.ts";
import { BattleQuestion, LeaderboardEntry, UserProfile, OnlineUser, LiveScoreEvent, BattleLobbyState, WaitingBattlePlayer } from "./src/types.ts";

const app = express();
const server = http.createServer(app);
const PORT = 3000;

app.use(express.json({ limit: "256kb" }));

// Server-only signing key for in-memory Bearer tokens (never exposed to clients)
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");

interface StoredUser extends UserProfile {
  passwordHash?: string;
  passwordSalt?: string;
}

function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHash, "hex");
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

function createAuthToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyAuthToken(token: string): string | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8"));
    if (!decoded || typeof decoded.uid !== "string" || typeof decoded.exp !== "number") return null;
    if (Date.now() > decoded.exp) return null;
    return decoded.uid;
  } catch {
    return null;
  }
}

function extractBearerUserId(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  return verifyAuthToken(header.slice(7).trim());
}

function cleanDisplayName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().replace(/\s+/g, " ").slice(0, 24);
}

function normalizeUsername(raw: unknown): string {
  return cleanDisplayName(raw).toLowerCase();
}

function toPublicUser(user: StoredUser): UserProfile {
  const { passwordHash, passwordSalt, ...rest } = user;
  return {
    ...rest,
    hasPassword: Boolean(passwordHash && passwordSalt)
  };
}

// Legacy bot/seed IDs and names to purge everywhere
const SEEDED_BOT_IDS = new Set([
  "bot-boss-3-1",
  "boss_3_1_id",
  "player-noon-3-1",
  "player-thankun-3-1",
  "player-fahsai-3-1",
  "player-taitan-top"
]);
const SEEDED_BOT_PREFIXES = [
  "ดร.เคมีพิสดาร",
  "น้องนุ่นรักตารางธาตุ",
  "น้องนุ่น ม.3/1",
  "น้องอิ่มใจ ม.3/1",
  "แทนคุณ เคมี",
  "ฟ้าใส สายวิทย์",
  "บอสไอโซโทป",
  "เด็กสายวิทย์_007",
  "บอส3/1"
];

function isSeededBot(id?: string, name?: string, avatar?: string): boolean {
  const safeId = String(id || "").toLowerCase();
  const safeName = String(name || "").trim();
  return (
    SEEDED_BOT_IDS.has(safeId) ||
    safeId.startsWith("bot-") ||
    safeId.startsWith("player-seed-") ||
    avatar === "bot" ||
    SEEDED_BOT_PREFIXES.some((prefix) => safeName.startsWith(prefix)) ||
    safeName.includes("บอส")
  );
}

// In-memory persistent database for leaderboard & users with file sync
const DATA_DIR = path.join(process.cwd(), "data");
const LEADERBOARD_FILE = path.join(DATA_DIR, "leaderboard.json");
const USERS_FILE = path.join(DATA_DIR, "users.json");

if (!fs.existsSync(DATA_DIR)) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (e) {
    console.error("Failed to create data dir:", e);
  }
}

function loadInitialLeaderboard(): LeaderboardEntry[] {
  try {
    if (fs.existsSync(LEADERBOARD_FILE)) {
      const data = JSON.parse(fs.readFileSync(LEADERBOARD_FILE, "utf-8"));
      if (Array.isArray(data)) {
        return data.filter((entry) => entry && entry.id && !isSeededBot(entry.id, entry.name, entry.avatar));
      }
    }
  } catch (e) {
    console.warn("Could not load persisted leaderboard:", e);
  }
  return [];
}

function loadInitialUsers(): Map<string, StoredUser> {
  const map = new Map<string, StoredUser>();
  try {
    if (fs.existsSync(USERS_FILE)) {
      const arr = JSON.parse(fs.readFileSync(USERS_FILE, "utf-8"));
      if (Array.isArray(arr)) {
        arr.forEach((u) => {
          if (u && u.id && !isSeededBot(u.id, u.name, u.avatar)) {
            map.set(u.id, u);
          }
        });
      }
    }
  } catch (e) {
    console.warn("Could not load persisted users:", e);
  }
  return map;
}

let leaderboard: LeaderboardEntry[] = loadInitialLeaderboard();
const users: Map<string, StoredUser> = loadInitialUsers();

function findUserByUsername(name: string): StoredUser | undefined {
  const target = normalizeUsername(name);
  if (!target) return undefined;
  for (const u of users.values()) {
    if (normalizeUsername(u.name) === target) {
      return u;
    }
  }
  return undefined;
}

function isUsernameTaken(name: string, excludeUserId?: string): boolean {
  const target = normalizeUsername(name);
  if (!target) return false;
  for (const u of users.values()) {
    if (excludeUserId && u.id === excludeUserId) continue;
    if (normalizeUsername(u.name) === target) return true;
  }
  for (const entry of leaderboard) {
    if (excludeUserId && entry.id === excludeUserId) continue;
    if (normalizeUsername(entry.name) === target) return true;
  }
  return false;
}

function generateUniqueGuestName(preferred?: string): string {
  const base = cleanDisplayName(preferred) || `นักทดลองเคมี_${Math.floor(Math.random() * 900 + 100)}`;
  if (!isUsernameTaken(base)) return base;
  for (let i = 0; i < 30; i++) {
    const candidate = `${base.slice(0, 18)}_${Math.floor(Math.random() * 9000 + 1000)}`;
    if (!isUsernameTaken(candidate)) return candidate;
  }
  return `ผู้เล่น_${Date.now().toString(36).slice(-5)}`;
}

function saveDatabase() {
  try {
    fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(leaderboard, null, 2), "utf-8");
    fs.writeFileSync(USERS_FILE, JSON.stringify(Array.from(users.values()), null, 2), "utf-8");
  } catch (e) {
    console.error("Error persisting data:", e);
  }
}

// Helper to get formatted & sorted leaderboard (real players only, deduplicated by id & unique username)
function getSortedLeaderboard(): LeaderboardEntry[] {
  const uniqueById = new Map<string, LeaderboardEntry>();
  for (const item of leaderboard) {
    if (!item || !item.id || isSeededBot(item.id, item.name, item.avatar)) continue;
    const prev = uniqueById.get(item.id);
    if (!prev || item.totalPoints >= prev.totalPoints) {
      uniqueById.set(item.id, item);
    }
  }

  // Also ensure no duplicate display names appear on the leaderboard
  const seenNames = new Set<string>();
  const deduped: LeaderboardEntry[] = [];
  const sorted = Array.from(uniqueById.values()).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) {
      return b.totalPoints - a.totalPoints;
    }
    return (b.accuracy || 0) - (a.accuracy || 0);
  });

  for (const item of sorted) {
    const norm = normalizeUsername(item.name);
    if (!norm || seenNames.has(norm)) continue;
    seenNames.add(norm);
    deduped.push(item);
  }

  return deduped
    .slice(0, 100)
    .map((item, index) => ({
      ...item,
      rank: index + 1,
      accuracy: item.accuracy ?? (item.wins > 0 ? Math.min(95, 65 + item.wins * 6) : 0),
      totalAnswered: item.totalAnswered ?? (item.wins * 8 || 0)
    }));
}

// Active live connected sockets and their user profile
const onlineClients = new Map<WebSocket, OnlineUser>();

function getCombinedOnlineUsers(): OnlineUser[] {
  const uniqueByUserId = new Map<string, OnlineUser>();
  for (const client of onlineClients.values()) {
    if (!client || !client.id) continue;
    const prev = uniqueByUserId.get(client.id);
    if (!prev || client.lastActive >= prev.lastActive) {
      uniqueByUserId.set(client.id, {
        ...client,
        totalPoints: Math.max(client.totalPoints, prev?.totalPoints ?? 0)
      });
    }
  }
  // Sort real online users by points descending
  return Array.from(uniqueByUserId.values()).sort((a, b) => b.totalPoints - a.totalPoints);
}

function broadcastOnlinePresence() {
  const list = getCombinedOnlineUsers();
  const payload = JSON.stringify({
    type: "presence:update",
    onlineUsers: list,
    onlineCount: list.length
  });

  onlineClients.forEach((_, clientWs) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(payload);
    }
  });
}

function broadcastLeaderboardUpdate(recentEvent?: LiveScoreEvent) {
  const sorted = getSortedLeaderboard();
  const payload = JSON.stringify({
    type: "leaderboard:update",
    leaderboard: sorted,
    recentEvent: recentEvent || null
  });

  onlineClients.forEach((_, clientWs) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(payload);
    }
  });
}

// Helper to generate quick-fire periodic questions for real-time duels
function generateDuelQuestions(count = 5): BattleQuestion[] {
  const shuffled = [...ELEMENTS].sort(() => Math.random() - 0.5);
  const questions: BattleQuestion[] = [];

  for (let i = 0; i < Math.min(count, shuffled.length); i++) {
    const el = shuffled[i];
    const type = i % 4;

    if (type === 0) {
      // Question: Symbol of element
      const otherSymbols = ELEMENTS
        .filter(e => e.symbol !== el.symbol)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3)
        .map(e => e.symbol);
      const options = [el.symbol, ...otherSymbols].sort(() => Math.random() - 0.5);
      questions.push({
        id: `q-${i}-${Date.now()}`,
        question: `สัญลักษณ์ทางเคมีของ "${el.nameTH}" คือข้อใด?`,
        options,
        correctIndex: options.indexOf(el.symbol),
        explanation: `${el.nameTH} มีสัญลักษณ์คือ ${el.symbol} (เลขอะตอม ${el.atomicNumber})`,
        elementSymbol: el.symbol
      });
    } else if (type === 1) {
      // Question: Name from symbol
      const otherNames = ELEMENTS
        .filter(e => e.symbol !== el.symbol)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3)
        .map(e => e.nameTH);
      const options = [el.nameTH, ...otherNames].sort(() => Math.random() - 0.5);
      questions.push({
        id: `q-${i}-${Date.now()}`,
        question: `สัญลักษณ์ธาตุ "${el.symbol}" คือธาตุใดในภาษาไทย?`,
        options,
        correctIndex: options.indexOf(el.nameTH),
        explanation: `สัญลักษณ์ ${el.symbol} คือธาตุ ${el.nameTH}`,
        elementSymbol: el.symbol
      });
    } else if (type === 2) {
      // Question: Group & Period
      const correctText = `หมู่ ${el.group} คาบ ${el.period}`;
      const fake1 = `หมู่ ${el.group === 1 ? 2 : el.group - 1} คาบ ${el.period}`;
      const fake2 = `หมู่ ${el.group} คาบ ${el.period + 1}`;
      const fake3 = `หมู่ ${el.group === 18 ? 17 : el.group + 1} คาบ ${Math.max(1, el.period - 1)}`;
      const rawOptions = [correctText, fake1, fake2, fake3];
      const uniqueOptions = Array.from(new Set(rawOptions));
      while (uniqueOptions.length < 4) {
        uniqueOptions.push(`หมู่ ${Math.floor(Math.random() * 18) + 1} คาบ ${Math.floor(Math.random() * 6) + 1}`);
      }
      const options = uniqueOptions.sort(() => Math.random() - 0.5);
      questions.push({
        id: `q-${i}-${Date.now()}`,
        question: `ธาตุ "${el.nameTH} (${el.symbol})" อยู่ในหมู่และคาบใด?`,
        options,
        correctIndex: options.indexOf(correctText),
        explanation: `${el.nameTH} (${el.symbol}) เลขอะตอม ${el.atomicNumber} จัดอยู่ในหมู่ ${el.group} คาบ ${el.period}`,
        elementSymbol: el.symbol
      });
    } else {
      // Question: Trivia / Hint
      const otherHints = ELEMENTS
        .filter(e => e.symbol !== el.symbol)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3)
        .map(e => e.hint);
      const options = [el.hint, ...otherHints].sort(() => Math.random() - 0.5);
      questions.push({
        id: `q-${i}-${Date.now()}`,
        question: `คุณสมบัติเด่นของธาตุ "${el.nameTH} (${el.symbol})" คืออะไร?`,
        options,
        correctIndex: options.indexOf(el.hint),
        explanation: el.trivia,
        elementSymbol: el.symbol
      });
    }
  }

  return questions;
}

// ---------------- REST API ----------------

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

// Get Top Leaderboard
app.get("/api/leaderboard", (_req, res) => {
  res.json({ leaderboard: getSortedLeaderboard() });
});

// Get Players for Analytics Dashboard
app.get("/api/analytics/players", (_req, res) => {
  res.json({ players: getSortedLeaderboard() });
});

// Get Online Users
app.get("/api/online-users", (_req, res) => {
  const list = getCombinedOnlineUsers();
  res.json({ onlineUsers: list, totalCount: list.length });
});

// Get Real-time Battle Lobby Snapshot
app.get("/api/battle/lobby", (_req, res) => {
  res.json({ lobby: getBattleLobbyState() });
});

// Live YouTube Music Search Proxy (no API key required, cached 5 minutes)
interface YtSearchItem {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  thumbnailUrl: string;
}
const ytSearchCache = new Map<string, { ts: number; tracks: YtSearchItem[] }>();
const YT_CACHE_TTL_MS = 5 * 60 * 1000;

function parseDurationTextToSec(text?: string): number {
  if (!text || typeof text !== "string") return 240;
  const parts = text.trim().split(":").map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 240;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 240;
}

app.get("/api/youtube/search", async (req, res) => {
  const rawQ = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  const limitRaw = typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : 12;
  const maxItems = Number.isFinite(limitRaw) ? Math.max(1, Math.min(20, limitRaw)) : 12;

  if (rawQ.length < 1) {
    res.json({ tracks: [] });
    return;
  }

  const cacheKey = `${rawQ.toLowerCase()}::${maxItems}`;
  const cached = ytSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < YT_CACHE_TTL_MS) {
    res.json({ tracks: cached.tracks });
    return;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const ytRes = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(rawQ)}`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "th-TH,th;q=0.9,en-US;q=0.8,en;q=0.7"
        }
      }
    );
    clearTimeout(timer);

    if (!ytRes.ok) {
      res.status(502).json({ tracks: [], error: "YouTube search unavailable" });
      return;
    }

    const html = await ytRes.text();
    const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
    if (!match || !match[1]) {
      res.json({ tracks: [] });
      return;
    }

    const data = JSON.parse(match[1]);
    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents || [];

    const tracks: YtSearchItem[] = [];
    const seen = new Set<string>();

    for (const sec of sections) {
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const entry of items) {
        const v = entry?.videoRenderer;
        const vid = typeof v?.videoId === "string" ? v.videoId : "";
        if (!vid || !/^[a-zA-Z0-9_-]{11}$/.test(vid) || seen.has(vid)) continue;

        const titleRuns = Array.isArray(v?.title?.runs) ? v.title.runs : [];
        const title = titleRuns
          .map((r: { text?: string }) => r?.text || "")
          .join("")
          .trim()
          .slice(0, 140);
        if (!title) continue;

        const artist = (
          v?.ownerText?.runs?.[0]?.text ||
          v?.longBylineText?.runs?.[0]?.text ||
          "YouTube"
        )
          .trim()
          .slice(0, 100);
        const durationSec = parseDurationTextToSec(v?.lengthText?.simpleText);

        seen.add(vid);
        tracks.push({
          id: vid,
          title,
          artist,
          durationSec,
          thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`
        });

        if (tracks.length >= maxItems) break;
      }
      if (tracks.length >= maxItems) break;
    }

    if (ytSearchCache.size > 120) {
      const oldestKey = ytSearchCache.keys().next().value;
      if (oldestKey) ytSearchCache.delete(oldestKey);
    }
    ytSearchCache.set(cacheKey, { ts: Date.now(), tracks });

    res.json({ tracks });
  } catch (err) {
    console.warn("YouTube search proxy failed:", err);
    res.status(502).json({ tracks: [], error: "Search failed" });
  }
});

// Submit / Update Score
app.post("/api/score", (req, res) => {
  const { userId, name, avatar, pointsAdded, wonMatch, combo, gameMode, accuracy, totalAnswered, unlockedAchievements, modesPlayed } = req.body;
  if (!userId || typeof userId !== "string" || typeof pointsAdded !== "number") {
    res.status(400).json({ error: "Invalid payload" });
    return;
  }

  let user = users.get(userId);
  if (!user) {
    const safeName = generateUniqueGuestName(typeof name === "string" ? name : undefined);
    user = {
      id: userId,
      name: safeName,
      avatar: typeof avatar === "string" && avatar.trim() ? avatar : "flask",
      totalPoints: 0,
      level: 1,
      gamesPlayed: 0,
      wins: 0,
      highestCombo: 0,
      accuracy: typeof accuracy === "number" ? accuracy : undefined,
      totalAnswered: typeof totalAnswered === "number" ? totalAnswered : 0,
      unlockedAchievements: Array.isArray(unlockedAchievements) ? unlockedAchievements : [],
      modesPlayed: Array.isArray(modesPlayed) ? modesPlayed : []
    };
  }

  user.totalPoints += Math.max(0, pointsAdded);
  user.gamesPlayed += 1;
  if (wonMatch) user.wins += 1;
  if (combo && combo > user.highestCombo) {
    user.highestCombo = combo;
  }
  if (typeof accuracy === "number") {
    user.accuracy = accuracy;
  }
  if (typeof totalAnswered === "number") {
    user.totalAnswered = (user.totalAnswered || 0) + totalAnswered;
  }
  if (Array.isArray(unlockedAchievements)) {
    user.unlockedAchievements = Array.from(new Set([...(user.unlockedAchievements || []), ...unlockedAchievements]));
  }
  if (Array.isArray(modesPlayed)) {
    user.modesPlayed = Array.from(new Set([...(user.modesPlayed || []), ...modesPlayed]));
  }
  // Level calculation (every 500 points = 1 level)
  user.level = Math.max(1, Math.floor(user.totalPoints / 500) + 1);

  const requestedName = cleanDisplayName(name);
  if (requestedName && !isUsernameTaken(requestedName, userId)) {
    user.name = requestedName;
  }
  if (typeof avatar === "string" && avatar.trim()) user.avatar = avatar;

  users.set(userId, user);

  // Update in leaderboard array
  const lbEntry: LeaderboardEntry = {
    id: user.id,
    name: user.name,
    avatar: user.avatar,
    totalPoints: user.totalPoints,
    level: user.level,
    wins: user.wins,
    accuracy: user.accuracy,
    totalAnswered: user.totalAnswered,
    unlockedAchievements: user.unlockedAchievements || []
  };

  const lbIndex = leaderboard.findIndex((e) => e.id === userId);
  if (lbIndex >= 0) {
    leaderboard[lbIndex] = lbEntry;
  } else {
    leaderboard.push(lbEntry);
  }

  // Update any active online connection for this user
  onlineClients.forEach((client) => {
    if (client.id === userId) {
      client.totalPoints = user.totalPoints;
      client.level = user.level;
      client.name = user.name;
      client.avatar = user.avatar;
    }
  });

  // Create real-time live event to broadcast to everyone
  const recentEvent: LiveScoreEvent = {
    id: `ev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    userId: user.id,
    userName: user.name,
    avatar: user.avatar,
    pointsAdded: Math.max(0, pointsAdded),
    gameMode: typeof gameMode === "string" && gameMode ? gameMode : "เกมตารางธาตุ",
    totalPoints: user.totalPoints,
    timestamp: Date.now()
  };

  // Broadcast to all connected clients immediately in real-time
  broadcastLeaderboardUpdate(recentEvent);
  broadcastOnlinePresence();

  // Save persistent state
  saveDatabase();

  // Find rank
  const sorted = getSortedLeaderboard();
  const rank = sorted.findIndex((e) => e.id === userId) + 1;

  res.json({
    user: toPublicUser(user),
    rank,
    recentEvent
  });
});

// Check username availability in real-time
app.get("/api/auth/check-username", (req, res) => {
  const username = cleanDisplayName(req.query.username);
  const excludeUserId = typeof req.query.excludeUserId === "string" ? req.query.excludeUserId : undefined;

  if (username.length < 2) {
    res.json({ available: false, reason: "ชื่อผู้ใช้ต้องมีอย่างน้อย 2 ตัวอักษร" });
    return;
  }
  if (isSeededBot("", username)) {
    res.json({ available: false, reason: "ไม่สามารถใช้ชื่อนี้ได้" });
    return;
  }
  const taken = isUsernameTaken(username, excludeUserId);
  res.json({
    available: !taken,
    reason: taken ? "ชื่อนี้มีคนใช้แล้ว กรุณาเลือกชื่ออื่น หรือเข้าสู่ระบบด้วยรหัสผ่าน" : undefined
  });
});

// Register a new unique username + password account (optionally carrying over current guest stats)
app.post("/api/auth/register", (req, res) => {
  const { username, password, avatar, currentGuestId, guestStats } = req.body || {};
  const cleanName = cleanDisplayName(username);

  if (cleanName.length < 2 || cleanName.length > 24) {
    res.status(400).json({ error: "ชื่อผู้ใช้ต้องมีความยาว 2–24 ตัวอักษร" });
    return;
  }
  if (isSeededBot("", cleanName)) {
    res.status(400).json({ error: "ไม่สามารถใช้ชื่อนี้ได้ กรุณาเลือกชื่ออื่น" });
    return;
  }
  if (typeof password !== "string" || password.length < 4 || password.length > 64) {
    res.status(400).json({ error: "รหัสผ่านต้องมีความยาวอย่างน้อย 4 ตัวอักษร" });
    return;
  }

  // Allow claiming the current guest's own username if the guest hasn't set a password yet
  const existingByName = findUserByUsername(cleanName);
  const canUpgradeSameGuest =
    existingByName &&
    typeof currentGuestId === "string" &&
    existingByName.id === currentGuestId &&
    !existingByName.passwordHash;

  if (isUsernameTaken(cleanName, canUpgradeSameGuest ? currentGuestId : undefined)) {
    res.status(409).json({ error: "ชื่อผู้ใช้นี้มีคนใช้แล้ว กรุณาใช้ชื่ออื่น หรือกดเข้าสู่ระบบด้วยรหัสผ่าน" });
    return;
  }

  const { salt, hash } = hashPassword(password);
  const chosenAvatar = typeof avatar === "string" && avatar.trim() ? avatar.trim().slice(0, 64) : "flask";

  let account: StoredUser;
  if (canUpgradeSameGuest && existingByName) {
    account = {
      ...existingByName,
      name: cleanName,
      avatar: chosenAvatar,
      isGuest: false,
      passwordHash: hash,
      passwordSalt: salt
    };
  } else {
    // Check if migrating progress from an existing guest session
    const guestRecord =
      typeof currentGuestId === "string" && currentGuestId.startsWith("guest-")
        ? users.get(currentGuestId)
        : undefined;

    const inheritedPoints = Math.max(
      guestRecord?.totalPoints || 0,
      typeof guestStats?.totalPoints === "number" ? Math.max(0, Math.floor(guestStats.totalPoints)) : 0
    );
    const inheritedWins = Math.max(
      guestRecord?.wins || 0,
      typeof guestStats?.wins === "number" ? Math.max(0, Math.floor(guestStats.wins)) : 0
    );
    const inheritedGames = Math.max(
      guestRecord?.gamesPlayed || 0,
      typeof guestStats?.gamesPlayed === "number" ? Math.max(0, Math.floor(guestStats.gamesPlayed)) : 0
    );
    const inheritedCombo = Math.max(
      guestRecord?.highestCombo || 0,
      typeof guestStats?.highestCombo === "number" ? Math.max(0, Math.floor(guestStats.highestCombo)) : 0
    );
    const inheritedAchievements = Array.from(
      new Set([
        ...(guestRecord?.unlockedAchievements || []),
        ...(Array.isArray(guestStats?.unlockedAchievements) ? guestStats.unlockedAchievements : [])
      ])
    );
    const inheritedModes = Array.from(
      new Set([
        ...(guestRecord?.modesPlayed || []),
        ...(Array.isArray(guestStats?.modesPlayed) ? guestStats.modesPlayed : [])
      ])
    );

    const newUserId = `acct-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    account = {
      id: newUserId,
      name: cleanName,
      avatar: chosenAvatar,
      totalPoints: inheritedPoints,
      level: Math.max(1, Math.floor(inheritedPoints / 500) + 1),
      gamesPlayed: inheritedGames,
      wins: inheritedWins,
      highestCombo: inheritedCombo,
      accuracy: guestRecord?.accuracy ?? (typeof guestStats?.accuracy === "number" ? guestStats.accuracy : 0),
      totalAnswered: guestRecord?.totalAnswered ?? (typeof guestStats?.totalAnswered === "number" ? guestStats.totalAnswered : 0),
      isGuest: false,
      unlockedAchievements: inheritedAchievements,
      modesPlayed: inheritedModes,
      achievementsProgress: guestRecord?.achievementsProgress || {},
      exploredElements: guestRecord?.exploredElements || [],
      passwordHash: hash,
      passwordSalt: salt
    };

    // Remove the temporary guest entry from leaderboard & users so the player doesn't appear twice
    if (guestRecord && !guestRecord.passwordHash) {
      users.delete(guestRecord.id);
      leaderboard = leaderboard.filter((e) => e.id !== guestRecord.id);
    }
  }

  users.set(account.id, account);

  // Sync into leaderboard
  const lbEntry: LeaderboardEntry = {
    id: account.id,
    name: account.name,
    avatar: account.avatar,
    totalPoints: account.totalPoints,
    level: account.level,
    wins: account.wins,
    accuracy: account.accuracy,
    totalAnswered: account.totalAnswered,
    unlockedAchievements: account.unlockedAchievements || []
  };
  const lbIdx = leaderboard.findIndex((e) => e.id === account.id);
  if (lbIdx >= 0) {
    leaderboard[lbIdx] = lbEntry;
  } else {
    leaderboard.push(lbEntry);
  }

  saveDatabase();
  broadcastLeaderboardUpdate();
  broadcastOnlinePresence();

  const token = createAuthToken(account.id);
  res.status(201).json({
    user: toPublicUser(account),
    token,
    status: "registered"
  });
});

// Login to an existing account with unique username + password
app.post("/api/auth/login-password", (req, res) => {
  const { username, password } = req.body || {};
  const cleanName = cleanDisplayName(username);

  if (!cleanName || typeof password !== "string" || !password) {
    res.status(400).json({ error: "กรุณากรอกชื่อผู้ใช้และรหัสผ่านให้ครบถ้วน" });
    return;
  }

  const account = findUserByUsername(cleanName);
  if (!account || !account.passwordHash || !account.passwordSalt) {
    res.status(401).json({ error: "ไม่พบบัญชีนี้ หรือยังไม่ได้ตั้งรหัสผ่าน กรุณาตรวจสอบชื่อผู้ใช้และรหัสผ่านอีกครั้ง" });
    return;
  }

  const valid = verifyPassword(password, account.passwordSalt, account.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง" });
    return;
  }

  const token = createAuthToken(account.id);
  res.json({
    user: toPublicUser(account),
    token,
    status: "authenticated"
  });
});

// Set or change password for an account
app.post("/api/auth/set-password", (req, res) => {
  const { userId, currentPassword, newPassword } = req.body || {};
  if (typeof userId !== "string" || !userId) {
    res.status(400).json({ error: "ไม่พบรหัสบัญชีผู้เล่น" });
    return;
  }
  if (typeof newPassword !== "string" || newPassword.length < 4 || newPassword.length > 64) {
    res.status(400).json({ error: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 4 ตัวอักษร" });
    return;
  }

  const account = users.get(userId);
  if (!account) {
    res.status(404).json({ error: "ไม่พบข้อมูลผู้เล่นในระบบ" });
    return;
  }

  // If account already has a password, require either matching currentPassword or verified Bearer token
  if (account.passwordHash && account.passwordSalt) {
    const bearerUid = extractBearerUserId(req);
    const matchesCurrent =
      typeof currentPassword === "string" &&
      currentPassword.length > 0 &&
      verifyPassword(currentPassword, account.passwordSalt, account.passwordHash);

    if (!matchesCurrent && bearerUid !== account.id) {
      res.status(401).json({ error: "รหัสผ่านเดิมไม่ถูกต้อง กรุณายืนยันรหัสผ่านเดิมก่อนเปลี่ยน" });
      return;
    }
  }

  const { salt, hash } = hashPassword(newPassword);
  account.passwordSalt = salt;
  account.passwordHash = hash;
  account.isGuest = false;
  users.set(account.id, account);
  saveDatabase();

  const token = createAuthToken(account.id);
  res.json({
    user: toPublicUser(account),
    token,
    status: "password_updated"
  });
});

// Update profile name / avatar with strict unique username enforcement
app.post("/api/auth/profile", (req, res) => {
  const { userId, name, avatar } = req.body || {};
  if (typeof userId !== "string" || !userId) {
    res.status(400).json({ error: "ไม่พบรหัสบัญชีผู้เล่น" });
    return;
  }

  const cleanName = cleanDisplayName(name);
  if (cleanName.length < 2 || cleanName.length > 24) {
    res.status(400).json({ error: "ชื่อผู้ใช้ต้องมีความยาว 2–24 ตัวอักษร" });
    return;
  }
  if (isSeededBot("", cleanName)) {
    res.status(400).json({ error: "ไม่สามารถใช้ชื่อนี้ได้ กรุณาเลือกชื่ออื่น" });
    return;
  }

  let account = users.get(userId);

  // If account is password-protected and changing name, verify Bearer token when provided/required
  if (account?.passwordHash && extractBearerUserId(req) !== account.id) {
    res.status(401).json({ error: "กรุณาเข้าสู่ระบบด้วยรหัสผ่านก่อนแก้ไขบัญชีนี้" });
    return;
  }

  if (isUsernameTaken(cleanName, userId)) {
    res.status(409).json({ error: "ชื่อนี้มีผู้เล่นอื่นใช้แล้ว กรุณาเลือกชื่ออื่นที่ไม่ซ้ำกัน" });
    return;
  }

  const chosenAvatar = typeof avatar === "string" && avatar.trim() ? avatar.trim().slice(0, 64) : (account?.avatar || "flask");

  if (!account) {
    account = {
      id: userId,
      name: cleanName,
      avatar: chosenAvatar,
      totalPoints: 0,
      level: 1,
      gamesPlayed: 0,
      wins: 0,
      highestCombo: 0,
      isGuest: true,
      unlockedAchievements: [],
      modesPlayed: []
    };
  } else {
    account.name = cleanName;
    account.avatar = chosenAvatar;
  }

  users.set(userId, account);

  const lbIdx = leaderboard.findIndex((e) => e.id === userId);
  if (lbIdx >= 0) {
    leaderboard[lbIdx].name = account.name;
    leaderboard[lbIdx].avatar = account.avatar;
  }

  onlineClients.forEach((client) => {
    if (client.id === userId) {
      client.name = account!.name;
      client.avatar = account!.avatar;
    }
  });

  saveDatabase();
  broadcastLeaderboardUpdate();
  broadcastOnlinePresence();

  res.json({ user: toPublicUser(account) });
});

// Google Authentication endpoint with unique name protection
app.post("/api/auth/google", (req, res) => {
  const { id, name, email, avatar, picture } = req.body || {};
  const userEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const userId = typeof id === "string" && id ? id : (userEmail ? `google-${userEmail.replace(/[^a-zA-Z0-9]/g, "_")}` : `google-${Date.now()}`);
  const finalAvatar = typeof (picture || avatar) === "string" ? (picture || avatar) : "atom";
  const rawName = cleanDisplayName(name) || (userEmail ? cleanDisplayName(userEmail.split("@")[0]) : "นักเคมี");

  let user = users.get(userId);
  const resolvedName = isUsernameTaken(rawName, userId)
    ? generateUniqueGuestName(rawName)
    : rawName;

  if (!user) {
    user = {
      id: userId,
      name: resolvedName,
      email: userEmail,
      avatar: finalAvatar,
      totalPoints: 0,
      level: 1,
      gamesPlayed: 0,
      wins: 0,
      highestCombo: 0,
      isGuest: false
    };
    users.set(userId, user);
  } else {
    if (!isUsernameTaken(rawName, userId)) {
      user.name = rawName;
    }
    user.avatar = finalAvatar;
    if (userEmail) user.email = userEmail;
    user.isGuest = false;
  }

  const lbIndex = leaderboard.findIndex((e) => e.id === userId);
  if (lbIndex >= 0) {
    leaderboard[lbIndex].name = user.name;
    leaderboard[lbIndex].avatar = user.avatar;
  }

  saveDatabase();

  onlineClients.forEach((client) => {
    if (client.id === userId) {
      client.name = user!.name;
      client.avatar = user!.avatar;
      client.email = user!.email;
      client.isGuest = false;
    }
  });

  broadcastOnlinePresence();
  broadcastLeaderboardUpdate();

  res.json({ user: toPublicUser(user), status: "authenticated" });
});

// Guest / Session Sync endpoint (enforces unique usernames & protects passworded accounts)
app.post("/api/auth/login", (req, res) => {
  const { id, name, email, avatar, isGuest, unlockedAchievements, modesPlayed } = req.body || {};
  const userId = typeof id === "string" && id ? id : `guest-${Date.now()}`;

  let user = users.get(userId);
  if (!user) {
    const requestedName = cleanDisplayName(name);
    const safeName =
      requestedName && !isSeededBot("", requestedName) && !isUsernameTaken(requestedName, userId)
        ? requestedName
        : generateUniqueGuestName(requestedName || undefined);

    user = {
      id: userId,
      name: safeName,
      email: typeof email === "string" ? email : "",
      avatar: typeof avatar === "string" && avatar.trim() ? avatar : "flask",
      totalPoints: 0,
      level: 1,
      gamesPlayed: 0,
      wins: 0,
      highestCombo: 0,
      isGuest: Boolean(isGuest),
      unlockedAchievements: Array.isArray(unlockedAchievements) ? unlockedAchievements : [],
      modesPlayed: Array.isArray(modesPlayed) ? modesPlayed : []
    };
    users.set(userId, user);
  } else {
    // Only update name if this account is not password-protected or caller holds a valid Bearer token
    const isAuthorized = !user.passwordHash || extractBearerUserId(req) === user.id;
    const requestedName = cleanDisplayName(name);
    if (isAuthorized && requestedName && !isSeededBot("", requestedName) && !isUsernameTaken(requestedName, userId)) {
      user.name = requestedName;
    }
    if (isAuthorized && typeof avatar === "string" && avatar.trim()) user.avatar = avatar;
    if (isAuthorized && typeof email === "string" && email) user.email = email;
    if (Array.isArray(unlockedAchievements)) {
      user.unlockedAchievements = Array.from(new Set([...(user.unlockedAchievements || []), ...unlockedAchievements]));
    }
    if (Array.isArray(modesPlayed)) {
      user.modesPlayed = Array.from(new Set([...(user.modesPlayed || []), ...modesPlayed]));
    }
  }

  saveDatabase();

  res.json({ user: toPublicUser(user) });
});

// ---------------- WEBSOCKET REAL-TIME DUEL & PRESENCE ----------------
const wss = new WebSocketServer({ noServer: true });

interface RoomPlayer {
  ws?: WebSocket;
  id: string;
  userId: string;
  name: string;
  avatar: string;
  level?: number;
  score: number;
  currentQuestionIndex: number;
  combo: number;
  finished: boolean;
  disconnected?: boolean;
}

interface BattleRoom {
  id: string;
  players: Record<string, RoomPlayer>;
  questions: BattleQuestion[];
  status: "waiting" | "playing" | "ended";
  winnerId: string | null;
  isPvP: boolean;
  roomCode?: string;
  opponentLeft?: boolean;
}

interface QueueEntry {
  queueId: string;
  ws: WebSocket;
  user: UserProfile;
  waitingSince: number;
}

interface PrivateRoomEntry {
  code: string;
  ws: WebSocket;
  user: UserProfile;
  createdAt: number;
}

const rooms: Map<string, BattleRoom> = new Map();
const socketToRoom: Map<WebSocket, { roomId: string; playerId: string }> = new Map();
const battleLobbySockets: Set<WebSocket> = new Set();
const waitingMatchQueue: QueueEntry[] = [];
const privateRooms: Map<string, PrivateRoomEntry> = new Map();

function pruneClosedBattleEntries() {
  for (let i = waitingMatchQueue.length - 1; i >= 0; i--) {
    if (waitingMatchQueue[i].ws.readyState !== WebSocket.OPEN) {
      waitingMatchQueue.splice(i, 1);
    }
  }
  const now = Date.now();
  for (const [code, entry] of privateRooms.entries()) {
    if (entry.ws.readyState !== WebSocket.OPEN || now - entry.createdAt > 10 * 60 * 1000) {
      privateRooms.delete(code);
    }
  }
  for (const sock of battleLobbySockets) {
    if (sock.readyState !== WebSocket.OPEN) {
      battleLobbySockets.delete(sock);
    }
  }
}

function getBattleLobbyState(): BattleLobbyState {
  pruneClosedBattleEntries();
  const waitingPlayers: WaitingBattlePlayer[] = waitingMatchQueue.map((q) => ({
    queueId: q.queueId,
    userId: q.user.id,
    name: q.user.name || "นักเคมีออนไลน์",
    avatar: q.user.avatar || "flask",
    level: q.user.level || 1,
    waitingSince: q.waitingSince
  }));

  let activeBattleCount = 0;
  rooms.forEach((r) => {
    if (r.status === "playing") activeBattleCount += 1;
  });

  // Count distinct connected clients across presence and battle sockets
  const onlineCount = Math.max(onlineClients.size, battleLobbySockets.size, waitingPlayers.length);

  return {
    waitingPlayers,
    activeBattleCount,
    onlineCount
  };
}

function broadcastBattleLobby() {
  const lobby = getBattleLobbyState();
  const payload = JSON.stringify({
    type: "battle:lobby",
    lobby
  });

  const sent = new Set<WebSocket>();
  battleLobbySockets.forEach((clientWs) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(payload);
      sent.add(clientWs);
    }
  });
  onlineClients.forEach((_, clientWs) => {
    if (!sent.has(clientWs) && clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(payload);
    }
  });
}

function serializeRoom(room: BattleRoom) {
  return {
    roomId: room.id,
    status: room.status,
    isPvP: room.isPvP,
    roomCode: room.roomCode,
    opponentLeft: room.opponentLeft || false,
    players: Object.fromEntries(
      Object.entries(room.players).map(([k, p]) => [
        k,
        {
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          level: p.level || 1,
          score: p.score,
          currentQuestionIndex: p.currentQuestionIndex,
          combo: p.combo,
          finished: p.finished,
          disconnected: Boolean(p.disconnected)
        }
      ])
    ),
    questions: room.questions,
    winnerId: room.winnerId
  };
}

function broadcastRoomState(room: BattleRoom) {
  const serialized = serializeRoom(room);
  const payload = JSON.stringify({
    type: "battle:state",
    room: serialized
  });

  Object.values(room.players).forEach((p) => {
    if (p.ws && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(payload);
    }
  });
}

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = "";
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!privateRooms.has(code)) return code;
  }
  return `${Math.floor(1000 + Math.random() * 9000)}`;
}

function removeSocketFromQueues(ws: WebSocket) {
  let changed = false;
  for (let i = waitingMatchQueue.length - 1; i >= 0; i--) {
    if (waitingMatchQueue[i].ws === ws) {
      waitingMatchQueue.splice(i, 1);
      changed = true;
    }
  }
  for (const [code, entry] of privateRooms.entries()) {
    if (entry.ws === ws) {
      privateRooms.delete(code);
      changed = true;
    }
  }
  return changed;
}

function checkBattleCompletion(room: BattleRoom) {
  const allFinished = Object.values(room.players).every((p) => p.finished);
  if (allFinished && room.status === "playing") {
    room.status = "ended";

    const playerList = Object.values(room.players).sort((a, b) => b.score - a.score);
    if (playerList.length >= 2 && playerList[0].score > playerList[1].score) {
      room.winnerId = playerList[0].id;
    } else if (playerList.length === 1) {
      room.winnerId = playerList[0].id;
    } else {
      room.winnerId = "draw";
    }
  }
}

function cleanupRoomIfEnded(room: BattleRoom) {
  if (room.status === "ended") {
    Object.values(room.players).forEach((p) => {
      if (p.ws) {
        const mapped = socketToRoom.get(p.ws);
        if (mapped && mapped.roomId === room.id) {
          socketToRoom.delete(p.ws);
        }
      }
    });
    rooms.delete(room.id);
    broadcastBattleLobby();
  }
}

function handleSocketLeaveRoom(ws: WebSocket) {
  const mapping = socketToRoom.get(ws);
  if (!mapping) return;
  socketToRoom.delete(ws);

  const room = rooms.get(mapping.roomId);
  if (!room) return;

  if (room.status === "playing") {
    const leavingPlayer = room.players[mapping.playerId];
    if (leavingPlayer) {
      leavingPlayer.disconnected = true;
      leavingPlayer.finished = true;
    }

    const remainingPlayer = Object.values(room.players).find(
      (p) => p.id !== mapping.playerId && !p.disconnected && p.ws && p.ws.readyState === WebSocket.OPEN
    );

    if (remainingPlayer) {
      room.status = "ended";
      room.opponentLeft = true;
      room.winnerId = remainingPlayer.id;
      broadcastRoomState(room);
      socketToRoom.delete(remainingPlayer.ws!);
    }
  }

  rooms.delete(room.id);
  broadcastBattleLobby();
}

function createPvPRoom(
  p1: { ws: WebSocket; user: UserProfile },
  p2: { ws: WebSocket; user: UserProfile },
  roomCode?: string
) {
  // Ensure clean state for both sockets
  handleSocketLeaveRoom(p1.ws);
  handleSocketLeaveRoom(p2.ws);
  removeSocketFromQueues(p1.ws);
  removeSocketFromQueues(p2.ws);

  const roomId = `room-pvp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const p1Id = p1.user.id;
  // Support 2-tab testing on the same account cleanly by giving distinct slot keys if IDs match
  const p2Id = p2.user.id === p1Id ? `${p2.user.id}_p2` : p2.user.id;
  const p2Name = p2.user.id === p1Id ? `${p2.user.name} (2)` : p2.user.name;

  const questions = generateDuelQuestions(5);
  const room: BattleRoom = {
    id: roomId,
    status: "playing",
    isPvP: true,
    roomCode,
    questions,
    winnerId: null,
    players: {
      [p1Id]: {
        ws: p1.ws,
        id: p1Id,
        userId: p1.user.id,
        name: p1.user.name || "นักเคมี #1",
        avatar: p1.user.avatar || "flask",
        level: p1.user.level || 1,
        score: 0,
        currentQuestionIndex: 0,
        combo: 0,
        finished: false
      },
      [p2Id]: {
        ws: p2.ws,
        id: p2Id,
        userId: p2.user.id,
        name: p2Name || "นักเคมี #2",
        avatar: p2.user.avatar || "atom",
        level: p2.user.level || 1,
        score: 0,
        currentQuestionIndex: 0,
        combo: 0,
        finished: false
      }
    }
  };

  rooms.set(roomId, room);
  socketToRoom.set(p1.ws, { roomId, playerId: p1Id });
  socketToRoom.set(p2.ws, { roomId, playerId: p2Id });

  const serialized = serializeRoom(room);
  if (p1.ws.readyState === WebSocket.OPEN) {
    p1.ws.send(JSON.stringify({ type: "battle:matched", myPlayerId: p1Id, room: serialized }));
  }
  if (p2.ws.readyState === WebSocket.OPEN) {
    p2.ws.send(JSON.stringify({ type: "battle:matched", myPlayerId: p2Id, room: serialized }));
  }

  broadcastBattleLobby();
}

server.on("upgrade", (request, socket, head) => {
  const pathname = request.url ? new URL(request.url, "http://localhost").pathname : "";
  if (pathname.startsWith("/ws")) {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request);
    });
  }
});

wss.on("connection", (ws: WebSocket, request: http.IncomingMessage) => {
  const pathname = request.url ? new URL(request.url, "http://localhost").pathname : "";
  if (pathname.startsWith("/ws/battle")) {
    battleLobbySockets.add(ws);
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "battle:lobby", lobby: getBattleLobbyState() }));
    }
  }

  ws.on("message", (data: string) => {
    try {
      const msg = JSON.parse(data.toString());

      // Presence: User joined or reported status
      if (msg.type === "presence:join") {
        const user: UserProfile = msg.user;
        const onlineUser: OnlineUser = {
          id: user.id,
          name: user.name,
          avatar: user.avatar,
          email: user.email,
          totalPoints: user.totalPoints,
          level: user.level,
          status: msg.status || "พร้อมลุยเกมเคมี",
          lastActive: Date.now(),
          isGuest: user.isGuest
        };
        onlineClients.set(ws, onlineUser);

        // Send current snapshot immediately to the new client
        ws.send(JSON.stringify({
          type: "init:data",
          leaderboard: getSortedLeaderboard(),
          onlineUsers: getCombinedOnlineUsers(),
          battleLobby: getBattleLobbyState()
        }));

        // Broadcast presence & battle lobby online count update to everyone
        broadcastOnlinePresence();
        broadcastBattleLobby();
      } else if (msg.type === "presence:status") {
        const client = onlineClients.get(ws);
        if (client) {
          client.status = msg.status || "ออนไลน์";
          client.lastActive = Date.now();
          broadcastOnlinePresence();
        }
      } else if (msg.type === "presence:ping" || msg.type === "battle:ping") {
        const client = onlineClients.get(ws);
        if (client) client.lastActive = Date.now();
        ws.send(JSON.stringify({ type: msg.type === "battle:ping" ? "battle:pong" : "presence:pong", time: Date.now() }));
      } else if (msg.type === "battle:lobby:subscribe") {
        battleLobbySockets.add(ws);
        ws.send(JSON.stringify({ type: "battle:lobby", lobby: getBattleLobbyState() }));
      } else if (msg.type === "battle:matchmake") {
        const user: UserProfile = msg.user;
        battleLobbySockets.add(ws);
        pruneClosedBattleEntries();
        removeSocketFromQueues(ws);

        // Randomly match ONLY with a real online player waiting in the queue (never bots)
        const distinctCandidates = waitingMatchQueue
          .map((q, idx) => ({ q, idx }))
          .filter(({ q }) => q.ws !== ws && q.ws.readyState === WebSocket.OPEN && q.user.id !== user.id);

        const fallbackCandidates = distinctCandidates.length > 0
          ? distinctCandidates
          : waitingMatchQueue
              .map((q, idx) => ({ q, idx }))
              .filter(({ q }) => q.ws !== ws && q.ws.readyState === WebSocket.OPEN);

        if (fallbackCandidates.length > 0) {
          const picked = fallbackCandidates[Math.floor(Math.random() * fallbackCandidates.length)];
          const [matchOpponent] = waitingMatchQueue.splice(picked.idx, 1);
          createPvPRoom({ ws: matchOpponent.ws, user: matchOpponent.user }, { ws, user });
        } else {
          // Stay in the real matchmaking queue until a real online player joins!
          const queueId = `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          waitingMatchQueue.push({
            queueId,
            ws,
            user,
            waitingSince: Date.now()
          });

          ws.send(JSON.stringify({
            type: "battle:queued",
            queueId,
            waitingCount: waitingMatchQueue.length
          }));

          broadcastBattleLobby();
        }
      } else if (msg.type === "battle:challenge") {
        const { targetQueueId, user } = msg;
        battleLobbySockets.add(ws);
        pruneClosedBattleEntries();

        const targetIdx = waitingMatchQueue.findIndex(
          (q) => q.queueId === targetQueueId && q.ws !== ws && q.ws.readyState === WebSocket.OPEN
        );

        if (targetIdx >= 0) {
          const [target] = waitingMatchQueue.splice(targetIdx, 1);
          createPvPRoom({ ws: target.ws, user: target.user }, { ws, user });
        } else {
          ws.send(JSON.stringify({
            type: "battle:error",
            message: "ผู้เล่นคนนี้จับคู่กับคนอื่นไปแล้ว กรุณากดสุ่มหาคู่ต่อสู้ใหม่"
          }));
          broadcastBattleLobby();
        }
      } else if (msg.type === "battle:create-room") {
        const user: UserProfile = msg.user;
        battleLobbySockets.add(ws);
        pruneClosedBattleEntries();
        removeSocketFromQueues(ws);

        const code = generateRoomCode();
        privateRooms.set(code, {
          code,
          ws,
          user,
          createdAt: Date.now()
        });

        ws.send(JSON.stringify({
          type: "battle:room-created",
          roomCode: code
        }));
      } else if (msg.type === "battle:join-room") {
        const user: UserProfile = msg.user;
        const code = String(msg.roomCode || "").trim().toUpperCase();
        battleLobbySockets.add(ws);
        pruneClosedBattleEntries();

        const host = privateRooms.get(code);
        if (!host || host.ws.readyState !== WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: "battle:error",
            message: `ไม่พบห้องรหัส "${code}" หรือห้องถูกปิดไปแล้ว`
          }));
          return;
        }
        if (host.ws === ws) {
          ws.send(JSON.stringify({
            type: "battle:error",
            message: "คุณอยู่ในห้องนี้อยู่แล้ว ส่งรหัสให้เพื่อนเข้ามาร่วมดวลได้เลย!"
          }));
          return;
        }

        privateRooms.delete(code);
        createPvPRoom({ ws: host.ws, user: host.user }, { ws, user }, code);
      } else if (msg.type === "battle:cancel") {
        const removed = removeSocketFromQueues(ws);
        ws.send(JSON.stringify({ type: "battle:cancelled" }));
        if (removed) {
          broadcastBattleLobby();
        }
      } else if (msg.type === "battle:answer") {
        const { roomId, userId, questionIndex, isCorrect, timeSpentSec } = msg;
        const mapping = socketToRoom.get(ws);
        const resolvedRoomId = mapping?.roomId || roomId;
        const resolvedPlayerId = mapping?.playerId || userId;

        const room = rooms.get(resolvedRoomId);
        if (!room || room.status !== "playing") return;

        const player = room.players[resolvedPlayerId];
        if (!player || player.finished) return;

        // Idempotent guard: ignore duplicate submission for an already-answered question
        if (typeof questionIndex === "number" && questionIndex !== player.currentQuestionIndex) {
          return;
        }

        player.currentQuestionIndex += 1;
        if (isCorrect) {
          player.combo += 1;
          const speedBonus = Math.max(0, 10 - (timeSpentSec || 3)) * 5;
          player.score += 100 + player.combo * 20 + speedBonus;
        } else {
          player.combo = 0;
        }

        if (player.currentQuestionIndex >= room.questions.length) {
          player.finished = true;
        }

        checkBattleCompletion(room);
        broadcastRoomState(room);
        cleanupRoomIfEnded(room);
      } else if (msg.type === "battle:leave") {
        const removed = removeSocketFromQueues(ws);
        handleSocketLeaveRoom(ws);
        if (removed) {
          broadcastBattleLobby();
        }
      }
    } catch (e) {
      console.error("WS error:", e);
    }
  });

  ws.on("close", () => {
    const wasOnline = onlineClients.delete(ws);
    battleLobbySockets.delete(ws);
    const removedFromQueue = removeSocketFromQueues(ws);
    handleSocketLeaveRoom(ws);

    if (wasOnline) {
      broadcastOnlinePresence();
    }
    if (wasOnline || removedFromQueue) {
      broadcastBattleLobby();
    }
  });
});

// ---------------- VITE & STATIC SERVING ----------------
async function start() {
  try {
    if (process.env.NODE_ENV !== "production") {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa"
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.join(process.cwd(), "dist");
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }

    server.on("error", (err: any) => {
      console.error("HTTP/WS Server error:", err);
    });

    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Server listening on http://0.0.0.0:${PORT}`);
    });
  } catch (error) {
    console.error("Critical error starting server:", error);
  }
}

process.on("unhandledRejection", (reason) => {
  console.warn("Unhandled Rejection:", reason);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
});

start();
