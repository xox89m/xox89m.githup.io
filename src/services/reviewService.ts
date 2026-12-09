import { collection, doc, setDoc, onSnapshot, writeBatch, query, limit } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeDocId } from './onlineAuthService';
import { Review, ReviewStats } from '../types';

const REVIEWS_COLLECTION = 'reviews';
const ADMIN_VERIFICATIONS_COLLECTION = 'admin_verifications';
const LOCAL_REVIEWS_STORAGE_KEY = 'chem_game_reviews_cache';
const HIDDEN_SEED_REVIEWS_KEY = 'chem_hidden_seed_reviews_v1';

// Curated default community review shown only when Firestore has no reviews yet and not hidden
export const DEFAULT_COMMUNITY_REVIEWS: Review[] = [
  {
    id: 'seed-4',
    userId: 'somsri_teacher',
    userName: 'คุณครูสมศรีเคมี',
    userAvatar: 'graduation',
    rating: 5,
    comment: 'นำไปใช้เป็นสื่อการสอนในห้องเรียนได้ดีเยี่ยม นักเรียนแย่งกันตอบและสนใจวิชาเคมีมากขึ้นเยอะเลยค่ะ',
    timestamp: new Date(Date.now() - 3600000 * 48).toISOString(),
    createdAt: new Date(Date.now() - 3600000 * 48).toISOString()
  }
];

function getHiddenSeedIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(HIDDEN_SEED_REVIEWS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function addHiddenSeedId(id: string) {
  if (typeof window === 'undefined') return;
  try {
    const set = getHiddenSeedIds();
    set.add(id);
    localStorage.setItem(HIDDEN_SEED_REVIEWS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore
  }
}

function isBotReview(rev: Review): boolean {
  const uid = (rev.userId || '').toLowerCase();
  const uname = (rev.userName || '').toLowerCase();
  return uid === 'boss_3_1_id' || uid.startsWith('bot-') || uname.includes('บอส3/1');
}

export function calculateReviewStats(reviews: Review[]): ReviewStats {
  if (!reviews || reviews.length === 0) {
    return {
      averageRating: 5.0,
      totalReviews: 0,
      ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
    };
  }

  const ratingCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;

  for (const rev of reviews) {
    const r = Math.min(5, Math.max(1, Math.round(rev.rating || 5))) as 1 | 2 | 3 | 4 | 5;
    ratingCounts[r] = (ratingCounts[r] || 0) + 1;
    sum += rev.rating;
  }

  const averageRating = Math.round((sum / reviews.length) * 10) / 10;

  return {
    averageRating,
    totalReviews: reviews.length,
    ratingCounts
  };
}

/**
 * Load cached local reviews from localStorage
 */
export function getLocalCachedReviews(): Review[] {
  const hiddenSeeds = getHiddenSeedIds();
  const visibleDefaults = DEFAULT_COMMUNITY_REVIEWS.filter((r) => !hiddenSeeds.has(r.id || ''));
  if (typeof window === 'undefined') return visibleDefaults;
  try {
    const raw = localStorage.getItem(LOCAL_REVIEWS_STORAGE_KEY);
    if (!raw) return visibleDefaults;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((r: Review) => !isBotReview(r) && !hiddenSeeds.has(r.id || ''));
    }
  } catch (err) {
    console.warn('Failed to parse local cached reviews', err);
  }
  return visibleDefaults;
}

/**
 * Save reviews to local cache
 */
function saveLocalReviews(reviews: Review[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_REVIEWS_STORAGE_KEY, JSON.stringify(reviews.slice(0, 100)));
  } catch (err) {
    console.warn('Failed to save reviews cache locally', err);
  }
}

/**
 * Submit a rating & review to Firestore collection `reviews`
 */
