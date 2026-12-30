"use client";

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { INITIAL_VIEW } from "@/lib/weatherState";
import type { WeatherView } from "@/lib/weatherState";
import type { WeatherResponse } from "@/types/weather";
import { useWeather } from "./useWeather";

const WeatherContext = createContext<WeatherView>(INITIAL_VIEW);

/**
 * Fetches the weather once for everything that shows it: the widget on the
 * screen and the attribution line under the phone, which sit in different parts of the page.
 */
export function WeatherProvider({ children }: { children: ReactNode }) {
  return <WeatherContext.Provider value={useWeather()}>{children}</WeatherContext.Provider>;
}

/** Current weather; `unavailable` outside a `WeatherProvider`. */
export function useWeatherState(): WeatherResponse {
  return useContext(WeatherContext).response;
}

/** False until the first refresh has finished (successfully or not). */
export function useWeatherSettled(): boolean {
  return useContext(WeatherContext).settled;
}
