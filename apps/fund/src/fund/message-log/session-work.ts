import { and, asc, eq, gt } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  teamSessions,
  messageLogEntries,
  reminders,
  agents,
} from "../fund-schema.ts";
import { REMINDER_CANCELLED } from "../reminders/cancel-reminder.ts";
import { agentStatus } from "../trading/agent-status.ts";
import { getOrders } from "../trading/get-orders.ts";
import type { Order } from "../types.ts";

/** An order as the agents read it, with its status as `agentStatus` names it. */
export interface WorkOrder {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  quantity: number;
  limitPrice: number;
  status: string;
}

/** What the book shows one agent did in one session. */
export interface SessionWork {
  /** The orders the agent proposed in the session, with their current status. */
  proposed: WorkOrder[];
  /** Orders from earlier sessions that the agent cancelled or withdrew in the session, with their current status. */
  cancelled: WorkOrder[];
  /** The orders the agent signed off in the session, with the decision. */
  signedOff: (WorkOrder & { verdict: "approve" | "veto" })[];
  /** The reminders the agent set in the session, with their current status. */
  remindersSet: {
    id: string;
    agent: string;
    dueOn: string;
    body: string;
    status: "pending" | "cancelled";
  }[];
  /** The bodies of the message log entries for the reminders the agent cancelled in the session. Each gives the reminder and the reason. */
  remindersCancelled: string[];
}

const workOrder = ({
  id,
  symbol,
  side,
  quantity,
  limitPrice,
  status,
}: Omit<WorkOrder, "status"> & { status: Order["status"] }): WorkOrder => ({
  id,
  symbol,
  side,
  quantity,
  limitPrice,
  status: agentStatus(status),
});

/**
 * Orders from earlier sessions that the PM cancelled in the session
 * `teamSessionId`, and proposals from earlier sessions that it withdrew in
 * it. Only one session runs at a time, so a proposal counts as withdrawn in
 * this session when it was withdrawn between this session's start and the
 * next session's start.
 */
async function cancelledFromEarlier(
  db: FundDb,
  teamSessionId: string,
  now: Date,
): Promise<WorkOrder[]> {
  const [teamSession] = await db
    .select({ openedAt: teamSessions.openedAt })
    .from(teamSessions)
    .where(eq(teamSessions.id, teamSessionId));
  const next = (
    await db
      .select({ openedAt: teamSessions.openedAt })
      .from(teamSessions)
      .where(gt(teamSessions.openedAt, teamSession.openedAt))
      .orderBy(asc(teamSessions.openedAt))
      .limit(1)
  ).at(0);
  const orders = [
    ...(await getOrders(db, { cancelledIn: teamSessionId }, { now })),
    ...(await getOrders(
      db,
      {
        withdrawnBetween: {
          from: teamSession.openedAt,
          before: next?.openedAt,
        },
      },
      { now },
    )),
  ];
  return orders
    .filter((order) => order.teamSessionId !== teamSessionId)
    .map(workOrder);
}

/**
 * What the book shows `agentId` did in the session `teamSessionId`, for an
 * agent whose agent session is resumed and who does not remember it. Only the
 * portfolio manager proposes orders. Each order's quantity and price are in
 * the share units of `now` (`getOrders`).
 */
export async function sessionWork(
  db: FundDb,
  {
    teamSessionId,
    agentId,
    now,
  }: { teamSessionId: string; agentId: string; now: Date },
): Promise<SessionWork> {
  const role = (
    await db
      .select({ role: agents.role })
      .from(agents)
      .where(eq(agents.id, agentId))
  ).at(0)?.role;
  const proposed =
    role === "pm"
      ? (await getOrders(db, { teamSessionId }, { now })).map(workOrder)
      : [];
  const cancelled =
    role === "pm" ? await cancelledFromEarlier(db, teamSessionId, now) : [];
  const signedOff = (
    await getOrders(db, { ofTeamSession: teamSessionId }, { now })
  )
    .filter(
      (order) => order.signedBy === agentId && order.signoffVerdict !== null,
    )
    .map((order) => ({
      ...workOrder(order),
      verdict: order.signoffVerdict ?? "approve",
    }));
  const remindersSet = await db
    .select({
      id: reminders.id,
      agent: reminders.agent,
      dueOn: reminders.dueOn,
      body: reminders.body,
      status: reminders.status,
    })
    .from(reminders)
    .where(
      and(
        eq(reminders.createdBy, agentId),
        eq(reminders.createdInTeamSessionId, teamSessionId),
      ),
    )
    .orderBy(reminders.createdAt);
  const remindersCancelled = (
    await db
      .select({ body: messageLogEntries.body })
      .from(messageLogEntries)
      .where(
        and(
          eq(messageLogEntries.teamSessionId, teamSessionId),
          eq(messageLogEntries.agent, agentId),
          eq(messageLogEntries.kind, REMINDER_CANCELLED),
        ),
      )
      .orderBy(messageLogEntries.position)
  ).map((entry) => entry.body);
  return { proposed, cancelled, signedOff, remindersSet, remindersCancelled };
}
