/** A fetch from a research source that failed. An agent reads it. */
export interface SourceFailure {
  source: string;
  key: string;
  /** What the source or the check said. */
  error: string;
  /** What this means for the answer and what to do. */
  note: string;
}

export function sourceFailure(
  { source, key }: { source: string; key: string },
  error: string,
  { what, retry }: { what: string; retry: string },
): SourceFailure {
  return {
    source,
    key,
    error,
    note: `The source did not give ${what} now, so this answer shows the newest stored copy, which may be stale. To try again, ${retry}.`,
  };
}
