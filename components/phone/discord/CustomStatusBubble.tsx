"use client";

import { useRef, useState } from "react";
import { customEmojiUrl } from "@/lib/lanyard";
import type { DiscordCustomStatus } from "@/types/discord";
import { useIsClamped } from "../appScreen/useIsClamped";
import { useLastDefined } from "./useLastDefined";
import styles from "./discord.module.css";

interface CustomStatusBubbleProps {
  status: DiscordCustomStatus | undefined;
}

function Emoji({ status }: { status: DiscordCustomStatus }) {
  // Keyed by the status in the parent, so a new emoji starts with the image again.
  const [imageFailed, setImageFailed] = useState(false);
  if (status.emojiName === undefined && status.emojiId === undefined) return null;
  if (status.emojiId !== undefined && !imageFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className={styles.emojiImage}
        src={customEmojiUrl(status.emojiId)}
        alt={status.emojiName ?? ""}
        width={14}
        height={14}
        draggable={false}
        onError={() => setImageFailed(true)}
      />
    );
  }
  if (status.emojiName === undefined) return null;
  return <span className={styles.emojiText}>{status.emojiName}</span>;
}

function BubbleContent({ status, textRef, expanded }: { status: DiscordCustomStatus; textRef: React.RefObject<HTMLSpanElement | null>; expanded: boolean }) {
  return (
    <>
      <span className={styles.thoughtLarge} aria-hidden="true" />
      <span className={styles.thoughtSmall} aria-hidden="true" />
      <Emoji status={status} />
      {status.text !== undefined && (
        <span ref={textRef} className={expanded ? styles.bubbleTextExpanded : styles.bubbleText}>
          {status.text}
        </span>
      )}
    </>
  );
}

/** The text of one status. Keyed by it, so a new text starts collapsed and is measured afresh. */
function Bubble({ status }: { status: DiscordCustomStatus }) {
  const [expanded, setExpanded] = useState(false);
  const textRef = useRef<HTMLSpanElement>(null);
  const clamped = useIsClamped(textRef, !expanded);
  const content = <BubbleContent status={status} textRef={textRef} expanded={expanded} />;
  if (!clamped && !expanded) return <div className={styles.bubble}>{content}</div>;
  return (
    <button
      type="button"
      className={`${styles.bubble} ${styles.bubbleButton}`}
      aria-expanded={expanded}
      onClick={() => setExpanded((value) => !value)}
    >
      {content}
    </button>
  );
}

/**
 * The custom status as a thought bubble beside the avatar. Absolutely positioned,
 * so it never moves the layout. It fades in and out and keeps its text while fading.
 */
export function CustomStatusBubble({ status }: CustomStatusBubbleProps) {
  const shown = useLastDefined(status);
  const key = shown ? `${shown.emojiId ?? shown.emojiName ?? ""}|${shown.text ?? ""}` : "";
  return (
    <div className={styles.bubbleWrap} data-state={status ? "open" : "closed"} inert={!status} aria-hidden={status ? undefined : true}>
      {shown && <Bubble key={key} status={shown} />}
    </div>
  );
}
