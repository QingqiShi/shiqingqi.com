/** 502: the market data source did not answer. 503: the server lacks a setting that the tool needs. */
export type RefusalStatus = 400 | 403 | 404 | 409 | 502 | 503;

/**
 * A request the platform refuses. `message` says what was wrong and what to
 * do instead, because a seat reads it and acts on it.
 */
export class PlatformError extends Error {
  readonly status: RefusalStatus;
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    status: RefusalStatus,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "PlatformError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** The text with its ends trimmed; refuses a text that is then empty. */
export function requireText(value: string, name: string): string {
  const text = value.trim();
  if (text === "") {
    throw new PlatformError(400, "empty_text", `Give a ${name}: it is empty.`);
  }
  return text;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function requireDay(value: string, name: string): string {
  if (!DAY.test(value) || Number.isNaN(Date.parse(value))) {
    throw new PlatformError(
      400,
      "invalid_date",
      `The ${name} must be a YYYY-MM-DD date, not ${value}.`,
    );
  }
  return value;
}
