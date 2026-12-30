export type TemperatureUnit = "C" | "F";

export type WeatherGlyph =
  | "sun"
  | "moon"
  | "cloud"
  | "partly-cloudy-day"
  | "partly-cloudy-night"
  | "rain"
  | "snow"
  | "thunderstorm"
  | "fog";

/** Closed vocabulary: no upstream text ever reaches the client. */
export type WeatherLabel =
  | "Clear"
  | "Mostly clear"
  | "Partly cloudy"
  | "Cloudy"
  | "Fog"
  | "Drizzle"
  | "Freezing drizzle"
  | "Rain"
  | "Freezing rain"
  | "Snow"
  | "Snow grains"
  | "Showers"
  | "Snow showers"
  | "Thunderstorm"
  | "Weather";

export interface WeatherHour {
  /** Local hour at the location, 0-23. */
  hour: number;
  glyph: WeatherGlyph;
  /** Whole degrees in the response's unit. */
  temperature: number;
}

export type WeatherHourly = [WeatherHour, WeatherHour, WeatherHour, WeatherHour, WeatherHour, WeatherHour];

export interface CurrentWeather {
  temperature: number;
  condition: WeatherLabel;
  glyph: WeatherGlyph;
  isDay: boolean;
}

/** The location-independent part of a forecast; this is what the server caches. */
export interface Forecast {
  current: CurrentWeather;
  high: number;
  low: number;
  hourly: WeatherHourly;
}

export type LocationSource = "headers" | "default";

/** Validated visitor location. Coordinates are already rounded to 1 decimal. */
export interface VisitorLocation {
  city: string;
  latitude: number;
  longitude: number;
  /** Upper-case ISO 3166-1 alpha-2. Used only to choose the unit. */
  country: string;
  source: LocationSource;
}

/**
 * Response of GET /api/weather. `unavailable` carries no other key. Coordinates,
 * timezone and country are deliberately never returned.
 */
export type WeatherResponse =
  | {
      status: "live";
      location: { city: string; source: LocationSource };
      unit: TemperatureUnit;
      current: CurrentWeather;
      high: number;
      low: number;
      hourly: WeatherHourly;
    }
  | { status: "unavailable" };
