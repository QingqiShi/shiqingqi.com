const MAX_CAUSES = 5;
const SAFE_NAME = /^[\w$.-]{1,80}$/;
const SAFE_CODE = /^[A-Z0-9_]{1,40}$/;
const SAFE_TYPE = /^[a-z]{1,20}(_[a-z]{1,20}){0,4}$/;

function nameOf(value: unknown): string {
  if (value instanceof Error && SAFE_NAME.test(value.name)) return value.name;
  return typeof value;
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

function codesOf(value: unknown): string[] {
  const code = field(value, "code");
  const status = field(value, "statusCode");
  const type =
    field(field(field(value, "data"), "error"), "type") ?? field(value, "type");
  return [
    ...(typeof code === "string" && SAFE_CODE.test(code) ? [code] : []),
    ...(typeof status === "number" ? [String(status)] : []),
    ...(typeof type === "string" && SAFE_TYPE.test(type) ? [type] : []),
  ];
}

/**
 * Describes an error for a log: the name of each error along its `cause`
 * chain, plus a code when there is one, such as Postgres's SQLSTATE, the HTTP
 * status of a model request or the API's error type (`overloaded_error`).
 * It never includes the message, because the message of a query error holds
 * every parameter of the query, which can be a whole trip.
 */
export function describeError(error: unknown): string {
  const links: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < MAX_CAUSES && current != null; depth++) {
    const codes = codesOf(current);
    links.push(
      codes.length > 0
        ? `${nameOf(current)} (${codes.join(" ")})`
        : nameOf(current),
    );
    current = current instanceof Error ? current.cause : undefined;
  }
  return links.join(" < ");
}
