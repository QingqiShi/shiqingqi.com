import { isJsonRecord } from "./is-json-record.ts";
import { isList } from "./is-list.ts";
import { renameKeys } from "./rename-keys.ts";
import { upgradeItem, upgradeTier } from "./upgrade-item.ts";

function upgradeEvent(event: unknown): unknown {
  if (!isJsonRecord(event)) return event;
  const items: unknown = event["items"];
  return {
    ...event,
    ...(isList(items) && { items: items.map(upgradeItem) }),
  };
}

function upgradeDay(day: unknown): unknown {
  if (!isJsonRecord(day)) return day;
  const { moments, dining, stay, ...rest } = day;
  const places = rest["places"];
  return {
    ...renameKeys(rest, { route: "routeSummary" }),
    ...(isList(places) && {
      places: places.map((place) =>
        isJsonRecord(place) ? upgradeTier(place) : place,
      ),
    }),
    ...(isList(moments) && {
      events: moments.map(upgradeEvent),
    }),
    ...(isList(dining) && { restaurants: dining }),
    ...(isJsonRecord(stay) && {
      night: renameKeys(stay, { sameAs: "sameLodgingAs" }),
    }),
  };
}

/**
 * Reads a trip document that was saved at schema version 1, which named
 * things differently: a day's `route`, `moments`, `dining` and `stay` were
 * `routeSummary`, `events`, `restaurants` and `night`, the trip's `people`
 * were `travelers`, and the item types `signSheet` and `dining` and the
 * place tier `fallback` were `roadSignGuide`, `restaurant` and `optional`.
 * A document of another version is not changed.
 */
export function upgradeTripDocument(document: unknown): unknown {
  if (!isJsonRecord(document) || document["schemaVersion"] !== 1) {
    return document;
  }
  const { people, days, ...rest } = document;
  return {
    ...rest,
    schemaVersion: 2,
    ...(isList(people) && { travelers: people }),
    ...(isList(days) && {
      days: days.map(upgradeDay),
    }),
  };
}
