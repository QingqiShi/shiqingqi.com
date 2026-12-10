/** The weather of one day, from Open-Meteo. */
export interface LiveWeather {
  /** The day's temperature range, such as "12–17°C". */
  temp: string;
  /** The WMO weather code, which gives the condition and its icon. */
  code: number;
  /** The date of the fetch on the trip's clock, as "YYYY-MM-DD". Every day of one fetch has the same date. */
  updated: string;
}
