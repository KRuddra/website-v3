import type { CSSProperties } from "react";
import { PIN_COLORS } from "@/lib/placePins";
import { hasDetails, placeFacts } from "@/lib/placesView";
import type { Place } from "@/types/places";
import { CategoryGlyph, ChevronDownIcon } from "./MapsIcons";
import styles from "./maps.module.css";

interface PlaceRowProps {
  place: Place;
  selected: boolean;
  onToggle: (id: string) => void;
}

const GLYPH_SIZE = 20;

/** The place's own mark, or its category glyph on a filled tile. The same mark is on its map pin. */
function PlaceTile({ place }: { place: Place }) {
  const hasLogo = place.logo !== undefined;
  const style: CSSProperties | undefined = hasLogo ? undefined : { background: PIN_COLORS[place.category] };
  return (
    <span className={styles.tile} style={style} data-logo={hasLogo} aria-hidden="true">
      {place.logo !== undefined ? (
        // Plain <img>: a fixed 40px tile over a 143px bundled file; next/image would add nothing here.
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.tileLogo} src={place.logo} alt="" width={40} height={40} decoding="async" />
      ) : (
        <CategoryGlyph category={place.category} size={GLYPH_SIZE} />
      )}
    </span>
  );
}

/** The city on the left and the dates on the right; the hidden comma keeps the row's spoken name readable. */
function PlaceFacts({ place }: { place: Place }) {
  return (
    <span className={styles.facts}>
      <span>{place.city}</span>
      {place.period !== undefined ? (
        <>
          <span className={styles.visuallyHidden}>, </span>
          <span>{place.period}</span>
        </>
      ) : null}
    </span>
  );
}

/** Facts line (city and dates) and the optional detail line: revealed when the row is open. */
function PlaceDetails({ place, open }: { place: Place; open: boolean }) {
  const facts = placeFacts(place);
  return (
    <span className={styles.details} data-open={open}>
      <span className={styles.detailsInner}>
        {facts !== null ? <PlaceFacts place={place} /> : null}
        {place.detail ? <span className={styles.detail}>{place.detail}</span> : null}
      </span>
    </span>
  );
}

/**
 * One full-width button whose accessible name is its text: name, role, and (once open) the details.
 * Collapsed it is one line per place; selecting it opens the details and moves the map.
 */
export function PlaceRow({ place, selected, onToggle }: PlaceRowProps) {
  const expandable = hasDetails(place);
  return (
    <li>
      <button type="button" className={styles.row} aria-pressed={selected} data-place-id={place.id} data-category={place.category} onClick={() => onToggle(place.id)}>
        <PlaceTile place={place} />
        <span className={styles.rowText}>
          <span className={styles.rowName}>{place.name}</span>
          <span className={styles.rowRole}>{place.role}</span>
        </span>
        {expandable ? (
          <span className={styles.chevron} aria-hidden="true">
            <ChevronDownIcon />
          </span>
        ) : null}
        {expandable ? <PlaceDetails place={place} open={selected} /> : null}
      </button>
    </li>
  );
}
