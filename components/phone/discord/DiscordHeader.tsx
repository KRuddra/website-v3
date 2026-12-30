import type { RefObject } from "react";
import { showsPlatforms, statusSrText } from "@/lib/discordFormat";
import type { DiscordPresence, DiscordProfileStatic } from "@/types/discord";
import { ExternalLinkIcon } from "../appScreen/AppScreenIcons";
import { CustomStatusBubble } from "./CustomStatusBubble";
import { DiscordAvatar } from "./DiscordAvatar";
import { BalanceBadgeIcon, MonitorIcon, PhoneIcon } from "./DiscordIcons";
import styles from "./discord.module.css";

interface DiscordHeaderProps {
  profile: DiscordProfileStatic;
  presence: DiscordPresence;
  /** Watched so the top bar can show the name once this heading scrolls away. */
  nameRef: RefObject<HTMLHeadingElement | null>;
}

/** Glyphs for the clients in use; hidden from assistive technology, the status text carries them. */
function PlatformGlyphs({ presence }: { presence: DiscordPresence }) {
  if (!showsPlatforms(presence.status)) return null;
  const { desktop, web, mobile } = presence.platforms;
  const monitor = desktop || web;
  if (!monitor && !mobile) return null;
  return (
    <span className={styles.platforms} aria-hidden="true">
      {monitor && <MonitorIcon />}
      {mobile && <PhoneIcon />}
    </span>
  );
}

function Badges({ profile, presence }: Omit<DiscordHeaderProps, "nameRef">) {
  // Until presence is known, the bundled badges keep the row from popping in.
  const badges = presence.status === "unknown" ? profile.badges : presence.badges;
  if (badges.length === 0) return null;
  return (
    <div className={styles.badges}>
      <span className={styles.badgePill}>
        {badges.map((id) => (
          <BalanceBadgeIcon key={id} />
        ))}
      </span>
    </div>
  );
}

/** Banner, avatar with status, status bubble, name, badges and the link out. */
export function DiscordHeader({ profile, presence, nameRef }: DiscordHeaderProps) {
  const statusText = statusSrText(presence);
  return (
    <header className={styles.header}>
      <div className={styles.banner} aria-hidden="true" />
      <div className={styles.avatarBlock}>
        <DiscordAvatar profile={profile} presence={presence} />
        <CustomStatusBubble status={presence.customStatus} />
      </div>
      <div className={styles.nameBlock}>
        <h1 ref={nameRef} className={styles.name}>
          {profile.name}
        </h1>
        <p className={styles.usernameRow}>
          {profile.username}
          <PlatformGlyphs presence={presence} />
          {statusText !== undefined && (
            <>
              {" "}
              <span className={styles.srOnly}>{statusText}</span>
            </>
          )}
        </p>
        <Badges profile={profile} presence={presence} />
        <a
          className={styles.cta}
          href={profile.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open in Discord
          <ExternalLinkIcon size={12} />
          <span className={styles.srOnly}> (opens in a new tab)</span>
        </a>
      </div>
    </header>
  );
}
