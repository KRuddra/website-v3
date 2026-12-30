// Upstream-shaped Monkeytype payloads (values taken from a real probe), plus fields that must never
// reach the client. Builders take `now` so timestamps stay inside the parsers' accepted window.
export const DAY_MS = 86_400_000;

/** UTC midnight of the day containing `now`. */
export function utcMidnight(now: number): number {
  return Math.floor(now / DAY_MS) * DAY_MS;
}

const pb = (wpm: number, acc: number, raw: number, consistency: number, timestamp: number) => ({
  acc,
  consistency,
  difficulty: "normal",
  lazyMode: false,
  language: "english",
  punctuation: false,
  raw,
  wpm,
  numbers: false,
  timestamp,
});

export function rawProfile(now: number): Record<string, unknown> {
  const ts = now - 30 * DAY_MS;
  return {
    name: "Chrome0",
    addedAt: 1743197253229,
    typingStats: { completedTests: 753, startedTests: 2716, timeTyping: 17792.28 },
    personalBests: {
      time: {
        "15": [pb(161.6, 100, 165.2, 90.1, ts)],
        "30": [pb(146.05, 96.6, 150.3, 88.2, ts)],
        "60": [pb(134.78, 97.77, 139.1, 86.4, ts)],
      },
      words: {
        "10": [pb(203.81, 100, 203.81, 70.5, ts)],
        "25": [pb(150.62, 92.68, 160.1, 80.2, ts)],
        "50": [pb(131.06, 90.32, 140.4, 83.3, ts)],
        "100": [pb(114.07, 86.13, 125.9, 82.1, ts)],
      },
    },
    xp: 253198,
    streak: 1,
    maxStreak: 12,
    isPremium: false,
    inventory: { badges: [] },
    allTimeLbs: {
      time: {
        "15": { english: { rank: 19867, count: 545480 } },
        "60": { english: { rank: 18752, count: 537178 } },
      },
    },
    uid: "SECRET-UID-VALUE",
    _id: "SECRET-OBJECT-ID",
    discordId: "SECRET-DISCORD",
  };
}

export function rawActivity(now: number): Record<string, unknown> {
  const days = Array.from({ length: 372 }, (_, i) => (i % 3 === 0 ? null : (i % 25) + 1));
  return { testsByDays: days, lastDay: utcMidnight(now) };
}

export function rawLastTest(now: number): Record<string, unknown> {
  return {
    wpm: 147.9,
    rawWpm: 153.5,
    charStats: [185, 6, 1, 0],
    acc: 96.35,
    mode: "time",
    mode2: "15",
    timestamp: now - 2 * 3600_000,
    restartCount: 2,
    incompleteTestSeconds: 4,
    testDuration: 15.01,
    consistency: 85.4,
    keyConsistency: 42.32,
    chartData: {
      wpm: [140, 150, 155, 160, 148, 150, 152, 149, 151, 150, 148, 147, 146, 148, 148],
      burst: [150, 160, 165, 170, 158, 160, 162, 159, 161, 160, 158, 157, 156, 158, 158],
      err: [0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 3, 0, 0],
    },
    name: "Chrome0",
    keySpacingStats: { average: 1, sd: 2 },
    keyDurationStats: { average: 3, sd: 4 },
  };
}
