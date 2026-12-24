/**
 * 424: the market data source did not answer. It is not 502, because the
 * runner takes a 502 as a server that it cannot reach, and sends the call
 * again until one answers. 503: the server lacks a setting that the tool needs.
 */
export type DeniedStatus = 400 | 403 | 404 | 409 | 424 | 503;

/**
 * Thrown when the server denies a request. `message` says what was wrong and what to
 * do instead, because an agent reads it and acts on it.
 */
export class ServerError extends Error {
  readonly status: DeniedStatus;
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    status: DeniedStatus,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ServerError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** The text without leading and trailing whitespace. Throws when nothing is left. */
export function requireText(value: string, name: string): string {
  const text = value.trim();
  if (text === "") {
    throw new ServerError(400, "empty_text", `Give a ${name}: it is empty.`);
  }
  return text;
}

/** The text without its surrounding blanks, or null when nothing is left. */
export function optionalText(value: string | undefined): string | null {
  const text = value?.trim() ?? "";
  return text === "" ? null : text;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function requireDay(value: string, name: string): string {
  if (!DAY.test(value) || Number.isNaN(Date.parse(value))) {
    throw new ServerError(
      400,
      "invalid_date",
      `The ${name} must be a YYYY-MM-DD date, not ${value}.`,
    );
  }
  return value;
}
