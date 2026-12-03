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
 * An error for a log: the name of each error along its `cause` chain, and a
 * code such as Postgres's SQLSTATE, the HTTP status of a model request or
 * the API's error type, such as `overloaded_error`. Never the message: a
 * query error's message holds every parameter of the query, such as a whole
 * trip.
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
