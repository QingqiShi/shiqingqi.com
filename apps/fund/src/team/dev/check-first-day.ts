import { existsSync } from "node:fs";
import { z } from "zod";
import { NO_IDEAL_PORTFOLIO } from "../finish-day.ts";
import { SESSION_WORK } from "../load-opening-facts.ts";
import {
  EARLIER_HEADING,
  RESUME_LINE,
  agentResumeLine,
} from "../run-team-session.ts";
import { readOwnFiles } from "../sandboxed-folder.ts";
import type { ServerClient } from "../server-client.ts";
import { joinedLine } from "../staffing.ts";
import { ownPrefix } from "../synced-folders.ts";
import {
  agentPrivateDir,
  agentProcessDir,
  type TeamFolders,
} from "../team-folders.ts";
import { ADDRESSED_HEADING } from "../undelivered.ts";
import {
  filesSchema,
  opensPmProcess,
  opensProcess,
  textOf,
  turnsOf,
  type Received,
} from "./check-message-log.ts";
import type { Checks } from "./checks.ts";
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
} from "./scripted-team.ts";

const messageLogSchema = z.object({
  entries: z.array(
    z.object({ kind: z.string(), toAgents: z.array(z.string()) }),
  ),
  agents: z.array(z.object({ id: z.string() })),
});

const sorted = (ids: readonly string[]) => ids.toSorted().join();

/**
 * Checks the first scripted day. A failure of the runner interrupts it after
 * the PM has hired three analysts. At the next start, the runner resumes the
 * team session and loads the analysts from the server. It starts the PM
 * again with the index, and gives each hire whose work was interrupted that
 * work again. Then the team session ends on the minutes the PM wrote, with
 * no reminder.
 */
