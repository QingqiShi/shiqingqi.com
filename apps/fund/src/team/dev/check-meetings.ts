import { z } from "zod";
import {
  cannotBegin,
  cannotEnd,
  CHAIR_NO_PRIVATE_MESSAGES,
  didNotSpeak,
  FLOOR_LINE,
  handsLine,
  lullLine,
  MEETING_ENDED,
  MEETING_RULES,
  NO_PRIVATE_MESSAGES,
  NOT_YOUR_FLOOR,
  notSpokenYet,
} from "../meeting-rules.ts";
import type { PlatformClient } from "../platform-client.ts";
import {
  EARLIER_HEADING,
  RESUME_LINE,
  seatResumeLine,
  wrapUpLine,
} from "../run-meeting.ts";
import type { TeamFolders } from "../team-folders.ts";
import { atWorkName } from "../turn-messages.ts";
import { UNHEARD_HEADING } from "../unheard.ts";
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
} from "./canned-team.ts";
import {
  opensRun,
  overlap,
  textOf,
  turnsOf,
  type Received,
} from "./check-record.ts";
import { count, namesOrderOf, type Checks } from "./checks.ts";

/**
 * The checks of the resumed third canned day: what a resume repeats and
 * shows, the two meetings (speech, the floor, the hands, a colleague who
 * lets the floor pass, a listener that goes off to work), and the sign-off on
 * both routes.
 */
