export type PbTimeMode2 = "15" | "30" | "60" | "120";
export type PbWordsMode2 = "10" | "25" | "50" | "100";

export interface AppPb {
  wpm: number;
  accuracy: number;
  raw: number;
  consistency: number;
  /** Milliseconds since epoch. */
  achievedAt: number;
}

export interface AppProfile {
  name: string;
  /** Milliseconds since epoch. */
  joinedAt: number | null;
  xp: number;
  level: number;
  /** 0..1 through the current level. */
  levelProgress: number;
  /** XP span of the current level. */
  xpForNextLevel: number;
  currentStreak: number | null;
  bestStreak: number | null;
}

export interface AppStats {
  started: number;
  completed: number;
  timeTypingSeconds: number;
}

export interface AppPersonalBests {
  time: Record<PbTimeMode2, AppPb | null>;
  words: Record<PbWordsMode2, AppPb | null>;
}

export interface AppLeaderboardRank {
  rank: number;
  total: number;
}

export interface AppLeaderboards {
  "15": AppLeaderboardRank | null;
  "60": AppLeaderboardRank | null;
}

export interface AppActivity {
  /** UTC midnight, milliseconds since epoch, of the last entry in `days`. */
  lastDay: number;
  /** Exactly 372 entries, oldest first. null means no tests that day. */
  days: (number | null)[];
  total: number;
}

export interface AppLastTest {
  mode: string;
  mode2: string;
  wpm: number;
  raw: number;
  accuracy: number;
  consistency: number | null;
  chars: { correct: number; incorrect: number; extra: number; missed: number } | null;
  durationSeconds: number;
  /** Milliseconds since epoch. */
  timestamp: number;
  /** One point per second; the three arrays have equal length. */
  series: { wpm: number[]; burst: number[]; err: number[] } | null;
}

export type MonkeytypeAppData =
  | {
      status: "ok";
      profile: AppProfile;
      stats: AppStats | null;
      personalBests: AppPersonalBests | null;
      leaderboards: AppLeaderboards | null;
      activity: AppActivity | null;
      lastTest: AppLastTest | null;
      profileUrl: string;
    }
  | { status: "unavailable"; reason: "no-key" | "upstream" };
