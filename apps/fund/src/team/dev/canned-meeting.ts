import { writeFileSync } from "node:fs";
import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { z } from "zod";
import { addDays } from "#src/fund/ledger/add-days.ts";
import { addTradingDays } from "#src/fund/market/add-trading-days.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { EMPTY_BODY } from "#src/fund/record/empty-body.ts";
import { liveSourceProvider } from "#src/research/live-source-provider.ts";
import { KeptFolders, ownPrefix } from "../kept-folders.ts";
import { OperationsLog } from "../operations-log.ts";
import {
  appEnv,
  localBaseUrl,
  PlatformClient,
  runnerSecret,
} from "../platform-client.ts";
import { Records } from "../records.ts";
import { FIXED_SEATS, Roster } from "../roster.ts";
import { resetSandbox, runInSandbox } from "../run-in-sandbox.ts";
import { runMeeting, setBackLine, wrapUpLine } from "../run-meeting.ts";
import { readOwnFiles } from "../sandboxed-folder.ts";
import { makeTeamFolders, teamFolders } from "../team-folders.ts";
import { Team } from "../team.ts";
import { UsageReport } from "../usage-report.ts";
import { bashIn, runInOwnFolder, writeCommand } from "./call-tool.ts";
import { cannedDates, cannedSeats, type CannedRun } from "./canned-seats.ts";
import {
  againstAnalyst,
  consumer,
  industrials,
  ideaAnalyst,
  keptFile,
  RUN,
  keptText,
  leaver,
  nameOf,
  otherAnalyst,
  pm,
  reminded,
  unawareEdit,
  reminder,
  risk,
} from "./canned-team.ts";
import { CannedStop } from "./canned-waits.ts";
import { checkFirstDay } from "./check-first-day.ts";
import { checkLateFill } from "./check-late-fill.ts";
import { checkMeetings } from "./check-meetings.ts";
import { checkAnswers, checkMessages, shownTwice } from "./check-messages.ts";
import { checkOperations, operationsRuns } from "./check-operations.ts";
import { checkPlaybook } from "./check-playbook.ts";
import {
  checkHearing,
  checkRecord,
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
  opensRun,
  report,
  said,
  type Expected,
  type Received,
} from "./check-record.ts";
import { checkSetBack } from "./check-set-back.ts";
import { checkStaffing } from "./check-staffing.ts";
import { checkTimeline } from "./check-timeline.ts";
import { Checks, labelled } from "./checks.ts";
import { putCannedPlaybook } from "./put-local-playbook.ts";
import { putMadeUpDeposit } from "./put-made-up-deposit.ts";
import { toolProblems } from "./tool-problems.ts";
import { userSetsBack } from "./user-sets-back.ts";

const minutesListSchema = z.object({
  meetings: z.array(
    z.object({ date: z.string(), minutes: z.string().nullable() }),
  ),
});

/**
 * Plays three trading days with canned seats and no model, through the
 * real `Team`, the sandbox, the sync of versions and `records/`. The seats
 * work at the same time, so the checks look at what overlaps and what
 * caused what, never at one order of the whole day. Each day is one
 * session, which only the chair starts; every other seat starts when
 * something arrives for it. The first day takes two runs: a failure of
 * the program cuts off the first after the chair has hired three
 * analysts, and the second carries the session on in a new process, hires
 * the rest and ends on the chair's minutes; the second ends with no
 * minutes, after the chair is reminded once; the third takes two runs:
 * the first is cut off by an error while the seats work by message, the
 * second carries it on, holds two meetings with the sign-off on both
 * routes, and ends on the minutes the chair wrote in its last turn. The
 * platform takes each run as working on the morning of its date in New
 * York. `--slow` gives every tool call and
 * closing text seconds, as a person's would, for a replay of the timeline.
 */
