"use client";

import { useCallback, useReducer } from "react";
import { INITIAL_MAPS_VIEW, mapsViewReducer } from "@/lib/placesView";
import { MAPS_DOCK_INDEX, MAPS_FONT_STACK, MAPS_SCREEN, dockOrigin } from "@/lib/phoneLayout";
import { DockAppHost } from "../appScreen/DockAppHost";
import { PhoneAppScreen } from "../appScreen/PhoneAppScreen";
import { useAppScreenAt } from "../appScreen/useHomeAppScreen";
import { MapsScreen } from "./MapsScreen";
import { mapsFont } from "./mapsFont";
import styles from "./maps.module.css";

const MAPS_ORIGIN = dockOrigin(MAPS_DOCK_INDEX);

interface MapsAppProps {
  /** `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, read on the server. Undefined: no Google map, list only. */
  mapsApiKey: string | undefined;
  /** `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`. Undefined: legacy markers. */
  mapId: string | undefined;
}

/**
 * The Maps dock icon's hover region and button, plus the screen that grows from it. The filter and
 * selection live here, which also owns `open`, so they survive closing and reopening. The Google
 * script is requested only when the screen first mounts with a key, i.e. on the first open.
 */
export function MapsApp({ mapsApiKey, mapId }: MapsAppProps) {
  const [view, dispatch] = useReducer(mapsViewReducer, INITIAL_MAPS_VIEW);
  // Forget the last announcement on open so the live region does not repeat it.
  const acknowledge = useCallback(() => dispatch({ type: "acknowledge" }), []);
  const { open, buttonRef, origin, openScreen, closeScreen } = useAppScreenAt(MAPS_ORIGIN, acknowledge);

  return (
    <>
      <DockAppHost index={MAPS_DOCK_INDEX} label="Open Maps" open={open} buttonRef={buttonRef} onOpen={openScreen} />
      <PhoneAppScreen
        kind="maps"
        open={open}
        metrics={MAPS_SCREEN}
        origin={origin}
        onBack={closeScreen}
        chrome="pages"
        label="Maps, where Ruddra has been"
        closeLabel="Close Maps"
        fontStack={MAPS_FONT_STACK}
        themeClass={`${styles.theme ?? ""} ${mapsFont.variable}`}
      >
        {({ backRef }) => (
          <MapsScreen view={view} dispatch={dispatch} mapsApiKey={mapsApiKey} mapId={mapId} backRef={backRef} onBack={closeScreen} />
        )}
      </PhoneAppScreen>
    </>
  );
}
