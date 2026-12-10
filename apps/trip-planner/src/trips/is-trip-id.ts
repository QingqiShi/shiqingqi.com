const TRIP_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Whether the text has the form of a trip id, a uuid as Postgres writes it. The id is the trip's path. */
export function isTripId(value: string): boolean {
  return TRIP_ID.test(value);
}
