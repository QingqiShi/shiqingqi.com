import { isJsonRecord, type JsonRecord } from "./is-json-record.ts";

const ITEM_TYPES: Record<string, string> = {
  signSheet: "roadSignGuide",
  dining: "restaurant",
};

/** Renames the place tier `fallback`, which schema version 2 called `optional`. */
export function upgradeTier(value: JsonRecord): JsonRecord {
  return value["tier"] === "fallback" ? { ...value, tier: "optional" } : value;
}

/** Renames what an older schema called differently in an item: its type `signSheet` or `dining`, and its tier `fallback`. */
export function upgradeItem(item: unknown): unknown {
  if (!isJsonRecord(item)) return item;
  const type = typeof item["type"] === "string" ? item["type"] : "";
  return upgradeTier({ ...item, type: ITEM_TYPES[type] ?? type });
}
