/**
 * Bump when a synced row gains or loses a field, or a field changes meaning,
 * so that every device fetches its rows again in the new shape and the
 * server asks a tab that runs older code to reload. The Outbox stays.
 * Raising `DB_VERSION` instead would delete the Outbox.
 */
export const REPLICA_SCHEMA_VERSION = 11;

export const SCHEMA_VERSION_HEADER = "X-Finance-Schema-Version";

/**
 * The old name of `SCHEMA_VERSION_HEADER`, which tabs from before the rename
 * still read. Without it in a response, such a tab takes the server to be at
 * schema version 7, so it waits for a server that it thinks is behind instead
 * of reloading. Drop it once no such tab is open.
 */
export const LEGACY_SCHEMA_VERSION_HEADER = "X-Finance-Row-Shape";

/**
 * The schema version of code that sends no `SCHEMA_VERSION_HEADER`. It must
 * stay 7 when `REPLICA_SCHEMA_VERSION` moves, because it is the schema version
 * of the code before the header.
 */
const HEADERLESS_SCHEMA_VERSION = 7;

export const SCHEMA_VERSION_MISMATCH_STATUS = 426;

export function readSchemaVersion(headers: Headers): number | undefined {
  const value = headers.get(SCHEMA_VERSION_HEADER);
  if (value === null) return HEADERLESS_SCHEMA_VERSION;
  return /^\d{1,6}$/.test(value) ? Number(value) : undefined;
}
