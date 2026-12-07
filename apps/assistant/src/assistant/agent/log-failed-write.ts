/** How long the end of a run waits for a write that has started. */
const SETTLE_MS = 2000;

/** Logs a failed write of a running run with the database's error only. */
export function logFailedWrite(message: string, error: unknown) {
  // Drizzle puts the query's values in its message, and these hold mail
  // subjects. The cause has only the database's error.
  const cause = error instanceof Error && error.cause ? error.cause : error;
  console.error(
    message,
    cause instanceof Error ? cause.message : "unknown error",
  );
}

/** Waits for a write that has started, but no longer than the end of a run may wait. */
export async function settleWithin(writing: Promise<unknown>) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    writing,
    new Promise((resolve) => {
      timeout = setTimeout(resolve, SETTLE_MS);
    }),
  ]);
  clearTimeout(timeout);
}
