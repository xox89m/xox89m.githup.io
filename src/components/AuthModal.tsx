import React, { useState, useEffect, useRef } from 'react';
import { UserProfile, Review, ReviewStats, Achievement } from '../types';
import { 
  X, 
  Trophy, 
  Sparkles, 
  Award, 
  User, 
  LogIn, 
  ShieldCheck, 
  LogOut, 
  AlertCircle,
  Star,
  MessageSquare,
  Send,
  CheckCircle2,
  ChevronRight,
  Lock,
  Check,
  KeyRound,
  Eye,
  EyeOff,
  UserPlus,
  Mail,
  Shield,
  Trash2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { soundManager } from '../utils/audio';
import {
  submitGameReview,
  subscribeToGameReviews,
  formatRelativeThaiTime
} from '../services/reviewService';
import { ALL_ACHIEVEMENTS, RARITY_INFO } from '../data/achievements';
import { AchievementsSection } from './AchievementsSection';
import { AVATAR_OPTIONS, PlayerAvatar, AchievementIcon, resolveAvatarOption } from './AppIcons';
import type { AuthActionResult, UsernameCheckResult } from '../hooks/useAuth';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile;
  isAdmin?: boolean;
  onRegisterPassword: (username: string, password: string, avatar?: string, email?: string) => Promise<AuthActionResult>;
  onLoginPassword: (identifier: string, password: string) => Promise<AuthActionResult>;
  onSignInGoogle?: () => Promise<AuthActionResult>;
  onLoginAdmin?: (username: string, password: string) => Promise<AuthActionResult>;
  onLogoutAdmin?: () => void;
  onSetPassword: (newPassword: string, currentPassword?: string) => Promise<AuthActionResult>;
  onCheckUsername: (username: string) => Promise<UsernameCheckResult>;
  onLoginGoogle: (data: { name: string; email: string; avatar?: string; id?: string }) => void;
  onLogout?: () => void;
  onUpdateProfile: (name: string, avatar: string) => Promise<AuthActionResult>;
  onDeleteReview?: (reviewId: string) => Promise<{ ok: boolean; error?: string }>;
  initialTab?: 'account' | 'achievements' | 'rating';
  onRecordReview?: () => void;
}

const RATING_LABELS: Record<number, { text: string; color: string }> = {
  5: { text: 'สุดยอดมาก! ชอบมากที่สุด', color: 'text-amber-500' },
  4: { text: 'สนุกมาก เล่นเพลิน แนะนำเลย', color: 'text-amber-400' },
  3: { text: 'สนุกดี เล่นได้เรื่อยๆ', color: 'text-yellow-500' },
  2: { text: 'พอใช้ อยากให้พัฒนาเพิ่ม', color: 'text-orange-400' },
  1: { text: 'ควรปรับปรุงเพิ่มเติม', color: 'text-rose-400' }
};

