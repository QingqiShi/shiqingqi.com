/**
 * A request that a research tool denies, or a source that cannot answer.
 * `message` says what was wrong and what to do instead, because an agent reads
 * it and acts on it. It never holds an absolute path.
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
