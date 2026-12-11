/** The folder of the events stream of the runner process that started at `processStartedAtMs`. */
export function eventsFolder(
  teamSessionId: string,
  processStartedAtMs: number,
): string {
  return `events/${teamSessionId}/${String(processStartedAtMs)}/`;
}
