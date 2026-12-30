import { StrokeIcon } from "../appScreen/AppScreenIcons";
import type { DiscordConnectionService } from "@/types/discord";

/** Simple shapes only, no trademark artwork beyond a colour and a basic mark. All are decorative unless noted. */

function SpotifyGlyph() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width={16} height={16}>
      <circle cx="8" cy="8" r="8" fill="#1ED760" />
      <g fill="none" stroke="#000" strokeLinecap="round">
        <path d="M3.6 5.6c3-.9 6.1-.6 8.8 1" strokeWidth="1.5" />
        <path d="M4.2 8.2c2.5-.7 5-.4 7.2.9" strokeWidth="1.3" />
        <path d="M4.8 10.5c2-.5 4-.3 5.7.7" strokeWidth="1.1" />
      </g>
    </svg>
  );
}

function SteamGlyph() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width={16} height={16}>
      <circle cx="8" cy="8" r="7.2" fill="#171A21" />
      <circle cx="10" cy="6.2" r="2.1" fill="none" stroke="#fff" strokeWidth="1.2" />
      <circle cx="5.6" cy="10.6" r="1.4" fill="#fff" />
      <path d="M6.7 9.6 8.6 7.7" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function YouTubeGlyph() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width={16} height={16}>
      <rect x="0" y="2.5" width="16" height="11" rx="3" fill="#FF0000" />
      <path d="M6.5 5.6v4.8L10.7 8z" fill="#fff" />
    </svg>
  );
}

/** Logo of a connected service, drawn inside a white tile. */
export function ServiceIcon({ service }: { service: DiscordConnectionService }) {
  if (service === "spotify") return <SpotifyGlyph />;
  if (service === "steam") return <SteamGlyph />;
  return <YouTubeGlyph />;
}

export function MonitorIcon() {
  return (
    <StrokeIcon size={12} strokeWidth={1.5}>
      <rect x="2.5" y="4" width="19" height="12.5" rx="2" />
      <path d="M8.5 20.5h7M12 16.5v4" />
    </StrokeIcon>
  );
}

export function PhoneIcon() {
  return (
    <StrokeIcon size={12} strokeWidth={1.5}>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
      <path d="M11 18.5h2" />
    </StrokeIcon>
  );
}

/** HypeSquad Balance: a diamond with a smaller diamond cut out. Announced as an image. */
export function BalanceBadgeIcon() {
  return (
    <svg role="img" aria-label="HypeSquad Balance" viewBox="0 0 16 16" width={16} height={16}>
      <path d="M8 .8 15.2 8 8 15.2.8 8z" fill="#45DDC0" />
      <path d="M8 5 11 8 8 11 5 8z" fill="var(--dc-card)" />
    </svg>
  );
}

export function ControllerIcon() {
  return (
    <StrokeIcon size={24} strokeWidth={1.6}>
      <path d="M7 7h10a4 4 0 0 1 3.9 3.2l.9 4.6a2.6 2.6 0 0 1-4.5 2.2L15.5 15h-7l-1.8 2a2.6 2.6 0 0 1-4.5-2.2l.9-4.6A4 4 0 0 1 7 7z" />
      <path d="M8 9.5v3M6.5 11h3" />
      <circle cx="15.5" cy="10.2" r=".6" />
      <circle cx="17.3" cy="12" r=".6" />
    </StrokeIcon>
  );
}
