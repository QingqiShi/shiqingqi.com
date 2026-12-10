import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { agents } from "../fund-schema.ts";
import { appendToMessageLog } from "../message-log/append-to-message-log.ts";
import { MAX_ANALYSTS } from "../runner/runner-tool-inputs.ts";
import { ServerError, requireText } from "../server-error.ts";
import { lockOpenTeamSession } from "../team-sessions/lock-team-session.ts";
import type { Agent } from "../types.ts";
import { analystId } from "./analyst-id.ts";
import { noLongerWithFund } from "./load-team.ts";
import { requireRole } from "./require-role.ts";

/**
 * The portfolio manager hires an analyst: a new agent whose id the server
 * makes from the name, and whose brief the portfolio manager wrote. The hire
 * is logged as an entry in the team session's message log: kind `hired`,
 * from the portfolio manager to the analyst, with the brief as its body. The
 * team can have `MAX_ANALYSTS` analysts at most; dismissing one makes room.
 */
export async function hireAnalyst(
  db: FundDb,
  {
    pm,
    teamSessionId,
    name,
    brief,
    now = new Date(),
  }: {
    pm: Pick<Agent, "id" | "role">;
    teamSessionId: string;
    name: string;
    brief: string;
    now?: Date;
  },
): Promise<{ agent: Pick<Agent, "id" | "role" | "name" | "brief"> }> {
  requireRole(pm, "pm", "hire an analyst");
  const given = requireText(name, "name");
  if (/[\r\n]/.test(given)) {
    throw new ServerError(
      400,
      "invalid_name",
      "Put the analyst's name on one line.",
    );
  }
  const text = requireText(brief, "brief");
  return runTransaction(db, async (tx) => {
    await lockOpenTeamSession(tx, teamSessionId);
    const all = await tx
      .select({
        id: agents.id,
        role: agents.role,
        dismissedAt: agents.dismissedAt,
      })
      .from(agents);
    const onTeam = all.filter(
      (row) => row.role === "analyst" && row.dismissedAt === null,
    );
    if (onTeam.length >= MAX_ANALYSTS) {
      throw new ServerError(
        409,
        "team_full",
        `The team already has ${String(MAX_ANALYSTS)} analysts, the most the team can have. Dismiss one before you hire another.`,
      );
    }
    const taken = new Set(all.map((row) => row.id));
    const agent = {
      id: analystId(given, taken),
      role: "analyst",
      name: given,
      brief: text,
    };
    await tx
      .insert(agents)
      .values({ ...agent, createdAt: now, updatedAt: now });
    await appendToMessageLog(tx, teamSessionId, {
      agent: pm.id,
      kind: "hired",
      toAgents: [agent.id],
      body: text,
    });
    return { agent };
  });
}

/**
 * The portfolio manager dismisses an analyst at once. Nothing the analyst
 * made is deleted: the agent keeps its row, with `dismissedAt` set, and its
 * files, entries and orders stay. The dismissal is logged as an entry in the
 * team session's message log: kind `dismissed`, with the reason as its body.
 */
export async function dismissAnalyst(
  db: FundDb,
  {
    pm,
    teamSessionId,
    analyst,
    reason,
    now = new Date(),
  }: {
    pm: Pick<Agent, "id" | "role">;
    teamSessionId: string;
    analyst: string;
    reason: string;
    now?: Date;
  },
): Promise<{ agent: Pick<Agent, "id" | "name"> }> {
  requireRole(pm, "pm", "dismiss an analyst");
  const text = requireText(reason, "reason");
  return runTransaction(db, async (tx) => {
    await lockOpenTeamSession(tx, teamSessionId);
    const agent = (
      await tx
        .select()
        .from(agents)
        .where(and(eq(agents.id, analyst.trim()), eq(agents.role, "analyst")))
        .for("update")
    ).at(0);
    if (agent === undefined) {
      const onTeam = (
        await tx.select().from(agents).where(eq(agents.role, "analyst"))
      ).filter((row) => row.dismissedAt === null);
      throw new ServerError(
        404,
        "unknown_agent",
        onTeam.length === 0
          ? `There is no analyst with the id ${analyst}, and the team has no analysts.`
          : `There is no analyst with the id ${analyst}. The analysts on the team: ${onTeam.map((row) => `${row.id} (${row.name})`).join(", ")}.`,
      );
    }
    if (agent.dismissedAt !== null) {
      throw new ServerError(
        409,
        "agent_dismissed",
        noLongerWithFund(agent.name),
      );
    }
    await tx
      .update(agents)
      .set({ dismissedAt: now, updatedAt: now })
      .where(eq(agents.id, agent.id));
    await appendToMessageLog(tx, teamSessionId, {
      agent: pm.id,
      kind: "dismissed",
      toAgents: [agent.id],
      body: text,
    });
    return { agent: { id: agent.id, name: agent.name } };
  });
}
