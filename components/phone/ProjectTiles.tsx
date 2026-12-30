import { splitIntoColumns, TILE_COLUMNS } from "@/lib/phoneProjectTiles";
import type { ProjectTile } from "@/lib/phoneProjectTiles";
import styles from "./phoneChrome.module.css";

interface ProjectTilesProps {
  tiles: ProjectTile[];
}

function Tile({ tile }: { tile: ProjectTile }) {
  return (
    <a className={styles.tile} href={tile.href} target="_blank" rel="noopener noreferrer">
      {/* The box: the name and tags at rest; under the pointer they go out of focus behind "Click me". */}
      <div className={styles.tileMedia} style={{ aspectRatio: tile.aspectRatio }}>
        <div className={styles.tileCover}>
          <span className={styles.tileName}>{tile.name}</span>
          {tile.tags.length > 0 && (
            <ul className={styles.tileTags} aria-label="Tags">
              {tile.tags.map((tag) => (
                <li key={tag} className={styles.tileTag}>
                  {tag}
                </li>
              ))}
            </ul>
          )}
        </div>
        <span className={styles.tileCta} aria-hidden="true">
          Click me <span className={styles.tileCtaArrow}>↗</span>
        </span>
      </div>
      <div className={styles.tileText}>
        <span className={styles.tileSummary}>{tile.summary}</span>
        <span className={styles.visuallyHidden}>
          {new URL(tile.href).hostname === "github.com" ? "View on GitHub" : "Open project"}, opens in a new tab
        </span>
      </div>
    </a>
  );
}

/** Project cards dealt into three columns, one at a time, so the columns have uneven heights. */
export function ProjectTiles({ tiles }: ProjectTilesProps) {
  return (
    <section aria-label="Projects" className={styles.tiles}>
      {splitIntoColumns(tiles, TILE_COLUMNS).map((column) => (
        <div key={column[0]?.name} className={styles.tileColumn}>
          {column.map((tile) => (
            <Tile key={tile.name} tile={tile} />
          ))}
        </div>
      ))}
    </section>
  );
}
