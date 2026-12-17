/**
 * Live YouTube Music Search Service
 * - Primary: Same-origin Express proxy `/api/youtube/search` (fast, full YouTube results, Thai + global)
 * - Fallback: Public CORS-enabled Piped Music search (works seamlessly on static hosts like GitHub Pages)
 */

export interface YouTubeSearchResult {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  thumbnailUrl: string;
}

export const YOUTUBE_QUICK_MOODS: { id: string; label: string; query: string }[] = [
  { id: 'thai_hits', label: 'เพลงไทยฮิต', query: 'เพลงไทยฮิต 2025 official audio' },
  { id: 'indie_th', label: 'อินดี้ไทย', query: 'เพลงอินดี้ไทย ชิลๆ' },
  { id: 'lofi', label: 'Lo-Fi อ่านหนังสือ', query: 'lofi chill beats study music' },
  { id: 'pop', label: 'เพลงสากล', query: 'popular pop songs audio' },
  { id: 'anime', label: 'อนิเมะ OST', query: 'anime ost opening music' }
];

const PIPED_SEARCH_HOSTS = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks'
];

interface CacheEntry {
  ts: number;
  items: YouTubeSearchResult[];
}

const searchCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function extractVideoIdFromUrl(url: string): string | null {
  if (!url) return null;
  const m = url.match(/(?:v=|\/watch\?v=|youtu\.be\/|\/embed\/)([a-zA-Z0-9_-]{11})/);
  if (m && m[1]) return m[1];
  if (/^[a-zA-Z0-9_-]{11}$/.test(url.trim())) return url.trim();
  return null;
}

async function fetchWithTimeout(url: string, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchViaServerApi(query: string, limit: number): Promise<YouTubeSearchResult[] | null> {
  try {
    const res = await fetchWithTimeout(
      `/api/youtube/search?q=${encodeURIComponent(query)}&limit=${limit}`,
      6500
    );
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const data = await res.json();
    if (!Array.isArray(data?.tracks)) return null;
    return data.tracks
      .filter((t: unknown): t is YouTubeSearchResult => {
        if (!t || typeof t !== 'object') return false;
        const item = t as Record<string, unknown>;
        return typeof item.id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(item.id) && typeof item.title === 'string';
      })
      .slice(0, limit);
  } catch {
    return null;
  }
}

async function searchViaPipedFallback(query: string, limit: number): Promise<YouTubeSearchResult[]> {
  for (const host of PIPED_SEARCH_HOSTS) {
    for (const filter of ['music_songs', 'videos']) {
      try {
        const res = await fetchWithTimeout(
          `${host}/search?q=${encodeURIComponent(query)}&filter=${filter}`,
          5500
        );
        if (!res.ok) continue;
        const data = await res.json();
        const rawItems = Array.isArray(data?.items) ? data.items : [];
        const results: YouTubeSearchResult[] = [];
        const seen = new Set<string>();

        for (const raw of rawItems) {
          if (!raw || typeof raw !== 'object') continue;
          const item = raw as Record<string, unknown>;
          const id = extractVideoIdFromUrl(String(item.url || ''));
          if (!id || seen.has(id)) continue;
          const duration = typeof item.duration === 'number' && item.duration > 10 ? Math.round(item.duration) : 240;
          if (duration > 7200) continue; // skip multi-hour livestreams unless requested
          seen.add(id);
          results.push({
            id,
            title: String(item.title || 'เพลง YouTube').trim().slice(0, 140),
            artist: String(item.uploaderName || 'YouTube').trim().slice(0, 100),
            durationSec: duration,
            thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
          });
          if (results.length >= limit) break;
        }

        if (results.length > 0) return results;
      } catch {
        // try next filter/host
      }
    }
  }
  return [];
}

/**
 * Search YouTube tracks live (Express backend first, automatic CORS Piped fallback for static hosting).
 */
export async function searchYouTubeTracks(query: string, limit = 12): Promise<YouTubeSearchResult[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  const cacheKey = `${cleanQuery.toLowerCase()}::${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.items;
  }

  // 1. Fast server-side YouTube search (works on full-stack server)
  const serverItems = await searchViaServerApi(cleanQuery, limit);
  if (serverItems && serverItems.length > 0) {
    searchCache.set(cacheKey, { ts: Date.now(), items: serverItems });
    return serverItems;
  }

  // 2. Client-side CORS fallback (works on GitHub Pages / static builds)
  const fallbackItems = await searchViaPipedFallback(cleanQuery, limit);
  if (fallbackItems.length > 0) {
    searchCache.set(cacheKey, { ts: Date.now(), items: fallbackItems });
  }
  return fallbackItems;
}
