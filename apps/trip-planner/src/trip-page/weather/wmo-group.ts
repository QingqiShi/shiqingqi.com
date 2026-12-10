/**
 * WMO weather-interpretation codes (Open-Meteo's `weather_code`), grouped into
 * the few conditions that the trip page shows.
 *
 * The condition name and the icon both come from the group, so one function
 * decides what a code means.
 *
 * Code reference: https://open-meteo.com/en/docs (WMO 4677 subset).
 */

export type WmoGroup =
  | "clear"
  | "partly"
  | "cloud"
  | "fog"
  | "drizzle"
  | "rain"
  | "showers"
  | "snow"
  | "thunder";

/** The condition group of a WMO code. */
export function wmoGroup(code: number): WmoGroup {
  if (code <= 0) return "clear"; // 0 clear sky
  if (code <= 2) return "partly"; // 1–2 mainly clear / partly cloudy
  if (code === 3) return "cloud"; // 3 overcast
  if (code <= 48) return "fog"; // 45, 48 fog
  if (code <= 57) return "drizzle"; // 51–57 drizzle
  if (code <= 67) return "rain"; // 61–67 rain
  if (code <= 77) return "snow"; // 71–77 snowfall
  if (code <= 82) return "showers"; // 80–82 rain showers
  if (code <= 86) return "snow"; // 85–86 snow showers
  return "thunder"; // 95, 96, 99 thunderstorm
}
