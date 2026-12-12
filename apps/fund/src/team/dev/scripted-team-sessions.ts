import { writeFileSync } from "node:fs";
import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { z } from "zod";
import { addDays } from "#src/fund/ledger/add-days.ts";
import { addTradingDays } from "#src/fund/market/add-trading-days.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { EMPTY_BODY } from "#src/fund/message-log/empty-body.ts";
import { liveSourceProvider } from "#src/research/live-source-provider.ts";
import { NO_IDEAL_PORTFOLIO } from "../finish-day.ts";
import { LogsFolder } from "../logs-folder.ts";
import { ProcessMetricsLog } from "../process-metrics-log.ts";
import { FIXED_AGENTS, Roster } from "../roster.ts";
import { resetSandbox, runInSandbox } from "../run-in-sandbox.ts";
import { runTeamSession, setBackLine } from "../run-team-session.ts";
import { readOwnFiles } from "../sandboxed-folder.ts";
import {
  appEnv,
  localBaseUrl,
  ServerClient,
  runnerSecret,
} from "../server-client.ts";
import { SyncedFolders, ownPrefix } from "../synced-folders.ts";
import { makeTeamFolders, teamFolders } from "../team-folders.ts";
import { Team } from "../team.ts";
import { UsageReport } from "../usage-report.ts";
import { bashIn, runInOwnFolder, writeCommand } from "./call-tool.ts";
import { checkDay } from "./check-day.ts";
import { checkFirstDay } from "./check-first-day.ts";
import { checkLateFill } from "./check-late-fill.ts";
import { checkMeetings } from "./check-meetings.ts";
import {
  dismissed,
  filesSchema,
  hired,
  turnsOf,
  hand,
  handDown,
  meetingEnd,
  meetingStart,
  message,
  note,
  opensProcess,
  report,
  said,
  type Expected,
  type Received,
} from "./check-message-log.ts";
import {
  checkAnswers,
  checkMessages,
  deliveredTwice,
} from "./check-messages.ts";
import { metricsProcesses } from "./check-metrics.ts";
import { checkPlaybook } from "./check-playbook.ts";
import { checkSetBack } from "./check-set-back.ts";
import { checkStaffing } from "./check-staffing.ts";
import { Checks } from "./checks.ts";
import { putScriptedPlaybook } from "./put-local-playbook.ts";
import { putMadeUpDeposit } from "./put-made-up-deposit.ts";
import {
  scriptedDates,
  scriptedAgents,
  type ScriptedProcess,
} from "./scripted-agents.ts";
import {
  againstAnalyst,
  consumer,
  industrials,
  ideaAnalyst,
  syncedFile,
  PROCESS,
  syncedText,
  leaver,
  otherAnalyst,
  pm,
  reminded,
  unawareEdit,
  reminder,
  risk,
} from "./scripted-team.ts";
import { ScriptedStop } from "./scripted-waits.ts";
import { timeLimit } from "./time-limit.ts";
import { toolProblems } from "./tool-problems.ts";
import { userSetsBack } from "./user-sets-back.ts";

const minutesListSchema = z.object({
  teamSessions: z.array(
    z.object({ date: z.string(), minutes: z.string().nullable() }),
  ),
});

/**
 * Plays three trading days with scripted agents and no model, through the
 * real `Team`, the sandbox, the file sync and `logs/`. The agents work at
 * the same time, so the checks look at what overlaps and what caused what,
 * never at one order of the whole day. Each day is one team session. Only
 * the PM starts it; every other agent starts when something arrives for it.
 *
 * Day 1 takes two runner processes. A scripted stop interrupts the first
 * after the PM has hired three analysts. The second resumes the team
 * session in a new process and hires the rest. The PM writes no ideal
 * portfolio, is told so once, and the day ends on the PM's minutes.
 * Day 2 ends with no ideal portfolio and no minutes; the PM is told once.
 * Day 3 takes two runner processes. An error interrupts the first while the
 * agents work by private message. The second resumes the team session and
 * holds two meetings, with the sign-off by both routes. In its last turn the
 * PM writes the cases, the ideal portfolio, the settled differences, a cash
 * view and the minutes, so the day ends with no reminder.
 * The server treats each runner process as working on the morning of its
 * date in New York. `--slow` gives every tool call and closing text a pause
 * of seconds, as a person would take, so that the runner events can be
 * replayed.
 */
