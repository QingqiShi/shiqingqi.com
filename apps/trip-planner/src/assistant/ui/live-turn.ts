import type {
  AttachmentChip,
  StreamLine,
  TranscriptItem,
} from "#src/assistant/assistant-api.ts";

/** The turn that streams now: what the user sent, and what came back so far. */
export interface LiveTurn {
  member: string;
  attachments: AttachmentChip[];
  items: TranscriptItem[];
  /** The conversation that the turn went to, once the stream says it. */
  conversation: { id: string; startedAt: string; turnId: string } | null;
  /** The web addresses of the research lists of this turn. */
  links: string[];
}

function withLine(turn: LiveTurn, line: StreamLine): LiveTurn {
  const items = [...turn.items];
  switch (line.type) {
    case "started":
      return {
        ...turn,
        conversation: {
          id: line.conversationId,
          startedAt: new Date().toISOString(),
          turnId: line.turnId,
        },
      };
    case "text": {
      const last = items.at(-1);
      if (last?.type === "assistant") {
        items[items.length - 1] = { ...last, text: last.text + line.text };
      } else {
        items.push({
          type: "assistant",
          key: `live:text:${String(items.length)}`,
          text: line.text,
        });
      }
      return { ...turn, items };
    }
    // The item keeps the texts before and after the call apart. It draws
    // nothing: most calls end within a moment, so a line for each would only
    // flicker, and the prompt already says "Answering…" for the whole turn.
    case "tool": {
      const key = `live:tool:${line.toolCallId}`;
      if (line.state === "end") {
        return {
          ...turn,
          items: items.map((item) =>
            item.key === key && item.type === "tool"
              ? { ...item, running: false }
              : item,
          ),
        };
      }
      items.push({ type: "tool", key, tool: line.tool, running: true });
      return { ...turn, items };
    }
    case "worked":
      if (!items.some((item) => item.type === "worked")) {
        items.push({ type: "worked", key: "live:worked" });
      }
      return { ...turn, items };
    case "research":
      return { ...turn, links: [...turn.links, ...line.urls] };
    case "attachments":
      return {
        ...turn,
        attachments: turn.attachments.map((chip) => ({
          ...chip,
          state: line.status,
        })),
      };
    case "cards":
      items.push({
        type: "cards",
        key: `live:cards:${line.changeId}`,
        changeId: line.changeId,
        cards: line.cards.map((card) => ({ ...card, actions: {} })),
      });
      return { ...turn, items };
    case "change":
      items.push({
        type: "change",
        key: `live:change:${line.changeId}`,
        changeId: line.changeId,
        kind: line.kind,
        status: line.kind === "applied" ? "applied" : "pending",
        summary: line.summary,
        dayIds: line.dayIds,
        canUndo: line.kind === "applied",
        ...(line.fromFile !== undefined && { fromFile: line.fromFile }),
      });
      return { ...turn, items };
    case "question":
      items.push({
        type: "question",
        key: `live:question:${String(items.length)}`,
        question: line.question,
        options: line.options,
      });
      return { ...turn, items };
    case "remembered":
      items.push({
        type: "remembered",
        key: `live:remembered:${String(items.length)}`,
        scope: line.scope,
        path: line.path,
        action: line.action,
        ...(line.text !== undefined && { text: line.text }),
      });
      return { ...turn, items };
    case "trip": {
      const { type: _type, ...made } = line;
      items.push({ type: "trip", key: `live:trip:${made.tripId}`, ...made });
      return { ...turn, items };
    }
    case "done":
      return turn;
  }
}

/** A streaming turn, and the turn after one more line of its stream. */
export const liveTurn = { withLine };