async function main() {
  const values = readCliOptions({
    date: { type: "string" },
    transcript: { type: "string" },
    slow: { type: "boolean" },
  });
  const env = appEnv();
  putCannedPlaybook();
  const folders = teamFolders(env);
  makeTeamFolders(
    folders,
    FIXED_SEATS.map((seat) => seat.id),
  );
  // The platform takes each canned run as working on the morning of its
  // date in New York, and the clock runs on at the pace of real time.
  const clock = { base: 0, from: Date.now() };
  const clockNow = () => new Date(clock.base + Date.now() - clock.from);
  const platform = new PlatformClient(localBaseUrl(), runnerSecret(env), {
    clock: clockNow,
  });
  const log = (line: string) => {
    console.log(line);
  };
  const lastDate =
    values.date ??
    addTradingDays(
      addDays(exchangeDate(new Date(), "America/New_York"), 1),
      -2,
    );
  const dates = cannedDates(lastDate);
  log(putMadeUpDeposit(dates[0]));
  let roster = new Roster();
  let files = new KeptFolders(folders, platform, log);
  let records = new Records(platform, folders, pm.id, roster.nameOf, log);
  const checks = new Checks();
  const runs: Received[][] = Object.values(RUN).map(() => []);
  const problemsWithTools: string[] = [];
  const answers = new Map<string, string>();
  const state: CannedRun = {
    run: 0,
    day: 0,
    turns: runs[0],
    flags: new Set(),
    stoppedAt: undefined,
    slow: values.slow === true,
  };

  const setBack = userSetsBack();
  const play = cannedSeats({
    folders,
    platform,
    dates,
    answers,
    now: () => state,
    setBack,
  });

  let operations = new OperationsLog();
  const newTeam = () =>
    new Team({
      folders,
      roster,
      platform,
      research: liveSourceProvider({}),
      sessions: {
        run: async (call) => {
          problemsWithTools.push(...toolProblems(call));
          const turn: Received = {
            seat: call.seat.id,
            prompt: call.prompt,
            answers: [],
            answeredAt: [],
            start: Date.now(),
            colleagues: call.tools.find(
              (given) => given.name === "send_message",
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
      records,
      language: "en",
      operations,
      log,
    });
  const usage = new UsageReport();
  const runsBefore = dates.map((date) => operationsRuns(folders, date).length);
  const playRun = async (index: number, dayIndex: number, stopped: boolean) => {
    state.run = index;
    state.day = dayIndex;
    state.turns = runs[index];
    state.flags = new Set();
    state.stoppedAt = undefined;
    const date = dates[dayIndex];
    clock.base = Math.max(
      Date.parse(`${date}T13:00:00Z`),
      clockNow().getTime() + 60_000,
    );
    clock.from = Date.now();
    operations = new OperationsLog();
    log(`\n=== Run ${String(index + 1)} (${date})`);
    const limit = state.slow ? 900_000 : 180_000;
    let timer: NodeJS.Timeout | undefined;
    const watchdog = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const busy = state.turns
          .filter((turn) => turn.end === undefined)
          .map((turn) => turn.seat);
        reject(
          new Error(
            `Run ${String(index + 1)} took more than ${String(limit / 1000)} s; seats still in a turn: ${busy.join(", ") || "none"}.`,
          ),
        );
      }, limit);
    });
    try {
      await Promise.race([
        runMeeting({
          platform,
          folders,
          files,
          records,
          roster,
          usage,
          log,
          operations,
          language: "en",
          seats: newTeam(),
        }),
        watchdog,
      ]);
      checks.check(`run ${String(index + 1)} ends as planned`, !stopped);
    } catch (error) {
      checks.check(
        `run ${String(index + 1)} ends as planned`,
        stopped && error instanceof CannedStop,
        String(error),
      );
    } finally {
      clearTimeout(timer);
    }
  };
  const minutesOf = async (date: string) =>
    minutesListSchema
      .parse(await platform.must("list_meetings", {}, pm.id))
      .meetings.find((meeting) => meeting.date === date)?.minutes;
  const finishDay = async (
    dayIndex: number,
    dayRuns: readonly Received[][],
    expected: readonly Expected[],
  ) => {
    const date = dates[dayIndex];
    checkOperations({
      folders,
      date,
      runsBefore: runsBefore[dayIndex],
      runs: dayRuns,
      checks: labelled(checks, date),
    });
    for (const [index, turns] of dayRuns.entries()) {
      checkHearing({
        received: turns,
        expected,
        checks,
        label: `14. ${date} run ${String(index + 1)}`,
        complete: index === dayRuns.length - 1,
      });
    }
    await checkRecord({
      platform,
      folders,
      date,
      pmId: pm.id,
      nameOf,
      expected,
      received: dayRuns.flat(),
      checks: labelled(checks, date),
    });
    checkTimeline({ folders, date, dayRuns, checks });
  };

  // Day 1, run 1: the chair starts alone, and a failure of the program cuts
  // the run off after it has hired three analysts and sent two of them
  // work. Run 2 carries the session on in a new process, as after a crash:
  // the chair hires the rest and sends every analyst work, and the session
  // ends on the minutes it writes when the last reply comes.
  const [d1, d2, d3] = dates;
  await playRun(RUN.day1Cut, 0, true);
  roster = new Roster();
  files = new KeptFolders(folders, platform, log);
  records = new Records(platform, folders, pm.id, roster.nameOf, log);
  await playRun(RUN.day1Resume, 0, false);
  const day1 = [...runs[RUN.day1Cut], ...runs[RUN.day1Resume]];
  checkStaffing.hires({ day1, answers, folders, date: d1, checks });
  await finishDay(
    0,
    [runs[RUN.day1Cut], runs[RUN.day1Resume]],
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
    cut: runs[RUN.day1Cut],
    resumed: runs[RUN.day1Resume],
    answers,
    folders,
    platform,
    date: d1,
    minutesOf,
    checks,
  });

  // Day 2: a reminder that is due; the chair writes no minutes, is reminded
  // once and writes none then either, so the session ends with no minutes.
  // Before it the user sets the first day's minutes file back to its
  // version 1.
  const minutes1 = `minutes/${d1}.md`;
  const setBackOf = { platform, folders, pmId: pm.id, checks, path: minutes1 };
  await setBack(minutes1, 1);
  await playRun(RUN.day2, 1, false);
  const day2 = runs[RUN.day2];
  checks.check(
    "F. a file that the user set back between two days is in the folder as the user's version before the first turn, and the chair is told",
    (answers.get("pm-d2-opening") ?? "").includes(setBackLine(minutes1)) &&
      (answers.get("pm-d2-set-back") ?? "").includes("a draft of the minutes"),
    JSON.stringify(answers.get("pm-d2-set-back")),
  );
  await checkSetBack({
    ...setBackOf,
    name: "F. a change that the team makes after the user set the file back again, and before it is told, goes below the user's version, which the runner gets only from the next open",
    version: 4,
    content: `${unawareEdit}\n`,
  });
  checks.check(
    "R. a reminder that is due: the chair's index counts it and names no text of it, and get_reminders lists it to the chair and to the seat it is for",
    (answers.get("pm-d2-opening") ?? "").includes(
      "- Reminders due: 1 (get_reminders).",
    ) &&
      !(answers.get("pm-d2-opening") ?? "").includes(reminder) &&
      (answers.get("pm-d2-reminders") ?? "").includes(reminder) &&
      (answers.get("energy-d2-reminders") ?? "").includes(reminder) &&
      opensRun(answers.get("energy-d2-first") ?? "", d2, folders.files),
    answers.get("pm-d2-opening")?.slice(0, 600),
  );
  const pmDay2 = turnsOf(day2, pm.id);
  checks.check(
    "12. with no minutes the chair is reminded once, and when it writes none then either the session ends with no minutes, and what it wrote at the end of that turn is only its note",
    pmDay2
      .map((turn) => turn.prompt.endsWith(wrapUpLine(folders.files, d2)))
      .join() === "false,false,false,true" && (await minutesOf(d2)) === null,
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

  // Day 3, run 1: the chair starts alone and the others start when its
  // messages arrive; the seats work by message at the same time, and a
  // failure of the program in one turn stops every session. Before it, the folder gets
  // work on the file that no sync saw, as after a run that was killed.
  await runInSandbox(
    folders,
    pm,
    bashIn(
      folders.files,
      writeCommand(minutes1, "[canned] work that was not saved"),
    ),
  );
  await playRun(RUN.day3Cut, 2, true);
  const cut = runs[RUN.day3Cut];
  await checkSetBack({
    ...setBackOf,
    name: "F. at the next open the unsaved work is saved below the user's version, the folder takes the user's version, and the chair is told",
    version: 6,
    content: `[canned] minutes of ${d1}\n`,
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
  const platformPath = `${ownPrefix(ideaAnalyst.id)}${keptFile}`;
  const kept = filesSchema
    .parse(await platform.must("read_all_files", {}, pm.id))
    .files.find((file) => file.path === platformPath);
  checks.check(
    "F. the platform keeps a file of a seat's own folder at the end of its turn",
    kept?.content === `${keptText}\n`,
    platformPath,
  );
  const removed = await runInOwnFolder(folders, ideaAnalyst, `rm ${keptFile}`);
  checks.check("F. the file is deleted on disk", removed.exitCode === 0);

  // Day 3, run 2: the resume, two meetings, both routes of the sign-off.
  await playRun(RUN.day3Resume, 2, false);
  await checkSetBack({
    ...setBackOf,
    name: "F. the run that resumes the day tells the chair of the file again, and the user's version stays the newest",
    version: 6,
    content: `[canned] minutes of ${d1}\n`,
    told: answers.get("pm-resume") ?? "",
  });
  const resumed = runs[RUN.day3Resume];
  const back = await readOwnFiles(folders, ideaAnalyst, [keptFile]);
  checks.check(
    "F. at the next open the file is back in the seat's own folder",
    back.get(keptFile)?.toString("utf8") === `${keptText}\n`,
  );
  checkStaffing.afterDismissal({
    day2,
    day3: [...cut, ...resumed],
    answers,
    checks,
  });
  const twice = [
    ...shownTwice(runs[RUN.day1Cut], runs[RUN.day1Resume]),
    ...shownTwice(cut, resumed),
  ];
  checks.check(
    "13. a session carried on shows no seat as new what a turn that ended showed it before the interruption: it comes only as what came before",
    twice.length === 0,
    twice.join(", "),
  );
  await checkMeetings({
    resumed,
    date: d3,
    answers,
    folders,
    platform,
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
    platform,
    folders,
    dates,
    resumed,
    checks,
  });

  checks.check(
    "T. every turn shows the tools of its seat's role, the read tools of every seat, the agent process's own tools, and none returns the whole record",
    problemsWithTools.length === 0,
    problemsWithTools.slice(0, 5).join("; "),
  );
  checkAnswers(runs.flat(), checks);
  await checkPlaybook({ platform, pmId: pm.id, folders, runs, checks });
  const nextOpening = await checkLateFill(platform, pm.id, d3, checks);
  if (values.transcript !== undefined) {
    writeFileSync(
      values.transcript,
      JSON.stringify({ runs, nextOpening }, null, 1),
    );
  }

  // The canned file in the seat's own folder is not the seat's work.
  await runInOwnFolder(
    folders,
    ideaAnalyst,
    `rm -f ${keptFile}; rmdir notes 2>/dev/null; true`,
  );

  const hearing = runs.flat().filter((turn) => turn.hearing === true).length;
  console.log(
    checks.failures === 0
      ? `\nEvery case of the canned days holds (${dates.join(", ")}; ${String(runs.flat().length)} turns, ${String(hearing)} that only heard speech).`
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
