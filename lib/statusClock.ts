const MS_PER_MINUTE = 60_000;
const FALLBACK_LOCALE = "en-US";

/**
 * Time of day for the status bar, in the visitor's locale convention and
 * without a day-period suffix: "7:49" in a 12-hour locale, "07:49" / "19:49"
 * in a 24-hour one.
 *
 * - Numerals: the `latn` numbering system is forced, so locales such as
 *   `ar-EG` still produce ASCII digits ("7:49", not Arabic-Indic digits). The
 *   status bar's width budget assumes digit-width glyphs, and the surrounding
 *   status text (5G, 100) is Latin anyway.
 * - An invalid locale (or time zone) falls back to the default locale; this
 *   function never throws for bad input.
 * - `timeZone` exists for tests and defaults to the visitor's zone.
 */
export function formatStatusTime(date: Date, locale?: string, timeZone?: string): string {
  // Tried in order and built lazily: the later fallbacks are only constructed if the earlier ones fail.
  const attempts: Array<() => Intl.DateTimeFormatPart[] | undefined> = [
    () => partsFor(date, locale, timeZone),
    () => partsFor(date, undefined, undefined),
    () => partsFor(date, FALLBACK_LOCALE, undefined),
  ];
  for (const attempt of attempts) {
    const parts = attempt();
    const text = parts && joinHourMinute(parts);
    if (text) return text;
  }
  throw new RangeError("Intl.DateTimeFormat produced no hour and minute");
}

function baseOptions(timeZone: string | undefined): Intl.DateTimeFormatOptions {
  return {
    minute: "2-digit",
    numberingSystem: "latn",
    ...(timeZone === undefined ? {} : { timeZone }),
  };
}

/**
 * Hour style by the locale's own convention, pinned explicitly so engines
 * cannot disagree: 12-hour is "h12" with a bare hour ("7:49", never "0:49" for
 * the h11 cycle); 24-hour is "h23" with two digits ("00:00", never "24:00").
 */
function createFormat(locale: string | undefined, timeZone: string | undefined): Intl.DateTimeFormat | undefined {
  try {
    const probe = new Intl.DateTimeFormat(locale, { ...baseOptions(timeZone), hour: "numeric" });
    const cycle = probe.resolvedOptions().hourCycle;
    const is12 = cycle === "h11" || cycle === "h12";
    return new Intl.DateTimeFormat(locale, {
      ...baseOptions(timeZone),
      hour: is12 ? "numeric" : "2-digit",
      hourCycle: is12 ? "h12" : "h23",
    });
  } catch (error) {
    // Only bad locale or time-zone strings are expected here.
    if (error instanceof RangeError) return undefined;
    throw error;
  }
}

function partsFor(
  date: Date,
  locale: string | undefined,
  timeZone: string | undefined,
): Intl.DateTimeFormatPart[] | undefined {
  return createFormat(locale, timeZone)?.formatToParts(date);
}

/** Keeps the hour, whatever literal sits between hour and minute, and the minute. */
function joinHourMinute(parts: Intl.DateTimeFormatPart[]): string | undefined {
  const hourAt = parts.findIndex((part) => part.type === "hour");
  const minuteAt = parts.findIndex((part) => part.type === "minute");
  if (hourAt === -1 || minuteAt === -1 || minuteAt < hourAt) return undefined;
  return parts
    .slice(hourAt, minuteAt + 1)
    .filter((part) => part.type === "hour" || part.type === "literal" || part.type === "minute")
    .map((part) => part.value)
    .join("");
}

/** Machine-readable `HH:MM` (24-hour, ASCII) in the visitor's zone, for `<time dateTime>`. */
export function formatDateTimeAttr(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Milliseconds until the next whole minute; a full 60000 exactly on a boundary, never 0. */
export function msToNextMinute(date: Date): number {
  const time = date.getTime();
  // An unusable clock still gets a tick a minute from now, never a NaN delay.
  if (!Number.isFinite(time)) return MS_PER_MINUTE;
  // The double modulo keeps the remainder positive for dates before 1970.
  const intoMinute = ((time % MS_PER_MINUTE) + MS_PER_MINUTE) % MS_PER_MINUTE;
  return MS_PER_MINUTE - intoMinute;
}

/** What the status bar shows: the text and the machine-readable `HH:MM`. */
export interface ClockValue {
  text: string;
  dateTime: string;
}

/**
 * The clock for `now`, or null when formatting fails for any reason (an unexpected
 * `Intl` error must leave the clock hidden, never crash the page from an effect).
 */
export function readClock(now: Date): ClockValue | null {
  try {
    return { text: formatStatusTime(now), dateTime: formatDateTimeAttr(now) };
  } catch (error) {
    // The clock is decoration: report once per failed read (error name only) and hide it.
    console.warn("[clock] could not format the time:", error instanceof Error ? error.name : "Unknown error");
    return null;
  }
}

/** The same object when the displayed text and attribute are unchanged, so React skips the render. */
export function nextClock(current: ClockValue | null, next: ClockValue | null): ClockValue | null {
  if (current === null || next === null) return next;
  return current.text === next.text && current.dateTime === next.dateTime ? current : next;
}
