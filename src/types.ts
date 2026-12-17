export type AppTheme = 'light' | 'dark';

export type ElementCategory =
  | 'alkali-metal'
  | 'alkaline-earth-metal'
  | 'transition-metal'
  | 'post-transition-metal'
  | 'metalloid'
  | 'nonmetal'
  | 'halogen'
  | 'noble-gas';

export interface PeriodicElement {
  symbol: string;
  nameTH: string;
  nameEN?: string;
  atomicNumber: number;
  group: number;
  period: number;
  category: ElementCategory;
  hint: string;
  trivia: string;
  atomicMass?: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  category: 'streak' | 'mode' | 'combat' | 'mastery' | 'social';
  target: number;
  rewardPoints: number;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
}

export interface UserProfile {
  id: string;
  name: string;
  email?: string;
  avatar: string;
  totalPoints: number;
  level: number;
  gamesPlayed: number;
  wins: number;
  highestCombo: number;
  isGuest?: boolean;
  accuracy?: number;
  totalAnswered?: number;
  unlockedAchievements?: string[];
  modesPlayed?: string[];
  currentStreak?: number;
  achievementsProgress?: Record<string, number>;
  exploredElements?: string[];
  hasPassword?: boolean;
  photoUrl?: string;
  authProvider?: 'google' | 'password' | 'guest';
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  avatar: string;
  totalPoints: number;
  level: number;
  wins: number;
  rank?: number;
  accuracy?: number;
  totalAnswered?: number;
  unlockedAchievements?: string[];
}

export interface BattleQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  elementSymbol?: string;
}

export interface BattlePlayer {
  id: string;
  name: string;
  avatar: string;
  score: number;
  currentQuestionIndex: number;
  isReady?: boolean;
  finished: boolean;
  combo: number;
  disconnected?: boolean;
  level?: number;
}

export interface WaitingBattlePlayer {
  queueId: string;
  userId: string;
  name: string;
  avatar: string;
  level: number;
  waitingSince: number;
}

export interface BattleLobbyState {
  waitingPlayers: WaitingBattlePlayer[];
  activeBattleCount: number;
  onlineCount: number;
}

export interface OnlineUser {
  id: string;
  name: string;
  avatar: string;
  email?: string;
  totalPoints: number;
  level: number;
  status: string; // e.g., 'online', 'playing_quiz', 'playing_battle', 'placing_grid'
  lastActive: number;
  isGuest?: boolean;
}

export interface LiveScoreEvent {
  id: string;
  userId: string;
  userName: string;
  avatar: string;
  pointsAdded: number;
  gameMode: string;
  totalPoints: number;
  timestamp: number;
}

export interface QuizQuestion {
  id: string;
  question: string;
  type: 'symbol' | 'name' | 'atomicNumber' | 'groupPeriod' | 'trivia' | 'category';
  options: string[];
  correctIndex: number;
  explanation: string;
  elementSymbol: string;
  elementName: string;
  atomicNumber: number;
  category: ElementCategory;
}

export interface BattleRoomState {
  roomId: string;
  status: 'waiting' | 'starting' | 'playing' | 'ended';
  players: Record<string, BattlePlayer>;
  questions: BattleQuestion[];
  startTime?: number;
  winnerId?: string | null;
  isPvP?: boolean;
  roomCode?: string;
  opponentLeft?: boolean;
}

export interface Review {
  id?: string;
  userId: string;
  userName?: string;
  userAvatar?: string;
  rating: number; // 1 - 5
  comment?: string;
  timestamp: string; // ISO date string
  createdAt?: string;
}

export interface ReviewStats {
  averageRating: number;
  totalReviews: number;
  ratingCounts: {
    1: number;
    2: number;
    3: number;
    4: number;
    5: number;
  };
}

