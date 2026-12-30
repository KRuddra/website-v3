import { DOCK_GLASS, HOME_WALLPAPER_BACKGROUND, buildTapTargets, tapDimClipPath } from "@/lib/phoneLayout";
import type { TapTarget } from "@/types/phone";
import styles from "./phone.module.css";

const TARGETS = buildTapTargets();
const ZONES: readonly TapTarget["zone"][] = ["screen", "dock"];

/** At rest each zone's layer covers all its regions; it only shows while one is hovered. */
const REST_RULES = ZONES.map((zone) => `.${styles.tapDim}[data-zone="${zone}"]{clip-path:${tapDimClipPath(TARGETS, zone, "")}}`);

/** For each hover region: while it is hovered, each zone's layer is cut to the other regions. */
const HOVER_RULES = TARGETS.flatMap((hovered) =>
  ZONES.map(
    (zone) =>
      `.${styles.screen}:has([data-tap-id="${hovered.id}"]:hover) .${styles.tapDim}[data-zone="${zone}"]{clip-path:${tapDimClipPath(TARGETS, zone, hovered.id)}}`,
  ),
);

const CLIP_RULES = [...REST_RULES, ...HOVER_RULES].join("\n");

const BACKGROUNDS: Record<TapTarget["zone"], string> = {
  screen: HOME_WALLPAPER_BACKGROUND,
  dock: `linear-gradient(${DOCK_GLASS}, ${DOCK_GLASS}), ${HOME_WALLPAPER_BACKGROUND}`,
};

/**
 * The hover dimming of the Home Screen: pointing at an app leaves it clear and lays what is
 * underneath (the wallpaper, plus the dock's glass in the dock) over every other region at 70%,
 * so only their icons appear to fade. One full-screen layer per zone, lined up with the screen's
 * own wallpaper and cut to shape, so no seam shows between regions. Every hover region carries
 * `data-tap-id`; see `.tapDim` in phone.module.css.
 */
export function TapDim() {
  return (
    <>
      <style>{CLIP_RULES}</style>
      {ZONES.map((zone) => (
        <span key={zone} aria-hidden="true" className={styles.tapDim} data-zone={zone} style={{ background: BACKGROUNDS[zone] }} />
      ))}
    </>
  );
}
