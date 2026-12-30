import type { ChatMessage } from "@/types/claudeChat";
import styles from "./claude.module.css";

interface ClaudeThreadProps {
  messages: readonly ChatMessage[];
  pending: boolean;
}

function Message({ message }: { message: ChatMessage }) {
  if (message.role === "user") {
    return (
      <div className={styles.userRow} data-source={message.source}>
        <p className={styles.userBubble}>
          <span className={styles.srOnly}>You: </span>
          {message.text}
        </p>
      </div>
    );
  }
  return (
    <p className={styles.assistant} data-source={message.source}>
      <span className={styles.srOnly}>Claude: </span>
      {message.text}
    </p>
  );
}

/**
 * The conversation. Always mounted, even when empty: a live region must exist before content is
 * added to it, or the first message is not announced. A polite live region, so a screen reader hears each new message as it is added.
 * The pending row is added once and its text never changes, so it is announced once.
 */
export function ClaudeThread({ messages, pending }: ClaudeThreadProps) {
  return (
    <div className={messages.length === 0 && !pending ? styles.threadEmpty : styles.thread} role="log" aria-live="polite" aria-label="Conversation with Claude">
      {messages.map((message) => (
        <Message key={message.id} message={message} />
      ))}
      {pending ? (
        <p className={styles.pending} data-pending="true">
          <span className={styles.srOnly}>Claude: </span>
          Thinking…
        </p>
      ) : null}
    </div>
  );
}
