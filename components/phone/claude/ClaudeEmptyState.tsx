import { useId } from "react";
import { CHAT_SUGGESTIONS } from "@/lib/claudeChat";
import { SparkMark } from "./ClaudeIcons";
import styles from "./claude.module.css";

interface ClaudeEmptyStateProps {
  /** Called with the suggestion id; the chip fills the composer and never sends. */
  onSuggestion: (suggestionId: string) => void;
}

export function ClaudeEmptyState({ onSuggestion }: ClaudeEmptyStateProps) {
  const headingId = useId();
  return (
    <div className={styles.empty}>
      <SparkMark />
      <h1 id={headingId} className={styles.headline}>
        Ask about Ruddra
      </h1>
      <p className={styles.subhead}>His work, projects and background.</p>
      <div className={styles.chips} role="group" aria-labelledby={headingId}>
        {CHAT_SUGGESTIONS.map((suggestion) => (
          <button key={suggestion.id} type="button" className={styles.chip} onClick={() => onSuggestion(suggestion.id)}>
            {suggestion.label}
          </button>
        ))}
      </div>
    </div>
  );
}
