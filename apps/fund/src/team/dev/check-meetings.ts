import { z } from "zod";
import type { PlatformClient } from "../platform-client.ts";
import {
  didNotSpeak,
  FLOOR_LINE,
  handsLine,
  MEETING_ENDED,
  NO_HANDS,
  NOT_YOUR_FLOOR,
} from "../room.ts";
import {
  EARLIER_HEADING,
  RESUME_LINE,
  seatResumeLine,
  wrapUpLine,
} from "../run-meeting.ts";
import type { TeamFolders } from "../team-folders.ts";
import { atWorkName, MEANWHILE } from "../turn-messages.ts";
import {
  againstAnalyst,
  consumer,
  industrials,
  ideaAnalyst,
  otherAnalyst,
  pm,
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
import type { Checks } from "./checks.ts";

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
  /** A tool answer without what was added under `Meanwhile:`. */
  const own = (key: string) =>
    (answers.get(key) ?? "").split(`\n\n${MEANWHILE}`)[0];
  const speak1At = Number(answers.get("speak-1-at") ?? 0);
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
  const healthReport =
    turnsOf(resumed, pm.id)
      .map(textOf)
      .find((text) => text.includes("[msg-health-pm]")) ?? "";
  checks.check(
    "4. the chair is told that an analyst who sent it a message and works on is at work",
    healthReport.includes(atWorkName({ name: otherAnalyst.name, sent: true })),
    healthReport.slice(-300),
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
    "7. every speech reaches every seat: the idle ones in turns at the same time, the busy one under Meanwhile",
    heardFirst.length === TEAM_AFTER.length - 3 &&
      heardFirst.every((turn) =>
        heardFirst.every((other) => overlap(turn, other)),
      ) &&
      (answers.get("health-busy") ?? "").includes(
        `${MEANWHILE}\n\nSaid at the meeting:\n\n${pm.name} (to everyone): [say-pm-1]`,
      ),
    heardFirst.map((turn) => turn.seat).join(" "),
  );
  const speak1 = answers.get("speak-1") ?? "";
  const finHands = handsLine([againstAnalyst.name]);
  checks.check(
    "8. the chair gives the floor: the named colleague speaks, and the answer holds what it said and the hands",
    speak1.startsWith(`${ideaAnalyst.name}: [say-tech-1]`) &&
      speak1.includes(finHands),
    speak1,
  );
  checks.check(
    "8. another seat's speak is refused and records nothing; the named seat's second speak is refused",
    (answers.get("consumer-speak") ?? "").startsWith(NOT_YOUR_FLOOR) &&
      (answers.get("tech-second-speak") ?? "").startsWith(NOT_YOUR_FLOOR),
  );
  checks.check(
    "8. a busy colleague is given the floor under Meanwhile, and speaks",
    (answers.get("health-busy") ?? "").includes(FLOOR_LINE) &&
      (answers.get("speak-2") ?? "").startsWith(
        `${otherAnalyst.name}: [say-health-1]`,
      ),
    answers.get("speak-2"),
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
    "9. a seat can lower its hand; the hand drops when the seat has spoken",
    (answers.get("energy-hands") ?? "") === "Raised.\nLowered." &&
      own("speak-2").endsWith(finHands) &&
      (answers.get("speak-3") ?? "").startsWith(
        `${againstAnalyst.name}: [say-fin-1]`,
      ) &&
      own("speak-3").endsWith(NO_HANDS),
    `${answers.get("energy-hands") ?? ""} | ${answers.get("speak-3") ?? ""}`,
  );
  checks.check(
    "9. the hand drops when the meeting ends, and the next thing starts with the end of the meeting",
    own("speak-4").endsWith(handsLine([consumer.name])) &&
      (answers.get("consumer-meeting-2") ?? "").startsWith(MEETING_ENDED) &&
      !(answers.get("consumer-meeting-2") ?? "").includes(consumer.name) &&
      own("speak-5").endsWith(NO_HANDS),
    answers.get("consumer-meeting-2")?.slice(0, 200),
  );
  checks.check(
    "8. a colleague that ends its turn with the floor and has not used speak did not speak: the chair is told so, and what the colleague wrote is only its note",
    (answers.get("speak-4") ?? "").startsWith(didNotSpeak(industrials)) &&
      !(answers.get("speak-4") ?? "").includes("[note-ind-1]"),
    answers.get("speak-4"),
  );
  const wentOff = turnsOf(resumed, risk.id).find((turn) =>
    turn.wrote?.startsWith("[note-risk-1]"),
  );
  checks.check(
    "10. a listener can call its working tools, and the chair's speak returns without waiting for it",
    wentOff !== undefined &&
      wentOff.start < speak1At &&
      (wentOff.end ?? 0) >= speak1At &&
      wentOff.answers.length > 0,
  );
  const meetingTurn = turnsOf(resumed, pm.id).at(0);
  const riskAapl = turnsOf(resumed, risk.id).find(
    (turn) => turn.prompt.includes(SIGN_OFF) && turn.prompt.includes('"AAPL"'),
  );
  checks.check(
    "11. an order proposed by the chair starts the risk officer's turn before the chair's turn ends; the decision reaches the chair in a tool answer of that turn",
    riskAapl !== undefined &&
      meetingTurn !== undefined &&
      riskAapl.start < (meetingTurn.end ?? 0) &&
      meetingTurn.answers.some(
        (text) => text.includes(MEANWHILE) && text.includes(SIGN_OFF_RESULT),
      ),
  );
  checks.check(
    "11. a decision after the chair's turn has ended comes in a new turn",
    (answers.get("pm-after-sign-off") ?? "").includes(SIGN_OFF_RESULT) &&
      (answers.get("risk-msft") ?? "").includes('"MSFT"'),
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
