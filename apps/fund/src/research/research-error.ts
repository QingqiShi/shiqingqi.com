/**
 * The error of a research tool: it denies a request, or its source cannot
 * answer. An agent reads `message` and acts on it, so `message` says what
 * went wrong and what to do instead. It never holds an absolute path.
 */
export class ResearchError extends Error {
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ResearchError";
    this.code = code;
    this.details = details;
  }
}
