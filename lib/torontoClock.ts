/** Time zone of the /phone sidebar clock: where the site's owner lives, not the visitor. */
export const CLOCK_TIME_ZONE = "America/Toronto";

/**
 * Server-rendered and first client text of the clock. Same width as any real value
 * (tabular numerals), and never shown: the clock stays invisible until the first tick.
 */
export const CLOCK_PLACEHOLDER = "00:00:00";

/** Raised when a time cannot be formatted (an invalid date, or an engine without the time zone). */
export class TorontoClockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TorontoClockError";
  }
}

let formatter: Intl.DateTimeFormat | undefined;

function getFormatter(): Intl.DateTimeFormat {
  // `h23` pins a 00..23 hour: some engines print midnight as "24" under `hour12: false`.
  // `latn` pins ASCII digits whatever the host locale.
  formatter ??= new Intl.DateTimeFormat("en-CA", {
    timeZone: CLOCK_TIME_ZONE,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    numberingSystem: "latn",
  });
  return formatter;
}

function part(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  const value = parts.find((p) => p.type === type)?.value;
  if (value === undefined) throw new TorontoClockError(`Intl returned no "${type}" part`);
  return value.padStart(2, "0");
}

/** The wall-clock time in Toronto as `HH:MM:SS` (24-hour), DST included. */
export function formatTorontoTime(date: Date): string {
  if (Number.isNaN(date.getTime())) throw new TorontoClockError("Cannot format an invalid date");
  const parts = getFormatter().formatToParts(date);
  return `${part(parts, "hour")}:${part(parts, "minute")}:${part(parts, "second")}`;
}
