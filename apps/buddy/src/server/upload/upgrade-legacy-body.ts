function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The object with its keys renamed, or null when a new name was in it already. */
function renameKeys(
  value: unknown,
  names: Record<string, string>,
): Record<string, unknown> | null {
  if (!isPlainObject(value)) return null;
  const renamed = new Map<string, unknown>();
  for (const [key, entry] of Object.entries(value)) {
    const name = Object.hasOwn(names, key) ? names[key] : key;
    if (renamed.has(name)) return null;
    renamed.set(name, entry);
  }
  return Object.fromEntries(renamed);
}

function renamedOrSame(value: unknown, names: Record<string, string>) {
  return renameKeys(value, names) ?? value;
}

const LIMITS = { five: "fiveHour", week: "sevenDay" };

/**
 * Version 1 bodies, which the Mac app sent before the glossary renamed their
 * fields, and the snapshots in Redis that were stored from them, become
 * version 2 bodies. A body that mixes old and new names stays as it was, so
 * that the strict schema refuses it.
 */
export function upgradeLegacyBody(json: unknown): unknown {
  if (!isPlainObject(json) || json.v !== 1) return json;
  const upgraded = renameKeys(
    { ...json, v: 2 },
    { pet: "macCare", party: "prCelebration", growth: "level" },
  );
  if (!upgraded) return json;
  if (isPlainObject(upgraded.macCare)) {
    upgraded.macCare = renamedOrSame(upgraded.macCare, { fed: "watered" });
  }
  if (isPlainObject(upgraded.quota)) {
    const quota = renameKeys(upgraded.quota, LIMITS);
    if (quota && Array.isArray(quota.samples)) {
      quota.samples = quota.samples.map((sample: unknown) =>
        renamedOrSame(sample, LIMITS),
      );
    }
    upgraded.quota = quota ?? upgraded.quota;
  }
  return upgraded;
}
