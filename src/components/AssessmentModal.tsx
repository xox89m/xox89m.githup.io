import React, { useState, useEffect, useRef } from 'react';
import {
  ClipboardCheck,
  HeartHandshake,
  Sparkles,
  User,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Clock,
  TrendingUp,
  TrendingDown,
  Minus,
  BarChart3,
  BookOpen,
  FlaskConical,
  AlertCircle,
  AlertTriangle,
  LogIn,
  UserPlus,
  Eye,
  EyeOff
} from 'lucide-react';
import { ASSESSMENT_QUESTIONS } from '../data/assessmentQuestions';
import {
  AssessmentPhase,
  AssessmentAnswerRecord,
  AssessmentResultRecord,
  saveAssessmentResult
} from '../services/assessmentService';
import { trackAnswerEvent } from '../services/analytics';
import { UserProfile } from '../types';
import { soundManager } from '../utils/audio';
import type { AuthActionResult, UsernameCheckResult } from '../hooks/useAuth';

interface AssessmentModalProps {
  isOpen: boolean;
  phase: AssessmentPhase;
  user: UserProfile;
  sessionId: string;
  elapsedPlaySec: number;
  previousPreResult?: AssessmentResultRecord | null;
  onUpdateOptionalName: (name: string) => Promise<AuthActionResult> | void;
  onLoginPassword?: (username: string, password: string) => Promise<AuthActionResult>;
  onRegisterPassword?: (
    username: string,
    password: string,
    avatar?: string,
    email?: string
  ) => Promise<AuthActionResult>;
  onSignInGoogle?: () => Promise<AuthActionResult>;
  onCheckUsername?: (username: string) => Promise<UsernameCheckResult>;
  onComplete: (result: AssessmentResultRecord) => void;
}

const CHOICE_LABELS = ['ก', 'ข', 'ค', 'ง'];

function isDefaultGuestName(name: string): boolean {
  const trimmed = name.trim();
  return (
    !trimmed ||
    trimmed.startsWith('นักทดลองเคมี_') ||
    trimmed.startsWith('นักเคมี #') ||
    trimmed === 'ผู้เล่นทั่วไป'
  );
}

