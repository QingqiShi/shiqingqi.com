import { analystAgent, fixedAgent, type TeamAgent } from "../roster.ts";
import { signOffRequest, signOffResult } from "../run-team-session.ts";

export const SIGN_OFF = signOffRequest([]).split("\n\n")[0];
export const SIGN_OFF_RESULT = signOffResult([]).split("\n\n")[0];

/** The agents that have a part in the scripted days. */
export const pm = fixedAgent("pm");
export const risk = fixedAgent("risk");

/** An analyst that the PM hires on the first day. The id is the one the server makes from the name. */
function hire(id: string, name: string, mark: string): TeamAgent {
  return analystAgent({
    id,
    name,
    brief: `[${mark}] A made-up brief for the scripted days.`,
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
/** Denied on the first day, when the team is full, and hired on the second, after an analyst is dismissed. */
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
/** Hired on the first day and dismissed on the second; nothing else. */
export const leaver = hire(
  "analyst-utilities",
  "Utilities Analyst",
  "brief-util",
);

/** The analysts the PM hires on the first day, in that order: as many as the team can have. */
export const HIRES: readonly TeamAgent[] = [
  ideaAnalyst,
  otherAnalyst,
  againstAnalyst,
  reminded,
  consumer,
  leaver,
];
/** The hires that the PM makes on the first day before the scripted stop interrupts the runner process. */
export const BEFORE_CUT: readonly TeamAgent[] = HIRES.slice(0, 3);
/** The team after the second day: everyone but the dismissed analyst. */
export const TEAM_AFTER: readonly TeamAgent[] = [
  pm,
  risk,
  ...HIRES.filter((agent) => agent.id !== leaver.id),
  industrials,
];
/** Every agent the scripted days ever have. */
export const SCRIPTED_TEAM: readonly TeamAgent[] = [
  pm,
  risk,
  ...HIRES,
  industrials,
];
export const nameOf = (id: string): string =>
  SCRIPTED_TEAM.find((agent) => agent.id === id)?.name ?? id;
export const DISMISS_REASON = "[reason-util] Utilities are folded into energy.";

/** The runner processes of the scripted days. The first and third days each take two, and the first of the two is interrupted. */
export const PROCESS = {
  day1Cut: 0,
  day1Resume: 1,
  day2: 2,
  day3Cut: 3,
  day3Resume: 4,
} as const;

export const syncedFile = "notes/kept.md";
/** What every hire keeps in its own folder after the first day resumes. */
export const firstDayFile = "notes/first-day.md";
export const firstDayText = (agent: Pick<TeamAgent, "name">): string =>
  `[scripted] first-day notes of the ${agent.name}`;
/** What the analyst who is dismissed keeps in its own folder on the first day. */
export const leaverFile = "notes/utilities.md";
export const leaverText = "[scripted] utilities notes";
/** What the analyst who is dismissed writes in its own folder in the turn that is running when it is dismissed. */
export const handoverFile = "notes/handover.md";
export const handoverText = "[scripted] handover notes";
export const syncedText = "[scripted] a memo kept in my own folder";
export const reminder = "[scripted] check the energy filings";
/** A reminder for the analyst who is dismissed, due after it left. */
export const leaverReminder = "[scripted] check the utility filings";
/** What the PM writes on the second day into a file that the user set back in the same hour. */
export const unawareEdit = "[scripted] an edit that did not know";
