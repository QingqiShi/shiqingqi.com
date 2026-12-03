import { z } from "zod";
import { describeError } from "#src/assistant/describe-error.ts";

/** A guardrail said no. The model gets the message, and the turn goes on. */
export class ToolRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolRefusal";
  }
}

/** What a tool knows of the call that runs it. */
export interface ToolCall {
  toolCallId: string;
}

/**
 * A tool that the assistant can call, free of any one framework: the turn
 * runner wraps it for the AI SDK, and an MCP server could wrap the same.
 */
export interface AgentTool {
  description: string;
  inputSchema: z.ZodType;
  /** Checks the input again with `inputSchema`, so that no caller can skip the check. */
  execute: (input: unknown, call: ToolCall) => Promise<unknown>;
}

export function agentTool<Schema extends z.ZodType>(definition: {
  description: string;
  inputSchema: Schema;
  execute: (input: z.output<Schema>, call: ToolCall) => Promise<unknown>;
}): AgentTool {
  return {
    description: definition.description,
    inputSchema: definition.inputSchema,
    execute: (input, call) =>
      definition.execute(definition.inputSchema.parse(input), call),
  };
}

const MAX_ERROR_CHARS = 2000;

/** A call that was refused or failed. The model gets the message as the call's error, and the turn goes on. */
export class ToolCallError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "Error";
  }
}

/**
 * Runs a tool. Every error becomes a `ToolCallError`, whose message is
 * written for the model and holds nothing of the server's own error.
 */
export async function callAgentTool(
  tool: AgentTool,
  input: unknown,
  call: ToolCall,
): Promise<unknown> {
  try {
    return await tool.execute(input, call);
  } catch (error) {
    if (error instanceof ToolRefusal) {
      throw new ToolCallError(error.message, { cause: error });
    }
    if (error instanceof z.ZodError) {
      throw new ToolCallError(
        `Invalid input: ${z.prettifyError(error)}`.slice(0, MAX_ERROR_CHARS),
        { cause: error },
      );
    }
    console.error("Assistant tool failed:", describeError(error));
    throw new ToolCallError(
      "The call failed on the server. Nothing changed. Try again later.",
      { cause: error },
    );
  }
}
