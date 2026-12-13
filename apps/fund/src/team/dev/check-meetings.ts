import { z } from "zod";
import { NO_IDEAL_PORTFOLIO } from "../finish-day.ts";
import {
  cannotBegin,
  cannotEnd,
  PM_NO_PRIVATE_MESSAGES,
  didNotSpeak,
  CALLED_ON_LINE,
  handsLine,
  everyoneHeardLine,
  MEETING_ENDED,
  MEETING_RULES,
  NO_PRIVATE_MESSAGES,
  NOT_CALLED_ON,
  notSpokenYet,
} from "../meeting-rules.ts";
import {
  EARLIER_HEADING,
  RESUME_LINE,
  agentResumeLine,
} from "../run-team-session.ts";
import type { ServerClient } from "../server-client.ts";
import type { TeamFolders } from "../team-folders.ts";
import { busyName } from "../turn-messages.ts";
import { UNDELIVERED_HEADING } from "../undelivered.ts";
import {
  opensPmProcess,
  overlap,
  textOf,
  turnsOf,
  type Received,
} from "./check-message-log.ts";
import { count, namesOrderOf, type Checks } from "./checks.ts";
import {
  againstAnalyst,
  consumer,
  industrials,
  ideaAnalyst,
  otherAnalyst,
  pm,
  reminded,
  risk,
  SIGN_OFF,
  SIGN_OFF_RESULT,
  TEAM_AFTER,
} from "./scripted-team.ts";

/**
 * Checks the resumed third scripted day: what a resumed team session
 * repeats and delivers; the two meetings (speech, whom the PM calls on, the
 * hands, a colleague who is called on and does not speak, a listener who
 * goes off to work); and the sign-off on both routes.
 */
