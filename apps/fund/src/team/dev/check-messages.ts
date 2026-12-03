import { FLOOR_LINE, NO_MEETING } from "../meeting-rules.ts";
import { MESSAGES_HEADING, UNHEARD_HEADING } from "../unheard.ts";
import {
  consumer,
  ideaAnalyst,
  otherAnalyst,
  pm,
  risk,
  SIGN_OFF,
  SIGN_OFF_RESULT,
} from "./canned-team.ts";
import {
  opensRun,
  overlap,
  textOf,
  turnsOf,
  type Received,
} from "./check-record.ts";
import { count, type Checks } from "./checks.ts";

/**
 * The checks of the third canned day's first run, in which the seats work
 * by message: who starts on what, a message to a busy colleague, a reply
 * while the sender works, and the stop on a failure of the program.
 */
export function checkMessages({
  cut,
  date,
  files,
  answers,
  stoppedAt,
  checks,
}: {
  cut: readonly Received[];
  date: string;
  /** The team's folder. */
  files: string;
  answers: ReadonlyMap<string, string>;
  /** When the failure stopped the run, by the harness's clock. */
  stoppedAt: number | undefined;
  checks: Checks;
}): void {
  const pmOpening = turnsOf(cut, pm.id).at(0);
  const tech = turnsOf(cut, ideaAnalyst.id).at(0);
  const health = turnsOf(cut, otherAnalyst.id).at(0);
  checks.check(
    "1. two seats that each got a message work at the same time",
    tech !== undefined &&
      health !== undefined &&
      tech.prompt.includes("[msg-pm-tech]") &&
      health.prompt.includes("[msg-pm-health]") &&
      overlap(tech, health),
  );
  checks.check(
    "2. a message to an idle colleague starts its turn before the sender's turn ends",
    tech !== undefined &&
      pmOpening !== undefined &&
      tech.start >= Number(answers.get("pm-sent-tech-at") ?? Infinity) - 50 &&
      tech.start < (pmOpening.end ?? Infinity),
  );
  const startedBy = (key: string, mark: string) => {
    const parts = (answers.get(key) ?? "").split("\n\n");
    return (
      opensRun(answers.get(key) ?? "", date, files) &&
      parts[2] === MESSAGES_HEADING &&
      (parts[3] ?? "").includes(`[${mark}]`)
    );
  };
  checks.check(
    "5. a seat other than the chair starts when a message arrives for it: its first message is the date and time, the playbook line and the message",
    startedBy("risk-first-prompt", "msg-pm-risk") &&
      startedBy("consumer-first", "msg-pm-cons"),
    `${answers.get("risk-first-prompt") ?? ""} | ${answers.get("consumer-first") ?? ""}`,
  );
  for (const [seat, mark, name] of [
    [risk, "msg-pm-risk-2", "one that goes on calling tools"],
    [consumer, "msg-pm-cons-2", "one that calls nothing more"],
  ] as const) {
    const [first, second] = turnsOf(cut, seat.id);
    checks.check(
      `3. a busy colleague is shown a second message in a new turn right after, ${name}`,
      turnsOf(cut, seat.id).length === 2 &&
        !textOf(first).includes(`[${mark}]`) &&
        second.prompt.includes(`${MESSAGES_HEADING}\n\n`) &&
        second.prompt.includes(`[${mark}]`) &&
        second.start >= (first.end ?? Infinity),
    );
  }
  checks.check(
    "4. the sender, still in its turn, is shown neither the message that came back nor the reports in a tool answer",
    (pmOpening?.answers ?? []).length > 0 &&
      (pmOpening?.answers ?? []).every(
        (text) => !/\[(?:msg-tech-pm|report-[a-z0-9-]+)\]/.test(text),
      ),
  );
  checks.check(
    "9. outside a meeting the hand tools are refused",
    count(answers.get("hands-outside") ?? "", NO_MEETING) === 2,
    answers.get("hands-outside"),
  );
  checks.check(
    "13. a run cut off by a failure of the program stops every session: no turn starts after it, every turn ends, the chair's included",
    stoppedAt !== undefined &&
      cut.every((turn) => turn.end !== undefined && turn.start <= stoppedAt) &&
      pmOpening?.failed === true &&
      health?.failed === true,
  );
}

/** What colleagues do, as a seat is shown it. */
const OF_COLLEAGUES = new RegExp(
  [
    String.raw`\[(?:msg|say|report)-[a-z0-9-]+\]`,
    "Hands up",
    "No hands",
    ...[FLOOR_LINE, SIGN_OFF, SIGN_OFF_RESULT].map((text) =>
      RegExp.escape(text),
    ),
  ].join("|"),
);

/** What others say and do reaches a seat only at the start of its turns. */
export function checkAnswers(turns: readonly Received[], checks: Checks): void {
  const carried = turns
    .flatMap((turn) => turn.answers)
    .filter((text) => OF_COLLEAGUES.test(text));
  checks.check(
    "1. no tool answer of any turn holds what a colleague sent, said or wrote, a hand, the floor, a sign-off request or its result",
    carried.length === 0,
    carried.map((text) => text.slice(0, 200)).join(" | "),
  );
}

const MARK = /\[(?:msg|say|report)-[a-z0-9-]+\]/g;

/** What a message gives as new: everything from its first heading of what colleagues sent or said. */
function shownAsNew(prompt: string): string {
  const at = Math.min(
    ...[MESSAGES_HEADING, UNHEARD_HEADING].map((heading) => {
      const index = prompt.indexOf(`\n\n${heading}\n`);
      return index < 0 ? Infinity : index;
    }),
  );
  return at === Infinity ? "" : prompt.slice(at);
}

/**
 * What a run that carries a session on shows a seat as new that a turn of
 * the run before showed it and that ended well, as `<seat>: <mark>`.
 */
export function shownTwice(
  before: readonly Received[],
  after: readonly Received[],
): string[] {
  return [...new Set(after.map((turn) => turn.seat))].flatMap((seat) => {
    const seen = new Set(
      turnsOf(before, seat)
        .filter((turn) => turn.failed !== true)
        .flatMap(
          (turn) => [turn.prompt, ...turn.answers].join("\n").match(MARK) ?? [],
        ),
    );
    return turnsOf(after, seat).flatMap((turn) =>
      (shownAsNew(turn.prompt).match(MARK) ?? [])
        .filter((mark) => seen.has(mark))
        .map((mark) => `${seat}: ${mark}`),
    );
  });
}
