import { existsSync } from "node:fs";
import { z } from "zod";
import { noLongerWithFund } from "../address-problem.ts";
import { readOwnFiles } from "../sandboxed-folder.ts";
import type { ServerClient } from "../server-client.ts";
import { dismissedAnswer, hiredAnswer, joinedLine } from "../staffing.ts";
import { ownPrefix } from "../synced-folders.ts";
import { agentPrivateDir, type TeamFolders } from "../team-folders.ts";
import {
  filesSchema,
  hired,
  message,
  opensProcess,
  textOf,
  turnsOf,
  type Expected,
  type Received,
} from "./check-message-log.ts";
import type { Checks } from "./checks.ts";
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
} from "./scripted-team.ts";

type Answers = ReadonlyMap<string, string>;

const teamSessionIdsSchema = z.object({
  teamSessions: z.array(z.object({ id: z.string(), date: z.string() })),
});
const messageLogAgentsSchema = z.object({
  entries: z.array(
    z.object({
      agent: z.string(),
      kind: z.string(),
      toAgents: z.array(z.string()),
      body: z.string(),
    }),
  ),
  agents: z.array(z.object({ id: z.string(), name: z.string() })),
});

const at = (answers: Answers, key: string) =>
  Number(answers.get(key) ?? Infinity);

/** The agents that had a turn, sorted. */
function agentsOf(turns: readonly Received[]): string {
  return [...new Set(turns.map((turn) => turn.agent))].toSorted().join();
}

/** Checks the first day: the fund starts with the PM alone, and the PM hires the analysts through its tool. */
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
  const hiredAt = (agent: { id: string }) =>
    at(answers, `hired-${agent.id}-at`);
  checks.check(
    "5. the fund's first team session starts with the portfolio manager alone, and the risk officer, whom nothing reaches, has no turn",
    day1.at(0)?.agent === pm.id &&
      day1.every((turn) => turn.start >= (day1.at(0)?.start ?? Infinity)) &&
      turnsOf(day1, risk.id).length === 0,
  );
  checks.check(
    "H. the PM hires each analyst through its tool, and the server makes the id from the name",
    HIRES.every(
      (agent) => answers.get(`hire-${agent.id}`) === hiredAnswer(agent),
    ),
    HIRES.map((agent) => answers.get(`hire-${agent.id}`)).join(" | "),
  );
  checks.check(
    "H. a hire starts when the PM sends it work, after the hire call has answered, with the date and time, the playbook line and the private message",
    HIRES.every((agent) => {
      const first = turnsOf(day1, agent.id).at(0);
      return (
        first !== undefined &&
        first.start > hiredAt(agent) &&
        opensProcess(first.prompt, date, folders.files) &&
        first.prompt.includes(`${pm.name} (to you): [msg-pm-`)
      );
    }),
    HIRES.map((agent) =>
      turnsOf(day1, agent.id).at(0)?.prompt.slice(0, 160),
    ).join(" | "),
  );
  checks.check(
    "H. the PM sends a hire a private message in the turn that hired them",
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
        HIRES.filter((agent) => agent.id !== turn.agent).every((agent) =>
          (turn.colleagues ?? "").includes(`${agent.id}: ${agent.name}`),
        ),
      ),
  );
  const joined = new Set(HIRES.map(joinedLine));
  checks.check(
    "5. every other agent's first message is the date and time, the playbook line, who has joined since and what arrived for it",
    HIRES.every((agent) => {
      const prompt = turnsOf(day1, agent.id).at(0)?.prompt ?? "";
      const [, , ...rest] = prompt.split("\n\n");
      const arrived = rest.findIndex((part) => !joined.has(part));
      return (
        opensProcess(prompt, date, folders.files) &&
        rest[arrived] === "Messages for you:"
      );
    }),
  );
}

