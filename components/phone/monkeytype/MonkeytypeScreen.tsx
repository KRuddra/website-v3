import type { RefObject } from "react";
import { profileUrlOf } from "@/lib/monkeytypeView";
import type { MonkeytypeAppData } from "@/types/monkeytypeApp";
import { ActivityHeatmap } from "./ActivityHeatmap";
import { HeadlineStats } from "./HeadlineStats";
import { LastTest } from "./LastTest";
import { Leaderboards } from "./Leaderboards";
import { OpenButton } from "./OpenButton";
import { PersonalBests } from "./PersonalBests";
import { ProfileHeader } from "./ProfileHeader";
import { UnavailableState } from "./UnavailableState";
import styles from "./monkeytype.module.css";

interface MonkeytypeScreenProps {
  data: MonkeytypeAppData;
  /** Attach to the h1 (only drawn when the stats loaded). */
  nameRef: RefObject<HTMLHeadingElement | null>;
}

/** The scrolling content. A section whose data is missing is left out entirely. */
export function MonkeytypeScreen({ data, nameRef }: MonkeytypeScreenProps) {
  if (data.status !== "ok") return <UnavailableState profileUrl={profileUrlOf(data)} />;
  return (
    <div className={styles.content}>
      <ProfileHeader profile={data.profile} nameRef={nameRef} />
      {data.stats ? <HeadlineStats stats={data.stats} /> : null}
      {data.leaderboards ? <Leaderboards boards={data.leaderboards} /> : null}
      {data.personalBests ? <PersonalBests bests={data.personalBests} /> : null}
      {data.activity ? <ActivityHeatmap activity={data.activity} /> : null}
      {data.lastTest ? <LastTest test={data.lastTest} /> : null}
      <OpenButton href={data.profileUrl} />
      <div className={styles.endSpacer} aria-hidden="true" />
    </div>
  );
}
