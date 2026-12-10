import { investorNotesSchema } from "#src/fund/desk/investor-notes-schema.ts";
import { fundSchema } from "#src/fund/fund-schema.ts";
import { runnerRequestsSchema } from "#src/fund/runner/runner-requests-schema.ts";
import { runnerEventsSchema } from "#src/fund/runner-events/runner-events-schema.ts";
import { startRequestsSchema } from "#src/fund/team-start/start-requests-schema.ts";
import { transcriptSchema } from "#src/fund/transcripts/transcript-schema.ts";
import { authSchema } from "./auth-schema.ts";

export * from "#src/fund/fund-schema.ts";
export * from "./auth-schema.ts";

export const schema = {
  ...authSchema,
  ...fundSchema,
  ...investorNotesSchema,
  ...runnerEventsSchema,
  ...runnerRequestsSchema,
  ...startRequestsSchema,
  ...transcriptSchema,
};
