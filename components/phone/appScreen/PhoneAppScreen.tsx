"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject, TransitionEvent } from "react";
import { isComposingKey, isDismissKey, trapTab } from "@/lib/folderDialog";
import { FOLDER_OVERLAY, FRAME_FONT_STACK, folderIconCenter } from "@/lib/phoneLayout";
import type { AppScreenId } from "@/types/phone";
import styles from "./appScreen.module.css";
import type { AppTopBarProps } from "./AppTopBar";

export type AppScreenPhase = "closed" | "opening" | "open" | "closing";

/** The numbers a screen needs from its layout constants (`LINKEDIN_SCREEN`, `NOTES_SCREEN`, …). */
export interface AppScreenMetrics {
  zIndex: number;
  statusClearance: number;
  navHeight: number;
  padX: number;
  motion: {
    openMs: number;
    closeMs: number;
    reducedMs: number;
    fadeInMs: number;
    fadeOutMs: number;
    fadeOutDelayMs: number;
  };
  startScale: number;
  startRadius: number;
  endRadius: number;
}

/** What the screen's content gets: the heading to watch, and where the transition is. */
export interface AppScreenBody {
  /** Attach to the h1: the top bar shows the title once it scrolls away. */
  nameRef: RefObject<HTMLHeadingElement | null>;
  /** The Back button the shell focuses on open: a `chrome="pages"` screen attaches it to its own bar. */
  backRef: RefObject<HTMLButtonElement | null>;
  phase: AppScreenPhase;
}

/** A point in screen px. */
export interface ScreenPoint {
  x: number;
  y: number;
}

type TopBarProps = Pick<AppTopBarProps, "ruled" | "titleVisible" | "backRef">;

interface PhoneAppScreenProps {
  /** Selects the `data-<kind>-screen` marker the folder and the status bar key off. */
  kind: AppScreenId | "notes" | "mybjj" | "monkeytype" | "claude" | "maps" | "safari";
  /** True from the tap on the icon until Back. The screen stays mounted while it animates out. */
  open: boolean;
  metrics: AppScreenMetrics;
  /** Index of the folder item it grows from. Ignored when `origin` is given. */
  originIndex?: number;
  /** Where it grows from, in screen px, for a screen opened from a Home Screen icon. */
  origin?: ScreenPoint;
  /** Back button and Escape. */
  onBack: () => void;
  /**
   * Runs on Escape before `onBack`. Return true when something inside the screen (a sheet) took the key,
   * and the screen stays open.
   */
  onEscape?: () => boolean;
  /** Takes the home indicator out of the Tab cycle (inert) while a sheet inside the screen is open. */
  homeInert?: boolean;
  /** The home indicator. Defaults to `onBack`. */
  onClose?: () => void;
  /** Accessible name of the scroll region (`chrome="scroll"`). */
  regionLabel?: string;
  /**
   * `"scroll"` (default): the shell draws `topBar` and one scroll area.
   * `"pages"`: the shell draws neither; `children` fills a clipped box and owns its bars and scrolling.
   */
  chrome?: "scroll" | "pages";
  /** Accessible name of the dialog. */
  label: string;
  /** Accessible name of the home indicator button. */
  closeLabel: string;
  /** The screen's `font-family`. Defaults to the system stack; Discord passes its own. */
  fontStack?: string;
  /** Class that sets the theme variables (`--app-bg`, `--app-text`, `--app-focus`, `--app-rule`, `--app-pill`). */
  themeClass: string;
  /** Required for `chrome="scroll"`; a `chrome="pages"` screen draws its own bars. */
  topBar?: (state: TopBarProps) => ReactNode;
  children: (body: AppScreenBody) => ReactNode;
}

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex="0"]';
const { openEasing, closeEasing } = FOLDER_OVERLAY;

/** The `topBar` of a `chrome="pages"` screen, which draws its own bars. */
function noTopBar(): ReactNode {
  return null;
}

function phaseAfterToggle(open: boolean, phase: AppScreenPhase): AppScreenPhase {
  if (open) return "opening";
  return phase === "closed" ? "closed" : "closing";
}

function resolveOrigin(origin: ScreenPoint | undefined, originIndex: number | undefined): ScreenPoint {
  if (origin) return origin;
  return folderIconCenter(originIndex ?? 0);
}

function motionVars(metrics: AppScreenMetrics, origin: ScreenPoint, fontStack: string): CSSProperties {
  const { motion } = metrics;
  return {
    "--app-z": metrics.zIndex,
    "--app-font": fontStack,
    "--app-ox": `${origin.x}px`,
    "--app-oy": `${origin.y}px`,
    "--app-start-scale": metrics.startScale,
    "--app-start-radius": `${metrics.startRadius}px`,
    "--app-end-radius": `${metrics.endRadius}px`,
    "--app-open-ms": `${motion.openMs}ms`,
    "--app-close-ms": `${motion.closeMs}ms`,
    "--app-reduced-ms": `${motion.reducedMs}ms`,
    "--app-fade-in-ms": `${motion.fadeInMs}ms`,
    "--app-fade-out-ms": `${motion.fadeOutMs}ms`,
    "--app-fade-out-delay": `${motion.fadeOutDelayMs}ms`,
    "--app-open-ease": openEasing,
    "--app-close-ease": closeEasing,
    "--app-pad-x": `${metrics.padX}px`,
    "--app-clearance": `${metrics.statusClearance}px`,
    "--app-nav": `${metrics.navHeight}px`,
  } as CSSProperties;
}

