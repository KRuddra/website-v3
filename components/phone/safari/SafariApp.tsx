"use client";

import { useCallback } from "react";
import { SAFARI_DOCK_INDEX, SAFARI_SCREEN, dockOrigin } from "@/lib/phoneLayout";
import { DockAppHost } from "../appScreen/DockAppHost";
import { PhoneAppScreen } from "../appScreen/PhoneAppScreen";
import { useAppScreenAt } from "../appScreen/useHomeAppScreen";
import { closeSafari, escapeSheet } from "./safariActions";
import { SafariScreen } from "./SafariScreen";
import { useGuestbook } from "./useGuestbook";
import styles from "./safari.module.css";

const SAFARI_ORIGIN = dockOrigin(SAFARI_DOCK_INDEX);

/**
 * The Safari dock icon's hover region and button, plus the guestbook screen that grows from it.
 * The guestbook state lives here, which also owns `open`, so entries and drafts survive closing and
 * reopening within the page session.
 */
export function SafariApp() {
  const { open, buttonRef, origin, openScreen, closeScreen } = useAppScreenAt(SAFARI_ORIGIN);
  const guestbook = useGuestbook(open);
  const { state, dispatch } = guestbook;

  const close = useCallback((): void => closeSafari(dispatch, closeScreen), [dispatch, closeScreen]);

  // Escape closes the sign sheet first and only then the app.
  const { sheetOpen } = state;
  const onEscape = useCallback((): boolean => escapeSheet(sheetOpen, dispatch), [sheetOpen, dispatch]);

  return (
    <>
      <DockAppHost index={SAFARI_DOCK_INDEX} label="Open Safari" open={open} buttonRef={buttonRef} onOpen={openScreen} />
      <PhoneAppScreen
        kind="safari"
        open={open}
        metrics={SAFARI_SCREEN}
        origin={origin}
        onBack={close}
        onEscape={onEscape}
        homeInert={sheetOpen}
        chrome="pages"
        label="Safari, Ruddra's guestbook"
        closeLabel="Close Safari"
        themeClass={styles.theme ?? ""}
      >
        {({ backRef }) => <SafariScreen guestbook={guestbook} backRef={backRef} onBack={close} />}
      </PhoneAppScreen>
    </>
  );
}
