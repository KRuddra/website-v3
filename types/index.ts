export type ProjectStatus = "live" | "private" | "coming-soon";

export interface ProjectLink {
  label: string;
  href: string;
}

export interface Project {
  name: string;
  /** Display date, also used for newest-first ordering (e.g. "Sep 2025"). */
  date: string;
  description: string;
  summary: string;
  tags: string[];
  links: ProjectLink[];
  status: ProjectStatus;
  featured?: boolean;
}

export interface ExperienceItem {
  role: string;
  company: string;
  url?: string;
  dates: string;
  description: string;
  /** City, as on the resume. */
  location?: string;
  /** Tools used in the role, as on the resume's role line. */
  stack?: string[];
  /** The resume's bullet points for this role, in order. */
  highlights?: string[];
}

export interface EducationItem {
  degree: string;
  institution: string;
  url?: string;
  dates: string;
  badge?: string;
  detail?: string;
}

export interface Gym {
  name: string;
  location?: string;
  note?: string;
  duration?: string;
  current?: boolean;
  /** Path to a square logo/photo under /public; falls back to initials if absent. */
  image?: string;
}

export type TypingTestDuration = 15 | 30 | 60;

export interface TypingLeaderboardRank {
  rank: number;
  totalEntrants: number;
}

export interface TypingPersonalBest {
  seconds: TypingTestDuration;
  wpm: number;
  accuracy: number;
  raw: number;
  consistency: number;
  /** Milliseconds since epoch. */
  achievedAt: number;
  /**
   * All-time English leaderboard position. null when the duration has no board
   * (see LEADERBOARD_DURATIONS) or when the rank could not be fetched.
   */
  leaderboard: TypingLeaderboardRank | null;
}

export interface TypingStreak {
  current: number;
  longest: number;
}

export interface TypingStats {
  /** Sorted by seconds ascending; may contain fewer than 3 entries. */
  personalBests: TypingPersonalBest[];
  completedTests: number | null;
  startedTests: number | null;
  timeTypingSeconds: number | null;
  streak: TypingStreak | null;
  profileUrl: string;
}
