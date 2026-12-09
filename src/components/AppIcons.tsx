import React from 'react';
import {
  Atom,
  Award,
  BookOpen,
  Box,
  Brain,
  Cpu,
  Crown,
  Flame,
  FlaskConical,
  GraduationCap,
  Layers,
  LayoutGrid,
  Leaf,
  Link2,
  Rocket,
  Shield,
  Sparkles,
  Sprout,
  Star,
  Swords,
  Target,
  Trophy,
  Wind,
  Zap,
  type LucideIcon
} from 'lucide-react';
import { ElementCategory } from '../types';

export interface AvatarOption {
  id: string;
  label: string;
  icon: LucideIcon;
  bgClass: string;
  textClass: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  { id: 'flask', label: 'นักเคมี', icon: FlaskConical, bgClass: 'bg-sky-100 dark:bg-sky-900/60', textClass: 'text-sky-600 dark:text-sky-300' },
  { id: 'atom', label: 'อะตอม', icon: Atom, bgClass: 'bg-cyan-100 dark:bg-cyan-900/60', textClass: 'text-cyan-600 dark:text-cyan-300' },
  { id: 'star', label: 'ดาวเด่น', icon: Star, bgClass: 'bg-amber-100 dark:bg-amber-900/60', textClass: 'text-amber-600 dark:text-amber-300' },
  { id: 'zap', label: 'สายฟ้า', icon: Zap, bgClass: 'bg-yellow-100 dark:bg-yellow-900/60', textClass: 'text-yellow-600 dark:text-yellow-300' },
  { id: 'rocket', label: 'จรวด', icon: Rocket, bgClass: 'bg-indigo-100 dark:bg-indigo-900/60', textClass: 'text-indigo-600 dark:text-indigo-300' },
  { id: 'brain', label: 'อัจฉริยะ', icon: Brain, bgClass: 'bg-purple-100 dark:bg-purple-900/60', textClass: 'text-purple-600 dark:text-purple-300' },
  { id: 'crown', label: 'แชมเปียน', icon: Crown, bgClass: 'bg-orange-100 dark:bg-orange-900/60', textClass: 'text-orange-600 dark:text-orange-300' },
  { id: 'graduation', label: 'คุณครู', icon: GraduationCap, bgClass: 'bg-emerald-100 dark:bg-emerald-900/60', textClass: 'text-emerald-600 dark:text-emerald-300' },
  { id: 'flame', label: 'เปลวไฟ', icon: Flame, bgClass: 'bg-red-100 dark:bg-red-900/60', textClass: 'text-red-600 dark:text-red-300' }
];

const AVATAR_MAP: Record<string, AvatarOption> = Object.fromEntries(
  AVATAR_OPTIONS.map((opt) => [opt.id, opt])
);

// Map legacy saved emoji codepoints to clean vector avatar IDs
const LEGACY_AVATAR_CODEPOINTS: Record<number, string> = {
  0x1f9d1: 'flask',
  0x1f468: 'flask',
  0x1f469: 'graduation',
  0x1f9ea: 'flask',
  0x1f47e: 'flask',
  0x1f916: 'flask',
  0x2728: 'star',
  0x2b50: 'star',
  0x1f31f: 'star',
  0x26a1: 'zap',
  0x1f680: 'rocket',
  0x1f9e0: 'brain',
  0x1f451: 'crown',
  0x1f525: 'flame',
  0x269b: 'atom',
  0x1f393: 'graduation',
  0x1f3c6: 'crown',
  0x1f98a: 'flame',
  0x1f431: 'star',
  0x1f989: 'brain'
};

export function resolveAvatarOption(avatar?: string): AvatarOption {
  if (!avatar) return AVATAR_MAP.flask;
  const trimmed = avatar.trim();
  if (AVATAR_MAP[trimmed]) return AVATAR_MAP[trimmed];
  const cp = trimmed.codePointAt(0);
  if (cp !== undefined && LEGACY_AVATAR_CODEPOINTS[cp]) {
    return AVATAR_MAP[LEGACY_AVATAR_CODEPOINTS[cp]];
  }
  return AVATAR_MAP.flask;
}

export function isImageUrl(value?: string): boolean {
  if (!value) return false;
  return value.startsWith('http://') || value.startsWith('https://') || value.startsWith('data:image/') || value.startsWith('/');
}