export async function checkMeetings({
  resumed,
  date: d3,
  answers,
  folders,
  platform,
  checks,
  minutesOf,
}: {
  resumed: readonly Received[];
  date: string;
  answers: ReadonlyMap<string, string>;
  folders: TeamFolders;
  platform: PlatformClient;
  checks: Checks;
  minutesOf: (date: string) => Promise<string | null | undefined>;
}): Promise<void> {
  const chairTurn = (n: number) => answers.get(`pm-${String(n)}`) ?? "";
  const firstSpeech = Math.min(
    ...resumed
      .filter((turn) => turn.prompt.includes("[say-pm-1]"))
      .map((turn) => turn.start),
  );
  checks.check(
    "13. a resume repeats no work: before the first speech only the chair and the seat shown nothing of its message work",
    resumed
      .filter((turn) => turn.start < firstSpeech)
      .every((turn) => [pm.id, otherAnalyst.id].includes(turn.seat)),
  );
  const pmResume = answers.get("pm-resume") ?? "";
  checks.check(
    "13. a resume shows what was not shown: the reply to the chair with the resume line, the message to the analyst cut off",
    opensRun(pmResume, d3, folders.files) &&
      pmResume.includes(`${ideaAnalyst.name} (to you): [msg-tech-pm]`) &&
      pmResume.includes(`\n\n${RESUME_LINE}\n\n${EARLIER_HEADING}\n\n`) &&
      (answers.get("health-resume") ?? "").includes(
        `${pm.name} (to you): [msg-pm-health]`,
      ),
    pmResume.slice(-300),
  );
  checks.check(
    "4. the chair is told that an analyst who sent it a message and works on is at work",
    chairTurn(2).includes(atWorkName({ name: otherAnalyst.name, sent: true })),
    chairTurn(2).slice(-300),
  );
  const techResume = turnsOf(resumed, ideaAnalyst.id).at(0)?.prompt ?? "";
  checks.check(
    "13. a seat that worked before the interruption gets, in its first turn after it, what came before: what it was shown and what it wrote, its messages and the texts at the end of its turns",
    pmResume.includes(`You to the ${ideaAnalyst.name}: [msg-pm-tech]`) &&
      techResume.includes(
        `${seatResumeLine(undefined)}\n\n${EARLIER_HEADING}\n\n${pm.name} (to you): [msg-pm-tech]`,
      ) &&
      techResume.includes(`You to the ${pm.name}: [msg-tech-pm]`),
    techResume.slice(-400),
  );
  const heardFirst = resumed.filter(
    (turn) =>
      turn.prompt.includes("[say-pm-1]") &&
      turn.seat !== ideaAnalyst.id &&
      turn.seat !== otherAnalyst.id,
  );
  checks.check(
    "7. every speech reaches every seat: the idle ones in turns at the same time, the busy one at the start of its next",
    heardFirst.length === TEAM_AFTER.length - 3 &&
      heardFirst.every((turn) =>
        heardFirst.every((other) => overlap(turn, other)),
      ) &&
      (answers.get("health-floor") ?? "").startsWith(
        `${UNHEARD_HEADING}\n\n${ideaAnalyst.name} (to everyone): [say-tech-1]`,
      ),
    heardFirst.map((turn) => turn.seat).join(" "),
  );
  checks.check(
    "7. the chair cannot begin a meeting while an analyst works, or before it was shown a report that came while it worked: it is refused with the name, nothing is said, and the report starts its next turn",
    answers.get("speak-early") === cannotBegin([otherAnalyst.name]) &&
      answers.get("speak-unread") === cannotBegin([], [otherAnalyst.name]) &&
      chairTurn(3).includes("[report-health-1]") &&
      resumed.every((turn) => !textOf(turn).includes("[say-pm-early]")),
    `${answers.get("speak-early") ?? ""} | ${answers.get("speak-unread") ?? ""}`,
  );
  const told = TEAM_AFTER.map((seat) => {
    const text = turnsOf(resumed, seat.id).map(textOf).join("\n\n");
    const first = (mark: string) =>
      text.includes(
        `${MEETING_RULES}\n\n${UNHEARD_HEADING}\n\n${pm.name} (to everyone): [${mark}]`,
      );
    return {
      seat: seat.id,
      times: count(text, MEETING_RULES),
      before: first("say-pm-1") && first("say-pm-5"),
    };
  });
  checks.check(
    "7. at each meeting every seat but the chair is told once how it works, right before the first speech it hears",
    told.every(({ seat, times, before }) =>
      seat === pm.id ? times === 0 : times === 2 && before,
    ),
    told.map(({ seat, times }) => `${seat}×${String(times)}`).join(" "),
  );
  const finHands = handsLine([againstAnalyst.name]);
  const spoken = ["speak-1", "speak-2", "speak-3", "speak-4", "speak-last"].map(
    (key) => answers.get(key),
  );
  checks.check(
    "8. the chair's speak answers at once and tells nothing of the others; what the colleague with the floor said starts its next turn, with the hands that are up",
    spoken.every((text) => text === "Said.") &&
      chairTurn(5).includes(
        `${ideaAnalyst.name} (to everyone): [say-tech-1]`,
      ) &&
      chairTurn(5).includes(finHands) &&
      chairTurn(6).includes(
        `${otherAnalyst.name} (to everyone): [say-health-1]`,
      ) &&
      chairTurn(7).includes(
        `${againstAnalyst.name} (to everyone): [say-fin-1]`,
      ),
    spoken.join(" | "),
  );
  checks.check(
    "8. another seat's speak is refused and records nothing; the named seat's second speak is refused",
    (answers.get("consumer-speak") ?? "").startsWith(NOT_YOUR_FLOOR) &&
      (answers.get("tech-second-speak") ?? "").startsWith(NOT_YOUR_FLOOR),
  );
  checks.check(
    "8. a busy colleague is given the floor at the start of its next turn, and speaks",
    (answers.get("health-floor") ?? "").includes(FLOOR_LINE),
    answers.get("health-floor")?.slice(-200),
  );
  const seenHands = TEAM_AFTER.filter(
    (seat) => seat.id !== pm.id && seat.id !== againstAnalyst.id,
  ).filter((seat) =>
    turnsOf(resumed, seat.id).some((turn) => textOf(turn).includes(finHands)),
  );
  checks.check(
    "9. every seat is shown who has a hand up, and a seat with its hand up still hears the next speech",
    seenHands.length === TEAM_AFTER.length - 2 &&
      turnsOf(resumed, againstAnalyst.id).some((turn) =>
        textOf(turn).includes("[say-pm-2]"),
      ),
    seenHands.map((seat) => seat.id).join(" "),
  );
  checks.check(
    "9. a raised hand starts the chair's turn, which names the holder of the floor that has not spoken and may end with the hand up; a seat can lower its hand, and the hand drops when the seat has spoken",
    chairTurn(4) === [finHands, notSpokenYet(ideaAnalyst.name)].join("\n\n") &&
      (answers.get("energy-hands") ?? "") === "Raised.\nLowered." &&
      chairTurn(6).includes(finHands) &&
      !chairTurn(7).includes("Hands up"),
    `${answers.get("energy-hands") ?? ""} | ${chairTurn(7)}`,
  );
  checks.check(
    "9. the chair's end of the meeting is refused while colleagues look something up, and while a hand is up that it was not told of",
    answers.get("speak-end-busy") ===
      cannotEnd([risk.name, otherAnalyst.name], false) &&
      answers.get("speak-end-hand") === cannotEnd([], true) &&
      chairTurn(9).includes(handsLine([consumer.name])),
    `${answers.get("speak-end-busy") ?? ""} | ${answers.get("speak-end-hand") ?? ""}`,
  );
  checks.check(
    "9. when everyone has heard the chair's last words, its turn starts with that and the hand it did not call on; it ends the meeting, the hand drops, and the next thing starts with the end of the meeting",
    chairTurn(10) === lullLine([consumer.name]) &&
      answers.get("speak-end") === MEETING_ENDED &&
      (answers.get("consumer-meeting-2") ?? "").startsWith(MEETING_ENDED) &&
      !(answers.get("consumer-meeting-2") ?? "").includes(consumer.name),
    `${chairTurn(10)} | ${answers.get("consumer-meeting-2")?.slice(0, 200) ?? ""}`,
  );
  checks.check(
    "9. the second meeting ends with the chair's turn that starts when everyone has heard and in which it says nothing; the turn before, which what was said started, leaves it on",
    answers.get("speak-5") === "Said." &&
      chairTurn(14).includes("[say-tech-2]") &&
      chairTurn(15) === lullLine([]) &&
      turnsOf(resumed, pm.id).length === 15,
    `${chairTurn(15)} | ${String(turnsOf(resumed, pm.id).length)} turns`,
  );
  checks.check(
    "9. while a meeting is on, a message of an analyst and of the chair is refused and reaches no one, and the chair's message goes out in the same turn once it has ended the meeting",
    answers.get("pm-private") === CHAIR_NO_PRIVATE_MESSAGES &&
      answers.get("energy-private") === NO_PRIVATE_MESSAGES &&
      resumed.every(
        (turn) => !/\[msg-(?:pm|energy)-private\]/.test(textOf(turn)),
      ),
    `${answers.get("pm-private") ?? ""} | ${answers.get("energy-private") ?? ""}`,
  );
  checks.check(
    "8. a colleague that ends its turn with the floor and has not used speak did not speak: the chair is told so, and what the colleague wrote is only its note",
    chairTurn(8).includes(didNotSpeak(industrials)) &&
      !chairTurn(8).includes("[note-ind-1]"),
    chairTurn(8),
  );
  const speak2At = Number(answers.get("speak-2-at") ?? 0);
  const wentOff = turnsOf(resumed, risk.id).find((turn) =>
    turn.wrote?.startsWith("[note-risk-1]"),
  );
  checks.check(
    "10. a listener can call its working tools, and the chair's speak returns without waiting for it",
    wentOff !== undefined &&
      wentOff.start < speak2At &&
      (wentOff.end ?? 0) >= speak2At &&
      wentOff.answers.length > 0,
  );
  const workedAt = turnsOf(resumed, reminded.id).find((turn) =>
    turn.wrote?.startsWith("[note-energy-1]"),
  );
  checks.check(
    "10. an analyst whose turn started from speech, and that worked in it, ends the turn while the meeting is on: the chair is given no report, in no message and no tool answer",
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
    "11. an order proposed by the chair at a meeting starts the risk officer's turn before the chair's turn ends; the decision comes at the start of the chair's next turn, and in no tool answer",
    riskAapl !== undefined &&
      riskAapl.start < (turnsOf(resumed, pm.id).at(7)?.end ?? 0) &&
      chairTurn(9).includes(SIGN_OFF_RESULT),
  );
  checks.check(
    "11. a decision after the chair's turn has ended comes in a new turn",
    chairTurn(13).includes(SIGN_OFF_RESULT) &&
      namesOrderOf(answers.get("risk-msft") ?? "", "MSFT"),
  );
  const live = z
    .object({ orders: z.array(z.object({ symbol: z.string() })) })
    .parse(
      await platform.must(
        "get_orders",
        { status: ["open"], meetingId: platform.meetingId },
        pm.id,
      ),
    )
    .orders.map((order) => order.symbol)
    .toSorted();
  checks.check(
    "11. both signed orders are live",
    JSON.stringify(live) === JSON.stringify(["AAPL", "MSFT"]),
    JSON.stringify(live),
  );
  checks.check(
    "12. the session ends on the minutes the chair wrote in its last turn, with no reminder",
    turnsOf(resumed, pm.id).every(
      (turn) => !turn.prompt.endsWith(wrapUpLine(folders.files, d3)),
    ) && (await minutesOf(d3)) === `[canned] minutes of ${d3}`,
    String(await minutesOf(d3)),
  );
}
