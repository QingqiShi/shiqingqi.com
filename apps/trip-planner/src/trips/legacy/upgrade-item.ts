import { isJsonRecord, type JsonRecord } from "./is-json-record.ts";

const ITEM_TYPES: Record<string, string> = {
  signSheet: "roadSignGuide",
  dining: "restaurant",
};

/** The tier `fallback` of a place was called `optional` from schema version 2 on. */
export function upgradeTier(value: JsonRecord): JsonRecord {
  return value["tier"] === "fallback" ? { ...value, tier: "optional" } : value;
}

/** An item as an older schema named it: its type `signSheet` or `dining`, or its tier `fallback`. */
export function upgradeItem(item: unknown): unknown {
  if (!isJsonRecord(item)) return item;
  const type = typeof item["type"] === "string" ? item["type"] : "";
  return upgradeTier({ ...item, type: ITEM_TYPES[type] ?? type });
}
