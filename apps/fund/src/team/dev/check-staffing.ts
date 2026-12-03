import { existsSync } from "node:fs";
import { z } from "zod";
import { noLongerWithFund } from "../address-problem.ts";
import { ownPrefix } from "../kept-folders.ts";
import type { PlatformClient } from "../platform-client.ts";
import { readOwnFiles } from "../sandboxed-folder.ts";
import { dismissedAnswer, hiredAnswer, joinedLine } from "../staffing.ts";
import { seatPrivateDir, type TeamFolders } from "../team-folders.ts";
import {
  BEFORE_CUT,
  consumer,
  DISMISS_REASON,
  HIRES,
  leaver,
  leaverFile,
  leaverReminder,
  leaverText,
  handoverFile,
  handoverText,
  industrials,
  pm,
  reminded,
  risk,
  TEAM_AFTER,
} from "./canned-team.ts";
import {
  filesSchema,
  hired,
  message,
  opensRun,
  textOf,
  turnsOf,
  type Expected,
  type Received,
} from "./check-record.ts";
import type { Checks } from "./checks.ts";

type Answers = ReadonlyMap<string, string>;

const meetingIdsSchema = z.object({
  meetings: z.array(z.object({ id: z.string(), date: z.string() })),
});
const recordSeatsSchema = z.object({
  entries: z.array(
    z.object({
      seat: z.string(),
      kind: z.string(),
      toSeats: z.array(z.string()),
      body: z.string(),
    }),
  ),
  seats: z.array(z.object({ id: z.string(), name: z.string() })),
});

const at = (answers: Answers, key: string) =>
  Number(answers.get(key) ?? Infinity);

/** The seats that had a turn, sorted. */
function seatsOf(turns: readonly Received[]): string {
  return [...new Set(turns.map((turn) => turn.seat))].toSorted().join();
}

/** The first day: the fund starts with the portfolio manager alone, which hires the analysts through its tool. */
function checkHires({
  day1,
  answers,
  folders,
  date,
  checks,
}: {
  day1: readonly Received[];
  answers: Answers;
  folders: TeamFolders;
  date: string;
  checks: Checks;
}): void {
  const hiredAt = (seat: { id: string }) => at(answers, `hired-${seat.id}-at`);
  checks.check(
    "5. the fund's first session starts with the portfolio manager alone, and the risk officer, whom nothing reaches, has no turn",
    day1.at(0)?.seat === pm.id &&
      day1.every((turn) => turn.start >= (day1.at(0)?.start ?? Infinity)) &&
      turnsOf(day1, risk.id).length === 0,
  );
  checks.check(
    "H. the chair hires each analyst through its tool, and the platform makes the id from the name",
    HIRES.every((seat) => answers.get(`hire-${seat.id}`) === hiredAnswer(seat)),
    HIRES.map((seat) => answers.get(`hire-${seat.id}`)).join(" | "),
  );
  checks.check(
    "H. a hire starts when the chair sends it work, after the hire answers, with the date and time, the playbook line and the message",
    HIRES.every((seat) => {
      const first = turnsOf(day1, seat.id).at(0);
      return (
        first !== undefined &&
        first.start > hiredAt(seat) &&
        opensRun(first.prompt, date, folders.files) &&
        first.prompt.includes(`${pm.name} (to you): [msg-pm-`)
      );
    }),
    HIRES.map((seat) =>
      turnsOf(day1, seat.id).at(0)?.prompt.slice(0, 160),
    ).join(" | "),
  );
  checks.check(
    "H. the chair messages a hire in the turn that hired them",
    turnsOf(day1, consumer.id).some((turn) =>
      textOf(turn).includes("[msg-pm-cons-d1]"),
    ) &&
      turnsOf(day1, pm.id).some(
        (turn) =>
          turn.answers.includes(hiredAnswer(consumer)) &&
          turn.answers.includes("Sent."),
      ),
  );
  const lastHire = hiredAt(HIRES[HIRES.length - 1]);
  checks.check(
    "H. every turn that starts after the hires lists each other hire as a colleague",
    day1
      .filter((turn) => turn.start > lastHire)
      .every((turn) =>
        HIRES.filter((seat) => seat.id !== turn.seat).every((seat) =>
          (turn.colleagues ?? "").includes(`${seat.id}: ${seat.name}`),
        ),
      ),
  );
  const joined = new Set(HIRES.map(joinedLine));
  checks.check(
    "5. every other seat's first message is the date and time, the playbook line, who has joined since and what arrived for it",
    HIRES.every((seat) => {
      const prompt = turnsOf(day1, seat.id).at(0)?.prompt ?? "";
      const [, , ...rest] = prompt.split("\n\n");
      const arrived = rest.findIndex((part) => !joined.has(part));
      return (
        opensRun(prompt, date, folders.files) &&
        rest[arrived] === "Messages for you:"
      );
    }),
  );
}

