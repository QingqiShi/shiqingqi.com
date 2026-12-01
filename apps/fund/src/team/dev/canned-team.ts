import { analystSeat, fixedSeat, type TeamSeat } from "../roster.ts";
import { signOffRequest, signOffResult } from "../run-meeting.ts";

export const SIGN_OFF = signOffRequest([]).split("\n\n")[0];
export const SIGN_OFF_RESULT = signOffResult([]).split("\n\n")[0];

/** The seats that the canned days give a part. */
export const pm = fixedSeat("pm");
export const risk = fixedSeat("risk");

/** An analyst that the chair hires on the first day, with the id the platform makes of the name. */
function hire(id: string, name: string, mark: string): TeamSeat {
  return analystSeat({
    id,
    name,
    brief: `[${mark}] A made-up brief for the canned days.`,
  });
}

export const ideaAnalyst = hire("analyst-tech", "Tech Analyst", "brief-tech");
export const otherAnalyst = hire(
  "analyst-health-care",
  "Health Care Analyst",
  "brief-health",
);
export const againstAnalyst = hire(
  "analyst-financials",
  "Financials Analyst",
  "brief-fin",
);
/** Refused on the first day, when the team is full, and hired on the second, after an analyst is let go. */
export const industrials = hire(
  "analyst-industrials",
  "Industrials Analyst",
  "brief-ind",
);
export const reminded = hire(
  "analyst-energy",
  "Energy Analyst",
  "brief-energy",
);
export const consumer = hire(
  "analyst-consumer",
  "Consumer Analyst",
  "brief-cons",
);
/** Hired on the first day and let go on the second; nothing else. */
export const leaver = hire(
  "analyst-utilities",
  "Utilities Analyst",
  "brief-util",
);

/** The analysts the chair hires on the first day, in that order: as many as the team carries. */
export const HIRES: readonly TeamSeat[] = [
  ideaAnalyst,
  otherAnalyst,
  againstAnalyst,
  reminded,
  consumer,
  leaver,
];
/** The hires that the chair makes on the first day before a failure of the program cuts the run off. */
export const BEFORE_CUT: readonly TeamSeat[] = HIRES.slice(0, 3);
/** The team after the second day: everyone but the analyst let go. */
export const TEAM_AFTER: readonly TeamSeat[] = [
  pm,
  risk,
  ...HIRES.filter((seat) => seat.id !== leaver.id),
  industrials,
];
/** The seats that start their day at the open of a run: the first day opens with no analysts. */
export function atOpen(day: number): readonly TeamSeat[] {
  if (day === 0) return [pm, risk];
  if (day === 1) return [pm, risk, ...HIRES];
  return TEAM_AFTER;
}
/** Every seat the canned days ever have. */
export const CANNED_TEAM: readonly TeamSeat[] = [
  pm,
  risk,
  ...HIRES,
  industrials,
];
export const nameOf = (id: string): string =>
  CANNED_TEAM.find((seat) => seat.id === id)?.name ?? id;
export const DISMISS_REASON = "[reason-util] Utilities are folded into energy.";

/** The runs of the canned days: the first day and the third each take two, the first cut off. */
export const RUN = {
  day1Cut: 0,
  day1Resume: 1,
  day2: 2,
  day3Cut: 3,
  day3Resume: 4,
} as const;

export const keptFile = "notes/kept.md";
/** What every hire keeps in its own folder after the first day resumes. */
export const firstDayFile = "notes/first-day.md";
export const firstDayText = (seat: Pick<TeamSeat, "name">): string =>
  `[canned] first-day notes of the ${seat.name}`;
/** What the analyst who is let go keeps in its own folder on the first day. */
export const leaverFile = "notes/utilities.md";
export const leaverText = "[canned] utilities notes";
/** What the analyst who is let go writes in its own folder in the turn that runs across its dismissal. */
export const handoverFile = "notes/handover.md";
export const handoverText = "[canned] handover notes";
export const keptText = "[canned] a memo kept in my own folder";
export const reminder = "[canned] check the energy filings";
/** A reminder for the analyst who is let go, due after it left. */
export const leaverReminder = "[canned] check the utility filings";
/** What the chair writes on the second day into a file that the owner set back in the same hour. */
export const unawareEdit = "[canned] an edit that did not know";
