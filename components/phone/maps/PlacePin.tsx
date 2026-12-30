import type { CSSProperties } from "react";
import { PIN_CLASS, PIN_COIN_CLASS, PIN_COLORS, PIN_GLYPH_SIZE, PIN_LOGO_CLASS, PIN_TAIL_CLASS } from "@/lib/placePins";
import type { Place } from "@/types/places";
import { CategoryGlyph } from "./MapsIcons";
import "./mapPin.css";

interface PlacePinProps {
  place: Place;
  selected: boolean;
}

/**
 * The same pin as the one on the real map (see buildPinElement in lib/placePins.ts), for the
 * sketch map. A span, not a button: the sketch is decorative and the list beside it is the control.
 */
export function PlacePin({ place, selected }: PlacePinProps) {
  const style = { "--pin-color": PIN_COLORS[place.category] } as CSSProperties;
  return (
    <span className={PIN_CLASS} style={style} data-category={place.category} data-logo={place.logo !== undefined} data-selected={selected} aria-hidden="true">
      <span className={PIN_TAIL_CLASS} />
      <span className={PIN_COIN_CLASS}>
        {place.logo !== undefined ? (
          // Plain <img>: fixed 24px box over a 143px bundled file; next/image would add nothing here.
          // eslint-disable-next-line @next/next/no-img-element
          <img className={PIN_LOGO_CLASS} src={place.logo} alt="" width={24} height={24} draggable={false} />
        ) : (
          <span style={{ color: "#fff", display: "flex" }}>
            <CategoryGlyph category={place.category} size={PIN_GLYPH_SIZE} />
          </span>
        )}
      </span>
    </span>
  );
}