/** The second day: only the chair starts, and it lets an analyst go and hires another in its place. */
function checkDismissal({
  day2,
  answers,
  checks,
}: {
  day2: readonly Received[];
  answers: Answers;
  checks: Checks;
}): void {
  const gone = noLongerWithFund(leaver);
  checks.check(
    "H. a later session starts only the chair, and only the analysts it sends work have a turn",
    day2.at(0)?.seat === pm.id &&
      seatsOf(day2) ===
        [pm.id, reminded.id, leaver.id, industrials.id].toSorted().join(),
    seatsOf(day2),
  );
  checks.check(
    "H. the chair lets an analyst go: the answer says so, and every route to the analyst is refused with that sentence",
    answers.get("dismiss") === dismissedAnswer(leaver) &&
      answers.get("gone-message") === gone &&
      answers.get("gone-speak") === gone &&
      (answers.get("gone-reminder") ?? "").includes(gone),
    ["dismiss", "gone-message", "gone-speak", "gone-reminder"]
      .map((key) => answers.get(key))
      .join(" | "),
  );
  checks.check(
    "H. a turn of the analyst that runs when it is let go simply ends: its tools still work for it, and what it wrote at the end reaches the chair as its report",
    turnsOf(day2, leaver.id).some(
      (turn) =>
        turn.start < at(answers, "dismissed-at") &&
        (turn.end ?? 0) > at(answers, "dismissed-at") &&
        turn.failed !== true,
    ) && answers.has("leaver-d2-after"),
    answers.get("leaver-d2-after"),
  );
  checks.check(
    "H. the analyst let go gets no turn after it, and the others are told at the start of their next turn",
    turnsOf(day2, leaver.id).every(
      (turn) => turn.start < at(answers, "dismissed-at"),
    ) &&
      !(answers.get("energy-d2-status") ?? "").includes(gone) &&
      (answers.get("energy-d2-second") ?? "").includes(gone),
    answers.get("energy-d2-second"),
  );
  const lateFirst = turnsOf(day2, industrials.id).at(0);
  checks.check(
    "H. letting an analyst go makes room: the chair hires the analyst the full team refused, who starts when the chair sends it work",
    (answers.get(`hire-${industrials.id}`) ?? "").startsWith(
      hiredAnswer(industrials),
    ) &&
      at(answers, `hiring-${industrials.id}-at`) >
        at(answers, "dismissed-at") &&
      lateFirst !== undefined &&
      lateFirst.start > at(answers, `hired-${industrials.id}-at`) &&
      lateFirst.prompt.includes("[msg-pm-ind-d2]"),
    answers.get(`hire-${industrials.id}`),
  );
}

/** The third day: only the chair starts, the seats still on the team work, and nothing reaches the analyst let go. */
function checkAfterDismissal({
  day2,
  day3,
  answers,
  checks,
}: {
  day2: readonly Received[];
  day3: readonly Received[];
  answers: Answers;
  checks: Checks;
}): void {
  checks.check(
    "5. a session starts with the chair alone",
    day3.at(0)?.seat === pm.id &&
      day3.every((turn) => turn.start >= (day3.at(0)?.start ?? Infinity)),
  );
  const after = day2.filter((turn) => turn.start > at(answers, "dismissed-at"));
  checks.check(
    "H. the session after the dismissal has turns of exactly the seats still on the team, and no turn lists the analyst let go",
    seatsOf(day3) ===
      TEAM_AFTER.map((seat) => seat.id)
        .toSorted()
        .join() &&
      [...after, ...day3].every(
        (turn) => !(turn.colleagues ?? "").includes(leaver.id),
      ),
    seatsOf(day3),
  );
  checks.check(
    "H. a reminder for the analyst let go is not counted: the chair's index counts the one reminder still due",
    (answers.get("pm-d3-opening") ?? "").includes(
      "- Reminders due: 1 (get_reminders).",
    ) && !(answers.get("pm-d3-opening") ?? "").includes(leaverReminder),
    answers.get("pm-d3-opening")?.slice(0, 600),
  );
}

