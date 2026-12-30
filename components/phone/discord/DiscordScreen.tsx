"use client";

import { useDiscordAnnouncer } from "./useDiscordAnnouncer";
import { DISCORD_FEATURES, DISCORD_FONT_STACK, DISCORD_SCREEN } from "@/lib/phoneLayout";
import type { DiscordPresence, DiscordProfileStatic } from "@/types/discord";
import { AppTopBar } from "../appScreen/AppTopBar";
import { PhoneAppScreen } from "../appScreen/PhoneAppScreen";
import type { AppScreenBody } from "../appScreen/PhoneAppScreen";
import { AboutCard } from "./AboutCard";
import { ActivityCard } from "./ActivityCard";
import { ConnectionsCard } from "./ConnectionsCard";
import { DiscordHeader } from "./DiscordHeader";
import { discordFallbackFont } from "./discordFont";
import { MemberSinceCard } from "./MemberSinceCard";
import styles from "./discord.module.css";

interface DiscordScreenProps {
  /** True from the tap on the icon until Back. The screen stays mounted while it animates out. */
  open: boolean;
  profile: DiscordProfileStatic;
  presence: DiscordPresence;
  /** Index of the folder item it grows from. */
  originIndex: number;
  onBack: () => void;
}

interface DiscordBodyProps extends AppScreenBody {
  profile: DiscordProfileStatic;
  presence: DiscordPresence;
}

/** Mounted with the screen, so it exists (empty) before the first change it announces. */
function DiscordBody({ profile, presence, nameRef, phase }: DiscordBodyProps) {
  const announcement = useDiscordAnnouncer(presence, profile.name, phase === "open");
  return (
    <>
      <DiscordHeader profile={profile} presence={presence} nameRef={nameRef} />
      <div className={styles.cards}>
        {DISCORD_FEATURES.activity && <ActivityCard activity={presence.activity} ticking={phase === "open"} />}
        <div className={styles.stack}>
          <AboutCard bio={profile.bio} />
          <MemberSinceCard profile={profile} />
          <ConnectionsCard connections={profile.connections} />
        </div>
      </div>
      <div className={styles.endSpacer} />
      <div role="status" aria-live="polite" aria-atomic="true" className={styles.srOnly}>
        {announcement}
      </div>
    </>
  );
}

/** The Discord profile as a full-screen app inside the phone, on the shared app-screen shell. */
export function DiscordScreen({ open, profile, presence, originIndex, onBack }: DiscordScreenProps) {
  return (
    <PhoneAppScreen
      kind="discord"
      open={open}
      metrics={DISCORD_SCREEN}
      originIndex={originIndex}
      onBack={onBack}
      label={`${profile.name}, Discord profile`}
      closeLabel="Close Discord"
      fontStack={DISCORD_FONT_STACK}
      // The font class defines --font-discord-fallback on the screen root, where the stack reads it.
      themeClass={`${styles.theme ?? ""} ${discordFallbackFont.variable}`}
      topBar={({ ruled, titleVisible, backRef }) => (
        <AppTopBar
          title={profile.name}
          linkHref={profile.profileUrl}
          linkLabel={`Open ${profile.name} on Discord (opens in a new tab)`}
          ruled={ruled}
          titleVisible={titleVisible}
          backRef={backRef}
          onBack={onBack}
        />
      )}
    >
      {(body) => <DiscordBody {...body} profile={profile} presence={presence} />}
    </PhoneAppScreen>
  );
}
