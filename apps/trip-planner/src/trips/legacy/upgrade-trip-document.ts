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
 * Upgrades a trip document saved at schema version 1 to version 2, which
 * renamed these: in a day, `route`, `moments`, `dining` and `stay` became
 * `routeSummary`, `events`, `restaurants` and `night`; the trip's `people`
 * became `travelers`; the item types `signSheet` and `dining` became
 * `roadSignGuide` and `restaurant`; and the place tier `fallback` became
 * `optional`. A document of another version is not changed.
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