export async function checkFirstDay({
  cut,
  resumed,
  answers,
  folders,
  server,
  date,
  minutesOf,
  checks,
}: {
  cut: readonly Received[];
  resumed: readonly Received[];
  answers: ReadonlyMap<string, string>;
  folders: TeamFolders;
  server: ServerClient;
  date: string;
  minutesOf: (date: string) => Promise<string | null | undefined>;
  checks: Checks;
}): Promise<void> {
  const day = [...cut, ...resumed];
  const opening = answers.get("pm-d1-opening") ?? "";
  checks.check(
    "5. the PM's first message is the date and time, the goal, the scoreboard, that this is the first session, and the session's work, with no playbook line and no heading of a meeting",
    opensPmProcess(opening, date) &&
      (opening.split("\n\n", 1)[0] ?? "").endsWith(
        " Today is a trading day.",
      ) &&
      opening.includes(
        "\n\nThe scoreboard (get_scoreboard):\n- Return after costs since the start",
      ) &&
      opening.includes("\n\nThis is the team's first session.\n\n") &&
      opening.endsWith(SESSION_WORK) &&
      !opening.includes("playbook") &&
      !/meeting/i.test(opening),
    opening,
  );
  const minutes = await minutesOf(date);
  const told = turnsOf(day, pm.id).filter((turn) =>
    turn.prompt.includes(NO_IDEAL_PORTFOLIO),
  );
  checks.check(
    "12. with no ideal portfolio and all of the fund in cash, the PM is told once of each; the team session then ends, with the minutes the PM wrote stored",
    told.length === 1 &&
      (told[0]?.prompt.includes("write_cash_view") ?? false) &&
      minutes === `[scripted] minutes of ${date}`,
    String(minutes),
  );

  const afterCut = HIRES.filter((agent) => !BEFORE_CUT.includes(agent));
  const pmCut = turnsOf(cut, pm.id);
  const pmBack = turnsOf(resumed, pm.id).at(0);
  const resumeAt = pmBack?.start ?? Infinity;
  const at = (key: string) => Number(answers.get(key) ?? Infinity);
  checks.check(
    "13. when a runner process is interrupted while the PM hires, the analysts hired before it are on the team when the team session resumes, loaded from the server, and the rest are hired afterwards",
    BEFORE_CUT.every(
      (agent) =>
        at(`hired-${agent.id}-at`) < resumeAt &&
        (pmBack?.colleagues ?? "").includes(`${agent.id}: ${agent.name}`),
    ) &&
      afterCut.every(
        (agent) =>
          at(`hiring-${agent.id}-at`) >= resumeAt &&
          !(pmBack?.colleagues ?? "").includes(agent.id),
      ),
    pmBack?.colleagues,
  );
  const pmResume = answers.get("pm-d1-resume") ?? "";
  checks.check(
    "13. the PM starts again when the team session resumes, with the same opening, the resume line and whom it hired",
    pmCut.length === 1 &&
      pmCut[0]?.failed === true &&
      pmBack?.prompt === pmResume &&
      opensPmProcess(pmResume, date) &&
      pmResume.includes(`${SESSION_WORK}\n\n`) &&
      pmResume.includes(`${RESUME_LINE}\n\n${EARLIER_HEADING}\n\n`) &&
      BEFORE_CUT.every((agent) =>
        pmResume.includes(`You hired the ${agent.name} (${agent.id}).`),
      ) &&
      afterCut.every((agent) => !pmResume.includes(agent.name)),
    pmBack?.prompt.slice(-300),
  );
  const healthCut = turnsOf(cut, otherAnalyst.id);
  const healthBack = turnsOf(resumed, otherAnalyst.id).at(0)?.prompt ?? "";
  const techCut = turnsOf(cut, ideaAnalyst.id);
  const techBack = turnsOf(resumed, ideaAnalyst.id);
  checks.check(
    "13. a hire whose first turn was interrupted gets its message again, with the date and time and the playbook line and no resume line; a hire whose turn ended starts only for its new message, with the resume line, and the message it had before is listed as earlier",
    healthCut.length === 1 &&
      healthCut[0]?.failed === true &&
      opensProcess(healthBack, date, folders.files) &&
      healthBack.includes("[msg-pm-health-d1]") &&
      !healthBack.includes(RESUME_LINE) &&
      !healthBack.includes(agentResumeLine(undefined)) &&
      techCut.length === 1 &&
      techCut[0]?.failed !== true &&
      techBack.length === 1 &&
      (techBack[0]?.prompt ?? "").includes(agentResumeLine(undefined)) &&
      (techBack[0]?.prompt ?? "").includes(
        `${EARLIER_HEADING}\n\n${pm.name} (to you): [msg-pm-tech-d1a]`,
      ) &&
      (techBack[0]?.prompt ?? "")
        .split(`\n\n${ADDRESSED_HEADING}\n\n`)
        .at(1)
        ?.includes("[msg-pm-tech-d1]") === true &&
      turnsOf(cut, againstAnalyst.id).length === 0,
    `${healthBack.slice(0, 300)} | ${techBack.map((turn) => turn.prompt.slice(-200)).join(" | ")}`,
  );

  const messageLog = messageLogSchema.parse(
    await server.must("read_message_log", {}, pm.id),
  );
  const hiredIds = messageLog.entries
    .filter((entry) => entry.kind === "hired")
    .flatMap((entry) => entry.toAgents);
  const analysts = messageLog.agents
    .map((agent) => agent.id)
    .filter((id) => id !== pm.id && id !== risk.id);
  const hireIds = HIRES.map((agent) => agent.id);
  checks.check(
    "H. across the interruption no analyst is hired twice and the server makes no id twice",
    hiredIds.length === HIRES.length &&
      sorted(hiredIds) === sorted(hireIds) &&
      sorted(analysts) === sorted(hireIds),
    `${hiredIds.join(" ")} | ${analysts.join(" ")}`,
  );
  const denied = answers.get("hire-denied") ?? "";
  checks.check(
    "H. with the team full, the PM's further hire is denied in its tool answer, and nothing else happens: no folders, no agent, no joined line, no turn and no entry",
    denied.includes("code: team_full") &&
      !existsSync(agentPrivateDir(folders, industrials.id)) &&
      !existsSync(agentProcessDir(folders, industrials.id)) &&
      !hiredIds.includes(industrials.id) &&
      !analysts.includes(industrials.id) &&
      day.every(
        (turn) =>
          turn.agent !== industrials.id &&
          !(turn.colleagues ?? "").includes(industrials.id) &&
          !textOf(turn).includes(joinedLine(industrials)),
      ),
    denied,
  );
  const files = filesSchema.parse(
    await server.must("read_all_files", {}, pm.id),
  ).files;
  const missing: string[] = [];
  for (const agent of HIRES) {
    const text = `${firstDayText(agent)}\n`;
    const onDisk = await readOwnFiles(folders, agent, [firstDayFile]);
    const kept = files.find(
      (file) => file.path === `${ownPrefix(agent.id)}${firstDayFile}`,
    );
    if (
      !existsSync(agentPrivateDir(folders, agent.id)) ||
      !existsSync(agentProcessDir(folders, agent.id)) ||
      onDisk.get(firstDayFile)?.toString("utf8") !== text ||
      kept?.content !== text
    ) {
      missing.push(agent.id);
    }
  }
  checks.check(
    "F. after the resume every hire has its own folders, and the file it keeps there is on the server",
    missing.length === 0,
    missing.join(" "),
  );
}