async function main() {
  const values = readCliOptions({
    date: { type: "string" },
    transcript: { type: "string" },
    slow: { type: "boolean" },
  });
  const env = appEnv();
  putScriptedPlaybook();
  const folders = teamFolders(env);
  makeTeamFolders(
    folders,
    FIXED_AGENTS.map((agent) => agent.id),
  );
  // The server takes each scripted runner process as working on the morning of its
  // date in New York, and the clock runs on at the pace of real time.
  const clock = { base: 0, from: Date.now() };
  const clockNow = () => new Date(clock.base + Date.now() - clock.from);
  const server = new ServerClient(localBaseUrl(), runnerSecret(env), {
    clock: clockNow,
  });
  const log = (line: string) => {
    console.log(line);
  };
  const today = exchangeDate(new Date(), "America/New_York");
  const lastDate = values.date ?? addTradingDays(addDays(today, 1), -2);
  const dates = scriptedDates(lastDate);
  log(putMadeUpDeposit(dates[0]));
  let roster = new Roster();
  let files = new SyncedFolders(folders, server, log);
  let logs = new LogsFolder(server, folders, pm.id, roster.nameOf, log);
  const checks = new Checks();
  const processes: Received[][] = Object.values(PROCESS).map(() => []);
  const problemsWithTools: string[] = [];
  const answers = new Map<string, string>();
  const state: ScriptedProcess = {
    processIndex: 0,
    day: 0,
    turns: processes[0],
    flags: new Set(),
    stoppedAt: undefined,
    slow: values.slow === true,
  };

  const setBack = userSetsBack();
  const play = scriptedAgents({
    folders,
    server,
    dates,
    answers,
    now: () => state,
    setBack,
  });

  let metrics = new ProcessMetricsLog();
  const newTeam = () =>
    new Team({
      folders,
      roster,
      server,
      research: liveSourceProvider({}),
      sessions: {
        run: async (call) => {
          problemsWithTools.push(...toolProblems(call));
          const turn: Received = {
            agent: call.agent.id,
            prompt: call.prompt,
            answers: [],
            answeredAt: [],
            start: Date.now(),
            colleagues: call.tools.find(
              (given) => given.name === "send_private_message",
            )?.description,
          };
          state.turns.push(turn);
          try {
            turn.wrote = await play(call, turn);
            return turn.wrote;
          } catch (error) {
            turn.failed = true;
            throw error;
          } finally {
            turn.end = Date.now();
            turn.hearing = turn.failed !== true && call.hearing();
          }
        },
        stop: () => {
          state.stoppedAt ??= Date.now();
        },
      },
      files,
      logs,
      language: "en",
      metrics,
      log,
    });
  const usage = new UsageReport();
  const processesBefore = dates.map(
    (date) => metricsProcesses(folders, date).length,
  );
  const playProcess = async (
    index: number,
    dayIndex: number,
    stopped: boolean,
  ) => {
    state.processIndex = index;
    state.day = dayIndex;
    state.turns = processes[index];
    state.flags = new Set();
    state.stoppedAt = undefined;
    const date = dates[dayIndex];
    clock.base = Math.max(
      Date.parse(`${date}T13:00:00Z`),
      clockNow().getTime() + 60_000,
    );
    clock.from = Date.now();
    metrics = new ProcessMetricsLog();
    log(`\n=== Runner process ${String(index + 1)} (${date})`);
    const limit = state.slow ? 900_000 : 180_000;
    const inTurn = () =>
      state.turns.filter((turn) => turn.end === undefined).map((t) => t.agent);
    try {
      await timeLimit(
        runTeamSession({
          server,
          folders,
          files,
          logs,
          roster,
          usage,
          log,
          metrics,
          language: "en",
          agents: newTeam(),
        }),
        limit,
        () =>
          `Runner process ${String(index + 1)} took more than ${String(limit / 1000)} s; agents still in a turn: ${inTurn().join(", ") || "none"}.`,
      );
      checks.check(
        `runner process ${String(index + 1)} ends as planned`,
        !stopped,
      );
    } catch (error) {
      checks.check(
        `runner process ${String(index + 1)} ends as planned`,
        stopped && error instanceof ScriptedStop,
        String(error),
      );
    }
  };
  const minutesOf = async (date: string) =>
    minutesListSchema
      .parse(await server.must("list_team_sessions", {}, pm.id))
      .teamSessions.find((teamSession) => teamSession.date === date)?.minutes;
  const finishDay = (
    dayIndex: number,
    dayProcesses: readonly Received[][],
    expected: readonly Expected[],
  ) =>
    checkDay({
      server,
      folders,
      date: dates[dayIndex],
      processesBefore: processesBefore[dayIndex],
      dayProcesses,
      expected,
      checks,
    });

  // Day 1, runner process 1: the PM starts alone. A scripted stop interrupts
  // the runner process after the PM has hired three analysts and sent two of
  // them work. Runner process 2 resumes the team session in a new process, as
  // after a crash. The PM hires the rest and sends every analyst work, and
  // the team session ends on the minutes the PM writes when the last reply
  // arrives.
  const [d1, d2, d3] = dates;
  await playProcess(PROCESS.day1Cut, 0, true);
  roster = new Roster();
  files = new SyncedFolders(folders, server, log);
  logs = new LogsFolder(server, folders, pm.id, roster.nameOf, log);
  await playProcess(PROCESS.day1Resume, 0, false);
  const day1 = [
    ...processes[PROCESS.day1Cut],
    ...processes[PROCESS.day1Resume],
  ];
  checkStaffing.hires({ day1, answers, folders, date: d1, checks });
  await finishDay(
    0,
    [processes[PROCESS.day1Cut], processes[PROCESS.day1Resume]],
    [
      ...checkStaffing.hiredEntries(),
      message(pm.id, ideaAnalyst.id, "msg-pm-tech-d1"),
      message(pm.id, consumer.id, "msg-pm-cons-d1"),
      message(pm.id, againstAnalyst.id, "msg-pm-fin-d1"),
      message(pm.id, reminded.id, "msg-pm-energy"),
      message(pm.id, leaver.id, "msg-pm-util-d1"),
      note(pm.id, "note-pm-d1-1"),
      note(pm.id, "note-pm-d1-2"),
      note(pm.id, "note-pm-d1-mail"),
      note(pm.id, "note-pm-d1-checks"),
      message(consumer.id, pm.id, "msg-cons-pm"),
      report(consumer.id, "report-cons-d1"),
      report(reminded.id, "report-energy-d1"),
      report(leaver.id, "report-util-d1"),
      report(ideaAnalyst.id, "report-tech-d1a"),
      report(ideaAnalyst.id, "report-tech-d1"),
      report(otherAnalyst.id, "report-health-d1"),
      report(againstAnalyst.id, "report-fin-d1"),
    ],
  );
  await checkFirstDay({
    cut: processes[PROCESS.day1Cut],
    resumed: processes[PROCESS.day1Resume],
    answers,
    folders,
    server,
    date: d1,
    minutesOf,
    checks,
  });

  // Day 2: a reminder is due. The PM writes no ideal portfolio, is told once
  // and still writes none, so the team session ends without it. Before the
  // day starts, the user sets the first day's minutes file back to its
  // version 1.
  const minutes1 = `minutes/${d1}.md`;
  const setBackOf = { server, folders, pmId: pm.id, checks, path: minutes1 };
  await setBack(minutes1, 1);
  await playProcess(PROCESS.day2, 1, false);
  const day2 = processes[PROCESS.day2];
  checks.check(
    "F. when the user sets a file back between two days, the folder has the user's version before the first turn, and the PM is told",
    (answers.get("pm-d2-opening") ?? "").includes(setBackLine(minutes1)) &&
      (answers.get("pm-d2-set-back") ?? "").includes("a draft of the minutes"),
    JSON.stringify(answers.get("pm-d2-set-back")),
  );
  await checkSetBack({
    ...setBackOf,
    name: "F. a change that the team makes after the user set the file back again and before the team is told goes below the user's version; the runner gets the user's version only at the next open",
    version: 4,
    content: `${unawareEdit}\n`,
  });
  checks.check(
    "R. a due reminder is counted in the PM's index without its text, and get_reminders lists it to the PM and to the agent it is for",
    (answers.get("pm-d2-opening") ?? "").includes(
      "- Reminders due: 1 (get_reminders).",
    ) &&
      !(answers.get("pm-d2-opening") ?? "").includes(reminder) &&
      (answers.get("pm-d2-reminders") ?? "").includes(reminder) &&
      (answers.get("energy-d2-reminders") ?? "").includes(reminder) &&
      opensProcess(answers.get("energy-d2-first") ?? "", d2, folders.files),
    answers.get("pm-d2-opening")?.slice(0, 600),
  );
  const pmDay2 = turnsOf(day2, pm.id);
  checks.check(
    "12. with no ideal portfolio, the PM is told once; when it still writes none, the team session ends anyway, with no minutes, and what the PM wrote at the end of that turn is only its note",
    pmDay2.map((turn) => turn.prompt.includes(NO_IDEAL_PORTFOLIO)).join() ===
      "false,false,false,true" && (await minutesOf(d2)) === null,
    String(await minutesOf(d2)),
  );
  checkStaffing.dismissal({ day2, answers, checks });
  await finishDay(
    1,
    [day2],
    [
      message(pm.id, reminded.id, "msg-pm-energy-d2"),
      message(pm.id, leaver.id, "msg-pm-util-d2"),
      dismissed(pm.id, leaver.id, "reason-util"),
      hired(pm.id, industrials.id, "brief-ind"),
      message(pm.id, industrials.id, "msg-pm-ind-d2"),
      note(pm.id, "note-pm-d2-1"),
      message(pm.id, reminded.id, "msg-pm-energy-d2b"),
      note(pm.id, "note-pm-d2-2"),
      note(pm.id, "note-pm-d2-3"),
      note(pm.id, "note-pm-d2-4"),
      message(reminded.id, pm.id, "msg-energy-pm"),
      report(reminded.id, "report-energy-d2"),
      report(reminded.id, "report-energy-d2b"),
      report(leaver.id, "report-util-d2"),
      report(industrials.id, "report-ind-d2"),
    ],
  );

  // Day 3, runner process 1: the PM starts alone, and each other agent
  // starts when a private message reaches it. The agents work by private
  // message at the same time, and a failure in one turn stops every agent
  // session. Before this, the team's files folder gets an edit to the minutes
  // file that no sync saw, as after a killed runner process.
  await runInSandbox(
    folders,
    pm,
    bashIn(
      folders.files,
      writeCommand(minutes1, "[scripted] work that was not saved"),
    ),
  );
  await playProcess(PROCESS.day3Cut, 2, true);
  const cut = processes[PROCESS.day3Cut];
  await checkSetBack({
    ...setBackOf,
    name: "F. at the next open, the unsaved work is saved below the user's version, the folder takes the user's version, and the PM is told",
    version: 6,
    content: `[scripted] minutes of ${d1}\n`,
    told: answers.get("pm-d3-opening") ?? "",
  });
  checkMessages({
    cut,
    date: d3,
    files: folders.files,
    answers,
    stoppedAt: state.stoppedAt,
    checks,
  });
  const serverPath = `${ownPrefix(ideaAnalyst.id)}${syncedFile}`;
  const kept = filesSchema
    .parse(await server.must("read_all_files", {}, pm.id))
    .files.find((file) => file.path === serverPath);
  checks.check(
    "F. the server keeps a file of an agent's own folder at the end of its turn",
    kept?.content === `${syncedText}\n`,
    serverPath,
  );
  const removed = await runInOwnFolder(
    folders,
    ideaAnalyst,
    `rm ${syncedFile}`,
  );
  checks.check("F. the file is deleted on disk", removed.exitCode === 0);

  // Day 3, runner process 2: the resume, two meetings, both routes of the sign-off.
  await playProcess(PROCESS.day3Resume, 2, false);
  await checkSetBack({
    ...setBackOf,
    name: "F. the runner process that resumes the day tells the PM about the file again, and the user's version stays the newest",
    version: 6,
    content: `[scripted] minutes of ${d1}\n`,
    told: answers.get("pm-resume") ?? "",
  });
  const resumed = processes[PROCESS.day3Resume];
  const back = await readOwnFiles(folders, ideaAnalyst, [syncedFile]);
  checks.check(
    "F. at the next open the file is back in the agent's own folder",
    back.get(syncedFile)?.toString("utf8") === `${syncedText}\n`,
  );
  checkStaffing.afterDismissal({
    day2,
    day3: [...cut, ...resumed],
    answers,
    checks,
  });
  const twice = [
    ...deliveredTwice(
      processes[PROCESS.day1Cut],
      processes[PROCESS.day1Resume],
    ),
    ...deliveredTwice(cut, resumed),
  ];
  checks.check(
    "13. a resumed team session never delivers to an agent as new what one of its ended turns was delivered before the interruption; it comes only as what came before",
    twice.length === 0,
    twice.join(", "),
  );
  await checkMeetings({
    resumed,
    date: d3,
    answers,
    folders,
    server,
    checks,
    minutesOf,
  });
  await finishDay(
    2,
    [cut, resumed],
    [
      message(pm.id, risk.id, "msg-pm-risk"),
      message(pm.id, risk.id, "msg-pm-risk-2"),
      message(pm.id, consumer.id, "msg-pm-cons"),
      message(pm.id, consumer.id, "msg-pm-cons-2"),
      message(pm.id, ideaAnalyst.id, "msg-pm-tech"),
      message(pm.id, otherAnalyst.id, "msg-pm-health"),
      report(risk.id, "report-risk-0"),
      report(risk.id, "report-risk-0b"),
      report(consumer.id, EMPTY_BODY.report),
      report(consumer.id, "report-cons-1"),
      message(ideaAnalyst.id, pm.id, "msg-tech-pm"),
      report(ideaAnalyst.id, "report-tech-1"),
      message(otherAnalyst.id, pm.id, "msg-health-pm"),
      report(otherAnalyst.id, "report-health-1"),
      note(otherAnalyst.id, "note-health-1"),
      said(otherAnalyst.id, "say-health-1"),
      note(otherAnalyst.id, "note-health-2"),
      note(pm.id, "note-pm-1"),
      note(pm.id, "note-pm-2"),
      meetingStart(pm.id),
      said(pm.id, "say-pm-1"),
      note(pm.id, "note-pm-3"),
      note(pm.id, "note-pm-4"),
      said(pm.id, "say-pm-2"),
      note(pm.id, "note-pm-5"),
      said(pm.id, "say-pm-3"),
      note(pm.id, "note-pm-6"),
      said(pm.id, "say-pm-4"),
      note(pm.id, "note-pm-7"),
      note(pm.id, "note-pm-8"),
      said(pm.id, "say-pm-last"),
      note(pm.id, "note-pm-9"),
      meetingEnd(pm.id),
      message(pm.id, ideaAnalyst.id, "msg-pm-tech-2"),
      note(pm.id, "note-pm-10"),
      note(pm.id, "note-pm-11"),
      note(pm.id, "note-pm-12"),
      meetingStart(pm.id),
      said(pm.id, "say-pm-5"),
      note(pm.id, "note-pm-13"),
      note(pm.id, "note-pm-14"),
      meetingEnd(pm.id),
      note(pm.id, "note-pm-15"),
      said(ideaAnalyst.id, "say-tech-1"),
      note(ideaAnalyst.id, "note-tech-2"),
      message(ideaAnalyst.id, pm.id, "msg-tech-pm-2"),
      report(ideaAnalyst.id, "report-tech-3"),
      said(ideaAnalyst.id, "say-tech-2"),
      note(ideaAnalyst.id, "note-tech-4"),
      hand(againstAnalyst.id),
      said(againstAnalyst.id, "say-fin-1"),
      note(againstAnalyst.id, "note-fin-1"),
      note(industrials.id, "note-ind-1"),
      hand(reminded.id),
      handDown(reminded.id),
      note(reminded.id, "note-energy-1"),
      note(consumer.id, "note-cons-2"),
      hand(consumer.id),
      note(risk.id, "note-risk-1"),
      note(risk.id, "note-risk-sign"),
      report(risk.id, "report-risk-sign"),
    ],
  );

  await checkStaffing.nothingDeleted({
    server,
    folders,
    dates,
    resumed,
    checks,
  });

  checks.check(
    "T. every turn has the tools of its agent's role, the read tools of every agent and the built-in tools of the Claude Agent SDK, and no tool returns the whole message log",
    problemsWithTools.length === 0,
    problemsWithTools.slice(0, 5).join("; "),
  );
  checkAnswers(processes.flat(), checks);
  await checkPlaybook({ server, pmId: pm.id, folders, processes, checks });
  const nextOpening = await checkLateFill(server, pm.id, d3, checks);
  if (values.transcript !== undefined) {
    writeFileSync(
      values.transcript,
      JSON.stringify({ processes, nextOpening }, null, 1),
    );
  }

  // The scripted file in the agent's own folder is not the agent's work.
  await runInOwnFolder(
    folders,
    ideaAnalyst,
    `rm -f ${syncedFile}; rmdir notes 2>/dev/null; true`,
  );

  const hearing = processes
    .flat()
    .filter((turn) => turn.hearing === true).length;
  console.log(
    checks.failures === 0
      ? `\nEvery case of the scripted days holds (${dates.join(", ")}; ${String(processes.flat().length)} turns, ${String(hearing)} that only heard speech).`
      : `\n${String(checks.failures)} check(s) failed.`,
  );
  if (checks.failures > 0) process.exitCode = 1;
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => resetSandbox());
