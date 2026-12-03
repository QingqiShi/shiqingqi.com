import { colleagueLine, type Roster, type TeamSeat } from "./roster.ts";

/** What a seat is told when it addresses a colleague who was let go. */
export function noLongerWithFund(seat: Pick<TeamSeat, "name">): string {
  return `The ${seat.name} is no longer with the fund.`;
}

/**
 * Why a seat cannot address `ids`, checked against the team now; undefined
 * when every id is a colleague on the team. A tool lists the colleagues of
 * the start of its turn, and a hire or a dismissal can change them since.
 */
export function addressProblem(
  roster: Roster,
  from: string,
  ids: readonly string[],
): string | undefined {
  const gone = ids.flatMap((id) => {
    const seat = roster.find(id);
    return seat !== undefined && roster.gone(id)
      ? [noLongerWithFund(seat)]
      : [];
  });
  if (gone.length > 0) return gone.join(" ");
  const unknown = ids.filter((id) => id === from || !roster.has(id));
  if (unknown.length === 0) return undefined;
  const colleagues = roster.seats.filter((seat) => seat.id !== from);
  return `There is no colleague with the id ${unknown.join(", ")}. Your colleagues: ${colleagues.map(colleagueLine).join("; ")}.`;
}
