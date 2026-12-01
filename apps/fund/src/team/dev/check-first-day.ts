import { existsSync } from "node:fs";
import { z } from "zod";
import { ownPrefix } from "../kept-folders.ts";
import type { PlatformClient } from "../platform-client.ts";
import {
  EARLIER_HEADING,
  longDate,
  playbookLine,
  RESUME_LINE,
  seatResumeLine,
  wrapUpLine,
} from "../run-meeting.ts";
import { readOwnFiles } from "../sandboxed-folder.ts";
import { joinedLine } from "../staffing.ts";
import {
  seatPrivateDir,
  seatProcessDir,
  type TeamFolders,
} from "../team-folders.ts";
import {
  BEFORE_CUT,
  consumer,
  firstDayFile,
  firstDayText,
  HIRES,
  ideaAnalyst,
  industrials,
  pm,
  risk,
} from "./canned-team.ts";
import { filesSchema, textOf, turnsOf, type Received } from "./check-record.ts";
import type { Checks } from "./checks.ts";

const recordSchema = z.object({
  entries: z.array(
    z.object({ kind: z.string(), toSeats: z.array(z.string()) }),
  ),
  seats: z.array(z.object({ id: z.string() })),
});

const sorted = (ids: readonly string[]) => ids.toSorted().join();

/**
 * The first day, which a failure of the program cuts off after the chair
 * has hired three analysts: the resume loads them from the platform, starts
 * again each whose first turn was cut off and the chair, which hires the
 * rest; then the day closes after two turns to wrap up.
 */
