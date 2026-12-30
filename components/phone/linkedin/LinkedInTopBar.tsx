import type { RefObject } from "react";
import { AppTopBar } from "../appScreen/AppTopBar";

interface LinkedInTopBarProps {
  name: string;
  profileUrl: string;
  /** Show the bottom rule (the content has scrolled). */
  ruled: boolean;
  /** Show the title (the profile name has scrolled under the bar). */
  titleVisible: boolean;
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

/** Fixed bar: back button, name that fades in on scroll, and the link out. */
export function LinkedInTopBar({ name, profileUrl, ruled, titleVisible, backRef, onBack }: LinkedInTopBarProps) {
  return (
    <AppTopBar
      title={name}
      linkHref={profileUrl}
      linkLabel={`Open ${name} on LinkedIn (opens in a new tab)`}
      ruled={ruled}
      titleVisible={titleVisible}
      backRef={backRef}
      onBack={onBack}
    />
  );
}
