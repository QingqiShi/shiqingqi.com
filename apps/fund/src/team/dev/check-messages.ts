import { CALLED_ON_LINE, NO_MEETING } from "../meeting-rules.ts";
import { ADDRESSED_HEADING, UNDELIVERED_HEADING } from "../undelivered.ts";
import {
  opensProcess,
  overlap,
  textOf,
  turnsOf,
  type Received,
} from "./check-message-log.ts";
import { count, type Checks } from "./checks.ts";
import {
  consumer,
  ideaAnalyst,
  otherAnalyst,
  pm,
  risk,
  SIGN_OFF,
  SIGN_OFF_RESULT,
} from "./scripted-team.ts";

/**
 * Checks the first runner process of the third scripted day, in which the
 * agents work by private message: who starts on what, a private message to
 * a busy colleague, a reply while the sender is still working, and the stop
 * when the runner fails.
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
  /** When the failure stopped the runner process, by the harness's clock. */
  stoppedAt: number | undefined;
  checks: Checks;
}): void {
  const pmOpening = turnsOf(cut, pm.id).at(0);
  const tech = turnsOf(cut, ideaAnalyst.id).at(0);
  const health = turnsOf(cut, otherAnalyst.id).at(0);
  checks.check(
    "1. two agents that each got a private message work at the same time",
    tech !== undefined &&
      health !== undefined &&
      tech.prompt.includes("[msg-pm-tech]") &&
      health.prompt.includes("[msg-pm-health]") &&
      overlap(tech, health),
  );
  checks.check(
    "2. a private message to an idle colleague starts its turn before the sender's turn ends",
    tech !== undefined &&
      pmOpening !== undefined &&
      tech.start >= Number(answers.get("pm-sent-tech-at") ?? Infinity) - 50 &&
      tech.start < (pmOpening.end ?? Infinity),
  );
  const startedBy = (key: string, mark: string) => {
    const parts = (answers.get(key) ?? "").split("\n\n");
    return (
      opensProcess(answers.get(key) ?? "", date, files) &&
      parts[2] === ADDRESSED_HEADING &&
      (parts[3] ?? "").includes(`[${mark}]`)
    );
  };
  checks.check(
    "5. an agent other than the PM starts when a private message arrives for it: its first message is the date and time, the playbook line and the private message",
    startedBy("risk-first-prompt", "msg-pm-risk") &&
      startedBy("consumer-first", "msg-pm-cons"),
    `${answers.get("risk-first-prompt") ?? ""} | ${answers.get("consumer-first") ?? ""}`,
  );
  for (const [agent, mark, name] of [
    [risk, "msg-pm-risk-2", "one that goes on calling tools"],
    [consumer, "msg-pm-cons-2", "one that calls nothing more"],
  ] as const) {
    const [first, second] = turnsOf(cut, agent.id);
    checks.check(
      `3. a second private message is delivered to a busy colleague in a new turn right after, ${name}`,
      turnsOf(cut, agent.id).length === 2 &&
        !textOf(first).includes(`[${mark}]`) &&
        second.prompt.includes(`${ADDRESSED_HEADING}\n\n`) &&
        second.prompt.includes(`[${mark}]`) &&
        second.start >= (first.end ?? Infinity),
    );
  }
  checks.check(
    "4. while the sender is still in its turn, no tool answer delivers it the private message sent in reply or the reports",
    (pmOpening?.answers ?? []).length > 0 &&
      (pmOpening?.answers ?? []).every(
        (text) => !/\[(?:msg-tech-pm|report-[a-z0-9-]+)\]/.test(text),
      ),
  );
  checks.check(
    "9. outside a meeting the hand tools are denied",
    count(answers.get("hands-outside") ?? "", NO_MEETING) === 2,
    answers.get("hands-outside"),
  );
  checks.check(
    "13. when the runner fails, the runner process stops every agent session: no turn starts after that, and every turn ends, the PM's included",
    stoppedAt !== undefined &&
      cut.every((turn) => turn.end !== undefined && turn.start <= stoppedAt) &&
      pmOpening?.failed === true &&
      health?.failed === true,
  );
}

/** What colleagues do, as it is delivered to an agent. */
const OF_COLLEAGUES = new RegExp(
  [
    String.raw`\[(?:msg|say|report)-[a-z0-9-]+\]`,
    "Hands up",
    "No hands",
    ...[CALLED_ON_LINE, SIGN_OFF, SIGN_OFF_RESULT].map((text) =>
      RegExp.escape(text),
    ),
  ].join("|"),
);

/** Checks that what others say and do reaches an agent only at the start of its turns. */
export function checkAnswers(turns: readonly Received[], checks: Checks): void {
  const carried = turns
    .flatMap((turn) => turn.answers)
    .filter((text) => OF_COLLEAGUES.test(text));
  checks.check(
    "1. no tool answer of any turn holds what a colleague sent, said or wrote, a hand, being called on, a sign-off request or its result",
    carried.length === 0,
    carried.map((text) => text.slice(0, 200)).join(" | "),
  );
}

const MARK = /\[(?:msg|say|report)-[a-z0-9-]+\]/g;

/** The part of a message that is new to the agent: everything from the first heading for what colleagues sent or said. */
function shownAsNew(prompt: string): string {
  const at = Math.min(
    ...[ADDRESSED_HEADING, UNDELIVERED_HEADING].map((heading) => {
      const index = prompt.indexOf(`\n\n${heading}\n`);
      return index < 0 ? Infinity : index;
    }),
  );
  return at === Infinity ? "" : prompt.slice(at);
}

/**
 * Lists what a runner process that resumes a team session delivers to an
 * agent as new, although an earlier runner process already delivered it in a
 * turn that succeeded. Each item is `<agent>: <mark>`.
 */
export function deliveredTwice(
  before: readonly Received[],
  after: readonly Received[],
): string[] {
  return [...new Set(after.map((turn) => turn.agent))].flatMap((agent) => {
    const delivered = new Set(
      turnsOf(before, agent)
        .filter((turn) => turn.failed !== true)
        .flatMap(
          (turn) => [turn.prompt, ...turn.answers].join("\n").match(MARK) ?? [],
        ),
    );
    return turnsOf(after, agent).flatMap((turn) =>
      (shownAsNew(turn.prompt).match(MARK) ?? [])
        .filter((mark) => delivered.has(mark))
        .map((mark) => `${agent}: ${mark}`),
    );
  });
}
