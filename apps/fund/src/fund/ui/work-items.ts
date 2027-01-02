import { z } from "zod";
import { riskKey } from "../decisions/risk-key.ts";
import { asServerCall } from "../runner/merged-tools.ts";
import type { TranscriptEntry } from "../runner/transcript-entry.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import { subagentOf, type StartedSubagent } from "./transcript-rows.ts";

type Of<K extends TranscriptEntry["kind"]> = Extract<
  TranscriptEntry,
  { kind: K }
>;

const caseInput = z.object({ symbol: z.string(), conclusion: z.string() });

/** What the manager says to a sub-agent that it sets to work again. */
const messageInput = z.object({ message: z.string() });

const DECISIONS = {
  write_own_case: "own",
  write_watch_case: "watch",
  write_pass_case: "pass",
} as const;

/** What each tool that settles something was called with. */
const DECIDED = {
  write_own_case: caseInput,
  write_watch_case: caseInput,
  write_pass_case: caseInput,
  write_view: z.object({
    name: z.string(),
    title: z.string(),
    status: z.string(),
    claim: z.string(),
  }),
  open_question: z.object({ question: z.string() }),
  close_question: z.object({ answer: z.string() }),
  write_cash_view: z.object({ view: z.string() }),
  write_screen: z.object({ reason: z.string() }),
  write_summary: z.object({ text: z.string() }),
  place_order: z.object({
    symbol: z.string(),
    side: z.enum(["buy", "sell"]),
    quantity: z.number(),
    limitPrice: z.number(),
  }),
  cancel_order: z.object({ reason: z.string() }),
};

/** Something that the manager settled in the session: a judgement it wrote, or an order. */
export type Decision =
  | {
      kind: "case";
      decision: (typeof DECISIONS)[keyof typeof DECISIONS];
      symbol: string;
      text: string;
    }
  | {
      kind: "view";
      name: string;
      title: string;
      dropped: boolean;
      text: string;
    }
  | {
      kind:
        | "questionOpened"
        | "questionClosed"
        | "cash"
        | "screen"
        | "summary"
        | "cancel";
      text: string;
    }
  | {
      kind: "order";
      side: "buy" | "sell";
      quantity: number;
      symbol: string;
      limitPrice: number;
    };

/** One moment of a session's work: words that an agent thought or wrote, a sub-agent that the manager sent or asked again, or something that it settled. */
export type WorkItem = {
  id: string;
  /** Epoch milliseconds. */
  at: number;
} & (
  | {
      kind: "words";
      text: string;
      /** The sub-agent whose words they are; null for the manager's own. */
      subagent: StartedSubagent | null;
    }
  | { kind: "sent"; subagent: StartedSubagent }
  | { kind: "askedAgain"; text: string }
  | { kind: "decided"; decision: Decision }
);

/** A transcript with an id for each of its entries. */
export interface FeedTranscript {
  entries: readonly TranscriptEntry[];
  ids: readonly string[];
}

/** An entry of the chat: a line of the message log, or a moment of the work. */
export type ChatItem = {
  id: string;
  /** The instant at which it happened. */
  happenedAt: number;
} & ({ line: MessageLogLine; work: null } | { line: null; work: WorkItem });

function decisionOf(entry: Of<"tool_use">): Decision | null {
  const { name, input } = asServerCall(entry.name, entry.input);
  switch (name) {
    case "write_own_case":
    case "write_watch_case":
    case "write_pass_case": {
      const { data } = DECIDED[name].safeParse(input);
      return data === undefined
        ? null
        : {
            kind: "case",
            decision: DECISIONS[name],
            symbol: data.symbol.trim().toUpperCase(),
            text: data.conclusion,
          };
    }
    case "write_view": {
      const { data } = DECIDED[name].safeParse(input);
      return data === undefined
        ? null
        : {
            kind: "view",
            name: riskKey(data.name),
            title: data.title,
            dropped: data.status === "dropped",
            text: data.claim,
          };
    }
    case "open_question": {
      const { data } = DECIDED[name].safeParse(input);
      return data === undefined
        ? null
        : { kind: "questionOpened", text: data.question };
    }
    case "close_question": {
      const { data } = DECIDED[name].safeParse(input);
      return data === undefined
        ? null
        : { kind: "questionClosed", text: data.answer };
    }
    case "write_cash_view": {
      const { data } = DECIDED[name].safeParse(input);
      return data === undefined ? null : { kind: "cash", text: data.view };
    }
    case "write_screen": {
      const { data } = DECIDED[name].safeParse(input);
      return data === undefined ? null : { kind: "screen", text: data.reason };
    }
    case "write_summary": {
      const { data } = DECIDED[name].safeParse(input);
      return data === undefined ? null : { kind: "summary", text: data.text };
    }
    case "place_order": {
      const { data } = DECIDED[name].safeParse(input);
      return data === undefined
        ? null
        : { kind: "order", ...data, symbol: data.symbol.trim().toUpperCase() };
    }
    case "cancel_order": {
      const { data } = DECIDED[name].safeParse(input);
      return data === undefined ? null : { kind: "cancel", text: data.reason };
    }
    default:
      return null;
  }
}

