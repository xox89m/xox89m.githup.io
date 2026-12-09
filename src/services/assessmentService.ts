import { collection, doc, setDoc, getDocs, query, limit, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ASSESSMENT_QUESTIONS } from '../data/assessmentQuestions';

export type AssessmentPhase = 'pre' | 'post';

export interface AssessmentAnswerRecord {
  questionId: string;
  elementSymbol: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  answerTimeSec: number;
}

export interface AssessmentResultRecord {
  id?: string;
  sessionId: string;
  userId: string;
  userName: string;
  phase: AssessmentPhase;
  score: number;
  totalQuestions: number;
  accuracy: number;
  durationSec: number;
  elapsedPlaySec: number;
  answers: AssessmentAnswerRecord[];
  timestamp: string;
}

export interface LocalAssessmentProgress {
  sessionId: string;
  optionalName: string;
  preTestResult: AssessmentResultRecord | null;
  postTestResult: AssessmentResultRecord | null;
  preTestCompletedAt: number | null;
  playSecondsAfterPreTest: number;
}

export interface AssessmentComparisonRow {
  sessionId: string;
  userId: string;
  userName: string;
  pre: AssessmentResultRecord | null;
  post: AssessmentResultRecord | null;
  preScore: number | null;
  postScore: number | null;
  scoreDiff: number | null;
  preAccuracy: number | null;
  postAccuracy: number | null;
  accuracyDiff: number | null;
  latestTimestamp: string;
}

const ASSESSMENT_COLLECTION = 'assessment_results';
const LOCAL_PROGRESS_KEY = 'chem_assessment_progress_v1';
const LOCAL_RESULTS_BACKUP_KEY = 'chem_assessment_results_backup_v1';

function createAssessmentSessionId(): string {
  return `asess_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

export function loadAssessmentProgress(): LocalAssessmentProgress {
  if (typeof window === 'undefined') {
    return {
      sessionId: createAssessmentSessionId(),
      optionalName: '',
      preTestResult: null,
      postTestResult: null,
      preTestCompletedAt: null,
      playSecondsAfterPreTest: 0
    };
  }

  try {
    const raw = localStorage.getItem(LOCAL_PROGRESS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalAssessmentProgress>;
      return {
        sessionId: parsed.sessionId || createAssessmentSessionId(),
        optionalName: parsed.optionalName || '',
        preTestResult: parsed.preTestResult || null,
        postTestResult: parsed.postTestResult || null,
        preTestCompletedAt: typeof parsed.preTestCompletedAt === 'number' ? parsed.preTestCompletedAt : null,
        playSecondsAfterPreTest: typeof parsed.playSecondsAfterPreTest === 'number' ? parsed.playSecondsAfterPreTest : 0
      };
    }
  } catch (err) {
    console.warn('Could not load local assessment progress:', err);
  }

  const initial: LocalAssessmentProgress = {
    sessionId: createAssessmentSessionId(),
    optionalName: '',
    preTestResult: null,
    postTestResult: null,
    preTestCompletedAt: null,
    playSecondsAfterPreTest: 0
  };
  saveAssessmentProgress(initial);
  return initial;
}

export function saveAssessmentProgress(progress: LocalAssessmentProgress): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_PROGRESS_KEY, JSON.stringify(progress));
  } catch (err) {
    console.warn('Could not save local assessment progress:', err);
  }
}

export function getLocalAssessmentResults(): AssessmentResultRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_RESULTS_BACKUP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalAssessmentBackup(record: AssessmentResultRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const list = getLocalAssessmentResults();
    const filtered = list.filter((item) => item.id !== record.id);
    filtered.unshift(record);
    localStorage.setItem(LOCAL_RESULTS_BACKUP_KEY, JSON.stringify(filtered.slice(0, 300)));
  } catch (err) {
    console.warn('Could not save local assessment result backup:', err);
  }
}

function sanitizeId(raw: string, fallback: string): string {
  const cleaned = (raw || fallback).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned || fallback;
}

/**
 * Persist a Pre-Test or Post-Test result to both localStorage and Firestore `assessment_results`
 */
export async function saveAssessmentResult(params: {
  sessionId: string;
  userId: string;
  userName: string;
  phase: AssessmentPhase;
  answers: AssessmentAnswerRecord[];
  durationSec: number;
  elapsedPlaySec: number;
}): Promise<AssessmentResultRecord> {
  const totalQuestions = ASSESSMENT_QUESTIONS.length;
  const score = Math.max(0, Math.min(totalQuestions, params.answers.filter((a) => a.isCorrect).length));
  const accuracy = Math.round((score / totalQuestions) * 100);
  const timestamp = new Date().toISOString();
  const resultId = `assess_${params.phase}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const safeSessionId = sanitizeId(params.sessionId, `asess_${Date.now()}`);
  const safeUserId = sanitizeId(params.userId, 'guest');
  const safeUserName = (params.userName || 'ผู้เล่นทั่วไป').trim().slice(0, 100) || 'ผู้เล่นทั่วไป';
  const cleanDurationSec = Math.max(0, Math.min(3600, Math.round(params.durationSec)));
  const cleanElapsedPlaySec = Math.max(0, Math.min(864000, Math.round(params.elapsedPlaySec)));

  const cleanAnswers: AssessmentAnswerRecord[] = params.answers.slice(0, totalQuestions).map((ans) => ({
    questionId: ans.questionId.slice(0, 64),
    elementSymbol: ans.elementSymbol.slice(0, 16),
    selectedIndex: ans.selectedIndex,
    correctIndex: ans.correctIndex,
    isCorrect: Boolean(ans.isCorrect),
    answerTimeSec: Math.max(0, Math.min(600, Math.round(ans.answerTimeSec * 10) / 10))
  }));

  // Exact keys matching firestore.rules isValidAssessmentResult hasOnly
  const firestorePayload = {
    sessionId: safeSessionId,
    userId: safeUserId,
    userName: safeUserName,
    phase: params.phase,
    score,
    totalQuestions,
    accuracy,
    durationSec: cleanDurationSec,
    elapsedPlaySec: cleanElapsedPlaySec,
    answers: cleanAnswers,
    timestamp
  };

  const fullRecord: AssessmentResultRecord = {
    id: resultId,
    ...firestorePayload
  };

  // Always persist locally first
  saveLocalAssessmentBackup(fullRecord);

  try {
    const docRef = doc(db, ASSESSMENT_COLLECTION, resultId);
    await setDoc(docRef, firestorePayload);
  } catch (err) {
    console.warn('Could not save assessment result to Firestore, kept in local backup:', err);
    try {
      handleFirestoreError(err, OperationType.CREATE, `${ASSESSMENT_COLLECTION}/${resultId}`);
    } catch {
      // Do not block the player from entering or returning to the game
    }
  }

  return fullRecord;
}

