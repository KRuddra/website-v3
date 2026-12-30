/** The address in a `mailto:` link, without any `?subject=…` part; null for any other link. */
export function emailFromHref(href: string): string | null {
  if (!href.toLowerCase().startsWith("mailto:")) return null;
  const address = decodeURIComponent(href.slice("mailto:".length).split("?")[0] ?? "").trim();
  return address === "" ? null : address;
}

export type CopyState = "idle" | "copied" | "failed";

/** What the copy button says in each state. */
export function copyLabel(state: CopyState): string {
  if (state === "copied") return "Copied";
  if (state === "failed") return "Couldn't copy";
  return "Copy email";
}

/** How long "Copied" (or the failure) stays before the button reads "Copy email" again, in ms. */
export const COPY_RESET_MS = 1600;