/** The sub-agents that the entries of a transcript started. */
export function startedSubagents(
  entries: readonly TranscriptEntry[],
): StartedSubagent[] {
  return entries.flatMap((entry) => {
    const subagent = entry.kind === "tool_use" ? subagentOf(entry) : null;
    return subagent === null ? [] : [subagent];
  });
}

/** The entries that `workItems` reads, with what they need and no more: a transcript is mostly the results of tool calls, which no moment shows. */
export function feedEntries(
  entries: readonly TranscriptEntry[],
): TranscriptEntry[] {
  return entries.flatMap((entry): TranscriptEntry[] => {
    switch (entry.kind) {
      case "text":
      case "thinking":
        return entry.text.trim() === "" ? [] : [entry];
      case "tool_use":
        return asServerCall(entry.name, entry.input).name in DECIDED ||
          entry.name === "SendMessage" ||
          subagentOf(entry) !== null
          ? [entry]
          : [];
      case "tool_result":
        return [{ ...entry, content: "" }];
      default:
        return [];
    }
  });
}

/**
 * The moments of the transcripts of one session, oldest first: what the
 * manager and its sub-agents thought and wrote, each sub-agent that the
 * manager sent, each message that set one to work again, and what it settled. A judgement or an order is a moment
 * only once the server took it.
 */
export function workItems(
  manager: FeedTranscript,
  helpers: readonly {
    subagent: StartedSubagent;
    transcript: FeedTranscript;
  }[],
): WorkItem[] {
  const taken = new Set(
    manager.entries.flatMap((entry) =>
      entry.kind === "tool_result" && !entry.isError ? [entry.toolUseId] : [],
    ),
  );
  const momentsOf = (
    { entries, ids }: FeedTranscript,
    subagent: StartedSubagent | null,
  ) =>
    entries.flatMap((entry, index): WorkItem[] => {
      const base = { id: ids[index], at: Date.parse(entry.at) };
      if (entry.kind === "text" || entry.kind === "thinking") {
        const text = entry.text.trim();
        return text === "" ? [] : [{ ...base, kind: "words", text, subagent }];
      }
      if (entry.kind !== "tool_use" || subagent !== null) return [];
      const sent = subagentOf(entry);
      if (sent !== null) return [{ ...base, kind: "sent", subagent: sent }];
      if (entry.name === "SendMessage") {
        const { data } = messageInput.safeParse(entry.input);
        return data === undefined || !taken.has(entry.id)
          ? []
          : [{ ...base, kind: "askedAgain", text: data.message }];
      }
      const decision = taken.has(entry.id) ? decisionOf(entry) : null;
      return decision === null ? [] : [{ ...base, kind: "decided", decision }];
    });
  return [
    ...momentsOf(manager, null),
    ...helpers.flatMap(({ subagent, transcript }) =>
      momentsOf(transcript, subagent),
    ),
  ].sort((a, b) => a.at - b.at);
}

/** The chat of a session: its message log and its work in one order. The runner also logs the manager's last words of a turn as a note, so a note that repeats words of the work is left out. */
export function chatItems(
  lines: readonly { line: MessageLogLine; happenedAt: number }[],
  work: readonly WorkItem[],
): ChatItem[] {
  const said = new Set(
    work.flatMap((item) =>
      item.kind === "words" && item.subagent === null ? [item.text] : [],
    ),
  );
  return [
    ...lines
      .filter(({ line }) => line.kind !== "note" || !said.has(line.body.trim()))
      .map(({ line, happenedAt }) => ({
        id: line.id,
        happenedAt,
        line,
        work: null,
      })),
    ...work.map((item) => ({
      id: item.id,
      happenedAt: item.at,
      line: null,
      work: item,
    })),
  ].sort((a, b) => a.happenedAt - b.happenedAt);
}
