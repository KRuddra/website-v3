"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject, TransitionEvent } from "react";
import { findNote } from "@/lib/notesData";
import type { NotesNavState } from "@/lib/notesNav";
import { FOLDER_OVERLAY, NOTES_SCREEN } from "@/lib/phoneLayout";
import type { NoteGroup } from "@/types/phone";
import { NoteDetail } from "./NoteDetail";
import { NotesList } from "./NotesList";
import styles from "./notes.module.css";

const { pushMs, popMs } = NOTES_SCREEN.motion;
/** Slack over the transition length for the timers that cover a transition that never fires. */
const TIMER_SLACK_MS = 60;

const PAGES_VARS = {
  "--nt-push-ms": `${pushMs}ms`,
  "--nt-pop-ms": `${popMs}ms`,
  "--nt-push-ease": FOLDER_OVERLAY.openEasing,
  "--nt-pop-ease": FOLDER_OVERLAY.closeEasing,
} as CSSProperties;

interface NotesPagesProps {
  groups: readonly NoteGroup[];
  nav: NotesNavState;
  /** The shell's Back ref: the list's Back button, focused when Notes opens. */
  listBackRef: RefObject<HTMLButtonElement | null>;
  onOpenNote: (slug: string) => void;
  onBackToList: () => void;
  onClose: () => void;
}

/**
 * The list and the detail page, stacked. `nav` says which one the user asked for;
 * this component mounts the detail first, flips `data-view` one frame later so the
 * CSS has a start state to slide from, and unmounts it after the pop. The list
 * stays mounted so its scroll position is kept.
 */
export function NotesPages({ groups, nav, listBackRef, onOpenNote, onBackToList, onClose }: NotesPagesProps) {
  const wantsDetail = nav.view === "detail" && nav.slug !== null;
  const [mountedSlug, setMountedSlug] = useState<string | null>(null);
  const [entered, setEntered] = useState(false);
  const [prevEntered, setPrevEntered] = useState(false);
  const [moving, setMoving] = useState(false);
  const detailBackRef = useRef<HTMLButtonElement>(null);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const returnSlugRef = useRef<string | null>(null);

  if (wantsDetail && mountedSlug !== nav.slug) setMountedSlug(nav.slug);
  if (!wantsDetail && entered) setEntered(false);
  if (entered !== prevEntered) {
    setPrevEntered(entered);
    setMoving(true);
  }

  // One frame after the detail is mounted off-screen, start the push.
  useEffect(() => {
    if (!wantsDetail || mountedSlug !== nav.slug) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setEntered(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [wantsDetail, mountedSlug, nav.slug]);

  // Unmount the detail after the pop; the timer covers a transition that never fires.
  useEffect(() => {
    if (wantsDetail || mountedSlug === null) return;
    const timer = window.setTimeout(() => setMountedSlug(null), popMs + TIMER_SLACK_MS);
    return () => window.clearTimeout(timer);
  }, [wantsDetail, mountedSlug]);

  // `moving` (will-change, no pointer events) lasts for one push or pop.
  useEffect(() => {
    if (!moving) return;
    const timer = window.setTimeout(() => setMoving(false), (entered ? pushMs : popMs) + TIMER_SLACK_MS);
    return () => window.clearTimeout(timer);
  }, [moving, entered]);

  // Push: focus the detail's Back. Pop: focus the row that was pressed, else the list's Back.
  useEffect(() => {
    if (wantsDetail && mountedSlug !== null) {
      detailBackRef.current?.focus({ preventScroll: true });
      return;
    }
    if (wantsDetail || returnSlugRef.current === null) return;
    const row = rowRefs.current.get(returnSlugRef.current);
    returnSlugRef.current = null;
    (row ?? listBackRef.current)?.focus({ preventScroll: true });
  }, [wantsDetail, mountedSlug, listBackRef]);

  function registerRow(slug: string, element: HTMLButtonElement | null): void {
    if (element) rowRefs.current.set(slug, element);
    else rowRefs.current.delete(slug);
  }

  function openNote(slug: string): void {
    returnSlugRef.current = slug;
    onOpenNote(slug);
  }

  function onDetailTransitionEnd(event: TransitionEvent<HTMLDivElement>): void {
    if (wantsDetail || event.target !== event.currentTarget) return;
    if (event.propertyName !== "transform" && event.propertyName !== "opacity") return;
    setMountedSlug(null);
  }

  const note = mountedSlug === null ? undefined : findNote(mountedSlug);

  return (
    <div
      className={styles.pagesRoot}
      style={PAGES_VARS}
      data-view={entered ? "detail" : "list"}
      data-moving={moving}
    >
      <NotesList
        groups={groups}
        covered={wantsDetail}
        backRef={listBackRef}
        onClose={onClose}
        onOpenNote={openNote}
        registerRow={registerRow}
      />
      <div className={styles.dim} aria-hidden="true" />
      {note && (
        <NoteDetail
          note={note}
          active={wantsDetail}
          backRef={detailBackRef}
          onBack={onBackToList}
          onTransitionEnd={onDetailTransitionEnd}
        />
      )}
    </div>
  );
}