export const AssessmentModal: React.FC<AssessmentModalProps> = ({
  isOpen,
  phase,
  user,
  sessionId,
  elapsedPlaySec,
  previousPreResult,
  onUpdateOptionalName,
  onLoginPassword,
  onRegisterPassword,
  onSignInGoogle,
  onCheckUsername,
  onComplete
}) => {
  const [step, setStep] = useState<'account' | 'intro' | 'quiz' | 'summary'>('account');
  const [entryMode, setEntryMode] = useState<'guest' | 'login' | 'register'>('guest');

  // Guest mandatory nickname
  const [playerName, setPlayerName] = useState<string>('');
  const [nameError, setNameError] = useState<string>('');
  const [checkingName, setCheckingName] = useState<boolean>(false);

  // Login form
  const [loginUser, setLoginUser] = useState<string>('');
  const [loginPass, setLoginPass] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);

  // Register form
  const [regUsername, setRegUsername] = useState<string>('');
  const [regEmail, setRegEmail] = useState<string>('');
  const [regPass, setRegPass] = useState<string>('');
  const [regConfirmPass, setRegConfirmPass] = useState<string>('');
  const [regNameCheck, setRegNameCheck] = useState<{ checking: boolean; available?: boolean; reason?: string }>({
    checking: false
  });

  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Quiz state
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [answers, setAnswers] = useState<AssessmentAnswerRecord[]>([]);
  const [saving, setSaving] = useState<boolean>(false);
  const [completedResult, setCompletedResult] = useState<AssessmentResultRecord | null>(null);

  const testStartTimeRef = useRef<number>(Date.now());
  const questionStartTimeRef = useRef<number>(Date.now());

  // Initialize modal state whenever it opens or switches phase
  useEffect(() => {
    if (isOpen) {
      const isPrePhase = phase === 'pre';
      const alreadySignedIn = Boolean(
        !user.isGuest && (user.hasPassword || user.authProvider === 'google' || Boolean(user.email))
      );
      setStep(isPrePhase && !alreadySignedIn ? 'account' : 'intro');
      setEntryMode('guest');
      setCurrentIndex(0);
      setSelectedIdx(null);
      setAnswers([]);
      setSaving(false);
      setCompletedResult(null);
      setNameError('');
      setAuthNotice(null);
      setShowPassword(false);

      const currentName = typeof user.name === 'string' ? user.name : '';
      setPlayerName(isDefaultGuestName(currentName) ? '' : currentName);
      setRegUsername(isDefaultGuestName(currentName) ? '' : currentName);
    }
  }, [isOpen, phase]);

  // Live username check when registering on entry screen
  useEffect(() => {
    if (!isOpen || step !== 'account' || entryMode !== 'register' || !onCheckUsername) {
      return;
    }
    const trimmed = regUsername.trim();
    if (!trimmed) {
      setRegNameCheck({ checking: false });
      return;
    }
    if (trimmed.length < 2) {
      setRegNameCheck({ checking: false, available: false, reason: 'ชื่อต้องมีอย่างน้อย 2 ตัวอักษร' });
      return;
    }
    let cancelled = false;
    setRegNameCheck({ checking: true });
    const timer = setTimeout(async () => {
      const res = await onCheckUsername(trimmed);
      if (!cancelled) {
        setRegNameCheck({ checking: false, available: res.available, reason: res.reason });
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [regUsername, isOpen, step, entryMode, onCheckUsername]);

  if (!isOpen) return null;

  const isPre = phase === 'pre';
  const currentQuestion = ASSESSMENT_QUESTIONS[currentIndex];
  const progressPercent = Math.round(
    ((currentIndex + (selectedIdx !== null ? 1 : 0)) / ASSESSMENT_QUESTIONS.length) * 100
  );

  // Step 1A: Continue with mandatory nickname (no login required)
  const handleGuestNameContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    soundManager.playClick();
    setNameError('');
    setAuthNotice(null);

    const trimmed = playerName.trim();
    if (trimmed.length < 2 || trimmed.length > 24) {
      setNameError('กรุณาตั้งชื่อเล่น 2–24 ตัวอักษรก่อนเริ่มเล่น');
      return;
    }

    setCheckingName(true);
    const res = await onUpdateOptionalName(trimmed);
    setCheckingName(false);

    if (res && !res.ok) {
      setNameError(res.error || 'ชื่อนี้มีผู้เล่นอื่นใช้แล้ว กรุณาตั้งชื่ออื่น หรือเข้าสู่ระบบ');
      return;
    }

    soundManager.playCorrect();
    setStep('intro');
  };

  // Step 1B: Returning Login (Email / Username + Password, including unified Admin XOX89m)
  const handleEntryLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onLoginPassword) return;
    soundManager.playClick();
    setAuthNotice(null);

    if (!loginUser.trim() || !loginPass) {
      setAuthNotice({ type: 'error', text: 'กรุณากรอกชื่อผู้ใช้หรืออีเมล และรหัสผ่านให้ครบ' });
      return;
    }

    setAuthLoading(true);
    const res = await onLoginPassword(loginUser.trim(), loginPass);
    setAuthLoading(false);

    if (res.ok && res.user) {
      soundManager.playCorrect();
      setPlayerName(res.user.name);
      setLoginPass('');
      setAuthNotice({
        type: 'success',
        text: `เข้าสู่ระบบ "${res.user.name}" เรียบร้อยแล้ว`
      });
      setStep('intro');
    } else {
      setAuthNotice({ type: 'error', text: res.error || 'ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง' });
    }
  };

  // Step 1C: Register permanent account
  const handleEntryRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRegisterPassword) return;
    soundManager.playClick();
    setAuthNotice(null);

    const cleanName = regUsername.trim();
    const cleanEmail = regEmail.trim().toLowerCase();

    if (cleanName.length < 2 || cleanName.length > 24) {
      setAuthNotice({ type: 'error', text: 'ชื่อผู้ใช้ต้องมี 2–24 ตัวอักษร' });
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setAuthNotice({ type: 'error', text: 'รูปแบบอีเมลไม่ถูกต้อง' });
      return;
    }
    if (regPass.length < 4) {
      setAuthNotice({ type: 'error', text: 'รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร' });
      return;
    }
    if (regPass !== regConfirmPass) {
      setAuthNotice({ type: 'error', text: 'รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน' });
      return;
    }

    setAuthLoading(true);
    const res = await onRegisterPassword(cleanName, regPass, user.avatar, cleanEmail || undefined);
    setAuthLoading(false);

    if (res.ok) {
      soundManager.playCorrect();
      setPlayerName(cleanName);
      setRegPass('');
      setRegConfirmPass('');
      setAuthNotice({ type: 'success', text: `สมัครบัญชี "${cleanName}" เรียบร้อยแล้ว` });
      setStep('intro');
    } else {
      setAuthNotice({ type: 'error', text: res.error || 'ไม่สามารถสมัครสมาชิกได้ กรุณาลองใหม่' });
    }
  };

  // Step 1D: Real Google Sign-In via Firebase Auth Popup
  const handleEntryGoogleSignIn = async () => {
    if (!onSignInGoogle || authLoading) return;
    soundManager.playClick();
    setAuthNotice(null);
    setNameError('');
    setAuthLoading(true);
    const res = await onSignInGoogle();
    setAuthLoading(false);

    if (res.ok && res.user) {
      soundManager.playVictory();
      setPlayerName(res.user.name);
      setAuthNotice({
        type: 'success',
        text: `เข้าสู่ระบบด้วย Google (${res.user.email || res.user.name}) เรียบร้อยแล้ว`
      });
      setStep('intro');
    } else {
      setAuthNotice({ type: 'error', text: res.error || 'ไม่สามารถเข้าสู่ระบบด้วย Google ได้' });
    }
  };

  const handleStartQuiz = () => {
    soundManager.playClick();
    testStartTimeRef.current = Date.now();
    questionStartTimeRef.current = Date.now();
    setCurrentIndex(0);
    setSelectedIdx(null);
    setAnswers([]);
    setStep('quiz');
  };

  const handleSelectOption = async (optionIdx: number) => {
    if (selectedIdx !== null || saving || !currentQuestion) return;

    soundManager.playClick();
    setSelectedIdx(optionIdx);

    const answerTimeSec = Math.max(
      0.2,
      Math.round(((Date.now() - questionStartTimeRef.current) / 1000) * 10) / 10
    );
    const isCorrect = optionIdx === currentQuestion.correctIndex;

    const record: AssessmentAnswerRecord = {
      questionId: currentQuestion.id,
      elementSymbol: currentQuestion.elementSymbol,
      selectedIndex: optionIdx,
      correctIndex: currentQuestion.correctIndex,
      isCorrect,
      answerTimeSec
    };

    const nextAnswers = [...answers, record];
    setAnswers(nextAnswers);

    trackAnswerEvent({
      userId: user.id,
      questionId: `${phase}_${currentQuestion.id}`,
      elementSymbol: currentQuestion.elementSymbol,
      gameMode: isPre ? 'pre-test' : 'post-test',
      isCorrect,
      answerTime: answerTimeSec
    });

    const isLast = currentIndex + 1 >= ASSESSMENT_QUESTIONS.length;

    setTimeout(async () => {
      if (!isLast) {
        setCurrentIndex((prev) => prev + 1);
        setSelectedIdx(null);
        questionStartTimeRef.current = Date.now();
      } else {
        setSaving(true);
        const totalDurationSec = Math.max(1, Math.round((Date.now() - testStartTimeRef.current) / 1000));
        const effectiveName = playerName.trim() || user.name || 'ผู้เล่นทั่วไป';

        const saved = await saveAssessmentResult({
          sessionId,
          userId: user.id,
          userName: effectiveName,
          phase,
          answers: nextAnswers,
          durationSec: totalDurationSec,
          elapsedPlaySec
        });

        setCompletedResult(saved);
        setSaving(false);
        setStep('summary');
        soundManager.playVictory();
      }
    }, 360);
  };

  const handleFinishModal = () => {
    soundManager.playClick();
    if (completedResult) {
      onComplete(completedResult);
    }
  };

  const preScore = previousPreResult?.score ?? null;
  const postScore = completedResult?.score ?? null;
  const scoreDiff = !isPre && preScore !== null && postScore !== null ? postScore - preScore : null;
  const displayName = playerName.trim() || user.name;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label={
        step === 'account'
          ? 'เข้าสู่ระบบหรือตั้งชื่อเล่นก่อนเข้าเกม'
          : isPre
            ? 'แบบทดสอบตารางธาตุก่อนเล่น'
            : 'แบบทดสอบตารางธาตุหลังเล่น 10 นาที'
      }
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] overflow-hidden rounded-3xl bg-white dark:bg-zinc-950 border-2 border-slate-900 dark:border-zinc-700 shadow-[6px_6px_0px_#1e293b] dark:shadow-[6px_6px_0px_#000000] flex flex-col"
        style={{ fontFamily: "'Mali', 'Sarabun', sans-serif" }}
      >
        {/* Top Header */}
        <div
          className={`px-5 py-4 border-b-2 border-slate-900 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0 ${
            step === 'account'
              ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white'
              : isPre
                ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-slate-950'
                : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`h-11 w-11 rounded-2xl flex items-center justify-center border-2 shrink-0 shadow-xs ${
                step === 'account'
                  ? 'bg-white text-blue-700 border-slate-900'
                  : isPre
                    ? 'bg-slate-950 text-amber-300 border-slate-900'
                    : 'bg-white text-indigo-600 border-slate-900'
              }`}
            >
              {step === 'account' ? (
                <FlaskConical className="h-6 w-6" />
              ) : isPre ? (
                <ClipboardCheck className="h-6 w-6" />
              ) : (
                <BarChart3 className="h-6 w-6" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold opacity-90">
                {step === 'account'
                  ? 'เกมเกี่ยวกับตารางธาตุ · ขั้นที่ 1 จาก 2'
                  : isPre
                    ? 'ขั้นที่ 2 จาก 2 · แบบทดสอบก่อนเล่น'
                    : 'ครบ 10 นาทีแล้ว · ทดสอบวัดผล'}
              </div>
              <h2 className="text-base sm:text-lg font-black leading-tight truncate">
                {step === 'account'
                  ? 'ตั้งชื่อเล่น หรือ เข้าสู่ระบบ'
                  : isPre
                    ? 'แบบทดสอบตารางธาตุก่อนเล่น'
                    : 'แบบทดสอบวัดพัฒนาการหลังเล่น'}
              </h2>
            </div>
          </div>

          <div
            className={`px-2.5 py-1 rounded-xl border text-xs font-black shrink-0 ${
              step === 'account'
                ? 'bg-white/15 text-white border-white/30'
                : isPre
                  ? 'bg-white/95 text-slate-900 border-slate-900'
                  : 'bg-white/15 text-white border-white/30'
            }`}
          >
            {step === 'account' ? '1 / 2' : step === 'quiz' ? `${currentIndex + 1} / 5` : '5 ข้อ'}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* ==================== STEP 0: ENTRY LOGIN / MANDATORY NAME ==================== */}
          {step === 'account' && isPre && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {/* Real One-Click Google Sign-In */}
              {onSignInGoogle && (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={handleEntryGoogleSignIn}
                    className="w-full py-3 px-4 rounded-2xl bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-50 text-slate-900 dark:text-white font-black text-sm border-2 border-slate-900 dark:border-zinc-700 shadow-[3px_3px_0px_#1e293b] dark:shadow-[3px_3px_0px_#000000] active:translate-y-0.5 transition flex items-center justify-center gap-2.5 cursor-pointer"
                  >
                    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                      />
                    </svg>
                    <span>{authLoading ? 'กำลังเชื่อมต่อบัญชี Google...' : 'เข้าสู่ระบบด้วย Google'}</span>
                  </button>

                  {entryMode === 'guest' && authNotice && (
                    <div
                      className={`flex items-center gap-1.5 text-xs font-bold p-2.5 rounded-xl border ${
                        authNotice.type === 'error'
                          ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800'
                          : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800'
                      }`}
                    >
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{authNotice.text}</span>
                    </div>
                  )}

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-1 border-t border-slate-300 dark:border-zinc-800" />
                    <span className="px-2.5 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      หรือเลือกวิธีอื่น
                    </span>
                    <div className="flex-1 border-t border-slate-300 dark:border-zinc-800" />
                  </div>
                </div>
              )}

              {/* Mode Switcher */}
              <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-200/90 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    setEntryMode('guest');
                    setAuthNotice(null);
                    setNameError('');
                  }}
                  className={`py-2 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition cursor-pointer ${
                    entryMode === 'guest'
                      ? 'bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <User className="h-3.5 w-3.5 shrink-0" />
                  <span>ตั้งชื่อเล่น</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    setEntryMode('login');
                    setAuthNotice(null);
                    setNameError('');
                  }}
                  className={`py-2 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition cursor-pointer ${
                    entryMode === 'login'
                      ? 'bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5 shrink-0" />
                  <span>เข้าสู่ระบบ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundManager.playClick();
                    setEntryMode('register');
                    setAuthNotice(null);
                    setNameError('');
                  }}
                  className={`py-2 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition cursor-pointer ${
                    entryMode === 'register'
                      ? 'bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" />
                  <span>สมัครบัญชี</span>
                </button>
              </div>

              {/* OPTION 1: MANDATORY NICKNAME WITHOUT LOGIN */}
              {entryMode === 'guest' && (
                <form onSubmit={handleGuestNameContinue} className="space-y-3.5">
                  {/* Clear warning that unlogged progress will be lost next visit */}
                  <div className="rounded-2xl border-2 border-amber-400 dark:border-amber-700 bg-amber-100/90 dark:bg-amber-950/40 p-3.5 flex items-start gap-2.5">
                    <AlertTriangle className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="text-xs font-black text-amber-950 dark:text-amber-200">
                        ไม่จำเป็นต้องล็อคอิน แต่ต้องตั้งชื่อก่อนเล่น
                      </div>
                      <p className="text-[11px] font-bold text-amber-900 dark:text-amber-300/90 leading-relaxed">
                        หากไม่ล็อคอินหรือสมัครบัญชีไว้ เข้าเล่นครั้งหน้าข้อมูลและคะแนนของคุณจะหาย
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="entry-mandatory-name"
                      className="flex items-center justify-between text-xs font-black text-slate-900 dark:text-white"
                    >
                      <span>ตั้งชื่อเล่นของคุณ (บังคับ)</span>
                      <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">จำเป็น</span>
                    </label>
                    <input
                      id="entry-mandatory-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={24}
                      autoFocus
                      value={playerName}
                      onChange={(e) => {
                        setPlayerName(e.target.value);
                        setNameError('');
                      }}
                      placeholder="พิมพ์ชื่อเล่นของคุณ เช่น ฟ้าใส, เต้ยเคมี"
                      className="w-full px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-zinc-900 border-2 border-slate-400 dark:border-zinc-700 focus:border-blue-600 dark:focus:border-cyan-400 focus:bg-white dark:focus:bg-black focus:outline-none text-sm font-bold text-slate-950 dark:text-white placeholder:text-slate-500"
                    />
                  </div>

                  {nameError && (
                    <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 p-2.5 rounded-xl border border-rose-300 dark:border-rose-800">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{nameError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={checkingName || playerName.trim().length < 2}
                    className="w-full py-3.5 px-5 rounded-2xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-slate-950 font-black text-sm border-2 border-slate-900 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#000000] active:translate-y-0.5 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>
                      {checkingName ? 'กำลังตรวจสอบชื่อ...' : 'ยืนยันชื่อและไปทำแบบทดสอบ'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        setEntryMode('register');
                      }}
                      className="text-xs font-bold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer"
                    >
                      อยากเก็บคะแนนไว้เล่นต่อครั้งหน้า? สมัครบัญชีเลย
                    </button>
                  </div>
                </form>
              )}

              {/* OPTION 2: LOGIN EXISTING ACCOUNT */}
              {entryMode === 'login' && (
                <form onSubmit={handleEntryLogin} className="space-y-3">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    เข้าสู่ระบบด้วยชื่อผู้ใช้หรืออีเมลเดิม เพื่อดึงคะแนนและข้อมูลเดิมกลับมาเล่นต่อ
                  </p>

                  <div>
                    <label className="text-xs font-black text-slate-900 dark:text-slate-200 block mb-1">
                      ชื่อผู้ใช้ หรือ อีเมล:
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="กรอกชื่อผู้ใช้ หรือ อีเมล"
                      value={loginUser}
                      onChange={(e) => {
                        setLoginUser(e.target.value);
                        setAuthNotice(null);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border-2 border-slate-400 dark:border-zinc-700 focus:border-blue-600 dark:focus:border-cyan-400 focus:bg-white dark:focus:bg-black focus:outline-none text-sm font-bold text-slate-950 dark:text-white placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-black text-slate-900 dark:text-slate-200 block mb-1">
                      รหัสผ่าน:
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        placeholder="กรอกรหัสผ่าน"
                        value={loginPass}
                        onChange={(e) => {
                          setLoginPass(e.target.value);
                          setAuthNotice(null);
                        }}
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-slate-50 dark:bg-zinc-900 border-2 border-slate-400 dark:border-zinc-700 focus:border-blue-600 dark:focus:border-cyan-400 focus:bg-white dark:focus:bg-black focus:outline-none text-sm font-bold text-slate-950 dark:text-white placeholder:text-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-2.5 text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                        aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {authNotice && (
                    <div
                      className={`flex items-center gap-1.5 text-xs font-bold p-2.5 rounded-xl border ${
                        authNotice.type === 'error'
                          ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800'
                          : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800'
                      }`}
                    >
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{authNotice.text}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full py-3.5 px-5 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-black text-sm border-2 border-slate-900 shadow-[4px_4px_0px_#1e293b] active:translate-y-0.5 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogIn className="h-4 w-4" />
                    <span>{authLoading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบและไปทำแบบทดสอบ'}</span>
                  </button>
                </form>
              )}

              {/* OPTION 3: REGISTER PERMANENT ACCOUNT */}
              {entryMode === 'register' && (
                <form onSubmit={handleEntryRegister} className="space-y-3">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    สมัครบัญชีครั้งเดียวเพื่อเก็บคะแนน เลเวล และสถิติการเรียนไว้เล่นต่อได้ทุกครั้ง
                  </p>

                  <div>
                    <label className="text-xs font-black text-slate-900 dark:text-slate-200 block mb-1">
                      ชื่อผู้ใช้ (ห้ามซ้ำใคร):
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={24}
                      placeholder="ตั้งชื่อเล่นเฉพาะของคุณ"
                      value={regUsername}
                      onChange={(e) => {
                        setRegUsername(e.target.value);
                        setAuthNotice(null);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border-2 border-slate-400 dark:border-zinc-700 focus:border-blue-600 dark:focus:border-cyan-400 focus:bg-white dark:focus:bg-black focus:outline-none text-sm font-bold text-slate-950 dark:text-white placeholder:text-slate-500"
                    />
                    {regUsername.trim().length > 0 && (
                      <div className="mt-1 text-[11px] font-bold">
                        {regNameCheck.checking ? (
                          <span className="text-slate-600 dark:text-slate-400">กำลังตรวจสอบชื่อ...</span>
                        ) : regNameCheck.available === true ? (
                          <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>ชื่อนี้ใช้ได้</span>
                          </span>
                        ) : regNameCheck.available === false ? (
                          <span className="text-rose-600 dark:text-rose-400 flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5" />
                            <span>{regNameCheck.reason || 'ชื่อนี้มีคนใช้แล้ว'}</span>
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-black text-slate-900 dark:text-slate-200 block mb-1">
                      อีเมล (ไม่บังคับ):
                    </label>
                    <input
                      type="email"
                      maxLength={120}
                      placeholder="example@email.com"
                      value={regEmail}
                      onChange={(e) => {
                        setRegEmail(e.target.value);
                        setAuthNotice(null);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border-2 border-slate-400 dark:border-zinc-700 focus:border-blue-600 dark:focus:border-cyan-400 focus:bg-white dark:focus:bg-black focus:outline-none text-sm font-bold text-slate-950 dark:text-white placeholder:text-slate-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-xs font-black text-slate-900 dark:text-slate-200 block mb-1">
                        รหัสผ่าน (4 ตัวขึ้นไป):
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={4}
                        maxLength={64}
                        placeholder="ตั้งรหัสผ่าน"
                        value={regPass}
                        onChange={(e) => {
                          setRegPass(e.target.value);
                          setAuthNotice(null);
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border-2 border-slate-400 dark:border-zinc-700 focus:border-blue-600 dark:focus:border-cyan-400 focus:bg-white dark:focus:bg-black focus:outline-none text-sm font-bold text-slate-950 dark:text-white placeholder:text-slate-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-black text-slate-900 dark:text-slate-200 block mb-1">
                        ยืนยันรหัสผ่าน:
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={4}
                        maxLength={64}
                        placeholder="กรอกซ้ำอีกครั้ง"
                        value={regConfirmPass}
                        onChange={(e) => {
                          setRegConfirmPass(e.target.value);
                          setAuthNotice(null);
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border-2 border-slate-400 dark:border-zinc-700 focus:border-blue-600 dark:focus:border-cyan-400 focus:bg-white dark:focus:bg-black focus:outline-none text-sm font-bold text-slate-950 dark:text-white placeholder:text-slate-500"
                      />
                    </div>
                  </div>

                  {authNotice && (
                    <div
                      className={`flex items-center gap-1.5 text-xs font-bold p-2.5 rounded-xl border ${
                        authNotice.type === 'error'
                          ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800'
                          : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800'
                      }`}
                    >
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{authNotice.text}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={authLoading || regNameCheck.available === false}
                    className="w-full py-3.5 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-sm border-2 border-slate-900 shadow-[4px_4px_0px_#1e293b] active:translate-y-0.5 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <UserPlus className="h-4 w-4" />
                    <span>{authLoading ? 'กำลังสมัครบัญชี...' : 'สมัครบัญชีและไปทำแบบทดสอบ'}</span>
                  </button>
                </form>
              )}
            </div>
          )}

          {/* ==================== STEP 1: PRE/POST QUIZ INTRO ==================== */}
          {step === 'intro' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {/* Confirmed player identity bar (Pre-Test) */}
              {isPre && (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-100 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="h-8 w-8 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                      <User className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-black text-slate-950 dark:text-white truncate">
                        ผู้เล่น: {displayName}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-400">
                        {user.hasPassword ? 'เข้าสู่ระบบแล้ว · เก็บข้อมูลถาวร' : 'เล่นแบบไม่ล็อคอิน (ข้อมูลหายเมื่อเข้าครั้งหน้า)'}
                      </div>
                    </div>
                  </div>
                  {!user.hasPassword && (
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        setStep('account');
                      }}
                      className="text-[11px] font-black text-blue-700 dark:text-cyan-400 hover:underline shrink-0 cursor-pointer"
                    >
                      เปลี่ยนชื่อ
                    </button>
                  )}
                </div>
              )}

              {/* Friendly Appeal Banner */}
              <div
                className={`rounded-2xl border-2 p-4 space-y-2 ${
                  isPre
                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-400 dark:border-amber-700/70'
                    : 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-400 dark:border-indigo-700/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border ${
                      isPre
                        ? 'bg-amber-200 dark:bg-amber-900/60 text-amber-950 dark:text-amber-200 border-amber-400'
                        : 'bg-indigo-200 dark:bg-indigo-900/60 text-indigo-950 dark:text-indigo-200 border-indigo-400'
                    }`}
                  >
                    {isPre ? <HeartHandshake className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-slate-950 dark:text-white leading-snug">
                    {isPre
                      ? 'ช่วยทำแบบทดสอบก่อนเล่นหน่อยน้าา'
                      : 'เล่นครบ 10 นาทีแล้ว ช่วยทำแบบทดสอบซ้ำอีกครั้งน้าา'}
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-300 font-semibold leading-relaxed">
                  {isPre
                    ? 'ขอเวลาสั้นๆ แค่ 5 ข้อก่อนเข้าเกม เพื่อเก็บคะแนนพื้นฐาน และหลังเล่นครบ 10 นาทีจะชวนทำซ้ำอีกครั้งเพื่อดูพัฒนาการของคุณ'
                    : 'มาลองทำแบบทดสอบชุดเดิม 5 ข้ออีกครั้ง เพื่อดูว่าหลังเล่นเกมแล้วจำธาตุได้แม่นขึ้นแค่ไหน'}
                </p>
              </div>

              {/* Post-Test Previous Pre-Test Summary */}
              {!isPre && previousPreResult && (
                <div className="rounded-2xl border-2 border-slate-300 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-cyan-300 flex items-center justify-center border border-blue-300 dark:border-blue-800">
                      <FlaskConical className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-xs font-black text-slate-950 dark:text-white">
                        คะแนนก่อนเล่น ({previousPreResult.userName})
                      </div>
                      <div className="text-[11px] text-slate-700 dark:text-slate-400 font-semibold">
                        มาดูกันว่ารอบนี้จะได้สูงขึ้นไหม
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-black text-blue-700 dark:text-cyan-400">
                      {previousPreResult.score} / {previousPreResult.totalQuestions}
                    </div>
                    <div className="text-[10px] font-bold text-slate-700 dark:text-slate-400">
                      {previousPreResult.accuracy}%
                    </div>
                  </div>
                </div>
              )}

              {/* Info bullets */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-slate-300 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-2.5">
                  <div className="text-sm font-black text-blue-700 dark:text-cyan-400">5 ข้อ</div>
                  <div className="text-[10px] font-bold text-slate-700 dark:text-slate-400">คำถามตารางธาตุ</div>
                </div>
                <div className="rounded-xl border border-slate-300 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-2.5">
                  <div className="text-sm font-black text-amber-700 dark:text-amber-400">~1 นาที</div>
                  <div className="text-[10px] font-bold text-slate-700 dark:text-slate-400">ทำเสร็จไวมาก</div>
                </div>
                <div className="rounded-xl border border-slate-300 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-2.5">
                  <div className="text-sm font-black text-emerald-700 dark:text-emerald-400">วัดผล</div>
                  <div className="text-[10px] font-bold text-slate-700 dark:text-slate-400">เทียบก่อน-หลัง</div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleStartQuiz}
                className="w-full py-3.5 px-5 rounded-2xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-white dark:text-slate-950 font-black text-sm border-2 border-slate-900 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#000000] active:translate-y-0.5 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {isPre ? 'เริ่มทำแบบทดสอบก่อนเล่น (5 ข้อ)' : 'เริ่มทำแบบทดสอบหลังเล่น (5 ข้อ)'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* ==================== STEP 2: 5-QUESTION QUIZ ==================== */}
          {step === 'quiz' && currentQuestion && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-black text-slate-700 dark:text-slate-400">
                  <span>ข้อที่ {currentIndex + 1} จาก {ASSESSMENT_QUESTIONS.length}</span>
                  <span className="text-blue-700 dark:text-cyan-400">{progressPercent}%</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden border border-slate-300 dark:border-zinc-700">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isPre ? 'bg-amber-500' : 'bg-indigo-500'
                    }`}
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              <div className="rounded-2xl border-2 border-slate-900 dark:border-zinc-700 bg-slate-100 dark:bg-zinc-900 p-4 sm:p-5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-900 dark:text-cyan-300 text-[11px] font-black mb-2">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>ข้อที่ {currentQuestion.order}</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-950 dark:text-white leading-snug">
                  {currentQuestion.question}
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {currentQuestion.options.map((option, idx) => {
                  const isPicked = selectedIdx === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={selectedIdx !== null || saving}
                      onClick={() => handleSelectOption(idx)}
                      className={`w-full p-3.5 rounded-2xl border-2 text-left font-bold text-sm transition flex items-center gap-3 cursor-pointer ${
                        isPicked
                          ? 'bg-blue-600 border-slate-900 text-white shadow-[3px_3px_0px_#1e293b] scale-[1.01]'
                          : 'bg-white dark:bg-zinc-900 border-slate-400 dark:border-zinc-700 text-slate-950 dark:text-white hover:border-blue-600 dark:hover:border-cyan-400 hover:bg-blue-50 dark:hover:bg-zinc-800'
                      } disabled:cursor-default`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border text-xs font-black ${
                          isPicked
                            ? 'bg-white text-blue-700 border-white'
                            : 'bg-slate-200/80 dark:bg-zinc-800 text-slate-800 dark:text-slate-200 border-slate-400 dark:border-zinc-600'
                        }`}
                      >
                        {CHOICE_LABELS[idx]}
                      </span>
                      <span className="flex-1">{option}</span>
                      {isPicked && <CheckCircle2 className="h-4 w-4 text-white shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {saving && (
                <div className="text-center text-xs font-bold text-blue-700 dark:text-cyan-400 py-1">
                  กำลังบันทึกผลการทดสอบ...
                </div>
              )}
            </div>
          )}

          {/* ==================== STEP 3: SUMMARY & COMPARISON ==================== */}
          {step === 'summary' && completedResult && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {isPre ? (
                <>
                  <div className="rounded-2xl border-2 border-slate-900 dark:border-zinc-700 bg-amber-50 dark:bg-zinc-900 p-5 text-center space-y-2">
                    <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-white border-2 border-slate-900 shadow-xs mx-auto">
                      <CheckCircle2 className="h-6 w-6" />
                    </div>
                    <h3 className="text-lg font-black text-slate-950 dark:text-white">
                      ทำแบบทดสอบก่อนเล่นครบ 5 ข้อแล้ว!
                    </h3>
                    <div className="text-3xl font-black text-blue-700 dark:text-cyan-400">
                      {completedResult.score} / {completedResult.totalQuestions}{' '}
                      <span className="text-base font-bold text-slate-600 dark:text-slate-400">
                        ({completedResult.accuracy}%)
                      </span>
                    </div>
                    <p className="text-xs text-slate-800 dark:text-slate-300 font-semibold leading-relaxed">
                      บันทึกข้อมูลของ <strong>{completedResult.userName}</strong> เรียบร้อยแล้ว
                      หลังเล่นครบ 10 นาทีจะชวนทำซ้ำอีกครั้งพร้อมเฉลย
                    </p>
                  </div>

                  <div className="rounded-xl border border-blue-300 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/30 p-3 flex items-start gap-2.5 text-xs text-blue-950 dark:text-blue-200 font-semibold">
                    <BookOpen className="h-4 w-4 text-blue-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                    <span>
                      ยังไม่เฉลยคำตอบตอนนี้ เพื่อให้การทดสอบซ้ำหลังเล่นวัดผลได้แม่นยำที่สุด
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleFinishModal}
                    className="w-full py-3.5 px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black text-sm border-2 border-slate-900 shadow-[4px_4px_0px_#1e293b] active:translate-y-0.5 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>เข้าสู่เกมตารางธาตุเลย</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <>
                  <div className="rounded-2xl border-2 border-slate-900 dark:border-zinc-700 bg-gradient-to-br from-blue-50 via-white to-emerald-50 dark:from-zinc-900 dark:via-zinc-900 dark:to-emerald-950/30 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-black text-slate-950 dark:text-white">
                        สรุปผล ก่อนเล่น vs หลังเล่น 10 นาที
                      </h3>
                      {scoreDiff !== null && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black border ${
                            scoreDiff > 0
                              ? 'bg-emerald-500 text-white border-emerald-700'
                              : scoreDiff < 0
                                ? 'bg-rose-500 text-white border-rose-700'
                                : 'bg-slate-200 dark:bg-zinc-800 text-slate-900 dark:text-slate-200 border-slate-400'
                          }`}
                        >
                          {scoreDiff > 0 ? (
                            <TrendingUp className="h-3.5 w-3.5" />
                          ) : scoreDiff < 0 ? (
                            <TrendingDown className="h-3.5 w-3.5" />
                          ) : (
                            <Minus className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {scoreDiff > 0 ? `+${scoreDiff} ข้อ` : scoreDiff < 0 ? `${scoreDiff} ข้อ` : 'เท่าเดิม'}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-white dark:bg-zinc-950 border-2 border-slate-300 dark:border-zinc-800 p-3 text-center">
                        <div className="text-[11px] font-bold text-slate-700 dark:text-slate-400">
                          ก่อนเล่น
                        </div>
                        <div className="text-2xl font-black text-slate-900 dark:text-slate-200 mt-1">
                          {preScore !== null ? `${preScore} / 5` : '-'}
                        </div>
                        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                          {previousPreResult ? `${previousPreResult.accuracy}%` : 'ไม่มีข้อมูล'}
                        </div>
                      </div>

                      <div className="rounded-2xl bg-white dark:bg-zinc-950 border-2 border-emerald-500 dark:border-emerald-600 p-3 text-center">
                        <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-400">
                          หลังเล่น 10 นาที
                        </div>
                        <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1">
                          {completedResult.score} / 5
                        </div>
                        <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                          {completedResult.accuracy}%
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-black text-slate-800 dark:text-slate-300">
                      เฉลยและเปรียบเทียบรายข้อ (1–5)
                    </div>
                    {ASSESSMENT_QUESTIONS.map((q, idx) => {
                      const preAns = previousPreResult?.answers?.[idx];
                      const postAns = completedResult.answers[idx];
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-slate-300 dark:border-zinc-800 bg-slate-100/80 dark:bg-zinc-900 p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-black text-slate-950 dark:text-white">
                              ข้อ {q.order} ({q.elementSymbol}): {q.options[q.correctIndex]}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-black">
                              {preAns && (
                                <span
                                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md ${
                                    preAns.isCorrect
                                      ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
                                      : 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300'
                                  }`}
                                >
                                  ก่อน: {preAns.isCorrect ? 'ถูก' : 'ผิด'}
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md ${
                                  postAns?.isCorrect
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-rose-600 text-white'
                                }`}
                              >
                                {postAns?.isCorrect ? (
                                  <CheckCircle2 className="h-3 w-3" />
                                ) : (
                                  <XCircle className="h-3 w-3" />
                                )}
                                <span>หลัง: {postAns?.isCorrect ? 'ถูก' : 'ผิด'}</span>
                              </span>
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-700 dark:text-slate-400 leading-snug">
                            {q.explanation}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={handleFinishModal}
                    className="w-full py-3.5 px-5 rounded-2xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-white dark:text-slate-950 font-black text-sm border-2 border-slate-900 shadow-[4px_4px_0px_#1e293b] active:translate-y-0.5 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>บันทึกผลเรียบร้อย · กลับเข้าสู่เกม</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
