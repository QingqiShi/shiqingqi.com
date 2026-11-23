import { existsSync } from "node:fs";
import { z } from "zod";
import { ownPrefix } from "../kept-folders.ts";
import type { PlatformClient } from "../platform-client.ts";
import { noLongerWithFund } from "../room.ts";
import { longDate, playbookLine } from "../run-meeting.ts";
import { readOwnFiles } from "../sandboxed-folder.ts";
import { dismissedAnswer, hiredAnswer, joinedLine } from "../staffing.ts";
import { seatPrivateDir, type TeamFolders } from "../team-folders.ts";
import { MEANWHILE } from "../turn-messages.ts";
import {
  atOpen,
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
  risk,
  TEAM_AFTER,
} from "./canned-team.ts";
import {
  filesSchema,
  hired,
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

/** True when each of the seats has a turn and every first turn starts before any of them ends. */
export function openedWith(
  turns: readonly Received[],
  seats: readonly { id: string }[],
): boolean {
  const firsts = seats.map((seat) => turnsOf(turns, seat.id).at(0));
  const firstEnd = Math.min(...firsts.map((turn) => turn?.end ?? 0));
  return firsts.every((turn) => turn !== undefined && turn.start < firstEnd);
}

/** The first day: the fund opens with the two fixed seats, and the chair hires the analysts through its tool. */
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
  const hiringAt = (seat: { id: string }) =>
    at(answers, `hiring-${seat.id}-at`);
  const hiredAt = (seat: { id: string }) => at(answers, `hired-${seat.id}-at`);
  const head = `${longDate(date)}\n\n${playbookLine(folders.files)}`;
  checks.check(
    "5. the fund opens its first day with the portfolio manager and the risk officer, who start their day at the same time",
    openedWith(day1, atOpen(0)) &&
      new Set(
        day1
          .filter((turn) => turn.start <= hiringAt(HIRES[0]))
          .map((turn) => turn.seat),
      ).size === 2,
  );
  checks.check(
    "H. the chair hires each analyst through its tool, and the platform makes the id from the name",
    HIRES.every((seat) => answers.get(`hire-${seat.id}`) === hiredAnswer(seat)),
    HIRES.map((seat) => answers.get(`hire-${seat.id}`)).join(" | "),
  );
  checks.check(
    "H. each hire starts its day in the same run, before the chair's hire answers, with the date and the playbook line",
    HIRES.every((seat) => {
      const first = turnsOf(day1, seat.id).at(0);
      return (
        first !== undefined &&
        first.start >= hiringAt(seat) &&
        first.start <= hiredAt(seat) &&
        first.prompt.startsWith(head)
      );
    }),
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
    "5. every other seat's first message is the date and the playbook, and nothing else but who has joined since",
    [risk, ...HIRES].every((seat) => {
      const prompt = turnsOf(day1, seat.id).at(0)?.prompt ?? "";
      return (
        prompt.startsWith(head) &&
        prompt
          .slice(head.length)
          .split("\n\n")
          .every((part) => part.trim() === "" || joined.has(part))
      );
    }),
  );
}

/** The second day: every analyst starts at the open, and the chair lets one go and hires another in its place. */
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
    "H. a later day starts every analyst on the team at the open",
    openedWith(day2, atOpen(1)),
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
    "H. a turn of the analyst that runs when it is let go simply ends: its tools still work for it, and its note is recorded",
    turnsOf(day2, leaver.id).some(
      (turn) =>
        turn.start < at(answers, "dismissed-at") &&
        (turn.end ?? 0) > at(answers, "dismissed-at") &&
        turn.failed !== true,
    ) && answers.has("leaver-d2-after"),
    answers.get("leaver-d2-after"),
  );
  checks.check(
    "H. the analyst let go gets no turn after it, and the others are told with their next thing",
    turnsOf(day2, leaver.id).every(
      (turn) => turn.start < at(answers, "dismissed-at"),
    ) &&
      (answers.get("energy-d2-status") ?? "").includes(
        `${MEANWHILE}\n\n${gone}`,
      ),
  );
  const lateFirst = turnsOf(day2, industrials.id).at(0);
  checks.check(
    "H. letting an analyst go makes room: the chair hires the analyst the full team refused, who starts at once",
    (answers.get(`hire-${industrials.id}`) ?? "").startsWith(
      hiredAnswer(industrials),
    ) &&
      at(answers, `hiring-${industrials.id}-at`) >
        at(answers, "dismissed-at") &&
      lateFirst !== undefined &&
      lateFirst.start >= at(answers, `hiring-${industrials.id}-at`) &&
      lateFirst.start <= at(answers, `hired-${industrials.id}-at`),
    answers.get(`hire-${industrials.id}`),
  );
}

/** The third day: it starts exactly the seats still on the team, and nothing reaches the analyst let go. */
function checkAfterDismissal({
  day2,
  cut,
  answers,
  checks,
}: {
  day2: readonly Received[];
  cut: readonly Received[];
  answers: Answers;
  checks: Checks;
}): void {
  checks.check(
    "5. at the open every seat's first turn starts at the same time",
    openedWith(cut, TEAM_AFTER),
  );
  const after = day2.filter((turn) => turn.start > at(answers, "dismissed-at"));
  checks.check(
    "H. the day after the dismissal starts exactly the seats still on the team, and no turn lists the analyst let go",
    [...new Set(cut.map((turn) => turn.seat))].toSorted().join() ===
      TEAM_AFTER.map((seat) => seat.id)
        .toSorted()
        .join() &&
      [...after, ...cut].every(
        (turn) => !(turn.colleagues ?? "").includes(leaver.id),
      ),
  );
  checks.check(
    "H. a reminder for the analyst let go is not delivered",
    !(answers.get("pm-d3-opening") ?? "").includes(leaverReminder),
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
        (entry) => entry.seat === leaver.id && entry.kind === "note",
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

/** The record entries of the first day's hires, each marked by its brief. */
function hiredEntries(): Expected[] {
  return HIRES.map((seat) =>
    hired(pm.id, seat.id, seat.brief.slice(1, seat.brief.indexOf("]"))),
  );
}

/** The checks of the canned days on hiring and letting go. */
export const checkStaffing = {
  hiredEntries,
  hires: checkHires,
  dismissal: checkDismissal,
  afterDismissal: checkAfterDismissal,
  nothingDeleted: checkNothingDeleted,
};