/** At the end: the analyst let go had no turn on the resumed day, and nothing of it is deleted. */
async function checkNothingDeleted({
  platform,
  folders,
  dates,
  resumed,
  checks,
}: {
  platform: PlatformClient;
  folders: TeamFolders;
  dates: readonly string[];
  resumed: readonly Received[];
  checks: Checks;
}): Promise<void> {
  checks.check(
    "H. the analyst let go has no turn on the resumed day either",
    turnsOf(resumed, leaver.id).length === 0,
  );
  const files = filesSchema.parse(
    await platform.must("read_all_files", {}, pm.id),
  ).files;
  const own = (file: string) =>
    files.find((given) => given.path === `${ownPrefix(leaver.id)}${file}`);
  const onPlatform = own(leaverFile);
  const onDisk = await readOwnFiles(folders, leaver, [leaverFile]);
  const meetingIds = meetingIdsSchema
    .parse(await platform.must("list_meetings", {}, pm.id))
    .meetings.filter((meeting) => dates.slice(0, 2).includes(meeting.date))
    .map((meeting) => meeting.id);
  const records = await Promise.all(
    meetingIds.map(async (meetingId) =>
      recordSeatsSchema.parse(
        await platform.must("read_record", { meetingId }, pm.id),
      ),
    ),
  );
  const entries = records.flatMap((record) => record.entries);
  const status = await platform.must("get_status", {}, leaver.id);
  checks.check(
    "H. nothing of the analyst let go is deleted: its seat, its own folder on disk and on the platform, with what it wrote after it was let go, its entries and its pending reminder",
    onPlatform?.content === `${leaverText}\n` &&
      own(handoverFile)?.content === `${handoverText}\n` &&
      onDisk.get(leaverFile)?.toString("utf8") === `${leaverText}\n` &&
      existsSync(seatPrivateDir(folders, leaver.id)) &&
      entries.some(
        (entry) => entry.seat === leaver.id && entry.kind === "report",
      ) &&
      entries.some(
        (entry) =>
          entry.kind === "dismissed" &&
          entry.toSeats.includes(leaver.id) &&
          entry.body === DISMISS_REASON,
      ) &&
      records.length === 2 &&
      records.every((record) =>
        record.seats.some(
          (seat) => seat.id === leaver.id && seat.name === leaver.name,
        ),
      ) &&
      JSON.stringify(status).includes(leaverReminder),
    `${String(onPlatform !== undefined)} ${String(onDisk.has(leaverFile))}`,
  );
}

const hiredEntry = (seat: { id: string; brief: string }) =>
  hired(pm.id, seat.id, seat.brief.slice(1, seat.brief.indexOf("]")));

/** The chair's entries of the first day's hires, each marked by its brief, with the messages it sent between them. */
function hiredEntries(): Expected[] {
  return [
    ...BEFORE_CUT.map(hiredEntry),
    message(pm.id, BEFORE_CUT[0].id, "msg-pm-tech-d1a"),
    message(pm.id, BEFORE_CUT[1].id, "msg-pm-health-d1"),
    ...HIRES.filter((seat) => !BEFORE_CUT.includes(seat)).map(hiredEntry),
  ];
}

/** The checks of the canned days on hiring and letting go. */
export const checkStaffing = {
  hiredEntries,
  hires: checkHires,
  dismissal: checkDismissal,
  afterDismissal: checkAfterDismissal,
  nothingDeleted: checkNothingDeleted,
};
