import { existsSync } from "node:fs";
import { z } from "zod";
import { ownPrefix } from "../kept-folders.ts";
import type { PlatformClient } from "../platform-client.ts";
import {
  EARLIER_HEADING,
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
import { MESSAGES_HEADING } from "../unheard.ts";
import {
  againstAnalyst,
  BEFORE_CUT,
  firstDayFile,
  firstDayText,
  HIRES,
  ideaAnalyst,
  industrials,
  otherAnalyst,
  pm,
  risk,
} from "./canned-team.ts";
import {
  filesSchema,
  opensRun,
  textOf,
  turnsOf,
  type Received,
} from "./check-record.ts";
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
 * has hired three analysts: the next start carries the session on, loads
 * them from the platform, starts the chair again with the index, and each
 * hire whose work was cut off gets it again; then the session ends on the
 * minutes the chair wrote, with no reminder.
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
    "5. the chair's first message is the date and time, the playbook line and the index, in counts only, with no heading of a meeting",
    opensRun(opening, date, folders.files) &&
      (opening.split("\n\n", 1)[0] ?? "").endsWith(
        " Today is a trading day.",
      ) &&
      /\n\nWhere things stand:\n- Net asset value: USD [\d,.]+, all in cash \(get_status\)\.$/.test(
        opening,
      ) &&
      !/meeting/i.test(opening),
    opening,
  );
  const minutes = await minutesOf(date);
  checks.check(
    "12. the session ends on the minutes the chair wrote, with no reminder",
    turnsOf(day, pm.id).every(
      (turn) => !turn.prompt.endsWith(wrapUpLine(folders.files, date)),
    ) && minutes === `[canned] minutes of ${date}`,
    String(minutes),
  );

  const afterCut = HIRES.filter((seat) => !BEFORE_CUT.includes(seat));
  const pmCut = turnsOf(cut, pm.id);
  const pmBack = turnsOf(resumed, pm.id).at(0);
  const resumeAt = pmBack?.start ?? Infinity;
  const at = (key: string) => Number(answers.get(key) ?? Infinity);
  checks.check(
    "13. a run cut off while the chair hires: the analysts hired before it are on the team when the session carries on, loaded from the platform, and the rest are hired after",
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
    "13. the chair starts again when the session carries on, with the date and time, the playbook line, the same index, the resume line and whom it hired",
    pmCut.length === 1 &&
      pmCut[0]?.failed === true &&
      pmBack?.prompt === pmResume &&
      opensRun(pmResume, date, folders.files) &&
      pmResume.includes("\n\nWhere things stand:\n- Net asset value: USD ") &&
      pmResume.includes(`${RESUME_LINE}\n\n${EARLIER_HEADING}\n\n`) &&
      BEFORE_CUT.every((seat) =>
        pmResume.includes(`You hired the ${seat.name} (${seat.id}).`),
      ) &&
      afterCut.every((seat) => !pmResume.includes(seat.name)),
    pmBack?.prompt.slice(-300),
  );
  const healthCut = turnsOf(cut, otherAnalyst.id);
  const healthBack = turnsOf(resumed, otherAnalyst.id).at(0)?.prompt ?? "";
  const techCut = turnsOf(cut, ideaAnalyst.id);
  const techBack = turnsOf(resumed, ideaAnalyst.id);
  checks.check(
    "13. a hire whose first turn was cut off gets its message again, with the date and time and the playbook line and no resume line; one whose turn ended starts only for its new message, with the resume line and the message it had before as what came before",
    healthCut.length === 1 &&
      healthCut[0]?.failed === true &&
      opensRun(healthBack, date, folders.files) &&
      healthBack.includes("[msg-pm-health-d1]") &&
      !healthBack.includes(RESUME_LINE) &&
      !healthBack.includes(seatResumeLine(undefined)) &&
      techCut.length === 1 &&
      techCut[0]?.failed !== true &&
      techBack.length === 1 &&
      (techBack[0]?.prompt ?? "").includes(seatResumeLine(undefined)) &&
      (techBack[0]?.prompt ?? "").includes(
        `${EARLIER_HEADING}\n\n${pm.name} (to you): [msg-pm-tech-d1a]`,
      ) &&
      (techBack[0]?.prompt ?? "")
        .split(`\n\n${MESSAGES_HEADING}\n\n`)
        .at(1)
        ?.includes("[msg-pm-tech-d1]") === true &&
      turnsOf(cut, againstAnalyst.id).length === 0,
    `${healthBack.slice(0, 300)} | ${techBack.map((turn) => turn.prompt.slice(-200)).join(" | ")}`,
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
