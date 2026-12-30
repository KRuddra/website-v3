"use client";

import { useEffect, useRef, useState } from "react";
import { COPY_RESET_MS, copyLabel } from "@/lib/copyEmail";
import type { CopyState } from "@/lib/copyEmail";
import styles from "./phoneChrome.module.css";

interface ContactLinkProps {
  label: string;
  href: string;
  email: string;
}

/** Copies by selecting the text in a hidden field: the fallback where the Clipboard API is refused. */
function copyWithSelection(text: string): boolean {
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  // Deprecated, but still the only way left when the Clipboard API is refused; false means it failed.
  const copied = document.execCommand("copy");
  field.remove();
  return copied;
}

/**
 * The Contact link, with a "Copy email" button beside it that shows once Contact itself is
 * hovered (or tabbed to), never from pointing at the empty spot where it would be; always shown on
 * touch screens, which can't hover. The link still opens the mail app; the
 * button puts the address on the clipboard and says so for a moment.
 */
export function ContactLink({ label, href, email }: ContactLinkProps) {
  const [state, setState] = useState<CopyState>("idle");
  // Shown only once the pointer has been on Contact itself; it then stays while the pointer is
  // anywhere on the row (so it can be clicked) and hides when the pointer leaves the row.
  const [revealed, setRevealed] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function show(next: CopyState): void {
    setState(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), COPY_RESET_MS);
  }

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(email);
      show("copied");
    } catch (error) {
      // The Clipboard API can be refused (an http page, an embedded frame): try the older way once.
      if (copyWithSelection(email)) {
        show("copied");
        return;
      }
      console.warn("Copy email failed:", error instanceof Error ? error.name : "unknown error");
      show("failed");
    }
  }

  return (
    <span className={styles.contactRow} data-revealed={revealed || undefined} onPointerLeave={() => setRevealed(false)}>
      <a className={styles.link} href={href} onPointerEnter={() => setRevealed(true)}>
        {label}
      </a>
      <button type="button" className={styles.copyEmail} data-state={state} onClick={copy} aria-label={state === "idle" ? `Copy email address ${email}` : undefined}>
        {copyLabel(state)}
      </button>
      {/* Announces the result for screen readers; the button's own text changing isn't read out. */}
      <span className={styles.visuallyHidden} role="status" aria-live="polite">
        {state === "copied" ? "Email address copied" : state === "failed" ? "Couldn't copy the email address" : ""}
      </span>
    </span>
  );
}