function mergeAssessmentLists(remote: AssessmentResultRecord[], local: AssessmentResultRecord[]): AssessmentResultRecord[] {
  const map = new Map<string, AssessmentResultRecord>();
  for (const item of local) {
    const key = item.id || `${item.sessionId}_${item.phase}`;
    map.set(key, item);
  }
  for (const item of remote) {
    const key = item.id || `${item.sessionId}_${item.phase}`;
    map.set(key, item);
  }
  return Array.from(map.values()).sort(
    (a, b) => (new Date(b.timestamp).getTime() || 0) - (new Date(a.timestamp).getTime() || 0)
  );
}

export async function fetchAllAssessmentResults(maxItems: number = 500): Promise<AssessmentResultRecord[]> {
  const local = getLocalAssessmentResults();
  try {
    const ref = collection(db, ASSESSMENT_COLLECTION);
    const q = query(ref, limit(maxItems));
    const snapshot = await getDocs(q);
    const remote: AssessmentResultRecord[] = [];
    snapshot.forEach((docSnap) => {
      remote.push({ id: docSnap.id, ...(docSnap.data() as AssessmentResultRecord) });
    });
    return mergeAssessmentLists(remote, local);
  } catch (err) {
    console.warn('Could not fetch assessment_results from Firestore, using local backup:', err);
    return local;
  }
}

export function subscribeAssessmentResults(
  callback: (results: AssessmentResultRecord[]) => void,
  maxItems: number = 500
): () => void {
  const initialLocal = getLocalAssessmentResults();
  if (initialLocal.length > 0) {
    callback(initialLocal);
  }

  try {
    const ref = collection(db, ASSESSMENT_COLLECTION);
    const q = query(ref, limit(maxItems));
    return onSnapshot(
      q,
      (snapshot) => {
        const remote: AssessmentResultRecord[] = [];
        snapshot.forEach((docSnap) => {
          remote.push({ id: docSnap.id, ...(docSnap.data() as AssessmentResultRecord) });
        });
        callback(mergeAssessmentLists(remote, getLocalAssessmentResults()));
      },
      (err) => {
        console.warn('subscribeAssessmentResults error:', err);
        callback(getLocalAssessmentResults());
      }
    );
  } catch (err) {
    console.warn('Failed to attach assessment_results snapshot listener:', err);
    callback(getLocalAssessmentResults());
    return () => {};
  }
}

/**
 * Group Pre-Test and Post-Test records by sessionId so educators and players
 * can compare before-play and after-10-min scores side-by-side effortlessly.
 */
