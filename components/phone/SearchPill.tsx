import { SEARCH, SEARCH_GLYPH, SEARCH_TEXT, topForBaseline } from "@/lib/phoneLayout";
import { rectStyle } from "./rectStyle";
import styles from "./phone.module.css";

const LINE_HEIGHT = 11;

export function SearchPill() {
  return (
    <>
      <div
        aria-hidden="true"
        className={styles.glassStrong}
        style={{ ...rectStyle(SEARCH), borderRadius: SEARCH.height / 2 }}
      >
        <span className={styles.glassStrongRim} />
      </div>
      <svg
        aria-hidden="true"
        viewBox="0 0 7 7.2"
        style={{
          position: "absolute",
          left: SEARCH_GLYPH.x,
          top: SEARCH_GLYPH.y,
          width: SEARCH_GLYPH.width,
          height: SEARCH_GLYPH.height,
        }}
      >
        <circle cx="3" cy="3" r="2.4" fill="none" stroke="rgba(255,255,255,.8)" strokeWidth="1" />
        <path d="M4.8 4.9 6.6 6.8" stroke="rgba(255,255,255,.8)" strokeWidth="1" strokeLinecap="round" />
      </svg>
      <span
        className={styles.screenText}
        style={{
          left: SEARCH_TEXT.x,
          top: topForBaseline(SEARCH_TEXT.baseline, SEARCH_TEXT.fontSize, LINE_HEIGHT),
          fontSize: SEARCH_TEXT.fontSize,
          lineHeight: `${LINE_HEIGHT}px`,
          fontWeight: 500,
          color: "rgba(255,255,255,.87)",
        }}
      >
        Search
      </span>
    </>
  );
}
