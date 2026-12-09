import { investorNotesSchema } from "#src/fund/desk/investor-notes-schema.ts";
import { fundSchema } from "#src/fund/fund-schema.ts";
import { timelineSchema } from "#src/fund/timeline/timeline-schema.ts";
import { transcriptSchema } from "#src/fund/transcripts/transcript-schema.ts";
import { authSchema } from "./auth-schema.ts";

export * from "#src/fund/fund-schema.ts";
export * from "./auth-schema.ts";

export const schema = {
  ...authSchema,
  ...fundSchema,
  ...investorNotesSchema,
  ...timelineSchema,
  ...transcriptSchema,
};