export function buildAssessmentComparisons(results: AssessmentResultRecord[]): AssessmentComparisonRow[] {
  const map = new Map<string, { pre: AssessmentResultRecord | null; post: AssessmentResultRecord | null }>();

  for (const item of results) {
    if (!item || !item.sessionId) continue;
    const pair = map.get(item.sessionId) || { pre: null, post: null };
    if (item.phase === 'pre') {
      if (!pair.pre || new Date(item.timestamp).getTime() >= new Date(pair.pre.timestamp).getTime()) {
        pair.pre = item;
      }
    } else if (item.phase === 'post') {
      if (!pair.post || new Date(item.timestamp).getTime() >= new Date(pair.post.timestamp).getTime()) {
        pair.post = item;
      }
    }
    map.set(item.sessionId, pair);
  }

  const rows: AssessmentComparisonRow[] = [];
  map.forEach((pair, sessionId) => {
    const primary = pair.post || pair.pre;
    if (!primary) return;

    const preScore = pair.pre ? pair.pre.score : null;
    const postScore = pair.post ? pair.post.score : null;
    const scoreDiff = preScore !== null && postScore !== null ? postScore - preScore : null;
    const preAccuracy = pair.pre ? pair.pre.accuracy : null;
    const postAccuracy = pair.post ? pair.post.accuracy : null;
    const accuracyDiff = preAccuracy !== null && postAccuracy !== null ? postAccuracy - preAccuracy : null;

    const preTs = pair.pre ? new Date(pair.pre.timestamp).getTime() : 0;
    const postTs = pair.post ? new Date(pair.post.timestamp).getTime() : 0;
    const latestTimestamp = postTs >= preTs ? (pair.post?.timestamp || primary.timestamp) : (pair.pre?.timestamp || primary.timestamp);

    rows.push({
      sessionId,
      userId: primary.userId,
      userName: pair.post?.userName || pair.pre?.userName || 'ผู้เล่นทั่วไป',
      pre: pair.pre,
      post: pair.post,
      preScore,
      postScore,
      scoreDiff,
      preAccuracy,
      postAccuracy,
      accuracyDiff,
      latestTimestamp
    });
  });

  return rows.sort(
    (a, b) => (new Date(b.latestTimestamp).getTime() || 0) - (new Date(a.latestTimestamp).getTime() || 0)
  );
}

/**
 * Download Pre-Test vs Post-Test comparison table as UTF-8 BOM CSV for Excel / Google Sheets.
 */
export function downloadAssessmentsCSV(comparisons: AssessmentComparisonRow[]): void {
  if (comparisons.length === 0) return;

  const headers = [
    'Session ID',
    'User ID',
    'ชื่อผู้เล่น',
    'คะแนนก่อนเล่น (Pre / 5)',
    'ความแม่นยำก่อนเล่น (%)',
    'เวลาก่อนเล่น (วินาที)',
    'คะแนนหลังเล่น 10 นาที (Post / 5)',
    'ความแม่นยำหลังเล่น (%)',
    'เวลาหลังเล่น (วินาที)',
    'ส่วนต่างคะแนน (Post - Pre)',
    'ส่วนต่างความแม่นยำ (%)',
    'ข้อ 1 Na (Pre -> Post)',
    'ข้อ 2 K (Pre -> Post)',
    'ข้อ 3 O (Pre -> Post)',
    'ข้อ 4 He (Pre -> Post)',
    'ข้อ 5 Au (Pre -> Post)',
    'เวลาทำ Pre-Test',
    'เวลาทำ Post-Test'
  ];

  const escapeCSV = (val: string | number | null | undefined): string => {
    if (val === undefined || val === null) return '';
    return `"${String(val).replace(/"/g, '""')}"`;
  };

  const getQuestionStatus = (row: AssessmentComparisonRow, idx: number): string => {
    const preAns = row.pre?.answers?.[idx];
    const postAns = row.post?.answers?.[idx];
    const preTxt = preAns ? (preAns.isCorrect ? 'ถูก' : 'ผิด') : '-';
    const postTxt = postAns ? (postAns.isCorrect ? 'ถูก' : 'ผิด') : '-';
    return `${preTxt} -> ${postTxt}`;
  };

  const rows = comparisons.map((row) => [
    escapeCSV(row.sessionId),
    escapeCSV(row.userId),
    escapeCSV(row.userName),
    escapeCSV(row.preScore !== null ? row.preScore : ''),
    escapeCSV(row.preAccuracy !== null ? row.preAccuracy : ''),
    escapeCSV(row.pre ? row.pre.durationSec : ''),
    escapeCSV(row.postScore !== null ? row.postScore : ''),
    escapeCSV(row.postAccuracy !== null ? row.postAccuracy : ''),
    escapeCSV(row.post ? row.post.durationSec : ''),
    escapeCSV(row.scoreDiff !== null ? (row.scoreDiff > 0 ? `+${row.scoreDiff}` : row.scoreDiff) : ''),
    escapeCSV(row.accuracyDiff !== null ? (row.accuracyDiff > 0 ? `+${row.accuracyDiff}%` : `${row.accuracyDiff}%`) : ''),
    escapeCSV(getQuestionStatus(row, 0)),
    escapeCSV(getQuestionStatus(row, 1)),
    escapeCSV(getQuestionStatus(row, 2)),
    escapeCSV(getQuestionStatus(row, 3)),
    escapeCSV(getQuestionStatus(row, 4)),
    escapeCSV(row.pre?.timestamp || ''),
    escapeCSV(row.post?.timestamp || '')
  ].join(','));

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  link.setAttribute('href', url);
  link.setAttribute('download', `periodic_table_pre_post_comparison_${dateStr}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
