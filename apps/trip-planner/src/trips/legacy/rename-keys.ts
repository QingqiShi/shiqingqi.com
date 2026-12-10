import type { JsonRecord } from "./is-json-record.ts";

export function renameKeys(
  value: JsonRecord,
  names: Record<string, string>,
): JsonRecord {
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [names[key] ?? key, entry]),
  );
}
