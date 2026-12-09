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
  KeyRound,
  LogIn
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
import type { AuthActionResult } from '../hooks/useAuth';

interface AssessmentModalProps {
  isOpen: boolean;
  phase: AssessmentPhase;
  user: UserProfile;
  sessionId: string;
  elapsedPlaySec: number;
  previousPreResult?: AssessmentResultRecord | null;
  onUpdateOptionalName: (name: string) => Promise<AuthActionResult> | void;
  onLoginPassword?: (username: string, password: string) => Promise<AuthActionResult>;
  onComplete: (result: AssessmentResultRecord) => void;
}

const CHOICE_LABELS = ['ก', 'ข', 'ค', 'ง'];

export const AssessmentModal: React.FC<AssessmentModalProps> = ({
  isOpen,
  phase,
  user,
  sessionId,
  elapsedPlaySec,
  previousPreResult,
  onUpdateOptionalName,
  onLoginPassword,
  onComplete
}) => {
  const [step, setStep] = useState<'intro' | 'quiz' | 'summary'>('intro');
  const [optionalName, setOptionalName] = useState<string>('');
  const [nameError, setNameError] = useState<string>('');
  const [checkingName, setCheckingName] = useState<boolean>(false);
  const [showReturningLogin, setShowReturningLogin] = useState<boolean>(false);
  const [loginUser, setLoginUser] = useState<string>('');
  const [loginPass, setLoginPass] = useState<string>('');
  const [loginLoading, setLoginLoading] = useState<boolean>(false);
  const [loginNotice, setLoginNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [answers, setAnswers] = useState<AssessmentAnswerRecord[]>([]);
  const [saving, setSaving] = useState<boolean>(false);
  const [completedResult, setCompletedResult] = useState<AssessmentResultRecord | null>(null);

  const testStartTimeRef = useRef<number>(Date.now());
  const questionStartTimeRef = useRef<number>(Date.now());

  // Reset modal internal state whenever it opens or switches phase
  useEffect(() => {
    if (isOpen) {
      setStep('intro');
      setCurrentIndex(0);
      setSelectedIdx(null);
      setAnswers([]);
      setSaving(false);
      setCompletedResult(null);
      setNameError('');
      setShowReturningLogin(false);
      setLoginNotice(null);
      // Pre-fill only if user already has a customized non-default name
      const currentName = typeof user.name === 'string' ? user.name : '';
      const isDefaultGuest =
        user.isGuest &&
        (currentName.startsWith('นักทดลองเคมี_') ||
          currentName.startsWith('นักเคมี #') ||
          currentName === 'ผู้เล่นทั่วไป');
      setOptionalName(isDefaultGuest ? '' : currentName);
    }
  }, [isOpen, phase]);

  if (!isOpen) return null;

  const isPre = phase === 'pre';
  const currentQuestion = ASSESSMENT_QUESTIONS[currentIndex];
  const progressPercent = Math.round(((currentIndex + (selectedIdx !== null ? 1 : 0)) / ASSESSMENT_QUESTIONS.length) * 100);

  const handleReturningLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onLoginPassword) return;
    setLoginNotice(null);
    if (!loginUser.trim() || !loginPass) {
      setLoginNotice({ type: 'error', text: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่านให้ครบถ้วน' });
      return;
    }
    setLoginLoading(true);
    const res = await onLoginPassword(loginUser.trim(), loginPass);
    setLoginLoading(false);
    if (res.ok && res.user) {
      soundManager.playCorrect();
      setOptionalName(res.user.name);
      setNameError('');
      setLoginPass('');
      setShowReturningLogin(false);
      setLoginNotice({
        type: 'success',
        text: `เข้าสู่ระบบบัญชี "${res.user.name}" เรียบร้อยแล้ว (${res.user.totalPoints.toLocaleString()} แต้ม)`
      });
    } else {
      setLoginNotice({ type: 'error', text: res.error || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    }
  };

  const handleStartQuiz = async () => {
    soundManager.playClick();
    setNameError('');
    const trimmed = optionalName.trim();
    if (isPre && trimmed.length > 0 && trimmed !== user.name) {
      setCheckingName(true);
      const res = await onUpdateOptionalName(trimmed);
      setCheckingName(false);
      if (res && !res.ok) {
        setNameError(res.error || 'ชื่อนี้มีผู้เล่นอื่นใช้แล้ว กรุณาใช้ชื่ออื่น หรือเข้าสู่ระบบด้วยรหัสเดิม');
        return;
      }
    }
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

    const answerTimeSec = Math.max(0.2, Math.round(((Date.now() - questionStartTimeRef.current) / 1000) * 10) / 10);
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

    // Also log into play_logs for unified learning analytics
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
        const effectiveName = optionalName.trim() || user.name || 'ผู้เล่นทั่วไป';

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

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label={isPre ? 'แบบทดสอบตารางธาตุก่อนเล่น' : 'แบบทดสอบตารางธาตุหลังเล่น 10 นาที'}
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] overflow-hidden rounded-3xl bg-white dark:bg-zinc-950 border-2 border-slate-900 dark:border-zinc-700 shadow-[6px_6px_0px_#1e293b] dark:shadow-[6px_6px_0px_#000000] flex flex-col"
        style={{ fontFamily: "'Mali', 'Sarabun', sans-serif" }}
      >
        {/* Top Header */}
        <div
          className={`px-5 py-4 border-b-2 border-slate-900 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0 ${
            isPre
              ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-slate-950'
              : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`h-11 w-11 rounded-2xl flex items-center justify-center border-2 shrink-0 shadow-xs ${
                isPre
                  ? 'bg-slate-950 text-amber-300 border-slate-900'
                  : 'bg-white text-indigo-600 border-slate-900'
              }`}
            >
              {isPre ? <ClipboardCheck className="h-6 w-6" /> : <BarChart3 className="h-6 w-6" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                    isPre
                      ? 'bg-slate-950 text-amber-300 border-slate-900'
                      : 'bg-amber-300 text-slate-950 border-slate-900'
                  }`}
                >
                  {isPre ? 'ก่อนเริ่มเล่น · บังคับ 5 ข้อ' : 'ครบ 10 นาทีแล้ว · ทดสอบซ้ำ 5 ข้อ'}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-black leading-tight mt-0.5 truncate">
                {isPre ? 'แบบทดสอบตารางธาตุก่อนเล่น' : 'แบบทดสอบวัดพัฒนาการหลังเล่น'}
              </h2>
            </div>
          </div>

          <div
            className={`px-2.5 py-1 rounded-xl border text-xs font-black shrink-0 ${
              isPre
                ? 'bg-white/90 text-slate-900 border-slate-900'
                : 'bg-white/15 text-white border-white/30'
            }`}
          >
            {step === 'quiz' ? `${currentIndex + 1} / 5` : '5 ข้อ'}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* ==================== STEP 1: INTRO ==================== */}
          {step === 'intro' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {/* Friendly Appeal Banner */}
              <div
                className={`rounded-2xl border-2 p-4 space-y-2 ${
                  isPre
                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/70'
                    : 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-300 dark:border-indigo-700/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border ${
                      isPre
                        ? 'bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 border-amber-400'
                        : 'bg-indigo-200 dark:bg-indigo-900/60 text-indigo-900 dark:text-indigo-200 border-indigo-400'
                    }`}
                  >
                    {isPre ? <HeartHandshake className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
                    {isPre
                      ? 'ช่วยทำแบบทดสอบก่อนเล่นหน่อยน้าา'
                      : 'เล่นครบ 10 นาทีแล้ว ช่วยทำแบบทดสอบซ้ำอีกครั้งน้าา'}
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 font-semibold leading-relaxed">
                  {isPre
                    ? 'ขอเวลาสั้นๆ เพียง 5 ข้อเกี่ยวกับตารางธาตุก่อนเข้าเกม เพื่อเก็บคะแนนพื้นฐาน และหลังจากเล่นครบ 10 นาที ระบบจะให้ลองทำชุดเดิมอีกครั้งเพื่อเปรียบเทียบพัฒนาการของเธอได้ง่ายๆ เลย'
                    : 'ตอนนี้เล่นครบ 10 นาทีแล้ว มาลองทำแบบทดสอบตารางธาตุชุดเดิม 5 ข้ออีกครั้ง เพื่อดูว่าหลังจากเล่นเกมไปแล้ว จำธาตุได้แม่นขึ้นแค่ไหน พร้อมบันทึกผลเปรียบเทียบให้ทันที'}
                </p>
              </div>

              {/* Optional Name Input & Returning Account Login (Pre-Test only) */}
              {isPre && (
                <div className="rounded-2xl border-2 border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-4 space-y-2.5">
                  <label
                    htmlFor="assessment-optional-name"
                    className="flex items-center justify-between text-xs font-black text-slate-800 dark:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <User className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
                      <span>ใส่ชื่อเล่นของคุณ (ห้ามซ้ำใคร)</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-zinc-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                      ไม่บังคับ
                    </span>
                  </label>
                  <input
                    id="assessment-optional-name"
                    type="text"
                    maxLength={24}
                    value={optionalName}
                    onChange={(e) => {
                      setOptionalName(e.target.value);
                      setNameError('');
                    }}
                    placeholder="พิมพ์ชื่อเล่น หรือปล่อยว่างไว้ก็ได้..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-black border-2 border-slate-300 dark:border-zinc-700 focus:border-blue-600 dark:focus:border-cyan-400 focus:outline-none text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                  {nameError && (
                    <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 p-2 rounded-xl border border-rose-200 dark:border-rose-800">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{nameError}</span>
                    </div>
                  )}
                  {loginNotice && loginNotice.type === 'success' && (
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 p-2 rounded-xl border border-emerald-200 dark:border-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{loginNotice.text}</span>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                    ถ้าไม่ใส่ชื่อ ระบบจะใช้ชื่อ "{user.name}" ให้โดยอัตโนมัติ และสามารถตั้งรหัสผ่านเก็บคะแนนถาวรได้ภายหลัง
                  </p>

                  {onLoginPassword && !user.hasPassword && (
                    <div className="pt-1.5 border-t border-slate-200 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setShowReturningLogin(prev => !prev);
                          setLoginNotice(null);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-black text-blue-600 dark:text-cyan-400 hover:underline cursor-pointer"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>{showReturningLogin ? 'ซ่อนฟอร์มเข้าสู่ระบบ' : 'มีรหัสเดิมอยู่แล้ว? เข้าสู่ระบบด้วยรหัสผ่าน'}</span>
                      </button>

                      {showReturningLogin && (
                        <form onSubmit={handleReturningLogin} className="mt-2.5 space-y-2 rounded-xl bg-white dark:bg-zinc-950 p-3 border border-slate-200 dark:border-zinc-800">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              required
                              placeholder="ชื่อผู้ใช้เดิม"
                              value={loginUser}
                              onChange={(e) => setLoginUser(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-xs font-bold text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
                            />
                            <input
                              type="password"
                              required
                              placeholder="รหัสผ่าน"
                              value={loginPass}
                              onChange={(e) => setLoginPass(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-xs font-bold text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          {loginNotice && loginNotice.type === 'error' && (
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                              <span>{loginNotice.text}</span>
                            </div>
                          )}
                          <button
                            type="submit"
                            disabled={loginLoading}
                            className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <LogIn className="h-3.5 w-3.5" />
                            <span>{loginLoading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วยรหัสเดิม'}</span>
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Post-Test Previous Pre-Test Summary */}
              {!isPre && previousPreResult && (
                <div className="rounded-2xl border-2 border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-cyan-300 flex items-center justify-center border border-blue-200 dark:border-blue-800">
                      <FlaskConical className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-xs font-black text-slate-900 dark:text-white">
                        คะแนนก่อนเล่นของคุณ ({previousPreResult.userName})
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                        มาดูกันว่ารอบนี้จะทำคะแนนได้สูงขึ้นไหม
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-black text-blue-700 dark:text-cyan-400">
                      {previousPreResult.score} / {previousPreResult.totalQuestions}
                    </div>
                    <div className="text-[10px] font-bold text-slate-500">
                      {previousPreResult.accuracy}%
                    </div>
                  </div>
                </div>
              )}

              {/* Info bullets */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2.5">
                  <div className="text-sm font-black text-blue-600 dark:text-cyan-400">5 ข้อ</div>
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">คำถามตารางธาตุ</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2.5">
                  <div className="text-sm font-black text-amber-600 dark:text-amber-400">~1 นาที</div>
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">ทำเสร็จไวมาก</div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2.5">
                  <div className="text-sm font-black text-emerald-600 dark:text-emerald-400">บันทึกผล</div>
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">เทียบก่อน-หลัง</div>
                </div>
              </div>

              <button
                type="button"
                disabled={checkingName}
                onClick={handleStartQuiz}
                className="w-full py-3.5 px-5 rounded-2xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 disabled:opacity-60 text-white dark:text-slate-950 font-black text-sm border-2 border-slate-900 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#000000] active:translate-y-0.5 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {checkingName
                    ? 'กำลังตรวจสอบชื่อผู้เล่น...'
                    : isPre
                      ? 'เริ่มทำแบบทดสอบก่อนเล่น (5 ข้อ)'
                      : 'เริ่มทำแบบทดสอบหลังเล่น (5 ข้อ)'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* ==================== STEP 2: 5-QUESTION QUIZ ==================== */}
          {step === 'quiz' && currentQuestion && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-black text-slate-600 dark:text-slate-400">
                  <span>คำถามข้อที่ {currentIndex + 1} จาก {ASSESSMENT_QUESTIONS.length}</span>
                  <span className="text-blue-600 dark:text-cyan-400">{progressPercent}%</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden border border-slate-300 dark:border-zinc-700">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isPre ? 'bg-amber-400' : 'bg-indigo-500'
                    }`}
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Question Card */}
              <div className="rounded-2xl border-2 border-slate-900 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 p-4 sm:p-5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-cyan-300 text-[11px] font-black mb-2">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>ข้อที่ {currentQuestion.order}</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
                  {currentQuestion.question}
                </h3>
              </div>

              {/* 4 Choices */}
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
                          : 'bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-white hover:border-blue-500 dark:hover:border-cyan-400 hover:bg-blue-50/50 dark:hover:bg-zinc-800'
                      } disabled:cursor-default`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border text-xs font-black ${
                          isPicked
                            ? 'bg-white text-blue-700 border-white'
                            : 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-zinc-600'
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
                <div className="text-center text-xs font-bold text-blue-600 dark:text-cyan-400 py-1">
                  กำลังบันทึกผลการทดสอบลงระบบ...
                </div>
              )}
            </div>
          )}

          {/* ==================== STEP 3: SUMMARY & COMPARISON ==================== */}
          {step === 'summary' && completedResult && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {isPre ? (
                /* PRE-TEST SUMMARY */
                <>
                  <div className="rounded-2xl border-2 border-slate-900 dark:border-zinc-700 bg-amber-50 dark:bg-zinc-900 p-5 text-center space-y-2">
                    <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-white border-2 border-slate-900 shadow-xs mx-auto">
                      <CheckCircle2 className="h-6 w-6" />
                    </div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">
                      ทำแบบทดสอบก่อนเล่นครบ 5 ข้อแล้ว!
                    </h3>
                    <div className="text-3xl font-black text-blue-700 dark:text-cyan-400">
                      {completedResult.score} / {completedResult.totalQuestions}{' '}
                      <span className="text-base font-bold text-slate-500">({completedResult.accuracy}%)</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-semibold leading-relaxed">
                      บันทึกข้อมูลของ <strong>{completedResult.userName}</strong> เรียบร้อยแล้ว
                      เมื่อเล่นเกมครบ 10 นาที ระบบจะชวนทำแบบทดสอบชุดเดิมอีกครั้งพร้อมเฉลยและเปรียบเทียบคะแนนให้ดูทันที
                    </p>
                  </div>

                  <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200 font-semibold">
                    <BookOpen className="h-4 w-4 text-blue-600 dark:text-cyan-400 shrink-0 mt-0.5" />
                    <span>
                      ยังไม่เฉลยคำตอบตอนนี้นะ เพื่อให้การทดสอบซ้ำหลังเล่นครบ 10 นาทีวัดพัฒนาการได้แม่นยำที่สุด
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
                /* POST-TEST COMPARISON SUMMARY */
                <>
                  <div className="rounded-2xl border-2 border-slate-900 dark:border-zinc-700 bg-gradient-to-br from-blue-50 via-white to-emerald-50 dark:from-zinc-900 dark:via-zinc-900 dark:to-emerald-950/30 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-black text-slate-900 dark:text-white">
                        สรุปผลเปรียบเทียบ ก่อนเล่น vs หลังเล่น 10 นาที
                      </h3>
                      {scoreDiff !== null && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black border ${
                            scoreDiff > 0
                              ? 'bg-emerald-500 text-white border-emerald-700'
                              : scoreDiff < 0
                                ? 'bg-rose-500 text-white border-rose-700'
                                : 'bg-slate-200 dark:bg-zinc-800 text-slate-800 dark:text-slate-200 border-slate-400'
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
                      <div className="rounded-2xl bg-white dark:bg-zinc-950 border-2 border-slate-200 dark:border-zinc-800 p-3 text-center">
                        <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          ก่อนเล่น (Pre-Test)
                        </div>
                        <div className="text-2xl font-black text-slate-800 dark:text-slate-200 mt-1">
                          {preScore !== null ? `${preScore} / 5` : '-'}
                        </div>
                        <div className="text-[11px] font-bold text-slate-500">
                          {previousPreResult ? `${previousPreResult.accuracy}%` : 'ไม่มีข้อมูลก่อนหน้า'}
                        </div>
                      </div>

                      <div className="rounded-2xl bg-white dark:bg-zinc-950 border-2 border-emerald-400 dark:border-emerald-600 p-3 text-center">
                        <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          หลังเล่น 10 นาที (Post-Test)
                        </div>
                        <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                          {completedResult.score} / 5
                        </div>
                        <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          {completedResult.accuracy}%
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Question-by-question comparison + explanations */}
                  <div className="space-y-2">
                    <div className="text-xs font-black text-slate-700 dark:text-slate-300">
                      เฉลยและเปรียบเทียบรายข้อ (1–5)
                    </div>
                    {ASSESSMENT_QUESTIONS.map((q, idx) => {
                      const preAns = previousPreResult?.answers?.[idx];
                      const postAns = completedResult.answers[idx];
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-black text-slate-900 dark:text-white">
                              ข้อ {q.order} ({q.elementSymbol}): {q.options[q.correctIndex]}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-black">
                              {preAns && (
                                <span
                                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md ${
                                    preAns.isCorrect
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                      : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                                  }`}
                                >
                                  ก่อน: {preAns.isCorrect ? 'ถูก' : 'ผิด'}
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md ${
                                  postAns?.isCorrect
                                    ? 'bg-emerald-500 text-white'
                                    : 'bg-rose-500 text-white'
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
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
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
