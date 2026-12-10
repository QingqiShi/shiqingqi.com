import type { Night } from "#src/trips/types.ts";

/** What to call the lodging of a night: its summary, else the name of its first lodging, else the night it repeats. */
export function nightName(night: Night): string | undefined {
  return (
    night.summary ?? night.lodging.at(0)?.name ?? night.sameLodgingAs?.label
  );
}