export async function submitGameReview(data: {
  rating: number;
  comment?: string;
  userId?: string;
  userName?: string;
  userAvatar?: string;
}): Promise<Review> {
  const sanitizedRating = Math.min(5, Math.max(1, Math.round(data.rating)));
  const sanitizedComment = (data.comment || '').trim().slice(0, 1000);
  const sanitizedUserId = (data.userId || `guest_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`).slice(0, 128);
  const sanitizedUserName = (data.userName || 'ผู้เล่นทั่วไป').trim().slice(0, 100);
  const sanitizedUserAvatar = (data.userAvatar || 'star').slice(0, 64);
  const nowIso = new Date().toISOString();

  const reviewId = `rev_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

  const reviewPayload: Review = {
    id: reviewId,
    userId: sanitizedUserId,
    userName: sanitizedUserName,
    userAvatar: sanitizedUserAvatar,
    rating: sanitizedRating,
    comment: sanitizedComment,
    timestamp: nowIso,
    createdAt: nowIso
  };

  const existingLocal = getLocalCachedReviews();
  const updatedLocal = [reviewPayload, ...existingLocal.filter((r) => r.id !== reviewId)];
  saveLocalReviews(updatedLocal);

  try {
    const reviewDocRef = doc(db, REVIEWS_COLLECTION, reviewId);
    await setDoc(reviewDocRef, {
      userId: reviewPayload.userId,
      userName: reviewPayload.userName,
      userAvatar: reviewPayload.userAvatar,
      rating: reviewPayload.rating,
      comment: reviewPayload.comment,
      timestamp: reviewPayload.timestamp,
      createdAt: reviewPayload.createdAt
    });

    return reviewPayload;
  } catch (error) {
    console.warn('Firestore review submission error, cached locally:', error);
    try {
      handleFirestoreError(error, OperationType.CREATE, REVIEWS_COLLECTION);
    } catch {
      // Return the cached review so UX is not blocked even if offline
    }
    return reviewPayload;
  }
}

/**
 * Permanently delete a review from Firestore (Admin-only via atomic cryptographic proof batch).
 */
export async function deleteGameReviewAsAdmin(
  reviewId: string,
  adminProof: string | null
): Promise<{ ok: boolean; error?: string }> {
  if (!reviewId || !adminProof) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบแอดมินก่อนจึงจะลบรีวิวได้' };
  }

  // Handle removing local seed review cleanly
  if (reviewId.startsWith('seed-')) {
    addHiddenSeedId(reviewId);
    const nextLocal = getLocalCachedReviews().filter((r) => r.id !== reviewId);
    saveLocalReviews(nextLocal);
    return { ok: true };
  }

  const safeReviewId = sanitizeDocId(reviewId);
  try {
    const batch = writeBatch(db);
    // Write-only verification proof checked via SHA-256 in firestore.rules
    batch.set(doc(db, ADMIN_VERIFICATIONS_COLLECTION, safeReviewId), {
      proof: adminProof,
      targetId: safeReviewId,
      timestamp: Date.now()
    });
    batch.delete(doc(db, REVIEWS_COLLECTION, safeReviewId));
    await batch.commit();

    const nextLocal = getLocalCachedReviews().filter((r) => r.id !== safeReviewId);
    saveLocalReviews(nextLocal);
    return { ok: true };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.DELETE, `${REVIEWS_COLLECTION}/${safeReviewId}`);
    } catch {
      // handled below
    }
    return { ok: false, error: 'ไม่สามารถลบรีวิวได้ กรุณาตรวจสอบสิทธิ์แอดมินแล้วลองใหม่' };
  }
}

/**
 * Subscribe to real-time reviews from Firestore (bounded with limit 100)
 */
export function subscribeToGameReviews(
  onUpdate: (reviews: Review[], stats: ReviewStats) => void
): () => void {
  const initialCached = getLocalCachedReviews();
  onUpdate(initialCached, calculateReviewStats(initialCached));

  try {
    const reviewsQuery = query(collection(db, REVIEWS_COLLECTION), limit(100));

    const unsubscribe = onSnapshot(
      reviewsQuery,
      (snapshot) => {
        const hiddenSeeds = getHiddenSeedIds();
        const firestoreReviews: Review[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          const item: Review = {
            id: docSnap.id,
            userId: d.userId || 'guest',
            userName: d.userName || 'ผู้เล่นทั่วไป',
            userAvatar: d.userAvatar || 'star',
            rating: typeof d.rating === 'number' ? d.rating : 5,
            comment: d.comment || '',
            timestamp: d.timestamp || d.createdAt || new Date().toISOString(),
            createdAt: d.createdAt || d.timestamp || new Date().toISOString()
          };
          if (!isBotReview(item)) {
            firestoreReviews.push(item);
          }
        });

        firestoreReviews.sort((a, b) => {
          const timeA = new Date(a.timestamp).getTime() || 0;
          const timeB = new Date(b.timestamp).getTime() || 0;
          return timeB - timeA;
        });

        const mergedList = [...firestoreReviews];
        if (mergedList.length === 0) {
          for (const seed of DEFAULT_COMMUNITY_REVIEWS) {
            if (!hiddenSeeds.has(seed.id || '')) {
              mergedList.push(seed);
            }
          }
        }

        saveLocalReviews(mergedList);
        const stats = calculateReviewStats(mergedList);
        onUpdate(mergedList, stats);
      },
      (error) => {
        console.warn('Firestore onSnapshot error for reviews:', error);
        try {
          handleFirestoreError(error, OperationType.GET, REVIEWS_COLLECTION);
        } catch {
          const cached = getLocalCachedReviews();
          onUpdate(cached, calculateReviewStats(cached));
        }
      }
    );

    return unsubscribe;
  } catch (err) {
    console.warn('Failed to attach Firestore snapshot listener:', err);
    return () => {};
  }
}

/**
 * Format relative date time in Thai
 */
export function formatRelativeThaiTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    const now = Date.now();
    const diffSec = Math.floor((now - date.getTime()) / 1000);

    if (diffSec < 60) return 'เมื่อสักครู่';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)} นาทีที่แล้ว`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} ชั่วโมงที่แล้ว`;
    if (diffSec < 604800) return `${Math.floor(diffSec / 86400)} วันที่แล้ว`;

    return date.toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: '2-digit'
    });
  } catch {
    return 'เมื่อเร็วๆ นี้';
  }
}
