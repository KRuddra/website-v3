"use client";

import { useCallback, useMemo, useReducer } from "react";
import { groupNotes } from "@/lib/notesData";
import { NOTES_NAV_INITIAL, backTarget, notesNavReducer } from "@/lib/notesNav";
import { NOTES_SCREEN } from "@/lib/phoneLayout";
import type { GridSlot, PhoneApp } from "@/types/phone";
import { AppIcon } from "../AppIcon";
import { HomeAppHost } from "../appScreen/HomeAppHost";
import { PhoneAppScreen } from "../appScreen/PhoneAppScreen";
import { useHomeAppScreen } from "../appScreen/useHomeAppScreen";
import { NotesPages } from "./NotesPages";
import styles from "./notes.module.css";

interface NotesAppProps {
  app: PhoneApp;
  slot: GridSlot;
}

/**
 * The Notes Home Screen icon and the blog screen that grows from it. A transparent
 * button over the icon opens it; closing returns focus to that button.
 */
export function NotesApp({ app, slot }: NotesAppProps) {
  const [nav, dispatch] = useReducer(notesNavReducer, NOTES_NAV_INITIAL);
  const groups = useMemo(() => groupNotes(), []);
  const resetNav = useCallback(() => dispatch({ type: "reset" }), []);
  const { open, buttonRef, origin, openScreen, closeScreen } = useHomeAppScreen(slot.id, resetNav);

  const backToList = useCallback(() => dispatch({ type: "back" }), []);
  const openNote = useCallback((slug: string) => dispatch({ type: "open", slug }), []);

  // Back and Escape go up one level; the home pill always goes home.
  const onBack = useCallback(() => {
    if (backTarget(nav) === "list") backToList();
    else closeScreen();
  }, [nav, backToList, closeScreen]);

  return (
    <>
      <AppIcon app={app} slot={slot} />
      <HomeAppHost slot={slot} label="Open Notes" open={open} buttonRef={buttonRef} onOpen={openScreen} />
      <PhoneAppScreen
        kind="notes"
        chrome="pages"
        open={open}
        metrics={NOTES_SCREEN}
        origin={origin}
        onBack={onBack}
        onClose={closeScreen}
        label="Notes"
        closeLabel="Close Notes"
        themeClass={styles.theme ?? ""}
      >
        {({ backRef }) => (
          <NotesPages
            groups={groups}
            nav={nav}
            listBackRef={backRef}
            onOpenNote={openNote}
            onBackToList={backToList}
            onClose={closeScreen}
          />
        )}
      </PhoneAppScreen>
    </>
  );
}
