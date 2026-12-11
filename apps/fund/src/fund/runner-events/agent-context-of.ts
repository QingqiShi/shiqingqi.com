import { z } from "zod";

/** How full an agent session's context window is, as the fields of a `context` runner event give it: `AgentContext` in `team/types.ts`. */
export const agentContextSchema = z.object({
  /** The tokens that the agent's latest response read: its whole context. */
  tokens: z.number().int().min(0),
  /** The window that the agent session measures its context against. */
  window: z.number().int().positive(),
  /** The tokens at which the agent session compacts its context. */
  compactAt: z.number().int().positive(),
  /** How many times the agent session compacted its context in this runner process. */
  compactions: z.number().int().min(0),
});

export type AgentContext = z.infer<typeof agentContextSchema>;

/** The context in the fields of a `context` runner event; undefined when they hold none. */
export function agentContextOf(fields: unknown): AgentContext | undefined {
  const parsed = agentContextSchema.safeParse(fields);
  return parsed.success ? parsed.data : undefined;
}
