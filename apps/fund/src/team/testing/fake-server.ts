import { z } from "zod";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import type { SessionChecks } from "../finish-day.ts";
import { ServerClient, type ServerAnswer } from "../server-client.ts";
import type { MessageLogLine } from "../undelivered.ts";

export const DATE = "2026-11-27";
export const TEAM_SESSION = "team-session-1";

const addSchema = z.object({
  kind: z.string(),
  body: z.string(),
  toAgents: z.array(z.string()),
  toEveryone: z.boolean(),
});
const ordersInputSchema = z.object({
  status: z.array(z.string()).optional(),
  teamSessionId: z.string().optional(),
});

interface Order {
  id: string;
  /** The team session that proposed the order. Defaults to this one. */
  teamSessionId?: string;
  status: string;
  signedBy: string | null;
  symbol?: string;
  side?: string;
  quantity?: number;
  limitPrice?: number;
}

const proposeSchema = z.object({
  symbol: z.string(),
  side: z.string(),
  quantity: z.number(),
  limitPrice: z.number(),
});
const closeSchema = z.object({
  minutes: z.string().nullable(),
  unsolved: z.array(z.object({ agentId: z.string(), reason: z.string() })),
});

/** A server that keeps in memory the answers the team's tests need. */
export class FakeServer extends ServerClient {
  entries: MessageLogLine[] = [];
  orders: Order[] = [];
  status: "deny" | "throw" = "throw";
  closed: z.infer<typeof closeSchema> | undefined;
  interruptNote: string | undefined;
  /** The answer of `session_checks`; by default every check passes. */
  checks: SessionChecks = {
    idealPortfolio: true,
    differencesResolved: true,
    cash: { pct: 5, asOfClose: null, needsView: false, viewCheckOn: null },
  };

  constructor() {
    super("http://server.invalid", "not-a-secret");
    this.teamSessionId = TEAM_SESSION;
  }

  override once(): Promise<ServerAnswer> {
    return Promise.resolve({ ok: true, body: {} });
  }

  override call(
    tool: RunnerToolName,
    input: unknown,
    agentId: string,
  ): Promise<ServerAnswer> {
    const ok = (body: unknown) => Promise.resolve({ ok: true as const, body });
    if (tool === "read_message_log") {
      return ok({
        teamSession: { id: TEAM_SESSION, date: DATE, key: DATE },
        entries: this.entries,
      });
    }
    if (tool === "add_to_message_log") {
      const position = this.entries.length + 1;
      this.entries.push({
        position,
        agent: agentId,
        ...addSchema.parse(input),
      });
      return ok({ position });
    }
    if (tool === "get_orders") {
      const { status, teamSessionId } = ordersInputSchema.parse(input);
      return ok({
        orders: this.orders
          .map((order) => ({ teamSessionId: TEAM_SESSION, ...order }))
          .filter(
            (order) =>
              (status === undefined || status.includes(order.status)) &&
              (teamSessionId === undefined ||
                order.teamSessionId === teamSessionId),
          ),
      });
    }
    if (tool === "propose_order") {
      const id = `o${String(this.orders.length + 1)}`;
      this.orders.push({
        id,
        status: "proposed",
        signedBy: null,
        ...proposeSchema.parse(input),
      });
      return ok({ id });
    }
    if (tool === "sign_off") {
      const { orderId, verdict } = z
        .object({ orderId: z.string(), verdict: z.string() })
        .parse(input);
      const order = this.orders.find(({ id }) => id === orderId);
      if (order !== undefined) {
        order.status = verdict === "veto" ? "vetoed" : "open";
        order.signedBy = agentId;
      }
      return ok({ id: orderId });
    }
    if (tool === "dismiss_analyst") {
      const { analyst } = z.object({ analyst: z.string() }).parse(input);
      return ok({ agent: { id: analyst, name: analyst } });
    }
    if (tool === "cancel_order") {
      const { orderId } = z.object({ orderId: z.string() }).parse(input);
      const order = this.orders.find(({ id }) => id === orderId);
      if (order !== undefined) order.status = "withdrawn";
      return ok({ id: orderId });
    }
    if (tool === "session_checks") return ok(this.checks);
    if (tool === "close_team_session") {
      this.closed = closeSchema.parse(input);
      return ok({ live: [], waiting: [], vetoed: [], cancelled: [] });
    }
    if (tool === "interrupt_team_session") {
      this.interruptNote = z.object({ note: z.string() }).parse(input).note;
      return ok({ id: TEAM_SESSION, date: DATE, status: "interrupted" });
    }
    if (tool === "get_status" && this.status === "deny") {
      return Promise.resolve({
        ok: false,
        status: 409,
        body: { error: { code: "busy", message: "Not now." } },
      });
    }
    return Promise.reject(new Error(`The server does not answer ${tool}.`));
  }
}