interface PlayerAvatarProps {
  avatar?: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps['size']>, { box: string; icon: string }> = {
  xs: { box: 'h-6 w-6 rounded-md', icon: 'h-3.5 w-3.5' },
  sm: { box: 'h-8 w-8 rounded-lg', icon: 'h-4 w-4' },
  md: { box: 'h-10 w-10 rounded-xl', icon: 'h-5 w-5' },
  lg: { box: 'h-12 w-12 rounded-2xl', icon: 'h-6 w-6' },
  xl: { box: 'h-16 w-16 rounded-2xl', icon: 'h-8 w-8' }
};

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  avatar,
  name,
  size = 'md',
  className = ''
}) => {
  const dims = SIZE_CLASSES[size];

  if (isImageUrl(avatar)) {
    return (
      <img
        src={avatar}
        alt={name || 'ผู้เล่น'}
        referrerPolicy="no-referrer"
        className={`${dims.box} object-cover shrink-0 ${className}`}
      />
    );
  }

  const opt = resolveAvatarOption(avatar);
  const IconComp = opt.icon;

  return (
    <span
      title={name || opt.label}
      className={`inline-flex items-center justify-center shrink-0 ${dims.box} ${opt.bgClass} ${opt.textClass} ${className}`}
    >
      <IconComp className={dims.icon} strokeWidth={2.25} />
    </span>
  );
};

const ACHIEVEMENT_ICONS: Record<string, { icon: LucideIcon; color: string }> = {
  zap: { icon: Zap, color: 'text-amber-500 dark:text-amber-400' },
  layers: { icon: Layers, color: 'text-indigo-600 dark:text-indigo-400' },
  sparkles: { icon: Sparkles, color: 'text-purple-600 dark:text-purple-400' },
  sprout: { icon: Sprout, color: 'text-emerald-600 dark:text-emerald-400' },
  swords: { icon: Swords, color: 'text-rose-600 dark:text-rose-400' },
  crown: { icon: Crown, color: 'text-amber-500 dark:text-amber-400' },
  grid: { icon: LayoutGrid, color: 'text-emerald-600 dark:text-emerald-400' },
  link: { icon: Link2, color: 'text-sky-600 dark:text-sky-400' },
  book: { icon: BookOpen, color: 'text-indigo-600 dark:text-indigo-400' },
  trophy: { icon: Trophy, color: 'text-amber-500 dark:text-amber-400' },
  star: { icon: Star, color: 'text-amber-500 dark:text-amber-400' },
  award: { icon: Award, color: 'text-purple-600 dark:text-purple-400' },
  target: { icon: Target, color: 'text-sky-600 dark:text-sky-400' }
};

const LEGACY_ACHIEVEMENT_CODEPOINTS: Record<number, string> = {
  0x26a1: 'zap',
  0x1f30c: 'layers',
  0x1f331: 'sprout',
  0x2694: 'swords',
  0x1f451: 'crown',
  0x1f9e9: 'grid',
  0x1f517: 'link',
  0x1f4d6: 'book',
  0x1f3c6: 'trophy',
  0x2b50: 'star'
};

export const AchievementIcon: React.FC<{ icon?: string; className?: string }> = ({
  icon,
  className = 'h-5 w-5'
}) => {
  let key = icon && ACHIEVEMENT_ICONS[icon] ? icon : 'award';
  if (icon && !ACHIEVEMENT_ICONS[icon]) {
    const cp = icon.codePointAt(0);
    if (cp !== undefined && LEGACY_ACHIEVEMENT_CODEPOINTS[cp]) {
      key = LEGACY_ACHIEVEMENT_CODEPOINTS[cp];
    }
  }
  const entry = ACHIEVEMENT_ICONS[key] || ACHIEVEMENT_ICONS.award;
  const IconComp = entry.icon;
  return <IconComp className={`${entry.color} ${className}`} strokeWidth={2.25} />;
};

const CATEGORY_ICON_MAP: Record<ElementCategory, LucideIcon> = {
  'alkali-metal': Zap,
  'alkaline-earth-metal': Shield,
  'transition-metal': Swords,
  'post-transition-metal': Box,
  'metalloid': Cpu,
  'nonmetal': Leaf,
  'halogen': FlaskConical,
  'noble-gas': Wind
};

export const CategoryIcon: React.FC<{ category: ElementCategory; className?: string }> = ({
  category,
  className = 'h-4 w-4'
}) => {
  const IconComp = CATEGORY_ICON_MAP[category] || Atom;
  return <IconComp className={className} strokeWidth={2.25} />;
};
