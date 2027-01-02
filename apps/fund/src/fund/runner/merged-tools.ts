import { z } from "zod";
import {
  RUNNER_TOOL_INPUTS,
  type RunnerToolName,
} from "./runner-tool-inputs.ts";

/** A call of a tool of the runner interface. */
export interface ServerCall {
  name: RunnerToolName;
  input: Record<string, unknown>;
}

/** The server calls that a call of a merged tool stands for, in order, or what is wrong with its input. */
export type MergedRoute =
  { calls: [ServerCall, ...ServerCall[]] } | { problem: string };

const { shape: openQuestion } = RUNNER_TOOL_INPUTS.open_question.input;
const { shape: closeQuestion } = RUNNER_TOOL_INPUTS.close_question.input;
const { shape: score } = RUNNER_TOOL_INPUTS.score_case.input;

/**
 * The inputs of the agent's tools that each stand for several tools of the
 * runner interface. Every tool takes room in the agent's context in each
 * turn, so the agent has one tool where the server has several.
 */
export const MERGED_TOOLS = {
  get_status: z.strictObject({ scoreboard: z.boolean().optional() }),
  get_judgements: z.strictObject({
    kind: z.enum(["case", "view", "cash_view", "question"]),
    key: z.string().min(1).optional(),
    version: z.number().int().positive().optional(),
  }),
  score_judgement: z.strictObject({
    kind: z.enum(["case", "view", "cash_view"]),
    ...score,
  }),
  write_question: z.strictObject({
    id: closeQuestion.id.optional(),
    symbol: openQuestion.symbol,
    view: openQuestion.view,
    question: openQuestion.question.optional(),
    findings: openQuestion.findings,
    close: z
      .strictObject({
        result: closeQuestion.result,
        answer: closeQuestion.answer,
      })
      .optional(),
  }),
  cancel: z.strictObject({
    what: z.enum(["order", "reminder", "session"]),
    id: closeQuestion.id,
    reason: z.string().optional(),
  }),
  run_screen: z.strictObject({
    set: RUNNER_TOOL_INPUTS.write_screen.input.optional(),
  }),
};

export type MergedToolName = keyof typeof MERGED_TOOLS;
type InputOf<K extends MergedToolName> = z.infer<(typeof MERGED_TOOLS)[K]>;

const one = (
  name: RunnerToolName,
  input: Record<string, unknown> = {},
): MergedRoute => ({ calls: [{ name, input }] });

function judgements({
  kind,
  key,
  version,
}: InputOf<"get_judgements">): MergedRoute {
  if (version !== undefined && (kind === "cash_view" || kind === "question")) {
    return { problem: `A ${kind} has no versions. Leave out version.` };
  }
  if (version !== undefined && key === undefined) {
    return { problem: "Give key with version." };
  }
  switch (kind) {
    case "case":
      return one("get_cases", { symbol: key, version });
    case "view":
      return one("get_views", { name: key, version });
    case "cash_view":
      return key === undefined
        ? one("get_cash_views")
        : { problem: "A cash_view has no key: leave it out to get them all." };
    case "question":
      return closeQuestion.id.optional().safeParse(key).success
        ? one("get_questions", { id: key })
        : { problem: "The key of a question is its id." };
  }
}

function question({
  id,
  symbol,
  view,
  question: asked,
  findings,
  close,
}: InputOf<"write_question">): MergedRoute {
  if (id === undefined) {
    if (close !== undefined) return { problem: "Give id to close a question." };
    return asked === undefined
      ? {
          problem:
            "Give question to open one, or the id of the question to change.",
        }
      : one("open_question", { symbol, view, question: asked, findings });
  }
  if (asked !== undefined || symbol !== undefined || view !== undefined) {
    return {
      problem:
        "With id, give findings or close. The question and what it is about stay as they are.",
    };
  }
  if ((findings === undefined) === (close === undefined)) {
    return { problem: "With id, give either findings or close." };
  }
  return close === undefined
    ? one("update_question", { id, findings })
    : one("close_question", { id, ...close });
}

function cancel({ what, id, reason }: InputOf<"cancel">): MergedRoute {
  if (what === "session") return one("cancel_planned_session", { id });
  if (reason === undefined) {
    return { problem: "Give reason to cancel an order or a reminder." };
  }
  return what === "order"
    ? one("cancel_order", { orderId: id, reason })
    : one("cancel_reminder", { id, note: reason });
}

const SCORES = {
  case: "score_case",
  view: "score_view",
  cash_view: "score_cash_view",
} as const;

function status({ scoreboard }: InputOf<"get_status">): MergedRoute {
  return {
    calls: [
      { name: "get_status", input: {} },
      { name: "get_investor_notes", input: {} },
      ...(scoreboard === true
        ? [{ name: "get_scoreboard" as const, input: {} }]
        : []),
    ],
  };
}

function screen({ set }: InputOf<"run_screen">): MergedRoute {
  return set === undefined
    ? one("get_screen")
    : {
        calls: [
          { name: "write_screen", input: set },
          { name: "get_screen", input: {} },
        ],
      };
}

/** A route that first checks the input against the tool's schema. */
function checked<T>(schema: z.ZodType<T>, route: (input: T) => MergedRoute) {
  return (input: unknown): MergedRoute => {
    const parsed = schema.safeParse(input);
    return parsed.success
      ? route(parsed.data)
      : { problem: z.prettifyError(parsed.error) };
  };
}

const ROUTES: Record<MergedToolName, (input: unknown) => MergedRoute> = {
  get_status: checked(MERGED_TOOLS.get_status, status),
  get_judgements: checked(MERGED_TOOLS.get_judgements, judgements),
  score_judgement: checked(MERGED_TOOLS.score_judgement, ({ kind, ...input }) =>
    one(SCORES[kind], input),
  ),
  write_question: checked(MERGED_TOOLS.write_question, question),
  cancel: checked(MERGED_TOOLS.cancel, cancel),
  run_screen: checked(MERGED_TOOLS.run_screen, screen),
};

export function isMergedTool(name: string): name is MergedToolName {
  return Object.hasOwn(MERGED_TOOLS, name);
}

/** The server calls that an agent's call of a merged tool stands for. */
export function mergedRoute(name: MergedToolName, input: unknown): MergedRoute {
  return ROUTES[name](input);
}

/** An agent's tool call as the first server call that it stands for, so that the pages read a call of a merged tool as they read the older sessions, which called the server's tools by name. */
export function asServerCall(
  name: string,
  input: unknown,
): { name: string; input: unknown } {
  if (!isMergedTool(name)) return { name, input };
  const route = mergedRoute(name, input);
  return "calls" in route ? route.calls[0] : { name, input };
}
