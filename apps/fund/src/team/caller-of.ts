import { z } from "zod";

/** Who made a call of a tool of the program: the agent, or a subagent that the agent started. */
export type ToolCaller = "agent" | "subagent";

const CALLER = "fund/caller";

const metaSchema = z.object({
  _meta: z.object({ "claudecode/toolUseId": z.string().min(1) }),
});

/** The id of the tool call, when the agent process gives the handler one. */
export function toolUseIdOf(extra: unknown): string | undefined {
  return metaSchema.safeParse(extra).data?._meta["claudecode/toolUseId"];
}

/** The `extra` of a tool call, marked as a subagent's. */
export function bySubagent(extra: unknown): object {
  return {
    ...(typeof extra === "object" && extra !== null ? extra : {}),
    [CALLER]: "subagent",
  };
}

/** Who made a tool call: the agent, unless `bySubagent` marked it. */
export function callerOf(extra: unknown): ToolCaller {
  return typeof extra === "object" &&
    extra !== null &&
    CALLER in extra &&
    extra[CALLER] === "subagent"
    ? "subagent"
    : "agent";
}
