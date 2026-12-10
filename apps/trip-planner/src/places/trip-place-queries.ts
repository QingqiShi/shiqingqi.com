import { lodgingQuery } from "#src/trip-page/tonights-lodging.ts";
import type { Trip } from "#src/trips/types.ts";

export interface PlaceQuery {
  /** The name of the first item that has the query, or the stop itself. */
  name: string;
  /** True when only leg stops use this query. A stop has a name but no query field of its own. */
  isStop: boolean;
}

/**
 * The queries that find a trip's places on a map: every place, restaurant
 * and lodging, and every stop of a leg, which the route maps pin.
 */
export function tripPlaceQueries(trip: Trip): Map<string, PlaceQuery> {
  const queries = new Map<string, PlaceQuery>();
  const addItem = (query: string, name: string) => {
    if (!queries.get(query) || queries.get(query)?.isStop) {
      queries.set(query, { name, isStop: false });
    }
  };
  const addStop = (stop: string) => {
    if (!queries.has(stop)) queries.set(stop, { name: stop, isStop: true });
  };
  for (const day of trip.days) {
    for (const event of day.events) {
      for (const item of event.items) {
        if (item.type === "place" || item.type === "restaurant") {
          addItem(item.query, item.name);
        } else if (item.type === "nav") {
          if (item.from !== undefined) addStop(item.from);
          for (const waypoint of item.waypoints ?? []) addStop(waypoint);
          addStop(item.to);
        }
      }
    }
    for (const item of [...day.places, ...day.restaurants]) {
      addItem(item.query, item.name);
    }
    for (const lodging of day.night.lodging) {
      addItem(lodgingQuery(lodging), lodging.name);
    }
  }
  return queries;
}
