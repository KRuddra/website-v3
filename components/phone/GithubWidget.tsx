import type { CSSProperties } from "react";
import { GITHUB_UNAVAILABLE_NAME, loadGithubView } from "@/lib/githubContributions";
import {
  GITHUB_GRID,
  WIDGET_SIZE,
  buildPlaceholderGithubCells,
  githubCellPosition,
  githubCellRadius,
  rectCenter,
  slotContentRect,
  slotLabelBaseline,
  slotRect,
} from "@/lib/phoneLayout";
import { PHONE_GITHUB_URL } from "@/lib/phoneData";
import type { GridSlot } from "@/types/phone";
import { PhoneLabel } from "./PhoneLabel";
import { rectStyle } from "./rectStyle";
import styles from "./phone.module.css";

interface GithubWidgetProps {
  slot: GridSlot;
}

/**
 * Server component: the contribution grid is rendered into the page HTML (and
 * rendered fresh on every visit), so no JavaScript ships for this widget. With no
 * data it draws the same grid, all grey.
 */
export async function GithubWidget({ slot }: GithubWidgetProps) {
  const view = await loadGithubView();
  const cells = view ? view.cells : buildPlaceholderGithubCells();
  const name = view ? view.accessibleName : GITHUB_UNAVAILABLE_NAME;
  const tile = slotContentRect(slot);
  const block = slotRect(slot);
  return (
    <>
      <div
        aria-hidden="true"
        data-placeholder={view ? undefined : "true"}
        style={{ ...rectStyle(tile), background: GITHUB_GRID.background, borderRadius: WIDGET_SIZE.radius }}
      >
        {cells.map((cell) => (
          <div
            key={`${cell.row}-${cell.col}`}
            style={{
              ...rectStyle(githubCellPosition(cell.row, cell.col)),
              background: GITHUB_GRID.colors[cell.level],
              borderRadius: githubCellRadius(cell.bigCorner),
            }}
          />
        ))}
      </div>
      {/* The tile is one link and its own hover region, like the Spotify widget; it is skipped in TapTargets. */}
      <a
        href={PHONE_GITHUB_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={name}
        className={`${styles.tap} ${styles.tapLink}`}
        data-tap-id={slot.id}
        style={regionStyle(block, tile)}
      />
      <PhoneLabel centerX={rectCenter(tile).x} baseline={slotLabelBaseline(slot)}>
        GitHub
      </PhoneLabel>
    </>
  );
}

function regionStyle(block: ReturnType<typeof slotRect>, tile: ReturnType<typeof slotContentRect>): CSSProperties {
  return {
    ...rectStyle(block),
    "--ring-x": `${tile.x - block.x}px`,
    "--ring-y": `${tile.y - block.y}px`,
    "--ring-width": `${tile.width}px`,
    "--ring-height": `${tile.height}px`,
    "--ring-radius": `${WIDGET_SIZE.radius}px`,
  } as CSSProperties;
}
