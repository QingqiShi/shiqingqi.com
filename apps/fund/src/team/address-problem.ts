import { colleagueLine, type Roster, type TeamAgent } from "./roster.ts";

/** What an agent is told when it addresses a colleague who was dismissed. */
export function noLongerWithFund(agent: Pick<TeamAgent, "name">): string {
  return `The ${agent.name} is no longer with the fund.`;
}

/**
 * Why an agent cannot address `ids`, checked against the team now; undefined
 * when every id is a colleague on the team. A tool lists the colleagues of
 * the start of its turn, and a hire or a dismissal can change them since.
 */
export function addressProblem(
  roster: Roster,
  from: string,
  ids: readonly string[],
): string | undefined {
  const gone = ids.flatMap((id) => {
    const agent = roster.find(id);
    return agent !== undefined && roster.gone(id)
      ? [noLongerWithFund(agent)]
      : [];
  });
  if (gone.length > 0) return gone.join(" ");
  const unknown = ids.filter((id) => id === from || !roster.has(id));
  if (unknown.length === 0) return undefined;
  const colleagues = roster.agents.filter((agent) => agent.id !== from);
  return `There is no colleague with the id ${unknown.join(", ")}. Your colleagues: ${colleagues.map(colleagueLine).join("; ")}.`;
}
