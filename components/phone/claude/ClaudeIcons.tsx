import { StrokeIcon } from "../appScreen/AppScreenIcons";
import { sparkRays } from "@/lib/claudeChat";

const RAYS = sparkRays();

/** Hand-drawn spark: twelve round-capped rays. Decorative; the headline names the screen. */
export function SparkMark({ size = 40 }: { size?: number }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 48 48" width={size} height={size} fill="none" stroke="#D97757" strokeWidth={4} strokeLinecap="round">
      {RAYS.map((ray) => (
        <line key={`${ray.x1}-${ray.y1}`} x1={ray.x1} y1={ray.y1} x2={ray.x2} y2={ray.y2} />
      ))}
    </svg>
  );
}

export function NewChatIcon() {
  return (
    <StrokeIcon size={20} strokeWidth={1.8}>
      <path d="M12 4H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-5" />
      <path d="M17.5 3.5a1.8 1.8 0 0 1 2.5 2.5L12 14l-3.5 1 1-3.5z" />
    </StrokeIcon>
  );
}

export function PlusIcon() {
  return (
    <StrokeIcon size={20}>
      <path d="M12 5v14M5 12h14" />
    </StrokeIcon>
  );
}

export function MicIcon() {
  return (
    <StrokeIcon size={20} strokeWidth={1.8}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </StrokeIcon>
  );
}

export function ArrowUpIcon() {
  return (
    <StrokeIcon size={20}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </StrokeIcon>
  );
}