export const AuthModal: React.FC<Props> = ({
  isOpen,
  onClose,
  user,
  isAdmin = false,
  onRegisterPassword,
  onLoginPassword,
  onSignInGoogle,
  onLoginAdmin,
  onLogoutAdmin,
  onSetPassword,
  onCheckUsername,
  onLogout,
  onUpdateProfile,
  onDeleteReview,
  initialTab = 'account',
  onRecordReview
}) => {
  // Modal Navigation Tab
  const [modalTab, setModalTab] = useState<'account' | 'achievements' | 'rating'>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setModalTab(initialTab);
    }
  }, [initialTab]);

  // Profile Form States
  const [nameInput, setNameInput] = useState(user.name);
  const [selectedAvatar, setSelectedAvatar] = useState(user.avatar);
  const [profileStatus, setProfileStatus] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Password & Email Account Auth States
  const [authSubTab, setAuthSubTab] = useState<'login' | 'register'>('register');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authMessage, setAuthMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Dedicated Admin Login States
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [adminUserInput, setAdminUserInput] = useState('');
  const [adminPassInput, setAdminPassInput] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [isAdminSubmitting, setIsAdminSubmitting] = useState(false);
  const [adminMessage, setAdminMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Admin Review Deletion States
  const [confirmDeleteRevId, setConfirmDeleteRevId] = useState<string | null>(null);
  const [deletingRevId, setDeletingRevId] = useState<string | null>(null);
  const [deleteRevError, setDeleteRevError] = useState<string | null>(null);

  // Live username uniqueness indicator for registration
  const [usernameStatus, setUsernameStatus] = useState<{ checking: boolean; available?: boolean; reason?: string }>({
    checking: false
  });

  // Change Password Inline Panel (when already logged into password account)
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPwdInput, setCurrentPwdInput] = useState('');
  const [newPwdInput, setNewPwdInput] = useState('');
  const [confirmNewPwdInput, setConfirmNewPwdInput] = useState('');
  const [pwdChangeMessage, setPwdChangeMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Selected Achievement Detail Modal
  const [selectedAchievement, setSelectedAchievement] = useState<Achievement | null>(null);

  // Rating & Review States
  const [reviewSubTab, setReviewSubTab] = useState<'write' | 'list'>('write');
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [comment, setComment] = useState<string>('');
  const [reviewerName, setReviewerName] = useState<string>(
    user.name || (user.isGuest ? 'ผู้เล่นทั่วไป' : 'ผู้เล่นเคมี')
  );
  const [isSubmittingReview, setIsSubmittingReview] = useState<boolean>(false);
  const [reviewSubmitSuccess, setReviewSubmitSuccess] = useState<boolean>(false);
  const [filterStar, setFilterStar] = useState<number | null>(null);

  // Real-time Firestore Reviews & Stats
  const [reviews, setReviews] = useState<Review[]>([]);
  const [stats, setStats] = useState<ReviewStats>({
    averageRating: 5.0,
    totalReviews: 0,
    ratingCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  });

  // Sync initialTab and reset transient messages whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setModalTab(initialTab);
      setAuthMessage(null);
      setProfileStatus(null);
      setPwdChangeMessage(null);
      setShowChangePassword(false);
      const isDefaultGuest = user.name.startsWith('นักทดลองเคมี_') || user.name.startsWith('นักเคมี #');
      setRegUsername(isDefaultGuest ? '' : user.name);
    }
  }, [isOpen, initialTab]);

  // Sync user profile changes
  useEffect(() => {
    setNameInput(user.name);
    setSelectedAvatar(user.avatar);
    setReviewerName(user.name || (user.isGuest ? 'ผู้เล่นทั่วไป' : 'ผู้เล่นเคมี'));
  }, [user]);

  // Subscribe to real-time reviews from Firestore
  useEffect(() => {
    const unsubscribe = subscribeToGameReviews((newReviews, newStats) => {
      setReviews(newReviews);
      setStats(newStats);
    });
    return () => {
      unsubscribe();
    };
  }, []);

  // Debounced live username uniqueness check during registration
  useEffect(() => {
    if (!isOpen || modalTab !== 'account' || user.hasPassword || authSubTab !== 'register') {
      return;
    }
    const trimmed = regUsername.trim();
    if (!trimmed) {
      setUsernameStatus({ checking: false });
      return;
    }
    if (trimmed.length < 2) {
      setUsernameStatus({ checking: false, available: false, reason: 'ชื่อผู้ใช้ต้องมีอย่างน้อย 2 ตัวอักษร' });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ checking: true });
    const timer = setTimeout(async () => {
      const result = await onCheckUsername(trimmed);
      if (!cancelled) {
        setUsernameStatus({
          checking: false,
          available: result.available,
          reason: result.reason
        });
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [regUsername, isOpen, modalTab, user.hasPassword, authSubTab, onCheckUsername]);

  if (!isOpen) return null;

  const handleSaveProfile = async () => {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setProfileStatus({ type: 'error', text: 'กรุณากรอกชื่อผู้เล่นก่อนบันทึก' });
      return;
    }
    setIsSavingProfile(true);
    setProfileStatus(null);
    const res = await onUpdateProfile(trimmed, selectedAvatar);
    setIsSavingProfile(false);
    if (res.ok) {
      soundManager.playCorrect();
      setProfileStatus({ type: 'success', text: 'บันทึกชื่อและสัญลักษณ์ประจำตัวเรียบร้อยแล้ว' });
    } else {
      setProfileStatus({ type: 'error', text: res.error || 'ไม่สามารถเปลี่ยนชื่อได้ กรุณาลองชื่ออื่น' });
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);

    const cleanName = regUsername.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    if (cleanName.length < 2 || cleanName.length > 24) {
      setAuthMessage({ type: 'error', text: 'ชื่อผู้ใช้ต้องมีความยาว 2–24 ตัวอักษร' });
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setAuthMessage({ type: 'error', text: 'รูปแบบอีเมลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง' });
      return;
    }
    if (regPassword.length < 4) {
      setAuthMessage({ type: 'error', text: 'รหัสผ่านต้องมีความยาวอย่างน้อย 4 ตัวอักษร' });
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setAuthMessage({ type: 'error', text: 'รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน' });
      return;
    }

    setIsSubmitting(true);
    const res = await onRegisterPassword(cleanName, regPassword, selectedAvatar, cleanEmail || undefined);
    setIsSubmitting(false);

    if (res.ok) {
      soundManager.playCorrect();
      setRegPassword('');
      setRegConfirmPassword('');
      setAuthMessage({
        type: 'success',
        text: cleanEmail
          ? `สร้างบัญชี "${cleanName}" ผูกกับอีเมล ${cleanEmail} เรียบร้อยแล้ว!`
          : `สร้างบัญชี "${cleanName}" และตั้งรหัสผ่านเรียบร้อยแล้ว!`
      });
    } else {
      setAuthMessage({ type: 'error', text: res.error || 'ไม่สามารถสมัครสมาชิกได้ กรุณาลองใหม่' });
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);

    if (!loginUsername.trim() || !loginPassword) {
      setAuthMessage({ type: 'error', text: 'กรุณากรอกอีเมลหรือชื่อผู้ใช้ และรหัสผ่านให้ครบถ้วน' });
      return;
    }

    setIsSubmitting(true);
    const res = await onLoginPassword(loginUsername.trim(), loginPassword);
    setIsSubmitting(false);

    if (res.ok && res.user) {
      soundManager.playVictory();
      setLoginPassword('');
      setAuthMessage({
        type: 'success',
        text: `ยินดีต้อนรับกลับ, ${res.user.name}! กู้คืนคะแนน ${res.user.totalPoints.toLocaleString()} แต้มเรียบร้อยแล้ว`
      });
    } else {
      setAuthMessage({ type: 'error', text: res.error || 'อีเมล/ชื่อผู้ใช้ หรือรหัสผ่านไม่ถูกต้อง' });
    }
  };

  const handleGoogleSignIn = async () => {
    if (!onSignInGoogle) return;
    soundManager.playClick();
    setAuthMessage(null);
    setIsSubmitting(true);
    const res = await onSignInGoogle();
    setIsSubmitting(false);
    if (res.ok && res.user) {
      soundManager.playVictory();
      setAuthMessage({
        type: 'success',
        text: `เข้าสู่ระบบด้วยอีเมล Google (${res.user.email || res.user.name}) เรียบร้อยแล้ว!`
      });
    } else if (res.error) {
      setAuthMessage({ type: 'error', text: res.error });
    }
  };

  const handleAdminLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onLoginAdmin) return;
    setAdminMessage(null);
    if (!adminUserInput.trim() || !adminPassInput) {
      setAdminMessage({ type: 'error', text: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่านแอดมิน' });
      return;
    }
    setIsAdminSubmitting(true);
    const res = await onLoginAdmin(adminUserInput.trim(), adminPassInput);
    setIsAdminSubmitting(false);
    if (res.ok) {
      soundManager.playVictory();
      setAdminPassInput('');
      setAdminMessage({
        type: 'success',
        text: 'เข้าสู่ระบบแอดมินสำเร็จ สามารถดูวิเคราะห์ผู้เรียนทุกคนและลบรีวิวได้แล้ว'
      });
    } else {
      soundManager.playWrong();
      setAdminMessage({ type: 'error', text: res.error || 'ชื่อผู้ใช้หรือรหัสผ่านแอดมินไม่ถูกต้อง' });
    }
  };

  const handleDeleteReviewClick = async (reviewId: string) => {
    if (!onDeleteReview || !reviewId) return;
    setDeletingRevId(reviewId);
    setDeleteRevError(null);
    const res = await onDeleteReview(reviewId);
    setDeletingRevId(null);
    setConfirmDeleteRevId(null);
    if (res.ok) {
      soundManager.playClick();
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
    } else {
      setDeleteRevError(res.error || 'ไม่สามารถลบรีวิวได้');
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdChangeMessage(null);

    if (newPwdInput.length < 4) {
      setPwdChangeMessage({ type: 'error', text: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร' });
      return;
    }
    if (newPwdInput !== confirmNewPwdInput) {
      setPwdChangeMessage({ type: 'error', text: 'รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน' });
      return;
    }

    setIsSubmitting(true);
    const res = await onSetPassword(newPwdInput, currentPwdInput);
    setIsSubmitting(false);

    if (res.ok) {
      soundManager.playCorrect();
      setCurrentPwdInput('');
      setNewPwdInput('');
      setConfirmNewPwdInput('');
      setPwdChangeMessage({ type: 'success', text: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว' });
    } else {
      setPwdChangeMessage({ type: 'error', text: res.error || 'ไม่สามารถเปลี่ยนรหัสผ่านได้' });
    }
  };

  const effectiveRating = hoverRating !== null ? hoverRating : rating;

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingReview) return;

    soundManager.playClick();
    setIsSubmittingReview(true);

    try {
      await submitGameReview({
        rating,
        comment: comment.trim(),
        userId: user.id || `guest_${Date.now().toString(36)}`,
        userName: reviewerName.trim() || user.name || 'ผู้เล่นทั่วไป',
        userAvatar: user.avatar || selectedAvatar || 'star'
      });

      // Celebration sound & confetti
      soundManager.playCorrect();
      confetti({
        particleCount: 65,
        spread: 60,
        origin: { y: 0.6 }
      });

      if (onRecordReview) {
        onRecordReview();
      }

      setReviewSubmitSuccess(true);
      setIsSubmittingReview(false);

      setTimeout(() => {
        setReviewSubmitSuccess(false);
        setReviewSubTab('list');
      }, 1500);
    } catch (err) {
      console.error('Failed to submit review:', err);
      setIsSubmittingReview(false);
    }
  };

  const filteredReviews = filterStar
    ? reviews.filter((r) => Math.round(r.rating) === filterStar)
    : reviews;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150">
      <div 
        className="relative w-full max-w-lg overflow-hidden rounded-3xl bg-white dark:bg-zinc-950 shadow-2xl border-2 border-slate-900 dark:border-zinc-800 text-slate-800 dark:text-slate-100 transition-colors max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between border-b-2 border-slate-900 dark:border-zinc-800 bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 px-5 py-3.5 text-slate-900 shrink-0">
          <div className="flex items-center gap-2.5">
            <PlayerAvatar
              avatar={selectedAvatar}
              name={user.name}
              size="md"
              className="rounded-2xl shadow-sm border-2 border-slate-900"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base sm:text-lg font-black tracking-tight">
                  {modalTab === 'account' ? 'บัญชีผู้เล่น & ล็อคอิน' : modalTab === 'achievements' ? 'เหรียญตราความสำเร็จ' : 'ให้คะแนนและรีวิวเกม'}
                </h2>
                {user.hasPassword ? (
                  <span className="bg-emerald-700 text-white text-[9px] font-bold px-1.5 py-0.2 rounded-full flex items-center gap-0.5">
                    <ShieldCheck className="h-2.5 w-2.5" /> มีรหัสผ่าน
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 bg-slate-900 text-amber-300 text-[9px] font-bold px-1.5 py-0.2 rounded-full">
                    <span>โหมดทั่วไป</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-amber-950 font-bold">
                {user.hasPassword
                  ? `ชื่อผู้ใช้: ${user.name} · ล็อคอินกลับรหัสเดิมได้ทุกเมื่อ`
                  : 'ตั้งรหัสผ่านเพื่อบันทึกคะแนนและชื่อเฉพาะไม่ซ้ำใคร'}
              </p>
            </div>
          </div>
          <button 
            onClick={() => {
              soundManager.playClick();
              onClose();
            }}
            title="ปิดหน้าต่าง"
            className="rounded-full p-1.5 text-slate-900 hover:bg-black/10 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Top Segmented Navigation Tabs: Profile vs. Achievements vs. Rating */}
        <div className="flex border-b border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900 p-1.5 gap-1 text-xs font-black shrink-0">
          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              setModalTab('account');
            }}
            className={`flex-1 py-2 px-1 rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer ${
              modalTab === 'account'
                ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-zinc-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <LogIn className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400 shrink-0" />
            <span className="truncate">โปรไฟล์ & บัญชี</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              setModalTab('achievements');
            }}
            className={`flex-1 py-2 px-1 rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer ${
              modalTab === 'achievements'
                ? 'bg-amber-400 dark:bg-amber-500 text-slate-950 shadow-xs border border-amber-500 font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Trophy className="h-3.5 w-3.5 text-amber-600 dark:text-slate-950 shrink-0" />
            <span className="truncate">ความสำเร็จ ({(user.unlockedAchievements || []).length}/{ALL_ACHIEVEMENTS.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              setModalTab('rating');
            }}
            className={`flex-1 py-2 px-1 rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer ${
              modalTab === 'rating'
                ? 'bg-amber-400 dark:bg-amber-500 text-slate-950 shadow-xs border border-amber-500 font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-600 dark:text-slate-950 shrink-0" />
            <span className="truncate">รีวิว ({stats.averageRating.toFixed(1)})</span>
          </button>
        </div>

        {/* Modal Body Container */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {modalTab === 'account' ? (
            /* TAB 1: USER STATS & GOOGLE LOGIN & ACHIEVEMENTS SHOWCASE */
            <div className="space-y-4">
              {/* User Stats Card */}
              <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 dark:bg-zinc-900 p-3 text-center border-2 border-slate-900 dark:border-zinc-800 shadow-[3px_3px_0px_#1e293b] dark:shadow-[3px_3px_0px_#27272a]">
                <div>
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center justify-center gap-1">
                    <Sparkles className="h-3 w-3 text-amber-500" />
                    เลเวล
                  </div>
                  <div className="text-base sm:text-lg font-black text-amber-600 dark:text-amber-400">Lv.{user.level}</div>
                </div>
                <div className="border-x border-slate-200 dark:border-zinc-800">
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center justify-center gap-1">
                    <Trophy className="h-3 w-3 text-blue-500 dark:text-cyan-400" />
                    คะแนนสะสม
                  </div>
                  <div className="text-base sm:text-lg font-black text-blue-600 dark:text-cyan-400">{user.totalPoints.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center justify-center gap-1">
                    <Award className="h-3 w-3 text-emerald-500 dark:text-emerald-400" />
                    ชนะศึกดวล
                  </div>
                  <div className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400">{user.wins} ครั้ง</div>
                </div>
              </div>

              {/* ACHIEVEMENTS SHOWCASE IN PLAYER PROFILE */}
              <div className="rounded-2xl border-2 border-slate-900 dark:border-zinc-800 bg-gradient-to-br from-amber-50/80 via-white to-amber-100/40 dark:from-zinc-900 dark:via-zinc-900 dark:to-zinc-850 p-3.5 shadow-[3px_3px_0px_#1e293b] dark:shadow-[3px_3px_0px_#27272a] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
                    <Award className="h-4 w-4 text-amber-500" />
                    <span>เหรียญตราความสำเร็จ</span>
                    <span className="text-[10px] font-black px-1.5 py-0.2 rounded-full bg-amber-200 dark:bg-amber-950 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                      {(user.unlockedAchievements || []).length}/{ALL_ACHIEVEMENTS.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setModalTab('achievements');
                    }}
                    className="text-[11px] font-black text-blue-600 dark:text-cyan-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <span>ดูทั้งหมด & ภารกิจ</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Badge Icons Showcase */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 scrollbar-thin">
                  {ALL_ACHIEVEMENTS.map(ach => {
                    const isUnlocked = (user.unlockedAchievements || []).includes(ach.id);
                    const rarity = RARITY_INFO[ach.rarity];
                    return (
                      <button
                        key={ach.id}
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setSelectedAchievement(ach);
                        }}
                        title={`${ach.title} (${isUnlocked ? 'ปลดล็อกแล้ว' : 'ยังไม่ปลดล็อก'})`}
                        className={`group relative flex flex-col items-center justify-center h-12 w-12 shrink-0 rounded-xl border-2 transition-transform active:scale-95 cursor-pointer ${
                          isUnlocked
                            ? `${rarity.border} ${rarity.bg} shadow-sm hover:scale-105`
                            : 'border-slate-300 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900/60 opacity-40 hover:opacity-75'
                        }`}
                      >
                        <AchievementIcon icon={ach.icon} className="h-5 w-5" />
                        {!isUnlocked ? (
                          <span className="absolute -bottom-1 -right-1 bg-slate-800 text-white rounded-full p-0.5 border border-slate-700">
                            <Lock className="h-2.5 w-2.5" />
                          </span>
                        ) : (
                          <span className="absolute -bottom-1 -right-1 bg-emerald-600 text-white rounded-full p-0.5 shadow-xs">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* INTEGRATED RATING & REVIEW CALLOUT IN LOGIN TAB */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-50 to-yellow-50 dark:from-amber-950/30 dark:to-yellow-950/20 border-2 border-amber-300 dark:border-amber-700/60 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-2.5 text-center sm:text-left">
                  <div className="h-9 w-9 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 border border-slate-900 shadow-xs">
                    <Star className="h-5 w-5 fill-slate-950 text-slate-950" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 justify-center sm:justify-start">
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        ให้คะแนนความพึงพอใจเกมเคมี
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-black px-1.5 py-0.2 rounded-full bg-slate-900 text-amber-300">
                        <span>{stats.averageRating.toFixed(1)}</span>
                        <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
                      </span>
                    </div>
                    <p className="text-[10px] font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                      {stats.totalReviews > 0 ? `จาก ${stats.totalReviews} รีวิวผู้เล่น · แตะเพื่อให้ดาว` : 'ยังไม่มีใครรีวิว ร่วมเป็นคนแรกเลย!'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {[1, 2, 3, 4, 5].map((starVal) => (
                    <button
                      key={starVal}
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        setRating(starVal);
                        setModalTab('rating');
                        setReviewSubTab('write');
                      }}
                      title={`ให้คะแนน ${starVal} ดาว`}
                      className="p-1 hover:scale-125 transition-transform cursor-pointer"
                    >
                      <Star className="h-5 w-5 fill-amber-400 text-amber-500 drop-shadow-xs" />
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      soundManager.playClick();
                      setModalTab('rating');
                    }}
                    className="ml-1 text-[11px] font-black px-2 py-1 rounded-lg bg-amber-400 text-slate-950 hover:bg-amber-500 transition cursor-pointer"
                  >
                    รีวิว
                  </button>
                </div>
              </div>

              {/* Username & Password Account Section */}
              {!user.hasPassword ? (
                <div className="rounded-2xl border-2 border-blue-600 dark:border-cyan-500 bg-blue-50/90 dark:bg-zinc-900 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-blue-950 dark:text-white">
                      <Mail className="h-4 w-4 text-blue-600 dark:text-cyan-400 shrink-0" />
                      <span>ล็อคอินด้วยอีเมล / ชื่อผู้ใช้</span>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-100 dark:bg-zinc-800 text-blue-800 dark:text-cyan-300">
                      ซิงก์ข้ามเครื่อง
                    </span>
                  </div>

                  {onSignInGoogle && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleGoogleSignIn}
                      className="w-full py-2 px-3 bg-white dark:bg-zinc-950 hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-50 text-slate-900 dark:text-white font-black rounded-xl border-2 border-slate-900 dark:border-zinc-700 shadow-xs transition text-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Mail className="h-4 w-4 text-rose-500 shrink-0" />
                      <span>เข้าสู่ระบบด้วยอีเมล Google</span>
                    </button>
                  )}

                  {/* Sub-tabs: Register / Set Password vs Login Existing Account */}
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white dark:bg-zinc-950 p-1 border border-blue-200 dark:border-zinc-800">
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        setAuthSubTab('register');
                        setAuthMessage(null);
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        authSubTab === 'register'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <UserPlus className="h-3.5 w-3.5 shrink-0" />
                      <span>สมัคร / ตั้งรหัสผ่าน</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.playClick();
                        setAuthSubTab('login');
                        setAuthMessage(null);
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        authSubTab === 'login'
                          ? 'bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <LogIn className="h-3.5 w-3.5 shrink-0" />
                      <span>เข้าสู่ระบบ (รหัสเดิม)</span>
                    </button>
                  </div>

                  {authSubTab === 'register' ? (
                    <form onSubmit={handleRegisterSubmit} className="space-y-2.5">
                      <p className="text-[11px] text-blue-900 dark:text-slate-300 leading-relaxed font-medium">
                        ตั้งชื่อผู้ใช้เฉพาะที่ไม่ซ้ำใครพร้อมรหัสผ่าน เพื่อบันทึกคะแนนสะสม {user.totalPoints.toLocaleString()} แต้มและเหรียญรางวัลปัจจุบัน และกลับมาเข้าสู่ระบบได้ทุกเครื่อง
                      </p>

                      <div>
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          ชื่อผู้ใช้ (ห้ามซ้ำกับผู้เล่นอื่น):
                        </label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={24}
                          placeholder="ตั้งชื่อเล่นเฉพาะของคุณ เช่น กานต์_เคมี"
                          value={regUsername}
                          onChange={(e) => {
                            setRegUsername(e.target.value);
                            setAuthMessage(null);
                          }}
                          className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-blue-600 dark:focus:border-cyan-400 focus:outline-hidden"
                        />
                        {regUsername.trim().length > 0 && (
                          <div className="mt-1 text-[11px] font-bold flex items-center gap-1">
                            {usernameStatus.checking ? (
                              <span className="text-slate-500">กำลังตรวจสอบชื่อซ้ำ...</span>
                            ) : usernameStatus.available === true ? (
                              <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                <span>ชื่อนี้ใช้ได้ ยังไม่มีใครใช้</span>
                              </span>
                            ) : usernameStatus.available === false ? (
                              <span className="text-rose-600 dark:text-rose-400 flex items-center gap-1">
                                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                <span>{usernameStatus.reason || 'ชื่อนี้มีคนใช้แล้ว'}</span>
                              </span>
                            ) : null}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          อีเมล (สำหรับล็อคอินข้ามเครื่อง):
                        </label>
                        <input
                          type="email"
                          maxLength={120}
                          placeholder="example@gmail.com (กรอกเพื่อใช้ล็อคอินด้วยอีเมล)"
                          value={regEmail}
                          onChange={(e) => {
                            setRegEmail(e.target.value);
                            setAuthMessage(null);
                          }}
                          className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-blue-600 dark:focus:border-cyan-400 focus:outline-hidden"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                            ตั้งรหัสผ่าน (4 ตัวขึ้นไป):
                          </label>
                          <div className="relative">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={4}
                              maxLength={64}
                              placeholder="รหัสผ่านของคุณ"
                              value={regPassword}
                              onChange={(e) => {
                                setRegPassword(e.target.value);
                                setAuthMessage(null);
                              }}
                              className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 pr-9 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-blue-600 dark:focus:border-cyan-400 focus:outline-hidden"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(prev => !prev)}
                              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                            ยืนยันรหัสผ่านอีกครั้ง:
                          </label>
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={4}
                            maxLength={64}
                            placeholder="กรอกรหัสผ่านซ้ำ"
                            value={regConfirmPassword}
                            onChange={(e) => {
                              setRegConfirmPassword(e.target.value);
                              setAuthMessage(null);
                            }}
                            className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-blue-600 dark:focus:border-cyan-400 focus:outline-hidden"
                          />
                        </div>
                      </div>

                      {authMessage && (
                        <div className={`flex items-center gap-1.5 text-xs font-bold p-2.5 rounded-xl border ${
                          authMessage.type === 'error'
                            ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800'
                            : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800'
                        }`}>
                          {authMessage.type === 'error' ? (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{authMessage.text}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmitting || usernameStatus.available === false}
                        className="w-full py-2.5 px-4 bg-blue-600 dark:bg-blue-700 hover:bg-blue-700 dark:hover:bg-blue-600 disabled:opacity-50 active:scale-98 text-white font-black rounded-xl shadow-md border-2 border-slate-900 dark:border-zinc-700 transition text-xs flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <UserPlus className="h-4 w-4" />
                        <span>{isSubmitting ? 'กำลังสร้างบัญชี...' : 'สมัครสมาชิกและตั้งรหัสผ่าน'}</span>
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleLoginSubmit} className="space-y-2.5">
                      <p className="text-[11px] text-blue-900 dark:text-slate-300 leading-relaxed font-medium">
                        เคยตั้งชื่อและรหัสผ่านไว้แล้ว? กรอกข้อมูลเดิมเพื่อเข้าสู่ระบบและกู้คืนคะแนนสะสม เลเวล และเหรียญทั้งหมดทันที
                      </p>

                      <div>
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          อีเมล หรือ ชื่อผู้ใช้เดิมของคุณ:
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="กรอกอีเมล หรือ ชื่อผู้ใช้ที่เคยสมัครไว้"
                          value={loginUsername}
                          onChange={(e) => {
                            setLoginUsername(e.target.value);
                            setAuthMessage(null);
                          }}
                          className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-blue-600 dark:focus:border-cyan-400 focus:outline-hidden"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          รหัสผ่าน:
                        </label>
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            placeholder="กรอกรหัสผ่านของคุณ"
                            value={loginPassword}
                            onChange={(e) => {
                              setLoginPassword(e.target.value);
                              setAuthMessage(null);
                            }}
                            className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 pr-9 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-blue-600 dark:focus:border-cyan-400 focus:outline-hidden"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(prev => !prev)}
                            className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      {authMessage && (
                        <div className={`flex items-center gap-1.5 text-xs font-bold p-2.5 rounded-xl border ${
                          authMessage.type === 'error'
                            ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800'
                            : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800'
                        }`}>
                          {authMessage.type === 'error' ? (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{authMessage.text}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-2.5 px-4 bg-slate-900 dark:bg-cyan-500 hover:bg-slate-800 dark:hover:bg-cyan-400 disabled:opacity-50 active:scale-98 text-white dark:text-slate-950 font-black rounded-xl shadow-md border-2 border-slate-900 dark:border-cyan-400 transition text-xs flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <LogIn className="h-4 w-4" />
                        <span>{isSubmitting ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วยรหัสเดิม'}</span>
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border-2 border-emerald-500 dark:border-emerald-600 bg-emerald-50 dark:bg-zinc-900 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                        <ShieldCheck className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-black text-emerald-950 dark:text-emerald-300">
                          บัญชีผู้ใช้ปลอดภัยด้วยรหัสผ่านแล้ว
                        </div>
                        <div className="text-xs text-emerald-800 dark:text-emerald-400 font-bold truncate">
                          ชื่อผู้ใช้เฉพาะของคุณ: {user.name}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setShowChangePassword(prev => !prev);
                          setPwdChangeMessage(null);
                        }}
                        className="py-1 px-2.5 rounded-lg border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-zinc-800 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-100 dark:hover:bg-zinc-700 flex items-center gap-1 cursor-pointer transition"
                      >
                        <KeyRound className="h-3 w-3" />
                        <span>เปลี่ยนรหัส</span>
                      </button>
                      {onLogout && (
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playClick();
                            onLogout();
                            setAuthSubTab('login');
                            setAuthMessage(null);
                          }}
                          className="py-1 px-2.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[11px] font-bold hover:bg-rose-100 dark:hover:bg-rose-900/60 flex items-center gap-1 cursor-pointer transition"
                          title="ออกจากระบบเพื่อสลับบัญชี"
                        >
                          <LogOut className="h-3 w-3" />
                          <span>สลับบัญชี</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {authMessage && authMessage.type === 'success' && (
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-white/80 dark:bg-emerald-950/50 p-2 rounded-xl border border-emerald-200 dark:border-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{authMessage.text}</span>
                    </div>
                  )}

                  <div className="text-[11px] text-emerald-800 dark:text-emerald-300/90 leading-relaxed">
                    คะแนนสะสม {user.totalPoints.toLocaleString()} แต้มและเหรียญรางวัลของคุณผูกกับบัญชีนี้แล้ว ใช้ชื่อ <strong>{user.name}</strong> พร้อมรหัสผ่านเพื่อเข้าสู่ระบบเดิมได้ทุกครั้ง
                  </div>

                  {showChangePassword && (
                    <form onSubmit={handleChangePasswordSubmit} className="pt-2 border-t border-emerald-200 dark:border-zinc-800 space-y-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                          รหัสผ่านเดิม:
                        </label>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          placeholder="กรอกรหัสผ่านเดิม"
                          value={currentPwdInput}
                          onChange={(e) => setCurrentPwdInput(e.target.value)}
                          className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-hidden"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                            รหัสผ่านใหม่:
                          </label>
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={4}
                            placeholder="อย่างน้อย 4 ตัวอักษร"
                            value={newPwdInput}
                            onChange={(e) => setNewPwdInput(e.target.value)}
                            className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-hidden"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                            ยืนยันรหัสผ่านใหม่:
                          </label>
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={4}
                            placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                            value={confirmNewPwdInput}
                            onChange={(e) => setConfirmNewPwdInput(e.target.value)}
                            className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-hidden"
                          />
                        </div>
                      </div>

                      {pwdChangeMessage && (
                        <div className={`flex items-center gap-1.5 text-xs font-bold p-2 rounded-xl border ${
                          pwdChangeMessage.type === 'error'
                            ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800'
                            : 'text-emerald-700 dark:text-emerald-300 bg-emerald-100/70 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800'
                        }`}>
                          {pwdChangeMessage.type === 'error' ? (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{pwdChangeMessage.text}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-xs transition cursor-pointer"
                      >
                        {isSubmitting ? 'กำลังบันทึก...' : 'บันทึกรหัสผ่านใหม่'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Dedicated Admin Login / Admin Mode Panel */}
              {onLoginAdmin && (
                <div className={`rounded-2xl border-2 p-3.5 space-y-2.5 ${
                  isAdmin
                    ? 'border-amber-500 bg-amber-50/90 dark:bg-amber-950/30'
                    : 'border-slate-300 dark:border-zinc-800 bg-white dark:bg-zinc-950'
                }`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
                      <Shield className={`h-4 w-4 shrink-0 ${isAdmin ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500'}`} />
                      <span>{isAdmin ? 'โหมดแอดมินเปิดใช้งานอยู่' : 'สำหรับผู้ดูแลระบบ (แอดมิน)'}</span>
                    </div>
                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          onLogoutAdmin?.();
                          setAdminMessage(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/70 hover:bg-rose-200 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-black cursor-pointer transition"
                      >
                        ออกจากโหมดแอดมิน
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playClick();
                          setShowAdminPanel((prev) => !prev);
                          setAdminMessage(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer transition"
                      >
                        {showAdminPanel ? 'ซ่อนฟอร์ม' : 'เข้าสู่ระบบแอดมิน'}
                      </button>
                    )}
                  </div>

                  {isAdmin ? (
                    <p className="text-[11px] font-bold text-amber-900 dark:text-amber-200 leading-relaxed">
                      สิทธิ์แอดมินใช้งานได้แล้ว: สามารถดูหน้าวิเคราะห์ผลการเรียนของผู้เล่นทุกคน และลบรีวิวในหน้ารีวิวได้ทันที
                    </p>
                  ) : showAdminPanel ? (
                    <form onSubmit={handleAdminLoginSubmit} className="space-y-2 pt-1 border-t border-slate-200 dark:border-zinc-800">
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                          ชื่อผู้ใช้แอดมิน:
                        </label>
                        <input
                          type="text"
                          required
                          autoComplete="off"
                          placeholder="กรอกชื่อแอดมิน"
                          value={adminUserInput}
                          onChange={(e) => {
                            setAdminUserInput(e.target.value);
                            setAdminMessage(null);
                          }}
                          className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-hidden"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                          รหัสผ่านแอดมิน:
                        </label>
                        <div className="relative">
                          <input
                            type={showAdminPass ? 'text' : 'password'}
                            required
                            autoComplete="off"
                            placeholder="กรอกรหัสผ่านแอดมิน"
                            value={adminPassInput}
                            onChange={(e) => {
                              setAdminPassInput(e.target.value);
                              setAdminMessage(null);
                            }}
                            className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 pr-9 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-hidden"
                          />
                          <button
                            type="button"
                            onClick={() => setShowAdminPass((prev) => !prev)}
                            className="absolute right-2.5 top-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            aria-label={showAdminPass ? 'ซ่อนรหัสผ่านแอดมิน' : 'แสดงรหัสผ่านแอดมิน'}
                          >
                            {showAdminPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      {adminMessage && (
                        <div className={`flex items-center gap-1.5 text-xs font-bold p-2 rounded-xl border ${
                          adminMessage.type === 'error'
                            ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800'
                            : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800'
                        }`}>
                          {adminMessage.type === 'error' ? (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{adminMessage.text}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isAdminSubmitting}
                        className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-black rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Shield className="h-3.5 w-3.5" />
                        <span>{isAdminSubmitting ? 'กำลังตรวจสอบ...' : 'ยืนยันเข้าสู่ระบบแอดมิน'}</span>
                      </button>
                    </form>
                  ) : null}
                </div>
              )}

              {/* Edit Profile Form */}
              <div className="space-y-3 rounded-2xl border-2 border-slate-900 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-4 shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#27272a]">
                <div className="flex items-center justify-between text-xs font-black text-slate-800 dark:text-slate-100">
                  <span className="flex items-center gap-1.5">
                    <User className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
                    ปรับแต่งชื่อ & สัญลักษณ์ในเกม
                  </span>
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    ห้ามใช้ชื่อซ้ำกับคนอื่น
                  </span>
                </div>

                <div>
                  <label className="text-xs text-slate-600 dark:text-slate-400 font-bold block mb-1">
                    ชื่อที่ใช้แข่งขัน (ไม่ซ้ำกับผู้เล่นอื่น):
                  </label>
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      setProfileStatus(null);
                    }}
                    maxLength={24}
                    className="w-full rounded-xl border-2 border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-xs font-black text-slate-900 dark:text-slate-100 focus:border-blue-600 dark:focus:border-cyan-400 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs text-slate-600 dark:text-slate-400 font-bold block mb-1">
                    เลือกสัญลักษณ์ประจำตัว (Avatar):
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {AVATAR_OPTIONS.map((opt) => {
                      const IconComp = opt.icon;
                      const isCurrent = resolveAvatarOption(selectedAvatar).id === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.label}
                          onClick={() => setSelectedAvatar(opt.id)}
                          className={`h-9 w-9 rounded-xl flex items-center justify-center transition border-2 cursor-pointer ${
                            isCurrent
                              ? 'bg-blue-100 dark:bg-cyan-950 border-blue-600 dark:border-cyan-400 scale-110 shadow-[2px_2px_0px_#2563eb] dark:shadow-[2px_2px_0px_#06b6d4]'
                              : 'bg-white dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                          }`}
                        >
                          <IconComp className={`h-5 w-5 ${opt.textClass}`} strokeWidth={2.25} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {profileStatus && (
                  <div className={`flex items-center gap-1.5 text-xs font-bold p-2.5 rounded-xl border ${
                    profileStatus.type === 'error'
                      ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800'
                      : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800'
                  }`}>
                    {profileStatus.type === 'error' ? (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>{profileStatus.text}</span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={isSavingProfile}
                  onClick={handleSaveProfile}
                  className="w-full py-2.5 bg-slate-900 dark:bg-zinc-800 hover:bg-slate-800 dark:hover:bg-zinc-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition cursor-pointer active:scale-98"
                >
                  {isSavingProfile ? 'กำลังตรวจสอบและบันทึก...' : 'บันทึกการปรับแต่ง'}
                </button>
              </div>
            </div>
          ) : modalTab === 'achievements' ? (
            /* TAB 2: ACHIEVEMENTS & MISSIONS */
            <AchievementsSection
              user={user}
              onSelectAchievement={setSelectedAchievement}
              onNavigateTab={tab => setModalTab(tab)}
            />
          ) : (
            /* TAB 3: FULL RATING & REVIEW SYSTEM */
            <div className="space-y-4">
              {/* Review Sub-Tabs: Write Review vs Player Reviews */}
              <div className="flex border border-slate-200 dark:border-zinc-800 rounded-xl bg-slate-50 dark:bg-zinc-900 p-1 gap-1 text-xs font-bold">
                <button
                  onClick={() => {
                    soundManager.playClick();
                    setReviewSubTab('write');
                  }}
                  className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    reviewSubTab === 'write'
                      ? 'bg-amber-400 text-slate-950 font-black shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>เขียนรีวิว & ให้ดาว</span>
                </button>

                <button
                  onClick={() => {
                    soundManager.playClick();
                    setReviewSubTab('list');
                  }}
                  className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    reviewSubTab === 'list'
                      ? 'bg-amber-400 text-slate-950 font-black shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>รีวิวจากผู้เล่น ({stats.totalReviews})</span>
                </button>
              </div>

              {reviewSubTab === 'write' ? (
                /* Write Review View */
                <div>
                  {reviewSubmitSuccess ? (
                    <div className="p-6 text-center bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-500 rounded-2xl space-y-3">
                      <div className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md">
                        <CheckCircle2 className="h-8 w-8" />
                      </div>
                      <h3 className="text-base font-black text-emerald-900 dark:text-emerald-300">
                        ส่งคะแนนและรีวิวสำเร็จแล้ว!
                      </h3>
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                        ขอบคุณสำหรับคะแนน {rating} ดาว และความคิดเห็นที่มีค่า ระบบบันทึกข้อมูลเรียบร้อยแล้ว
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitReview} className="space-y-4">
                      {/* Star Rating Interactive Selector */}
                      <div className="p-4 bg-amber-50/80 dark:bg-amber-950/20 border-2 border-amber-300/80 dark:border-amber-800/60 rounded-2xl text-center space-y-2">
                        <label className="block text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                          แตะเพื่อเลือกจำนวนดาวที่คุณต้องการให้
                        </label>

                        <div className="flex items-center justify-center gap-2 sm:gap-3 py-1">
                          {[1, 2, 3, 4, 5].map((starNum) => {
                            const isFilled = starNum <= effectiveRating;
                            return (
                              <button
                                key={starNum}
                                type="button"
                                onClick={() => {
                                  soundManager.playClick();
                                  setRating(starNum);
                                }}
                                onMouseEnter={() => setHoverRating(starNum)}
                                onMouseLeave={() => setHoverRating(null)}
                                className="group relative p-1 transition-transform transform active:scale-90 hover:scale-125 focus:outline-hidden cursor-pointer"
                                title={`${starNum} ดาว`}
                              >
                                <Star
                                  className={`h-8 w-8 sm:h-9 sm:w-9 transition-colors duration-200 ${
                                    isFilled
                                      ? 'fill-amber-400 text-amber-500 filter drop-shadow-[0_2px_4px_rgba(251,191,36,0.6)]'
                                      : 'fill-transparent text-slate-300 dark:text-zinc-600 hover:text-amber-300'
                                  }`}
                                />
                                <span className="absolute -bottom-4 left-1/2 -translate-x-1/2 text-[9px] font-black text-slate-400 dark:text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity">
                                  {starNum}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="pt-2">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-700 text-slate-800 dark:text-slate-200 shadow-2xs">
                            <span className="inline-flex items-center gap-0.5">
                              {Array.from({ length: effectiveRating }).map((_, idx) => (
                                <Star key={idx} className="h-3 w-3 fill-amber-400 text-amber-500" />
                              ))}
                            </span>
                            <span className={RATING_LABELS[effectiveRating]?.color}>
                              {RATING_LABELS[effectiveRating]?.text}
                            </span>
                          </span>
                        </div>
                      </div>

                      {/* Reviewer Name */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-black text-slate-700 dark:text-slate-300">
                            ชื่อผู้รีวิว:
                          </label>
                          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                            {user.isGuest ? 'บุคคลทั่วไป (ไม่ต้องล็อกอินก็รีวิวได้)' : 'บัญชีสมาชิก'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <PlayerAvatar
                            avatar={user.avatar || selectedAvatar || 'star'}
                            name={reviewerName}
                            size="md"
                            className="border-2 border-slate-900 dark:border-zinc-700 shadow-xs"
                          />
                          <input
                            type="text"
                            maxLength={50}
                            value={reviewerName}
                            onChange={(e) => setReviewerName(e.target.value)}
                            placeholder="กรอกชื่อผู้เล่นของคุณ..."
                            className="flex-1 px-3.5 py-2 text-xs font-bold rounded-xl border-2 border-slate-900 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white focus:outline-hidden focus:border-amber-500 dark:focus:border-amber-400 shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#000000]"
                          />
                        </div>
                      </div>

                      {/* Comment / Feedback */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-black text-slate-700 dark:text-slate-300">
                            ข้อเสนอแนะหรือความคิดเห็น (ไม่บังคับ):
                          </label>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {comment.length} / 500
                          </span>
                        </div>
                        <textarea
                          rows={3}
                          maxLength={500}
                          value={comment}
                          onChange={(e) => setComment(e.target.value)}
                          placeholder="ชอบตรงไหน หรืออยากให้เพิ่มฟีเจอร์ใด แนะนำได้เต็มที่เลยครับ..."
                          className="w-full p-3 text-xs font-medium rounded-xl border-2 border-slate-900 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-hidden focus:border-amber-500 dark:focus:border-amber-400 shadow-[2px_2px_0px_#1e293b] dark:shadow-[2px_2px_0px_#000000] resize-none"
                        />
                      </div>

                      {/* Submit Button */}
                      <button
                        type="submit"
                        disabled={isSubmittingReview}
                        className="w-full py-3 px-4 rounded-xl border-2 border-slate-900 dark:border-zinc-700 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 font-black text-xs sm:text-sm shadow-[3px_3px_0px_#1e293b] dark:shadow-[3px_3px_0px_#000000] transition active:translate-y-0.5 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        {isSubmittingReview ? (
                          <>
                            <div className="h-4 w-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                            <span>กำลังบันทึกลง Firestore...</span>
                          </>
                        ) : (
                          <>
                            <Send className="h-4 w-4" />
                            <span>ส่งรีวิวและคะแนน ({rating} ดาว)</span>
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                /* Community Reviews List & Rating Stats */
                <div className="space-y-4">
                  {/* Rating Stats Box */}
                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 dark:from-zinc-900 dark:to-zinc-900/90 border-2 border-amber-300 dark:border-zinc-700 flex flex-col sm:flex-row items-center gap-3 shadow-xs">
                    <div className="text-center sm:text-left sm:pr-4 sm:border-r border-amber-200 dark:border-zinc-800 shrink-0">
                      <div className="text-3xl font-black text-slate-950 dark:text-white tabular-nums flex items-center justify-center sm:justify-start gap-1">
                        <span>{stats.averageRating.toFixed(1)}</span>
                        <Star className="h-6 w-6 fill-amber-400 text-amber-500 inline -mt-1" />
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold mt-0.5">
                        คะแนนเฉลี่ย ({stats.totalReviews} รีวิว)
                      </p>
                    </div>

                    <div className="flex-1 w-full space-y-1">
                      {[5, 4, 3, 2, 1].map((starVal) => {
                        const count = stats.ratingCounts[starVal as 1|2|3|4|5] || 0;
                        const percentage = stats.totalReviews > 0 ? (count / stats.totalReviews) * 100 : 0;
                        return (
                          <div
                            key={starVal}
                            onClick={() => {
                              soundManager.playClick();
                              setFilterStar(filterStar === starVal ? null : starVal);
                            }}
                            className={`flex items-center gap-2 text-[11px] font-bold cursor-pointer rounded-lg px-1.5 py-0.5 transition ${
                              filterStar === starVal ? 'bg-amber-200 dark:bg-amber-950/80' : 'hover:bg-black/5 dark:hover:bg-white/5'
                            }`}
                          >
                            <span className="w-9 shrink-0 flex items-center gap-0.5 text-slate-700 dark:text-slate-300 tabular-nums">
                              <span>{starVal}</span>
                              <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500" />
                            </span>
                            <div className="flex-1 h-2 bg-slate-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-amber-400 dark:bg-amber-500 rounded-full transition-all duration-500"
                                style={{ width: `${percentage}%` }}
                              />
                            </div>
                            <span className="w-8 text-right text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {count}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Filter Pills */}
                  <div className="flex items-center justify-between gap-1 overflow-x-auto pb-1 text-xs">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        onClick={() => {
                          soundManager.playClick();
                          setFilterStar(null);
                        }}
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold transition cursor-pointer ${
                          filterStar === null
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                        }`}
                      >
                        ทั้งหมด ({stats.totalReviews})
                      </button>
                      {[5, 4, 3, 2, 1].map((s) => (
                        <button
                          key={s}
                          onClick={() => {
                            soundManager.playClick();
                            setFilterStar(filterStar === s ? null : s);
                          }}
                          className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                            filterStar === s
                              ? 'bg-amber-400 text-slate-950 font-black'
                              : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                          }`}
                        >
                          <span>{s}</span>
                          <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500" />
                        </button>
                      ))}
                    </div>

                    <button
                      onClick={() => {
                        soundManager.playClick();
                        setReviewSubTab('write');
                      }}
                      className="shrink-0 px-2 py-1 rounded-lg text-[11px] font-black bg-amber-400 text-slate-950 hover:bg-amber-500 transition cursor-pointer"
                    >
                      + ให้ดาว
                    </button>
                  </div>

                  {deleteRevError && (
                    <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold">
                      {deleteRevError}
                    </div>
                  )}

                  {isAdmin && (
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/50 border border-amber-400 dark:border-amber-700 text-amber-950 dark:text-amber-200 text-[11px] font-black">
                      <Shield className="h-3.5 w-3.5 shrink-0" />
                      <span>โหมดแอดมิน: แตะปุ่มถังขยะที่รีวิวใดก็ได้เพื่อลบออกทันที</span>
                    </div>
                  )}

                  {/* Review Cards List */}
                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-0.5">
                    {filteredReviews.length === 0 ? (
                      <div className="text-center py-6 px-4 bg-slate-50 dark:bg-zinc-900/40 rounded-2xl border border-dashed border-slate-300 dark:border-zinc-800">
                        <MessageSquare className="h-6 w-6 mx-auto text-slate-400 dark:text-zinc-600 mb-1" />
                        <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                          {filterStar ? `ยังไม่มีรีวิวระดับ ${filterStar} ดาว` : 'ยังไม่มีรีวิวในขณะนี้'}
                        </p>
                      </div>
                    ) : (
                      filteredReviews.map((rev) => {
                        const revId = rev.id || '';
                        return (
                          <div
                            key={revId || `${rev.userId}_${rev.timestamp}`}
                            className="p-3 rounded-xl bg-white dark:bg-zinc-900 border-2 border-slate-200 dark:border-zinc-800 shadow-2xs space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <PlayerAvatar
                                  avatar={rev.userAvatar || 'star'}
                                  name={rev.userName}
                                  size="xs"
                                  className="h-7 w-7 rounded-lg border border-slate-900/10 dark:border-zinc-700"
                                />
                                <div>
                                  <span className="text-xs font-black text-slate-900 dark:text-white block">
                                    {rev.userName || 'ผู้เล่นทั่วไป'}
                                  </span>
                                  <span className="text-[10px] text-slate-400 tabular-nums">
                                    {formatRelativeThaiTime(rev.timestamp)}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-0.5">
                                  {[1, 2, 3, 4, 5].map((s) => (
                                    <Star
                                      key={s}
                                      className={`h-3 w-3 ${
                                        s <= rev.rating
                                          ? 'fill-amber-400 text-amber-500'
                                          : 'fill-transparent text-slate-200 dark:text-zinc-700'
                                      }`}
                                    />
                                  ))}
                                </div>

                                {isAdmin && onDeleteReview && revId && (
                                  confirmDeleteRevId === revId ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={deletingRevId === revId}
                                        onClick={() => handleDeleteReviewClick(revId)}
                                        className="px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black cursor-pointer disabled:opacity-50"
                                      >
                                        {deletingRevId === revId ? 'กำลังลบ...' : 'ยืนยันลบ'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteRevId(null)}
                                        className="px-1.5 py-0.5 rounded-lg bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold cursor-pointer"
                                      >
                                        ยกเลิก
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundManager.playClick();
                                        setConfirmDeleteRevId(revId);
                                      }}
                                      title="ลบรีวิวนี้ (แอดมิน)"
                                      className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )
                                )}
                              </div>
                            </div>

                            {rev.comment && (
                              <p className="text-xs text-slate-700 dark:text-slate-300 font-medium leading-relaxed pl-9">
                                {rev.comment}
                              </p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black px-5 py-3 text-center shrink-0 flex items-center justify-between">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {modalTab === 'account' 
              ? 'บัญชีและเหรียญรางวัลซิงก์เรียลไทม์' 
              : modalTab === 'achievements' 
              ? `ปลดล็อกแล้ว ${(user.unlockedAchievements || []).length} จาก ${ALL_ACHIEVEMENTS.length} รายการ`
              : 'คะแนน & รีวิวซิงก์เรียลไทม์กับ Firestore'}
          </span>
          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              onClose();
            }}
            className="py-1.5 px-4 rounded-xl bg-slate-200 dark:bg-zinc-800 hover:bg-slate-300 dark:hover:bg-zinc-700 font-bold text-slate-800 dark:text-slate-200 text-xs transition cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        </div>

        {/* Selected Achievement Detail Popover */}
        {selectedAchievement && (
          <div 
            className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-100"
            onClick={() => setSelectedAchievement(null)}
          >
            <div 
              className="w-full max-w-sm rounded-3xl bg-white dark:bg-zinc-900 border-2 border-slate-900 dark:border-zinc-700 p-5 shadow-2xl space-y-3 relative text-center"
              onClick={e => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setSelectedAchievement(null)}
                className="absolute top-3 right-3 p-1 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 dark:bg-zinc-800 border-2 border-slate-900 dark:border-zinc-700 shadow-md">
                <AchievementIcon icon={selectedAchievement.icon} className="h-8 w-8" />
              </div>

              <div>
                <h4 className="text-base font-black text-slate-900 dark:text-white">
                  {selectedAchievement.title}
                </h4>
                <div className="mt-1 flex items-center justify-center gap-1.5">
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${RARITY_INFO[selectedAchievement.rarity].border} ${RARITY_INFO[selectedAchievement.rarity].bg}`}>
                    {RARITY_INFO[selectedAchievement.rarity].label}
                  </span>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                    +{selectedAchievement.rewardPoints} แต้มโบนัส
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedAchievement.description}
              </p>

              <div className="pt-2 border-t border-slate-100 dark:border-zinc-800">
                {(user.unlockedAchievements || []).includes(selectedAchievement.id) ? (
                  <div className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700">
                    <Check className="h-4 w-4 stroke-[3]" />
                    <span>ปลดล็อกความสำเร็จนี้แล้ว!</span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-zinc-800 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700">
                    <Lock className="h-3.5 w-3.5" />
                    <span>ยังไม่ปลดล็อก เล่นเกมเพื่อทำภารกิจ</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedAchievement(null)}
                className="w-full py-2 bg-slate-900 dark:bg-zinc-800 hover:bg-slate-800 dark:hover:bg-zinc-700 text-white font-bold rounded-xl text-xs transition cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
