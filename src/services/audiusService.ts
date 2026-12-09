/**
 * Audius Public REST API v1 Client (100% Free, Ad-Free Full-Track Streaming)
 * Works directly from static web apps & GitHub Pages with automatic discovery node failover.
 */

export interface AudiusTrack {
  id: string;
  title: string;
  artist: string;
  handle: string;
  duration: number;
  genre: string;
  coverUrl: string;
  streamUrl: string;
  playCount: number;
  permalink?: string;
}

const APP_NAME = 'PeriodicTableBitChord';
const FALLBACK_HOSTS = [
  'https://api.audius.co',
  'https://discoveryprovider.audius.co',
  'https://discoveryprovider2.audius.co',
  'https://discoveryprovider3.audius.co'
];

let cachedHost: string | null = null;
let lastHostResolveAt = 0;

function sanitizeHttpsUrl(url: unknown, maxLen = 300): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!/^https:\/\//i.test(trimmed)) return '';
  return trimmed.slice(0, maxLen);
}

/**
 * Resolves an active, healthy Audius Discovery node with caching & fallback.
 */
async function getHealthyHost(): Promise<string> {
  const now = Date.now();
  if (cachedHost && now - lastHostResolveAt < 5 * 60 * 1000) {
    return cachedHost;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch('https://api.audius.co', { signal: controller.signal });
    clearTimeout(timer);

    if (res.ok) {
      const json = await res.json();
      const hosts: unknown = json?.data;
      if (Array.isArray(hosts) && hosts.length > 0) {
        const validHosts = hosts.filter(
          (h): h is string => typeof h === 'string' && /^https:\/\//i.test(h)
        );
        if (validHosts.length > 0) {
          cachedHost = validHosts[Math.floor(Math.random() * Math.min(validHosts.length, 6))].replace(/\/$/, '');
          lastHostResolveAt = now;
          return cachedHost;
        }
      }
    }
  } catch {
    // Fall back to direct router host
  }

  cachedHost = FALLBACK_HOSTS[0];
  lastHostResolveAt = now;
  return cachedHost;
}

async function fetchAudiusJson<T = any>(pathWithQuery: string): Promise<T | null> {
  const primary = await getHealthyHost();
  const candidates = Array.from(new Set([primary, ...FALLBACK_HOSTS]));

  for (const host of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const sep = pathWithQuery.includes('?') ? '&' : '?';
      const url = `${host}${pathWithQuery}${sep}app_name=${encodeURIComponent(APP_NAME)}`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);

      if (res.ok) {
        cachedHost = host;
        lastHostResolveAt = Date.now();
        return (await res.json()) as T;
      }
    } catch {
      // Try next host
    }
  }

  return null;
}

function mapRawAudiusTrack(raw: any): AudiusTrack | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (raw.is_streamable === false) return null;

  const id = raw.id.trim();
  if (!/^[a-zA-Z0-9_-]{2,40}$/.test(id)) return null;

  const title =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title.trim().slice(0, 140)
      : 'เพลงจาก Audius';
  const artist =
    typeof raw.user?.name === 'string' && raw.user.name.trim()
      ? raw.user.name.trim().slice(0, 100)
      : typeof raw.user?.handle === 'string' && raw.user.handle.trim()
      ? raw.user.handle.trim().slice(0, 100)
      : 'ศิลปิน Audius';
  const handle = typeof raw.user?.handle === 'string' ? raw.user.handle.trim() : '';
  const duration =
    typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0
      ? Math.round(raw.duration)
      : 180;
  const genre = typeof raw.genre === 'string' ? raw.genre.trim() : 'Music';

  const artworkObj = raw.artwork || {};
  const coverUrl =
    sanitizeHttpsUrl(artworkObj['480x480']) ||
    sanitizeHttpsUrl(artworkObj['150x150']) ||
    sanitizeHttpsUrl(artworkObj['1000x1000']) ||
    '';

  // Use canonical api.audius.co router for stream URLs so saved Firestore tracks never break when a single node rotates
  const streamUrl = `https://api.audius.co/v1/tracks/${encodeURIComponent(id)}/stream?app_name=${encodeURIComponent(APP_NAME)}`;

  return {
    id,
    title,
    artist,
    handle,
    duration,
    genre,
    coverUrl,
    streamUrl,
    playCount: typeof raw.play_count === 'number' ? raw.play_count : 0,
    permalink: typeof raw.permalink === 'string' ? raw.permalink : undefined
  };
}

export async function searchAudiusTracks(query: string, limit = 14): Promise<AudiusTrack[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];

  const json = await fetchAudiusJson<{ data?: any[] }>(
    `/v1/tracks/search?query=${encodeURIComponent(cleaned)}&limit=${Math.min(25, Math.max(1, limit))}`
  );
  if (!json || !Array.isArray(json.data)) return [];

  return json.data
    .map(mapRawAudiusTrack)
    .filter((t): t is AudiusTrack => t !== null);
}

export async function getTrendingAudiusTracks(genre?: string, limit = 12): Promise<AudiusTrack[]> {
  const genreParam = genre && genre !== 'all' ? `&genre=${encodeURIComponent(genre)}` : '';
  const json = await fetchAudiusJson<{ data?: any[] }>(
    `/v1/tracks/trending?time=week&limit=${Math.min(25, Math.max(1, limit))}${genreParam}`
  );
  if (!json || !Array.isArray(json.data)) return [];

  return json.data
    .map(mapRawAudiusTrack)
    .filter((t): t is AudiusTrack => t !== null);
}

/**
 * Checks if a URL is an audius.co track link and resolves it to an ad-free AudiusTrack.
 */
export function isAudiusUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.hostname === 'audius.co' || parsed.hostname.endsWith('.audius.co');
  } catch {
    return false;
  }
}

export async function resolveAudiusUrl(url: string): Promise<AudiusTrack | null> {
  if (!isAudiusUrl(url)) return null;
  const json = await fetchAudiusJson<{ data?: any }>(
    `/v1/resolve?url=${encodeURIComponent(url.trim())}`
  );
  if (!json || !json.data) return null;
  // Resolve can return a single track or array
  const item = Array.isArray(json.data) ? json.data[0] : json.data;
  return mapRawAudiusTrack(item);
}

export const AUDIUS_GENRE_CHIPS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'มาแรง' },
  { id: 'Lo-Fi', label: 'Lo-Fi' },
  { id: 'Pop', label: 'Pop' },
  { id: 'Electronic', label: 'Electronic' },
  { id: 'Hip-Hop/Rap', label: 'Hip-Hop' },
  { id: 'Acoustic', label: 'Acoustic' }
];
