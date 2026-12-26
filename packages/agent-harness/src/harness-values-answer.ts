import { z } from "zod";

/** The body of an answer that holds the values of one agent. */
export const harnessValuesAnswer = z.object({
  values: z.record(z.string(), z.string()),
});
