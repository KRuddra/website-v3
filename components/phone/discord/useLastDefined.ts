import { useState } from "react";

/**
 * The value, or the last defined one while it is `undefined`. Lets a piece keep
 * its content on screen while it fades or collapses out.
 */
export function useLastDefined<T>(value: T | undefined): T | undefined {
  const [last, setLast] = useState<T | undefined>(value);
  if (value !== undefined && value !== last) setLast(value);
  return value ?? last;
}
