"use client";

import { useEffect, useRef } from "react";
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import type { WorkTile } from "@/lib/phoneWorkTiles";
import styles from "./phoneChrome.module.css";

/** How long the window takes to leave (ms); keep in step with `.workDialog` in phoneChrome.module.css. */
export const WORK_DIALOG_EXIT = 180;

/** The small logo in the window's header: the same plate as the tile's box, at a glance size. */
function HeaderMark({ tile, plate }: { tile: WorkTile; plate: CSSProperties | undefined }) {
  return (
    <span className={styles.workDialogMark} style={plate} aria-hidden="true">
      {tile.logo === undefined ? (
        <span className={styles.workDialogInitial}>{tile.initial}</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={tile.logo} alt="" width={40} height={40} className={styles.workDialogLogo} />
      )}
    </span>
  );
}

/** What the window shows for one job: who, when, where, with what, and the resume's bullets. */
export function WorkDetails({ tile, plate, titleId }: { tile: WorkTile; plate: CSSProperties | undefined; titleId: string }) {
  const meta = [tile.dates, tile.location].filter((part): part is string => Boolean(part));
  return (
    <>
      <header className={styles.workDialogHead}>
        <HeaderMark tile={tile} plate={plate} />
        <div className={styles.workDialogTitles}>
          <h2 id={titleId} className={styles.workDialogCompany}>
            {tile.company}
          </h2>
          <p className={styles.workDialogRole}>{tile.role}</p>
        </div>
      </header>
      <p className={styles.workDialogMeta}>{meta.join(" · ")}</p>
      {tile.stack.length > 0 && (
        <ul className={styles.workDialogStack} aria-label="Tools">
          {tile.stack.map((tool) => (
            <li key={tool} className={styles.workDialogTool}>
              {tool}
            </li>
          ))}
        </ul>
      )}
      {tile.highlights.length > 0 ? (
        <ul className={styles.workDialogPoints}>
          {tile.highlights.map((point) => (
            <li key={point} className={styles.workDialogPoint}>
              {point}
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.workDialogPoint}>{tile.description}</p>
      )}
      {tile.href !== undefined && (
        <a className={styles.workDialogVisit} href={tile.href} target="_blank" rel="noopener noreferrer">
          Visit {tile.company} <span aria-hidden="true">↗</span>
          <span className={styles.visuallyHidden}> (opens in a new tab)</span>
        </a>
      )}
    </>
  );
}

/** Everything in <body> but the window, made inert while it is open: focus and clicks stay inside. */
function inertOutside(keep: Element): () => void {
  const others = [...document.body.children].filter((child) => child !== keep && !child.hasAttribute("inert"));
  for (const other of others) other.setAttribute("inert", "");
  return () => {
    for (const other of others) other.removeAttribute("inert");
  };
}

/** The window's controls that take focus, in tab order. */
function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
}

interface WorkDialogProps {
  /** Whether the window is open; it stays mounted for its exit while `closing`. */
  closing: boolean;
  titleId: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A window over the page for one job. Not a native modal <dialog>: that draws in the top layer,
 * above the site's cursor dot (Cursor.tsx), so the pointer would vanish inside it. A fixed layer
 * under the dot instead, with the rest of the page inert, Escape and a click outside to close.
 */
export function WorkDialog({ closing, titleId, onClose, children }: WorkDialogProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const restore = inertOutside(root);
    closeRef.current?.focus({ preventScroll: true });
    return restore;
  }, []);

  // On the document, so Escape closes it wherever focus is (even outside the page, in the browser's bar).
  useEffect(() => {
    function onEscape(event: globalThis.KeyboardEvent): void {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [onClose]);

  // Tab and Shift+Tab go round the window's own controls instead of out to the browser.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== "Tab") return;
    const focusable = focusableIn(event.currentTarget);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onBackdrop(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) onClose();
  }

  return createPortal(
    <div ref={rootRef} className={styles.workDialog} data-closing={closing || undefined} onKeyDown={onKeyDown} onClick={onBackdrop}>
      <div className={styles.workDialogSheet} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button ref={closeRef} type="button" className={styles.workDialogClose} onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}
