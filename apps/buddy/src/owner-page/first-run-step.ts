export type FirstRunStep = "waiting-mac" | "waiting-data";

/**
 * The step the owner is on before the first upload: waiting for a Mac to connect, or waiting for
 * a connected Mac to upload. Null once the first upload has arrived, even if no Mac is connected
 * any more, because the pet then lives on the page.
 */
export function firstRunStep(
  connectedMacs: number,
  updatedAt: number | null,
): FirstRunStep | null {
  if (updatedAt !== null) return null;

  return connectedMacs > 0 ? "waiting-data" : "waiting-mac";
}
