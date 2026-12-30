"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { splitIntoColumns, TILE_COLUMNS } from "@/lib/phoneProjectTiles";
import type { WorkTile } from "@/lib/phoneWorkTiles";
import { WORK_DIALOG_EXIT, WorkDetails, WorkDialog } from "./WorkDialog";
import styles from "./phoneChrome.module.css";

interface WorkTilesProps {
  tiles: WorkTile[];
}

/** Drawn at this size (CSS px): the logo files are 143px, so much larger would blur on a 2x display. */
const LOGO_SIZE = 96;

/** The company's logo, or its initial on a quiet square when there is no file for it. */
function Mark({ tile }: { tile: WorkTile }) {
  if (tile.logo === undefined) {
    return (
      <span aria-hidden="true" className={styles.workMark}>
        {tile.initial}
      </span>
    );
  }
  return (
    // Plain <img>, as in ProjectTiles. Empty alt: the company's name is the text beside it.
    // eslint-disable-next-line @next/next/no-img-element
    <img className={styles.workLogo} src={tile.logo} alt="" width={LOGO_SIZE} height={LOGO_SIZE} loading="lazy" decoding="async" />
  );
}

/**
 * The picture box's background. A flat-coloured logo paints it from its own file, hugely enlarged
 * onto a plain patch near its top left: a hex code would not match, since the browser applies the
 * file's colour data to the picture and not to the CSS colour. A transparent logo brings its own.
 */
export function plateStyle(tile: WorkTile): CSSProperties | undefined {
  if (tile.logo === undefined) return undefined;
  if (tile.plate !== undefined) return { background: tile.plate };
  return { backgroundImage: `url(${tile.logo})`, backgroundSize: "3000%", backgroundPosition: "12% 25%" };
}

interface TileProps {
  tile: WorkTile;
  order: number;
  onOpen: (tile: WorkTile, opener: HTMLButtonElement) => void;
}

/**
 * A job card: a button that opens the window with the resume's bullets. Under the pointer the logo
 * goes out of focus behind "Click me", as on the project tiles.
 */
function Tile({ tile, order, onOpen }: TileProps) {
  // Its place in time order, for when the columns dissolve on a narrow page (phoneChrome.module.css).
  const style = { "--work-order": order } as CSSProperties;
  return (
    <button
      type="button"
      className={`${styles.tile} ${styles.workTile}`}
      style={style}
      aria-haspopup="dialog"
      onClick={(event) => onOpen(tile, event.currentTarget)}
    >
      {/* The big picture box, as on the project tiles: the logo on its own colour. */}
      <span className={styles.workPlate} style={plateStyle(tile)}>
        <span className={`${styles.tileCover} ${styles.workCover}`}>
          <Mark tile={tile} />
        </span>
        {/* No ↗: it opens a window here, it does not leave the site. */}
        <span className={styles.tileCta} aria-hidden="true">
          Click me
        </span>
      </span>
      <span className={styles.workHeadText}>
        <span className={styles.workCompany}>{tile.company}</span>
        <span className={styles.tileSummary}>{tile.role}</span>
        <span className={`${styles.tileSummary} ${styles.workDates}`}>{tile.dates}</span>
      </span>
      <span className={styles.tileSummary}>{tile.description}</span>
    </button>
  );
}

/** Which job's window is up, and whether it is on its way out. */
interface Shown {
  tile: WorkTile;
  closing: boolean;
}

/** Job cards dealt into three columns like the project tiles, newest first; a click opens the job's window. */
export function WorkTiles({ tiles }: WorkTilesProps) {
  const [shown, setShown] = useState<Shown | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  const onOpen = useCallback((tile: WorkTile, from: HTMLButtonElement) => {
    opener.current = from;
    setShown({ tile, closing: false });
  }, []);

  const onClose = useCallback(() => {
    setShown((current) => (current === null ? null : { ...current, closing: true }));
  }, []);

  // Kept on screen for its exit, then gone; focus goes back to the tile that opened it.
  useEffect(() => {
    if (!shown?.closing) return;
    const timer = window.setTimeout(() => {
      setShown(null);
      opener.current?.focus({ preventScroll: true });
    }, WORK_DIALOG_EXIT);
    return () => window.clearTimeout(timer);
  }, [shown]);

  return (
    <section aria-label="Work" className={`${styles.tiles} ${styles.workTiles}`}>
      {splitIntoColumns(tiles, TILE_COLUMNS).map((column) => (
        <div key={column[0]?.company} className={styles.tileColumn}>
          {column.map((tile) => (
            <Tile key={`${tile.company}-${tile.dates}`} tile={tile} order={tiles.indexOf(tile)} onOpen={onOpen} />
          ))}
        </div>
      ))}
      {shown !== null && (
        <WorkDialog closing={shown.closing} titleId={titleId} onClose={onClose}>
          <WorkDetails tile={shown.tile} plate={plateStyle(shown.tile)} titleId={titleId} />
        </WorkDialog>
      )}
    </section>
  );
}
