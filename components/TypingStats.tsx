import { Fragment, type ReactNode } from "react";
import AnimateIn from "./AnimateIn";
import SectionHeading from "./SectionHeading";
import {
  describeError,
  fetchTypingStats,
  formatAccuracy,
  formatAchievedAt,
  formatRank,
  formatTestCount,
  formatTimeTyping,
  formatTopPercent,
  formatWpm,
  hasLeaderboard,
} from "@/lib/monkeytype";
import type { TypingPersonalBest, TypingStats as TypingStatsData } from "@/types";

const GRID_COLS: Record<number, string> = {
  1: "grid-cols-1 sm:max-w-[10rem]",
  2: "grid-cols-2 sm:max-w-md",
  3: "grid-cols-3",
};

const HIGH_ACCURACY_THRESHOLD = 98;

export default async function TypingStats() {
  let stats: TypingStatsData | null = null;
  try {
    stats = await fetchTypingStats();
  } catch (error) {
    console.warn("[monkeytype] typing stats unavailable:", describeError(error));
    return null;
  }
  if (!stats) return null;
  if (stats.personalBests.length === 0 && stats.completedTests === null) return null;
  return <TypingStatsView stats={stats} />;
}

function Value({ children }: { children: ReactNode }) {
  return (
    <span className="font-semibold text-zinc-900 dark:text-zinc-100">{children}</span>
  );
}

function buildStatItems(stats: TypingStatsData): ReactNode[] {
  const items: ReactNode[] = [];
  if (stats.completedTests !== null) {
    items.push(<><Value>{formatTestCount(stats.completedTests)}</Value> tests</>);
  }
  if (stats.timeTypingSeconds !== null) {
    items.push(<><Value>{formatTimeTyping(stats.timeTypingSeconds)}</Value> typing</>);
  }
  if (stats.streak !== null && stats.streak.longest > 0) {
    items.push(<><Value>{stats.streak.longest}-day</Value> best streak</>);
  }
  return items;
}

function RankLine({ pb }: { pb: TypingPersonalBest }) {
  const { leaderboard } = pb;
  if (!leaderboard) {
    // A duration with no board gets an explanatory placeholder. One whose
    // rank merely failed to load gets a same-height spacer, not a false claim.
    return (
      <p aria-hidden="true" className="mt-2 text-[11px] leading-snug text-zinc-500 dark:text-zinc-500">
        {hasLeaderboard(pb.seconds) ? "\u00a0" : "no leaderboard"}
      </p>
    );
  }
  return (
    <p className="mt-2 text-[11px] leading-snug text-zinc-600 tabular-nums dark:text-zinc-400">
      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
        {formatTopPercent(leaderboard.rank, leaderboard.totalEntrants)}
      </span>{" "}
      <span className="whitespace-nowrap">
        <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">·</span>{" "}
        {formatRank(leaderboard.rank)}
      </span>
    </p>
  );
}

function buildCardLabel(pb: TypingPersonalBest): string {
  const base = `${pb.seconds} second personal best: ${formatWpm(pb.wpm)} words per minute, ${formatAccuracy(pb.accuracy)} accuracy`;
  const lb = pb.leaderboard;
  if (!lb) return base;
  return `${base}, all-time leaderboard rank ${formatRank(lb.rank)} of ${lb.totalEntrants.toLocaleString("en-US")}, ${formatTopPercent(lb.rank, lb.totalEntrants)}`;
}

function BestCard({ pb }: { pb: TypingPersonalBest }) {
  const badgeTone =
    pb.accuracy >= HIGH_ACCURACY_THRESHOLD
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : "bg-zinc-900/[0.06] text-zinc-600 dark:bg-white/[0.08] dark:text-zinc-300";

  return (
    <div
      role="group"
      aria-label={buildCardLabel(pb)}
      className="group flex h-full flex-col rounded-2xl p-3 ring-1 ring-zinc-900/[0.07] transition-colors hover:bg-zinc-900/[0.03] dark:ring-white/[0.08] dark:hover:bg-white/[0.04] sm:p-4"
    >
      <p className="text-xs font-medium text-zinc-500 dark:text-zinc-500">{pb.seconds}s</p>
      <p className="mt-2 flex items-baseline gap-1">
        <span className="font-mono text-2xl font-semibold tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100 sm:text-3xl">
          {formatWpm(pb.wpm)}
        </span>
        <span className="text-xs text-zinc-500 dark:text-zinc-500">wpm</span>
      </p>
      <span
        className={`mt-3 self-start rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${badgeTone}`}
      >
        {formatAccuracy(pb.accuracy)}
      </span>
      <RankLine pb={pb} />
      <p className="mt-auto pt-2 text-[11px] text-zinc-500 tabular-nums dark:text-zinc-500">
        {formatAchievedAt(pb.achievedAt)}
      </p>
    </div>
  );
}

function TypingStatsView({ stats }: { stats: TypingStatsData }) {
  const bests = stats.personalBests;
  const items = buildStatItems(stats);

  return (
    <section>
      <div className="mb-8 flex items-start justify-between">
        <AnimateIn>
          <SectionHeading>Typing</SectionHeading>
        </AnimateIn>
        <a
          href={stats.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 text-xs text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-100"
        >
          monkeytype <span aria-hidden="true">→</span>
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>
      {bests.length > 0 && (
        <ul role="list" className={`grid gap-2 sm:gap-3 ${GRID_COLS[bests.length]}`}>
          {bests.map((pb, idx) => (
            <li key={pb.seconds} className="min-w-0">
              <AnimateIn delay={idx * 80} className="h-full">
                <BestCard pb={pb} />
              </AnimateIn>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <AnimateIn delay={bests.length * 80 + 80}>
          <ul
            role="list"
            className="mt-5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-zinc-500 tabular-nums dark:text-zinc-500"
          >
            {items.map((item, idx) => (
              <Fragment key={idx}>
                {idx > 0 && <li aria-hidden="true">·</li>}
                <li>{item}</li>
              </Fragment>
            ))}
          </ul>
        </AnimateIn>
      )}
    </section>
  );
}