/**
 * A full-screen app inside the phone, shared by LinkedIn, Discord, Instagram and
 * Notes. It owns the open and close transition, focus (Back on open), Escape
 * and Tab while open, the dialog semantics, the scroll area and the home
 * indicator. Folder apps render it inside the folder's dialog so presses on it
 * are not "outside" the folder; Notes renders it at screen level.
 */
export function PhoneAppScreen({
  kind,
  open,
  metrics,
  originIndex,
  origin,
  onBack,
  onEscape,
  homeInert = false,
  onClose = onBack,
  regionLabel = "Profile",
  chrome = "scroll",
  label,
  closeLabel,
  fontStack = FRAME_FONT_STACK,
  themeClass,
  topBar = noTopBar,
  children,
}: PhoneAppScreenProps) {
  const [phase, setPhase] = useState<AppScreenPhase>("closed");
  const [prevOpen, setPrevOpen] = useState(open);
  const [ruled, setRuled] = useState(false);
  const [titleVisible, setTitleVisible] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLHeadingElement>(null);
  const { motion } = metrics;

  if (open !== prevOpen) {
    setPrevOpen(open);
    setPhase(phaseAfterToggle(open, phase));
    if (open) {
      setRuled(false);
      setTitleVisible(false);
    }
  }

  // Focus Back, then start the transition one frame after mounting so it has a start state.
  useEffect(() => {
    if (phase !== "opening") return;
    backRef.current?.focus({ preventScroll: true });
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setPhase("open"));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [phase]);

  // Unmount after the close transition; the timer covers a transition that never fires.
  useEffect(() => {
    if (phase !== "closing") return;
    const timer = window.setTimeout(() => setPhase("closed"), motion.closeMs + 60);
    return () => window.clearTimeout(timer);
  }, [phase, motion.closeMs]);

  // Escape and Tab belong to this screen while it is open.
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent): void {
      if (isComposingKey(event)) return;
      if (isDismissKey(event.key)) {
        event.preventDefault();
        if (onEscape?.()) return;
        onBack();
        return;
      }
      if (event.key === "Tab") trapTab(event, rootRef.current, FOCUSABLE_SELECTOR);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onBack, onEscape]);

  // The top bar shows the title once the heading has scrolled up past the top of the scroll area.
  const mounted = phase !== "closed";
  useEffect(() => {
    const name = nameRef.current;
    const root = scrollRef.current;
    if (!mounted || !name || !root) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const rootTop = entry.rootBounds?.top ?? 0;
        setTitleVisible(!entry.isIntersecting && entry.boundingClientRect.top < rootTop);
      },
      { root },
    );
    observer.observe(name);
    return () => observer.disconnect();
  }, [mounted]);

  if (!mounted) return null;

  function onTransitionEnd(event: TransitionEvent<HTMLDivElement>): void {
    if (phase !== "closing") return;
    if (event.target !== event.currentTarget) return;
    // Transform ends the close; with reduced motion only opacity transitions.
    if (event.propertyName !== "transform" && event.propertyName !== "opacity") return;
    setPhase("closed");
  }

  const rootMarker = { [`data-${kind}-screen`]: "" };
  const scrollMarker = { [`data-${kind}-scroll`]: "" };

  return (
    <div
      ref={rootRef}
      // A dialog only while shown, not during the closing animation when focus is already back in the folder.
      role={open ? "dialog" : undefined}
      aria-modal={open ? true : undefined}
      inert={!open}
      aria-label={label}
      className={`${styles.root} ${themeClass}`}
      {...rootMarker}
      data-phase={phase}
      style={motionVars(metrics, resolveOrigin(origin, originIndex), fontStack)}
      onTransitionEnd={onTransitionEnd}
    >
      {chrome === "pages" ? (
        <div className={styles.pages}>{children({ nameRef, backRef, phase })}</div>
      ) : (
        <>
          {topBar({ ruled, titleVisible, backRef })}
          <div
            ref={scrollRef}
            className={styles.scroll}
            role="region"
            aria-label={regionLabel}
            tabIndex={0}
            {...scrollMarker}
            onScroll={(event) => setRuled(event.currentTarget.scrollTop > 0)}
          >
            {children({ nameRef, backRef, phase })}
          </div>
        </>
      )}
      <div className={styles.bottomFade} aria-hidden="true" />
      <button type="button" className={styles.homeIndicator} aria-label={closeLabel} inert={homeInert} onClick={onClose}>
        <span className={styles.homePill} />
      </button>
    </div>
  );
}