export async function checkMeetings({
  resumed,
  date: d3,
  answers,
  server,
  checks,
  minutesOf,
}: {
  resumed: readonly Received[];
  date: string;
  answers: ReadonlyMap<string, string>;
  folders: TeamFolders;
  server: ServerClient;
  checks: Checks;
  minutesOf: (date: string) => Promise<string | null | undefined>;
}): Promise<void> {
  const pmTurn = (n: number) => answers.get(`pm-${String(n)}`) ?? "";
  const firstSpeech = Math.min(
    ...resumed
      .filter((turn) => turn.prompt.includes("[say-pm-1]"))
      .map((turn) => turn.start),
  );
  checks.check(
    "13. a resume repeats no work: before the first speech, only the PM and the agent that had not yet been delivered its message have turns",
    resumed
      .filter((turn) => turn.start < firstSpeech)
      .every((turn) => [pm.id, otherAnalyst.id].includes(turn.agent)),
  );
  const pmResume = answers.get("pm-resume") ?? "";
  checks.check(
    "13. a resume delivers what was not delivered: the reply to the PM with the resume line, the private message to the interrupted analyst",
    opensPmProcess(pmResume, d3) &&
      pmResume.includes(`${ideaAnalyst.name} (to you): [msg-tech-pm]`) &&
      pmResume.includes(`\n\n${RESUME_LINE}\n\n${EARLIER_HEADING}\n\n`) &&
      (answers.get("health-resume") ?? "").includes(
        `${pm.name} (to you): [msg-pm-health]`,
      ),
    pmResume.slice(-300),
  );
  checks.check(
    "4. the PM is told that an analyst who sent it a private message and keeps working is busy",
    pmTurn(2).includes(busyName({ name: otherAnalyst.name, sent: true })),
    pmTurn(2).slice(-300),
  );
  const techResume = turnsOf(resumed, ideaAnalyst.id).at(0)?.prompt ?? "";
  checks.check(
    "13. in its first turn after the interruption, an agent that worked before it gets its earlier messages: what was delivered to it and what it wrote, meaning its private messages and the text at the end of its turns",
    pmResume.includes(`You to the ${ideaAnalyst.name}: [msg-pm-tech]`) &&
      techResume.includes(
        `${agentResumeLine(undefined)}\n\n${EARLIER_HEADING}\n\n${pm.name} (to you): [msg-pm-tech]`,
      ) &&
      techResume.includes(`You to the ${pm.name}: [msg-tech-pm]`),
    techResume.slice(-400),
  );
  const heardFirst = resumed.filter(
    (turn) =>
      turn.prompt.includes("[say-pm-1]") &&
      turn.agent !== ideaAnalyst.id &&
      turn.agent !== otherAnalyst.id,
  );
  checks.check(
    "7. every speech reaches every agent: the idle ones in turns that run at the same time, the busy one at the start of its next turn",
    heardFirst.length === TEAM_AFTER.length - 3 &&
      heardFirst.every((turn) =>
        heardFirst.every((other) => overlap(turn, other)),
      ) &&
      (answers.get("health-called-on") ?? "").startsWith(
        `${UNDELIVERED_HEADING}\n\n${ideaAnalyst.name} (to everyone): [say-tech-1]`,
      ),
    heardFirst.map((turn) => turn.agent).join(" "),
  );
  checks.check(
    "7. the PM cannot begin a meeting while an analyst works, or before it has been delivered a report that arrived while it worked. The speak call is denied with the analyst's name, nothing is said, and the report starts the PM's next turn",
    answers.get("speak-early") === cannotBegin([otherAnalyst.name]) &&
      answers.get("speak-unread") === cannotBegin([], [otherAnalyst.name]) &&
      pmTurn(3).includes("[report-health-1]") &&
      resumed.every((turn) => !textOf(turn).includes("[say-pm-early]")),
    `${answers.get("speak-early") ?? ""} | ${answers.get("speak-unread") ?? ""}`,
  );
  const told = TEAM_AFTER.map((agent) => {
    const text = turnsOf(resumed, agent.id).map(textOf).join("\n\n");
    const first = (mark: string) =>
      text.includes(
        `${MEETING_RULES}\n\n${UNDELIVERED_HEADING}\n\n${pm.name} (to everyone): [${mark}]`,
      );
    return {
      agent: agent.id,
      times: count(text, MEETING_RULES),
      before: first("say-pm-1") && first("say-pm-5"),
    };
  });
  checks.check(
    "7. at each meeting every agent but the PM is told once how it works, right before the first speech it hears",
    told.every(({ agent, times, before }) =>
      agent === pm.id ? times === 0 : times === 2 && before,
    ),
    told.map(({ agent, times }) => `${agent}×${String(times)}`).join(" "),
  );
  const finHands = handsLine([againstAnalyst.name]);
  const spoken = ["speak-1", "speak-2", "speak-3", "speak-4", "speak-last"].map(
    (key) => answers.get(key),
  );
  checks.check(
    "8. the PM's speak answers at once and tells the PM nothing about the others; what the colleague called on said starts the PM's next turn, along with the hands that are up",
    spoken.every((text) => text === "Said.") &&
      pmTurn(5).includes(`${ideaAnalyst.name} (to everyone): [say-tech-1]`) &&
      pmTurn(5).includes(finHands) &&
      pmTurn(6).includes(
        `${otherAnalyst.name} (to everyone): [say-health-1]`,
      ) &&
      pmTurn(7).includes(`${againstAnalyst.name} (to everyone): [say-fin-1]`),
    spoken.join(" | "),
  );
  checks.check(
    "8. the speak of an agent that was not called on is denied and records nothing; the second speak of the agent that was called on is denied",
    (answers.get("consumer-speak") ?? "").startsWith(NOT_CALLED_ON) &&
      (answers.get("tech-second-speak") ?? "").startsWith(NOT_CALLED_ON),
  );
  checks.check(
    "8. a busy colleague is called on at the start of its next turn, and speaks",
    (answers.get("health-called-on") ?? "").includes(CALLED_ON_LINE),
    answers.get("health-called-on")?.slice(-200),
  );
  const seenHands = TEAM_AFTER.filter(
    (agent) => agent.id !== pm.id && agent.id !== againstAnalyst.id,
  ).filter((agent) =>
    turnsOf(resumed, agent.id).some((turn) => textOf(turn).includes(finHands)),
  );
  checks.check(
    "9. every agent is told who has a hand up, and an agent with its hand up still hears the next speech",
    seenHands.length === TEAM_AFTER.length - 2 &&
      turnsOf(resumed, againstAnalyst.id).some((turn) =>
        textOf(turn).includes("[say-pm-2]"),
      ),
    seenHands.map((agent) => agent.id).join(" "),
  );
  checks.check(
    "9. a raised hand starts the PM's turn. The turn names the colleague whom the PM called on and who has not spoken, and may end with the hand up. An agent can lower its hand, and the hand drops when the agent has spoken",
    pmTurn(4) === [finHands, notSpokenYet(ideaAnalyst.name)].join("\n\n") &&
      (answers.get("energy-hands") ?? "") === "Raised.\nLowered." &&
      pmTurn(6).includes(finHands) &&
      !pmTurn(7).includes("Hands up"),
    `${answers.get("energy-hands") ?? ""} | ${pmTurn(7)}`,
  );
  checks.check(
    "9. the PM cannot end the meeting while colleagues are working, or while a hand is up that the PM has not been told about",
    answers.get("speak-end-busy") ===
      cannotEnd([risk.name, otherAnalyst.name], false) &&
      answers.get("speak-end-hand") === cannotEnd([], true) &&
      pmTurn(9).includes(handsLine([consumer.name])),
    `${answers.get("speak-end-busy") ?? ""} | ${answers.get("speak-end-hand") ?? ""}`,
  );
  checks.check(
    "9. when everyone has heard the PM's last words, the PM's turn starts with that line and the hand it did not call on; it ends the meeting, the hand drops, and the next thing starts with the end of the meeting",
    pmTurn(10) === everyoneHeardLine([consumer.name]) &&
      answers.get("speak-end") === MEETING_ENDED &&
      (answers.get("consumer-meeting-2") ?? "").startsWith(MEETING_ENDED) &&
      !(answers.get("consumer-meeting-2") ?? "").includes(consumer.name),
    `${pmTurn(10)} | ${answers.get("consumer-meeting-2")?.slice(0, 200) ?? ""}`,
  );
  checks.check(
    "9. the second meeting ends in the PM's turn that starts once everyone has heard and in which the PM says nothing; the turn before it, which the last speech started, leaves the meeting on",
    answers.get("speak-5") === "Said." &&
      pmTurn(14).includes("[say-tech-2]") &&
      pmTurn(15) === everyoneHeardLine([]) &&
      turnsOf(resumed, pm.id).length === 15,
    `${pmTurn(15)} | ${String(turnsOf(resumed, pm.id).length)} turns`,
  );
  checks.check(
    "9. while a meeting is on, a private message from an analyst or from the PM is denied and reaches no one, and the PM's private message goes out in the same turn once it has ended the meeting",
    answers.get("pm-private") === PM_NO_PRIVATE_MESSAGES &&
      answers.get("energy-private") === NO_PRIVATE_MESSAGES &&
      resumed.every(
        (turn) => !/\[msg-(?:pm|energy)-private\]/.test(textOf(turn)),
      ),
    `${answers.get("pm-private") ?? ""} | ${answers.get("energy-private") ?? ""}`,
  );
  checks.check(
    "8. when a colleague ends its turn after the PM called on it, without having used speak, the PM is told that it did not speak, and what the colleague wrote counts only as its note",
    pmTurn(8).includes(didNotSpeak(industrials)) &&
      !pmTurn(8).includes("[note-ind-1]"),
    pmTurn(8),
  );
  const speak2At = Number(answers.get("speak-2-at") ?? 0);
  const wentOff = turnsOf(resumed, risk.id).find((turn) =>
    turn.wrote?.startsWith("[note-risk-1]"),
  );
  checks.check(
    "10. a listener can call its working tools, and the PM's speak returns without waiting for it",
    wentOff !== undefined &&
      wentOff.start < speak2At &&
      (wentOff.end ?? 0) >= speak2At &&
      wentOff.answers.length > 0,
  );
  const workedAt = turnsOf(resumed, reminded.id).find((turn) =>
    turn.wrote?.startsWith("[note-energy-1]"),
  );
  checks.check(
    "10. an analyst whose turn started from speech, and that worked in it, ends the turn while the meeting is on: the PM is given no report, in no message and no tool answer",
    workedAt !== undefined &&
      workedAt.answers.length > 0 &&
      workedAt.prompt.includes("[say-pm-3]") &&
      (workedAt.end ?? Infinity) <=
        (turnsOf(resumed, pm.id).at(9)?.start ?? 0) &&
      turnsOf(resumed, pm.id).every(
        (turn) => !textOf(turn).includes("[note-energy-1]"),
      ),
    workedAt?.prompt.slice(-200),
  );
  const riskAapl = turnsOf(resumed, risk.id).find(
    (turn) =>
      turn.prompt.includes(SIGN_OFF) && namesOrderOf(turn.prompt, "AAPL"),
  );
  checks.check(
    "11. an order proposed by the PM at a meeting starts the risk officer's turn before the PM's turn ends; the decision comes at the start of the PM's next turn, and in no tool answer",
    riskAapl !== undefined &&
      riskAapl.start < (turnsOf(resumed, pm.id).at(7)?.end ?? 0) &&
      pmTurn(9).includes(SIGN_OFF_RESULT),
  );
  checks.check(
    "11. a decision after the PM's turn has ended comes in a new turn",
    pmTurn(13).includes(SIGN_OFF_RESULT) &&
      namesOrderOf(answers.get("risk-msft") ?? "", "MSFT"),
  );
  const live = z
    .object({ orders: z.array(z.object({ symbol: z.string() })) })
    .parse(
      await server.must(
        "get_orders",
        { status: ["open"], teamSessionId: server.teamSessionId },
        pm.id,
      ),
    )
    .orders.map((order) => order.symbol)
    .toSorted();
  checks.check(
    "11. both signed orders are open",
    JSON.stringify(live) === JSON.stringify(["AAPL", "MSFT"]),
    JSON.stringify(live),
  );
  const before = answers.get("pm-d3-orders-before") ?? "";
  const after = answers.get("pm-d3-orders-after") ?? "";
  checks.check(
    "W. before the PM writes the ideal portfolio, get_orders and logs/orders.json give no shares; after it, both do",
    !before.includes("quantity") &&
      before.includes("withheld") &&
      !(answers.get("pm-d3-orders-file-before") ?? "").includes('"quantity"') &&
      after.includes("quantity") &&
      (answers.get("pm-d3-orders-file-after") ?? "").includes('"quantity"'),
    `${before.slice(0, 300)} | ${after.slice(0, 300)}`,
  );
  checks.check(
    "12. with the ideal portfolio written, its differences settled by the two orders and a cash view written, the team session ends on the minutes the PM wrote in its last turn, with no reminder",
    ["AAPL", "MSFT"].every((symbol) => {
      const id = /\b[0-9a-f-]{36}\b/.exec(
        answers.get(`pm-order-${symbol}`) ?? "",
      )?.[0];
      return (
        id !== undefined && (answers.get("pm-d3-resolved") ?? "").includes(id)
      );
    }) &&
      turnsOf(resumed, pm.id).every(
        (turn) => !turn.prompt.includes(NO_IDEAL_PORTFOLIO),
      ) &&
      (await minutesOf(d3)) === `[scripted] minutes of ${d3}`,
    `${String(await minutesOf(d3))} | ${answers.get("pm-d3-resolved") ?? ""}`,
  );
}
