"use client";

import { profileUrlOf } from "@/lib/monkeytypeView";
import { MONKEYTYPE_FONT_STACK, MONKEYTYPE_SCREEN } from "@/lib/phoneLayout";
import type { MonkeytypeAppData } from "@/types/monkeytypeApp";
import type { GridSlot, PhoneApp } from "@/types/phone";
import { AppIcon } from "../AppIcon";
import { HomeAppHost } from "../appScreen/HomeAppHost";
import { PhoneAppScreen } from "../appScreen/PhoneAppScreen";
import { useHomeAppScreen } from "../appScreen/useHomeAppScreen";
import { MonkeytypeScreen } from "./MonkeytypeScreen";
import { MonkeytypeTopBar } from "./MonkeytypeTopBar";
import { monkeytypeFont } from "./monkeytypeFont";
import styles from "./monkeytype.module.css";

interface MonkeytypeAppProps {
  app: PhoneApp;
  slot: GridSlot;
  /** The view model only: never the API key or the raw upstream payloads. */
  data: MonkeytypeAppData;
}

/**
 * The Monkeytype Home Screen icon and the stats screen that grows from it. A transparent
 * button over the icon opens it; closing returns focus to that button.
 */
export function MonkeytypeApp({ app, slot, data }: MonkeytypeAppProps) {
  const { open, buttonRef, origin, openScreen, closeScreen } = useHomeAppScreen(slot.id);

  return (
    <>
      <AppIcon app={app} slot={slot} />
      <HomeAppHost slot={slot} label="Open Monkeytype" open={open} buttonRef={buttonRef} onOpen={openScreen} />
      <PhoneAppScreen
        kind="monkeytype"
        open={open}
        metrics={MONKEYTYPE_SCREEN}
        origin={origin}
        onBack={closeScreen}
        label="Monkeytype stats"
        regionLabel="Stats"
        closeLabel="Close Monkeytype"
        fontStack={MONKEYTYPE_FONT_STACK}
        themeClass={`${styles.theme ?? ""} ${monkeytypeFont.variable}`}
        topBar={({ ruled, backRef }) => (
          <MonkeytypeTopBar ruled={ruled} profileUrl={profileUrlOf(data)} backRef={backRef} onBack={closeScreen} />
        )}
      >
        {({ nameRef }) => <MonkeytypeScreen data={data} nameRef={nameRef} />}
      </PhoneAppScreen>
    </>
  );
}
