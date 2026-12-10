import type { UploadBody } from "#src/server/upload/upload-body-schema.ts";

/** A valid upload body with nothing in it, to spread overrides onto. */
export function sampleUpload(overrides: Partial<UploadBody> = {}): UploadBody {
  return {
    v: 2,
    at: 1_000,
    tzOffsetMin: 0,
    firstDay: null,
    days: [],
    quota: null,
    github: null,
    merges: null,
    prCelebration: null,
    level: { highest: null, levelUp: null },
    macCare: { watered: 0, patted: 0 },
    ...overrides,
  };
}
