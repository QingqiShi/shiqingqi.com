/**
 * Live weather for the trip, from Open-Meteo's free forecast API (no key).
 *
 * Server-only: only the server page imports it. It fetches the point of every
 * day in one request, and gives a day a forecast only when its date is within
 * the forecast horizon (about 16 days). A day beyond the horizon, or any failed
 * fetch, has no entry in the result, so the page shows the day's written
 * forecast when it has one. A failed fetch therefore never breaks the page.
 */

import { unstable_cache } from "next/cache";
import type { LiveWeather } from "./types";
import { dateInZone } from "@/trip-page/resolve-day";
import type { Trip } from "@/trips/types";

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

/** Open-Meteo's free daily forecast reaches ~16 days out. */
const FORECAST_DAYS = 16;

/** Forecasts change a few times a day, so the cache refreshes every 3 hours. */
const REVALIDATE_SECONDS = 3 * 60 * 60;

/** The trip page waits for the forecast, so a slow answer must not hold it. */
const FETCH_TIMEOUT_MS = 3000;

interface WeatherPoint {
  dayId: string;
  date: string;
  lat: number;
  lon: number;
}

/** The days that have a place to fetch a forecast for. */
export function weatherPoints(trip: Trip): WeatherPoint[] {
  return trip.days.flatMap((day) =>
    day.coords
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

// Open-Meteo puts `null` in the daily arrays for a day it cannot resolve,
// typically the last day or two of the forecast horizon. The arrays must accept
// those nulls, so that only the null day is skipped and not the whole location.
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

/** The daily arrays that the forecast needs from one location's payload, or undefined when it lacks them. */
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
  if (i < 0) return undefined; // the date is beyond the forecast horizon
  const code = daily.weather_code[i];
  const min = daily.temperature_2m_min[i];
  const max = daily.temperature_2m_max[i];
  // An unresolved (null) day falls back to the written forecast.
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
    // Each place's own time zone sets where its day starts. The trip's one
    // time zone would cut the day of a far place at the wrong hours.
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
  // One point returns an object. Several points return an array, in the order of the points.
  const blocks = Array.isArray(body) ? body : [body];
  // Every day gets the date of the fetch. `unstable_cache` keeps the result
  // until the next revalidation, so the date is when the forecast was last
  // refreshed.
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
 * `unstable_cache` revalidates on its own schedule, whatever the page's
 * `force-dynamic` rendering does. It puts the points in the cache key, so a trip
 * is cached by its places and dates, and an edit to them fetches again. A failed
 * fetch throws, so the cache stores only a real forecast.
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