export async function checkFirstDay({
  cut,
  resumed,
  answers,
  folders,
  platform,
  date,
  minutesOf,
  checks,
}: {
  cut: readonly Received[];
  resumed: readonly Received[];
  answers: ReadonlyMap<string, string>;
  folders: TeamFolders;
  platform: PlatformClient;
  date: string;
  minutesOf: (date: string) => Promise<string | null | undefined>;
  checks: Checks;
}): Promise<void> {
  const day = [...cut, ...resumed];
  const opening = answers.get("pm-d1-opening") ?? "";
  checks.check(
    "5. the chair's first message is the date, the playbook and the notes, with no heading of a meeting",
    opening.startsWith(`${longDate(date)}\n\n`) && !/meeting/i.test(opening),
    opening.slice(0, 200),
  );
  const wrapUp = wrapUpLine(folders.files, date);
  const minutes = await minutesOf(date);
  checks.check(
    "12. minutes from before the chair's last turn bring a turn to wrap up; it causes work, and a second one closes the day on its minutes",
    turnsOf(day, pm.id).filter((turn) => turn.prompt.endsWith(wrapUp))
      .length === 2 &&
      minutes === `[canned] minutes of ${date}` &&
      (answers.get("d1-wrap-1") ?? "").includes(
        `${folders.files}/minutes/${date}.md`,
      ),
    String(minutes),
  );
  const consumerTurns = turnsOf(day, consumer.id);
  checks.check(
    "3. a seat that calls nothing more gets a message in a new turn right after",
    consumerTurns.length === 2 &&
      textOf(consumerTurns[1]).includes("[msg-pm-cons-d1]") &&
      !textOf(consumerTurns[0]).includes("[msg-pm-cons-d1]"),
  );

  const afterCut = HIRES.filter((seat) => !BEFORE_CUT.includes(seat));
  const pmCut = turnsOf(cut, pm.id);
  const pmBack = turnsOf(resumed, pm.id).at(0);
  const resumeAt = pmBack?.start ?? Infinity;
  const at = (key: string) => Number(answers.get(key) ?? Infinity);
  checks.check(
    "13. a run cut off while the chair hires: the analysts hired before it are on the team when the day resumes, loaded from the platform, and the rest are hired after",
    BEFORE_CUT.every(
      (seat) =>
        at(`hired-${seat.id}-at`) < resumeAt &&
        (pmBack?.colleagues ?? "").includes(`${seat.id}: ${seat.name}`),
    ) &&
      afterCut.every(
        (seat) =>
          at(`hiring-${seat.id}-at`) >= resumeAt &&
          !(pmBack?.colleagues ?? "").includes(seat.id),
      ),
    pmBack?.colleagues,
  );
  const pmResume = answers.get("pm-d1-resume") ?? "";
  checks.check(
    "13. the chair whose turn was cut off while it hired starts its day again on the resume, with the date, the playbook, the resume line and whom it hired",
    pmCut.length === 1 &&
      pmCut[0]?.failed === true &&
      pmBack?.prompt === pmResume &&
      pmResume.startsWith(`${longDate(date)}\n\n`) &&
      pmResume.includes(playbookLine(folders.files)) &&
      pmResume.includes(`${RESUME_LINE}\n\n${EARLIER_HEADING}\n\n`) &&
      BEFORE_CUT.every((seat) =>
        pmResume.includes(`You hired the ${seat.name} (${seat.id}).`),
      ) &&
      afterCut.every((seat) => !pmResume.includes(seat.name)),
    pmBack?.prompt.slice(-300),
  );
  const head = `${longDate(date)}\n\n${playbookLine(folders.files)}`;
  const cutShort = BEFORE_CUT.filter(
    (seat) => turnsOf(cut, seat.id).at(0)?.failed === true,
  );
  const techCut = turnsOf(cut, ideaAnalyst.id);
  const techBack = turnsOf(resumed, ideaAnalyst.id);
  checks.check(
    "13. on the resume each hire whose first turn was cut off starts its day again, with the date and the playbook and no resume line, and one whose first turn ended is not started again",
    cutShort.length === 2 &&
      cutShort.every((seat) => {
        const back = turnsOf(resumed, seat.id).at(0)?.prompt ?? "";
        return back.startsWith(head) && !back.includes(RESUME_LINE);
      }) &&
      techCut.length === 1 &&
      techCut[0]?.failed !== true &&
      techBack.length === 1 &&
      (techBack[0]?.prompt ?? "").includes(seatResumeLine(undefined)) &&
      (techBack[0]?.prompt ?? "").includes("[msg-pm-tech-d1]"),
    techBack.map((turn) => turn.prompt.slice(-200)).join(" | "),
  );

  const record = recordSchema.parse(
    await platform.must("read_record", {}, pm.id),
  );
  const hiredIds = record.entries
    .filter((entry) => entry.kind === "hired")
    .flatMap((entry) => entry.toSeats);
  const analysts = record.seats
    .map((seat) => seat.id)
    .filter((id) => id !== pm.id && id !== risk.id);
  const hireIds = HIRES.map((seat) => seat.id);
  checks.check(
    "H. across the cut no analyst is hired twice and the platform makes no id twice",
    hiredIds.length === HIRES.length &&
      sorted(hiredIds) === sorted(hireIds) &&
      sorted(analysts) === sorted(hireIds),
    `${hiredIds.join(" ")} | ${analysts.join(" ")}`,
  );
  const refusal = answers.get("hire-refused") ?? "";
  checks.check(
    "H. with the team full, the chair's further hire is refused in its tool answer, and nothing else happens: no folders, no seat, no joined line, no turn and no entry",
    refusal.includes('"code":"team_full"') &&
      !existsSync(seatPrivateDir(folders, industrials.id)) &&
      !existsSync(seatProcessDir(folders, industrials.id)) &&
      !hiredIds.includes(industrials.id) &&
      !analysts.includes(industrials.id) &&
      day.every(
        (turn) =>
          turn.seat !== industrials.id &&
          !(turn.colleagues ?? "").includes(industrials.id) &&
          !textOf(turn).includes(joinedLine(industrials)),
      ),
    refusal,
  );
  const files = filesSchema.parse(
    await platform.must("read_all_files", {}, pm.id),
  ).files;
  const missing: string[] = [];
  for (const seat of HIRES) {
    const text = `${firstDayText(seat)}\n`;
    const onDisk = await readOwnFiles(folders, seat, [firstDayFile]);
    const kept = files.find(
      (file) => file.path === `${ownPrefix(seat.id)}${firstDayFile}`,
    );
    if (
      !existsSync(seatPrivateDir(folders, seat.id)) ||
      !existsSync(seatProcessDir(folders, seat.id)) ||
      onDisk.get(firstDayFile)?.toString("utf8") !== text ||
      kept?.content !== text
    ) {
      missing.push(seat.id);
    }
  }
  checks.check(
    "F. after the resume every hire has its own folders, and the file it keeps there is on the platform",
    missing.length === 0,
    missing.join(" "),
  );
}
