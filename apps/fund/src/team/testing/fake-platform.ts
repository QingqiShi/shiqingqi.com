import { z } from "zod";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import { PlatformClient, type PlatformAnswer } from "../platform-client.ts";
import type { RecordLine } from "../unheard.ts";

export const DATE = "2026-11-27";
export const MEETING = "meeting-1";

const addSchema = z.object({
  kind: z.string(),
  body: z.string(),
  toSeats: z.array(z.string()),
  toEveryone: z.boolean(),
});
const ordersInputSchema = z.object({
  status: z.array(z.string()).optional(),
  meetingId: z.string().optional(),
});

interface Order {
  id: string;
  /** The session that proposed it; this one when not given. */
  meetingId?: string;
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
  unsolved: z.array(z.object({ seatId: z.string(), reason: z.string() })),
});

/** The platform's answers that the team's tests need, kept in memory. */
export class FakePlatform extends PlatformClient {
  entries: RecordLine[] = [];
  orders: Order[] = [];
  status: "refuse" | "throw" = "throw";
  closed: z.infer<typeof closeSchema> | undefined;
  interruptNote: string | undefined;

  constructor() {
    super("http://platform.invalid", "not-a-secret");
    this.meetingId = MEETING;
  }

  override once(): Promise<PlatformAnswer> {
    return Promise.resolve({ ok: true, body: {} });
  }

  override call(
    tool: RunnerToolName,
    input: unknown,
    seatId: string,
  ): Promise<PlatformAnswer> {
    const ok = (body: unknown) => Promise.resolve({ ok: true as const, body });
    if (tool === "read_record") {
      return ok({
        meeting: { id: MEETING, date: DATE, key: DATE },
        entries: this.entries,
      });
    }
    if (tool === "add_to_record") {
      const position = this.entries.length + 1;
      this.entries.push({ position, seat: seatId, ...addSchema.parse(input) });
      return ok({ position });
    }
    if (tool === "get_orders") {
      const { status, meetingId } = ordersInputSchema.parse(input);
      return ok({
        orders: this.orders
          .map((order) => ({ meetingId: MEETING, ...order }))
          .filter(
            (order) =>
              (status === undefined || status.includes(order.status)) &&
              (meetingId === undefined || order.meetingId === meetingId),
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
        order.signedBy = seatId;
      }
      return ok({ id: orderId });
    }
    if (tool === "dismiss_analyst") {
      const { analyst } = z.object({ analyst: z.string() }).parse(input);
      return ok({ seat: { id: analyst, name: analyst } });
    }
    if (tool === "cancel_order") {
      const { orderId } = z.object({ orderId: z.string() }).parse(input);
      const order = this.orders.find(({ id }) => id === orderId);
      if (order !== undefined) order.status = "withdrawn";
      return ok({ id: orderId });
    }
    if (tool === "close_meeting") {
      this.closed = closeSchema.parse(input);
      return ok({ live: [], waiting: [], vetoed: [], cancelled: [] });
    }
    if (tool === "interrupt_meeting") {
      this.interruptNote = z.object({ note: z.string() }).parse(input).note;
      return ok({ id: MEETING, date: DATE, status: "interrupted" });
    }
    if (tool === "get_status" && this.status === "refuse") {
      return Promise.resolve({
        ok: false,
        status: 409,
        body: { error: { code: "busy", message: "Not now." } },
      });
    }
    return Promise.reject(new Error(`The platform does not answer ${tool}.`));
  }
}
