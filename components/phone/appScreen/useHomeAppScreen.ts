"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { slotOrigin } from "@/lib/phoneLayout";
import type { ScreenPoint } from "./PhoneAppScreen";

interface HomeAppScreen {
  open: boolean;
  /** Attach to the transparent button over the icon: closing returns focus to it. */
  buttonRef: RefObject<HTMLButtonElement | null>;
  /** Where the screen grows from: the centre of the icon. */
  origin: ScreenPoint;
  openScreen: () => void;
  closeScreen: () => void;
}

/**
 * Open state for an app screen that grows from the point `origin` (a Home Screen or dock icon's
 * centre): focus returns to the icon's button on close. `onOpen` runs just before opening
 * (Notes resets its navigation there); keep it stable.
 */
export function useAppScreenAt(origin: ScreenPoint, onOpen?: () => void): HomeAppScreen {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const openScreen = useCallback(() => {
    onOpen?.();
    setOpen(true);
  }, [onOpen]);

  const closeScreen = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  }, []);

  return { open, buttonRef, origin, openScreen, closeScreen };
}

/** `useAppScreenAt` for an app on a Home Screen slot, growing from the slot's icon. */
export function useHomeAppScreen(slotId: string, onOpen?: () => void): HomeAppScreen {
  const origin = useMemo(() => slotOrigin(slotId), [slotId]);
  return useAppScreenAt(origin, onOpen);
}
