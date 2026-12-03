/**
 * Live weather for the trip, from Open-Meteo's free forecast API (no key).
 *
 * Server-only: imported solely by the server page. We fetch every day's
 * representative point in a single batched request, then map each trip day to a
 * forecast *only* when its date falls inside the forecast horizon (~16 days).
 * Days beyond the horizon — and any fetch failure — are intentionally left out
 * of the result so the UI falls back to the hand-authored seasonal guess. That
 * keeps the page as unbreakable as it was when the weather was fully static.
 */

import { unstable_cache } from "next/cache";
import type { LiveWeather } from "./types";
import { dateInZone } from "@/reader/resolve-day";
import type { Trip } from "@/trips/types";

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

/** Open-Meteo's free daily forecast reaches ~16 days out. */
const FORECAST_DAYS = 16;

/** Refresh a few times a day — forecasts update roughly that often. */
const REVALIDATE_SECONDS = 3 * 60 * 60;

/** The trip page waits for the forecast, so a slow answer must not hold it. */
const FETCH_TIMEOUT_MS = 3000;

interface WeatherPoint {
  dayId: string;
  date: string;
  lat: number;
  lon: number;
}

/** Days carrying both coordinates and a weather slot — the ones we can fetch. */
function weatherPoints(trip: Trip): WeatherPoint[] {
  return trip.days.flatMap((day) =>
    day.coords && day.weather
      ? [
          {
            dayId: day.id,
            date: day.date,
            lat: day.coords.lat,
            lon: day.coords.lon,
          },
        ]
      : [],
  );
}

// Open-Meteo returns `null` in the daily arrays for any day it can't resolve —
// typically the last day or two at the edge of the forecast horizon. We must
// accept those nulls at the array level and skip only the individual null day,
// rather than discarding the whole location.
function isNullableNumberArray(value: unknown): value is (number | null)[] {
  return (
    Array.isArray(value) &&
    value.every((x) => x === null || typeof x === "number")
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((x) => typeof x === "string");
}

interface DailyBlock {
  time: string[];
  weather_code: (number | null)[];
  temperature_2m_max: (number | null)[];
  temperature_2m_min: (number | null)[];
}

/** Narrow one location's payload to the daily arrays we need, or give up. */
function asDailyBlock(value: unknown): DailyBlock | undefined {
  if (typeof value !== "object" || value === null || !("daily" in value)) {
    return undefined;
  }
  const daily = value.daily;
  if (typeof daily !== "object" || daily === null) return undefined;

  const time = "time" in daily ? daily.time : undefined;
  const code = "weather_code" in daily ? daily.weather_code : undefined;
  const max =
    "temperature_2m_max" in daily ? daily.temperature_2m_max : undefined;
  const min =
    "temperature_2m_min" in daily ? daily.temperature_2m_min : undefined;

  if (
    isStringArray(time) &&
    isNullableNumberArray(code) &&
    isNullableNumberArray(max) &&
    isNullableNumberArray(min)
  ) {
    return {
      time,
      weather_code: code,
      temperature_2m_max: max,
      temperature_2m_min: min,
    };
  }
  return undefined;
}

function readForecast(
  daily: DailyBlock,
  date: string,
  updated: string,
): LiveWeather | undefined {
  const i = daily.time.indexOf(date);
  if (i < 0) return undefined; // date is beyond the forecast horizon
  const code = daily.weather_code[i];
  const min = daily.temperature_2m_min[i];
  const max = daily.temperature_2m_max[i];
  // An unresolved (null) day falls back to the hand-authored seasonal guess.
  if (code === null || min === null || max === null) return undefined;
  return {
    temp: `${String(Math.round(min))}–${String(Math.round(max))}°C`,
    code,
    updated,
  };
}

async function fetchWeather(
  points: WeatherPoint[],
  timeZone: string,
): Promise<Record<string, LiveWeather>> {
  if (points.length === 0) return {};

  const params = new URLSearchParams({
    latitude: points.map((p) => String(p.lat)).join(","),
    longitude: points.map((p) => String(p.lon)).join(","),
    daily: "weather_code,temperature_2m_max,temperature_2m_min",
    // Each place's own day: a trip's one zone would cut a day in a far place
    // at the wrong hours.
    timezone: "auto",
    forecast_days: String(FORECAST_DAYS),
  });

  const response = await fetch(`${FORECAST_URL}?${params.toString()}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Open-Meteo answered ${String(response.status)}`);
  }
  const body: unknown = await response.json();
  // One coordinate returns a single object; many return an aligned array.
  const blocks = Array.isArray(body) ? body : [body];
  // Stamp every live day with the fetch time; `unstable_cache` freezes it
  // until the next revalidation, so it reads as "last refreshed at".
  const updated = dateInZone(new Date(), timeZone);
  const result: Record<string, LiveWeather> = {};
  points.forEach((point, i) => {
    const daily = asDailyBlock(blocks[i]);
    if (!daily) return;
    const live = readForecast(daily, point.date, updated);
    if (live) result[point.dayId] = live;
  });
  return result;
}

/**
 * `unstable_cache` keeps its own revalidation independent of the page's
 * `force-dynamic` rendering, and folds the points into the cache key, so a
 * trip caches by its places and dates and an edit to them fetches again. A
 * fetch that fails throws, so that the cache keeps only a real forecast.
 */
const cachedWeather = unstable_cache(fetchWeather, ["trip-weather-v5"], {
  revalidate: REVALIDATE_SECONDS,
});

/** Live weather keyed by day id, fetched from Open-Meteo a few times a day. */
export async function getTripWeather(
  trip: Trip,
): Promise<Record<string, LiveWeather>> {
  try {
    return await cachedWeather(weatherPoints(trip), trip.timeZone);
  } catch {
    return {};
  }
}
