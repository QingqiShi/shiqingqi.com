import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * The file in the local database's folder that marks the database as the
 * sample fund's, so that its invented companies get invented prices. The
 * sample lasts as long as the database does: deleting `.fund-db/` ends it.
 */
export const SAMPLE_MARKER = "sample.json";

const markerSchema = z.object({
  /** The date of the sample's last session. */
  lastSession: z.iso.date(),
});

export type SampleMarker = z.infer<typeof markerSchema>;

/** The sample of the local database in `localDbDir`, or null when it has none. */
export function readSampleMarker(localDbDir: string): SampleMarker | null {
  const file = path.join(localDbDir, SAMPLE_MARKER);
  if (!existsSync(file)) return null;
  return markerSchema.parse(JSON.parse(readFileSync(file, "utf8")));
}

export function writeSampleMarker(
  localDbDir: string,
  marker: SampleMarker,
): void {
  writeFileSync(path.join(localDbDir, SAMPLE_MARKER), JSON.stringify(marker));
}