/** Checks the second day: only the PM starts, and it dismisses an analyst and hires another in its place. */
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
    "H. a later team session starts only the PM, and only the analysts that the PM sends work have a turn",
    day2.at(0)?.agent === pm.id &&
      agentsOf(day2) ===
        [pm.id, reminded.id, leaver.id, industrials.id].toSorted().join(),
    agentsOf(day2),
  );
  checks.check(
    "H. the PM dismisses an analyst: the answer says so, and every route to the analyst is denied with that sentence",
    answers.get("dismiss") === dismissedAnswer(leaver) &&
      answers.get("gone-message") === gone &&
      answers.get("gone-speak") === gone &&
      (answers.get("gone-reminder") ?? "").includes(gone),
    ["dismiss", "gone-message", "gone-speak", "gone-reminder"]
      .map((key) => answers.get(key))
      .join(" | "),
  );
  checks.check(
    "H. a turn of an analyst that is running when the PM dismisses it simply ends: its tools still work for it, and what it wrote at the end reaches the PM as its report",
    turnsOf(day2, leaver.id).some(
      (turn) =>
        turn.start < at(answers, "dismissed-at") &&
        (turn.end ?? 0) > at(answers, "dismissed-at") &&
        turn.failed !== true,
    ) && answers.has("leaver-d2-after"),
    answers.get("leaver-d2-after"),
  );
  checks.check(
    "H. the dismissed analyst gets no turn after it, and the others are told at the start of their next turn",
    turnsOf(day2, leaver.id).every(
      (turn) => turn.start < at(answers, "dismissed-at"),
    ) &&
      !(answers.get("energy-d2-status") ?? "").includes(gone) &&
      (answers.get("energy-d2-second") ?? "").includes(gone),
    answers.get("energy-d2-second"),
  );
  const lateFirst = turnsOf(day2, industrials.id).at(0);
  checks.check(
    "H. dismissing an analyst makes room: the PM hires the analyst whose hire was denied while the team was full, and that analyst starts when the PM sends it work",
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

/** Checks the third day: only the PM starts, the agents still on the team work, and nothing reaches the dismissed analyst. */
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
    "5. a team session starts with the PM alone",
    day3.at(0)?.agent === pm.id &&
      day3.every((turn) => turn.start >= (day3.at(0)?.start ?? Infinity)),
  );
  const after = day2.filter((turn) => turn.start > at(answers, "dismissed-at"));
  checks.check(
    "H. the team session after the dismissal has turns of exactly the agents still on the team, and no turn lists the dismissed analyst",
    agentsOf(day3) ===
      TEAM_AFTER.map((agent) => agent.id)
        .toSorted()
        .join() &&
      [...after, ...day3].every(
        (turn) => !(turn.colleagues ?? "").includes(leaver.id),
      ),
    agentsOf(day3),
  );
  checks.check(
    "H. a reminder for the dismissed analyst is not counted: the PM's index counts the one reminder still due",
    (answers.get("pm-d3-opening") ?? "").includes(
      "- Reminders due: 1 (get_reminders).",
    ) && !(answers.get("pm-d3-opening") ?? "").includes(leaverReminder),
    answers.get("pm-d3-opening")?.slice(0, 600),
  );
}

/** Checks at the end that the dismissed analyst had no turn on the resumed day, and that nothing of it is deleted. */
async function checkNothingDeleted({
  server,
  folders,
  dates,
  resumed,
  checks,
}: {
  server: ServerClient;
  folders: TeamFolders;
  dates: readonly string[];
  resumed: readonly Received[];
  checks: Checks;
}): Promise<void> {
  checks.check(
    "H. the dismissed analyst has no turn on the resumed day either",
    turnsOf(resumed, leaver.id).length === 0,
  );
  const files = filesSchema.parse(
    await server.must("read_all_files", {}, pm.id),
  ).files;
  const own = (file: string) =>
    files.find((given) => given.path === `${ownPrefix(leaver.id)}${file}`);
  const onServer = own(leaverFile);
  const onDisk = await readOwnFiles(folders, leaver, [leaverFile]);
  const teamSessionIds = teamSessionIdsSchema
    .parse(await server.must("list_team_sessions", {}, pm.id))
    .teamSessions.filter((teamSession) =>
      dates.slice(0, 2).includes(teamSession.date),
    )
    .map((teamSession) => teamSession.id);
  const logs = await Promise.all(
    teamSessionIds.map(async (teamSessionId) =>
      messageLogAgentsSchema.parse(
        await server.must("read_message_log", { teamSessionId }, pm.id),
      ),
    ),
  );
  const entries = logs.flatMap((messageLog) => messageLog.entries);
  const status = await server.must("get_status", {}, leaver.id);
  checks.check(
    "H. nothing of the dismissed analyst is deleted: its id and name in the list of agents, its own folder on disk and on the server (including what it wrote after it was dismissed), its entries and its pending reminder",
    onServer?.content === `${leaverText}\n` &&
      own(handoverFile)?.content === `${handoverText}\n` &&
      onDisk.get(leaverFile)?.toString("utf8") === `${leaverText}\n` &&
      existsSync(agentPrivateDir(folders, leaver.id)) &&
      entries.some(
        (entry) => entry.agent === leaver.id && entry.kind === "report",
      ) &&
      entries.some(
        (entry) =>
          entry.kind === "dismissed" &&
          entry.toAgents.includes(leaver.id) &&
          entry.body === DISMISS_REASON,
      ) &&
      logs.length === 2 &&
      logs.every((messageLog) =>
        messageLog.agents.some(
          (agent) => agent.id === leaver.id && agent.name === leaver.name,
        ),
      ) &&
      JSON.stringify(status).includes(leaverReminder),
    `${String(onServer !== undefined)} ${String(onDisk.has(leaverFile))}`,
  );
}

const hiredEntry = (agent: { id: string; brief: string }) =>
  hired(pm.id, agent.id, agent.brief.slice(1, agent.brief.indexOf("]")));

/** The PM's entries of the first day's hires, each marked by its brief, with the private messages it sent between them. */
function hiredEntries(): Expected[] {
  return [
    ...BEFORE_CUT.map(hiredEntry),
    message(pm.id, BEFORE_CUT[0].id, "msg-pm-tech-d1a"),
    message(pm.id, BEFORE_CUT[1].id, "msg-pm-health-d1"),
    ...HIRES.filter((agent) => !BEFORE_CUT.includes(agent)).map(hiredEntry),
  ];
}

/** The checks of the scripted days on hiring and dismissing. */
export const checkStaffing = {
  hiredEntries,
  hires: checkHires,
  dismissal: checkDismissal,
  afterDismissal: checkAfterDismissal,
  nothingDeleted: checkNothingDeleted,
};
