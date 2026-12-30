"use client";

import { INSTAGRAM_SCREEN } from "@/lib/phoneLayout";
import type { InstagramProfile } from "@/types/instagram";
import { PhoneAppScreen } from "../appScreen/PhoneAppScreen";
import { InstagramHeader } from "./InstagramHeader";
import { InstagramTabs } from "./InstagramTabs";
import { InstagramTopBar } from "./InstagramTopBar";
import { PrivateNotice } from "./PrivateNotice";
import styles from "./instagram.module.css";

interface InstagramScreenProps {
  /** True from the tap on the icon until Back. The screen stays mounted while it animates out. */
  open: boolean;
  profile: InstagramProfile;
  /** Index of the folder item it grows from. */
  originIndex: number;
  onBack: () => void;
}

/** The Instagram profile as a full-screen app inside the phone, on the shared app-screen shell. */
export function InstagramScreen({ open, profile, originIndex, onBack }: InstagramScreenProps) {
  return (
    <PhoneAppScreen
      kind="instagram"
      open={open}
      metrics={INSTAGRAM_SCREEN}
      originIndex={originIndex}
      onBack={onBack}
      label={`${profile.username}, Instagram profile`}
      closeLabel="Close Instagram"
      themeClass={styles.theme ?? ""}
      topBar={({ ruled, backRef }) => (
        <InstagramTopBar username={profile.username} ruled={ruled} backRef={backRef} onBack={onBack} />
      )}
    >
      {() => (
        <>
          <InstagramHeader profile={profile} />
          <InstagramTabs />
          {profile.isPrivate && <PrivateNotice />}
        </>
      )}
    </PhoneAppScreen>
  );
}
