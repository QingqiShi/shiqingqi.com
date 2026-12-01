export type CorrectionErrorCode =
  | "empty_basis"
  | "invalid_date"
  | "unknown_symbol"
  | "unknown_field"
  | "invalid_value"
  | "no_such_row"
  | "not_found"
  | "already_revoked";

/** A correction the platform refuses, with a reason the caller can act on. */
export class CorrectionError extends Error {
  readonly code: CorrectionErrorCode;

  constructor(code: CorrectionErrorCode, message: string) {
    super(message);
    this.name = "CorrectionError";
    this.code = code;
  }
}
