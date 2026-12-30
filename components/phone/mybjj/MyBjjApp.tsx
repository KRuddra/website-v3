"use client";

import { MYBJJ_SCREEN } from "@/lib/phoneLayout";
import type { GridSlot, PhoneApp } from "@/types/phone";
import { AppIcon } from "../AppIcon";
import { HomeAppHost } from "../appScreen/HomeAppHost";
import { PhoneAppScreen } from "../appScreen/PhoneAppScreen";
import { useHomeAppScreen } from "../appScreen/useHomeAppScreen";
import { MyBjjScreen } from "./MyBjjScreen";
import { MyBjjTopBar } from "./MyBjjTopBar";
import styles from "./mybjj.module.css";

interface MyBjjAppProps {
  app: PhoneApp;
  slot: GridSlot;
}

/**
 * The myBJJ Home Screen icon and the profile screen that grows from it. A transparent
 * button over the icon opens it; closing returns focus to that button.
 */
export function MyBjjApp({ app, slot }: MyBjjAppProps) {
  const { open, buttonRef, origin, openScreen, closeScreen } = useHomeAppScreen(slot.id);

  return (
    <>
      <AppIcon app={app} slot={slot} />
      <HomeAppHost slot={slot} label="Open myBJJ" open={open} buttonRef={buttonRef} onOpen={openScreen} />
      <PhoneAppScreen
        kind="mybjj"
        open={open}
        metrics={MYBJJ_SCREEN}
        origin={origin}
        onBack={closeScreen}
        label="myBJJ profile"
        regionLabel="Profile"
        closeLabel="Close myBJJ"
        themeClass={styles.theme ?? ""}
        topBar={({ ruled, titleVisible, backRef }) => (
          <MyBjjTopBar ruled={ruled} titleVisible={titleVisible} backRef={backRef} onBack={closeScreen} />
        )}
      >
        {({ nameRef }) => <MyBjjScreen nameRef={nameRef} />}
      </PhoneAppScreen>
    </>
  );
}
