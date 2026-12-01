import { writeFileSync } from "node:fs";
import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { z } from "zod";
import { addDays } from "#src/fund/ledger/add-days.ts";
import { addSessions } from "#src/fund/market/add-sessions.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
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
import { NO_MEETING } from "../room.ts";
import { FIXED_SEATS, Roster } from "../roster.ts";
import { resetSandbox, runInSandbox } from "../run-in-sandbox.ts";
import { longDate, runMeeting, setBackLine } from "../run-meeting.ts";
import { readOwnFiles } from "../sandboxed-folder.ts";
import { makeTeamFolders, teamFolders } from "../team-folders.ts";
import { Team } from "../team.ts";
import { MEANWHILE } from "../turn-messages.ts";
import { UsageReport } from "../usage-report.ts";
import { bashIn, writeCommand } from "./call-tool.ts";
import {
  CannedStop,
  cannedDates,
  cannedSeats,
  type CannedRun,
} from "./canned-seats.ts";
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
import { checkFirstDay } from "./check-first-day.ts";
import { checkLateFill } from "./check-late-fill.ts";
import { checkMeetings } from "./check-meetings.ts";
import { checkOperations, operationsRuns } from "./check-operations.ts";
import { checkPlaybook } from "./check-playbook.ts";
import {
  checkHearing,
  checkRecord,
  dismissed,
  filesSchema,
  hired,
  overlap,
  turnsOf,
  hand,
  handDown,
  idleNotes,
  message,
  note,
  said,
  type Expected,
  type Received,
} from "./check-record.ts";
import { checkSetBack } from "./check-set-back.ts";
import { checkStaffing } from "./check-staffing.ts";
import { checkTimeline } from "./check-timeline.ts";
import { Checks, count, labelled } from "./checks.ts";
import { ownerSetsBack } from "./owner-sets-back.ts";
import { putCannedPlaybook } from "./put-local-playbook.ts";
import { toolProblems } from "./tool-problems.ts";

const minutesListSchema = z.object({
  meetings: z.array(
    z.object({ date: z.string(), minutes: z.string().nullable() }),
  ),
});

/**
 * Plays three trading days with canned seats and no model, through the
 * real `Team`, the sandbox, the sync of versions and `records/`. The seats
 * work at the same time, so the checks look at what overlaps and what
 * caused what, never at one order of the whole day. The first day takes
 * two runs: a failure of the program cuts off the first after the chair
 * has hired three analysts, and the second resumes it in a new process,
 * hires the rest and closes after two turns to wrap up (minutes written
 * too early, then more work);
 * the second with no minutes, because the chair writes no minutes file
 * in its turn to wrap up; the third takes two runs: the first is cut off by
 * an error while the seats work by message, the second resumes it, holds
 * two meetings with the sign-off on both routes, and closes on the minutes
 * the chair wrote in its last turn. `--slow` gives every tool call and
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
  const platform = new PlatformClient(localBaseUrl(), runnerSecret(env));
  const log = (line: string) => {
    console.log(line);
  };
  const lastDate =
    values.date ??
    addSessions(addDays(exchangeDate(new Date(), "America/New_York"), 1), -2);
  const dates = cannedDates(lastDate);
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

  const setBack = ownerSetsBack();
  const play = cannedSeats({
    folders,
    platform,
    dates,
    answers,
    now: () => state,
    setBack,
  });

  let operations = new OperationsLog(dates[0]);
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
    operations = new OperationsLog(date);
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
        runMeeting(
          {
            platform,
            folders,
            files,
            records,
            roster,
            usage,
            log,
            operations,
            seats: newTeam(),
          },
          date,
        ),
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

  // Day 1, run 1: a failure of the program cuts the run off after the
  // chair has hired three analysts. Run 2 resumes it in a new process, as
  // after a crash: the chair hires the rest and writes minutes too early,
  // and reads a reply in its next turn, so the minutes are from before its
  // last turn and do not close the day; its turn to wrap up causes more
  // work, and a second one closes it.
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
      note(pm.id, "note-pm-d1-1"),
      note(pm.id, "note-pm-d1-mail"),
      message(pm.id, reminded.id, "msg-pm-energy"),
      note(pm.id, "note-pm-d1-2"),
      note(pm.id, "note-pm-d1-3"),
      note(consumer.id),
      message(consumer.id, pm.id, "msg-cons-pm"),
      note(consumer.id, "note-cons-d1"),
      note(reminded.id),
      note(reminded.id, "note-energy-d1"),
      note(leaver.id, "note-util-d1"),
      note(ideaAnalyst.id),
      note(ideaAnalyst.id, "note-tech-d1"),
      ...idleNotes(risk.id, otherAnalyst.id, againstAnalyst.id),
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

  // Day 2: a reminder on a seat's first turn; the chair writes no minutes
  // file in its turn to wrap up, so the day closes with no minutes. Before
  // it the owner sets the first day's minutes file back to its version 1.
  const minutes1 = `minutes/${d1}.md`;
  const setBackOf = { platform, folders, pmId: pm.id, checks, path: minutes1 };
  await setBack(minutes1, 1);
  await playRun(RUN.day2, 1, false);
  const day2 = runs[RUN.day2];
  checks.check(
    "F. a file that the owner set back between two days is in the folder as the owner's version before the first turn, and the chair is told",
    (answers.get("pm-d2-opening") ?? "").includes(setBackLine(minutes1)) &&
      (answers.get("pm-d2-set-back") ?? "").includes("written too early"),
    JSON.stringify(answers.get("pm-d2-set-back")),
  );
  await checkSetBack({
    ...setBackOf,
    name: "F. a change that the team makes after the owner set the file back again, and before it is told, goes below the owner's version, which the runner gets only from the next open",
    version: 4,
    content: `${unawareEdit}\n`,
  });
  checks.check(
    "R. a seat's first turn of the day brings the date and its reminders, and the chair's notes name them",
    (answers.get("energy-d2-first") ?? "").startsWith(`${longDate(d2)}\n\n`) &&
      (answers.get("energy-d2-first") ?? "").includes(
        `Your reminders due:\n- ${reminder}`,
      ) &&
      (answers.get("pm-d2-opening") ?? "").includes(reminder),
  );
  checks.check(
    "12. with no minutes file after the chair's turn to wrap up, the day closes with no minutes, and what the chair wrote at the end of that turn is only its note",
    turnsOf(day2, pm.id).length === 2 && (await minutesOf(d2)) === null,
    String(await minutesOf(d2)),
  );
  checkStaffing.dismissal({ day2, answers, checks });
  await finishDay(
    1,
    [day2],
    [
      dismissed(pm.id, leaver.id, "reason-util"),
      hired(pm.id, industrials.id, "brief-ind"),
      note(pm.id, "note-pm-d2-1"),
      note(pm.id, "note-pm-d2-2"),
      message(reminded.id, pm.id, "msg-energy-pm"),
      note(reminded.id, "note-energy-d2"),
      note(leaver.id, "note-util-d2"),
      ...idleNotes(
        risk.id,
        ideaAnalyst.id,
        otherAnalyst.id,
        againstAnalyst.id,
        industrials.id,
        consumer.id,
      ),
    ],
  );

  // Day 3, run 1: the seats work by message at the same time; a failure of
  // the program in one turn stops every session. Before it, the folder gets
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
    name: "F. at the next open the unsaved work is saved below the owner's version, the folder takes the owner's version, and the chair is told",
    version: 6,
    content: `[canned] minutes of ${d1}\n`,
    told: answers.get("pm-d3-opening") ?? "",
  });
  const pmOpening = turnsOf(cut, pm.id).at(0);
  const tech = turnsOf(cut, ideaAnalyst.id).at(1);
  const health = turnsOf(cut, otherAnalyst.id).at(1);
  checks.check(
    "1. two seats that each got a message work at the same time",
    tech !== undefined &&
      health !== undefined &&
      tech.prompt.includes("[msg-pm-tech]") &&
      health.prompt.includes("[msg-pm-health]") &&
      overlap(tech, health),
  );
  checks.check(
    "2. a message to an idle colleague starts its turn before the sender's turn ends",
    tech !== undefined &&
      pmOpening !== undefined &&
      tech.start >= Number(answers.get("pm-sent-tech-at") ?? Infinity) - 50 &&
      tech.start < (pmOpening.end ?? Infinity),
  );
  const riskFirst = answers.get("risk-first") ?? "";
  checks.check(
    "3. a busy colleague sees a message in the answer of its next tool call",
    turnsOf(cut, risk.id).length === 1 &&
      !(turnsOf(cut, risk.id)[0]?.prompt ?? "").includes("[msg-pm-risk]") &&
      riskFirst.includes(`${MEANWHILE}\n\nMessages for you:`) &&
      riskFirst.includes("[msg-pm-risk]"),
    riskFirst.slice(-300),
  );
  const consTurns = turnsOf(cut, consumer.id);
  checks.check(
    "3. one that calls nothing more sees it in a new turn right after",
    consTurns.length === 2 &&
      !(consTurns[0]?.prompt ?? "").includes("[msg-pm-cons]") &&
      (consTurns[1]?.prompt ?? "").includes("[msg-pm-cons]") &&
      (consTurns[1]?.start ?? 0) >= (consTurns[0]?.end ?? Infinity),
  );
  checks.check(
    "4. the sender sees the reply in a tool answer of the same turn",
    (pmOpening?.answers ?? []).some(
      (text) => text.includes(MEANWHILE) && text.includes("[msg-tech-pm]"),
    ),
  );
  checkStaffing.afterDismissal({ day2, cut, answers, checks });
  checks.check(
    "9. outside a meeting the hand tools are refused",
    count(answers.get("hands-outside") ?? "", NO_MEETING) === 2,
    answers.get("hands-outside"),
  );
  checks.check(
    "13. a run cut off by a failure of the program stops every session: no turn starts after it, every turn ends, the chair's included",
    state.stoppedAt !== undefined &&
      cut.every(
        (turn) =>
          turn.end !== undefined && turn.start <= (state.stoppedAt ?? 0),
      ) &&
      pmOpening?.failed === true &&
      health?.failed === true,
  );
  const platformPath = `${ownPrefix(ideaAnalyst.id)}${keptFile}`;
  const kept = filesSchema
    .parse(await platform.must("read_all_files", {}, pm.id))
    .files.find((file) => file.path === platformPath);
  checks.check(
    "F. the platform keeps a file of a seat's own folder at the end of its turn",
    kept?.content === `${keptText}\n`,
    platformPath,
  );
  const removed = await runInSandbox(folders, ideaAnalyst, `rm ${keptFile}`);
  checks.check("F. the file is deleted on disk", removed.exitCode === 0);

  // Day 3, run 2: the resume, two meetings, both routes of the sign-off.
  await playRun(RUN.day3Resume, 2, false);
  await checkSetBack({
    ...setBackOf,
    name: "F. the run that resumes the day tells the chair of the file again, and the owner's version stays the newest",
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
      message(pm.id, consumer.id, "msg-pm-cons"),
      message(pm.id, ideaAnalyst.id, "msg-pm-tech"),
      message(pm.id, otherAnalyst.id, "msg-pm-health"),
      note(risk.id, "note-risk-0"),
      note(consumer.id),
      note(consumer.id, "note-cons-1"),
      note(ideaAnalyst.id),
      message(ideaAnalyst.id, pm.id, "msg-tech-pm"),
      note(ideaAnalyst.id, "note-tech-1"),
      ...idleNotes(
        otherAnalyst.id,
        againstAnalyst.id,
        industrials.id,
        reminded.id,
      ),
      message(otherAnalyst.id, pm.id, "msg-health-pm"),
      said(otherAnalyst.id, "say-health-1"),
      note(otherAnalyst.id, "note-health-2"),
      said(pm.id, "say-pm-1"),
      said(pm.id, "say-pm-2"),
      said(pm.id, "say-pm-3"),
      said(pm.id, "say-pm-4"),
      message(pm.id, ideaAnalyst.id, "msg-pm-tech-2"),
      note(pm.id, "note-pm-3"),
      note(pm.id, "note-pm-4"),
      said(pm.id, "say-pm-5"),
      note(pm.id, "note-pm-5"),
      said(ideaAnalyst.id, "say-tech-1"),
      note(ideaAnalyst.id, "note-tech-2"),
      message(ideaAnalyst.id, pm.id, "msg-tech-pm-2"),
      note(ideaAnalyst.id, "note-tech-3"),
      said(ideaAnalyst.id, "say-tech-2"),
      note(ideaAnalyst.id, "note-tech-4"),
      hand(againstAnalyst.id),
      said(againstAnalyst.id, "say-fin-1"),
      note(againstAnalyst.id, "note-fin-1"),
      note(industrials.id, "note-ind-1"),
      hand(reminded.id),
      handDown(reminded.id),
      note(consumer.id, "note-cons-2"),
      hand(consumer.id),
      note(risk.id, "note-risk-1"),
      note(risk.id, "note-risk-sign"),
      note(risk.id, "note-risk-sign"),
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
    "T. every turn shows the tools of its seat's role, the agent process's own tools, and none returns the record",
    problemsWithTools.length === 0,
    problemsWithTools.slice(0, 5).join("; "),
  );
  await checkPlaybook({ platform, pmId: pm.id, folders, runs, checks });
  await checkLateFill(platform, pm.id, d3, checks);
  if (values.transcript !== undefined) {
    writeFileSync(values.transcript, JSON.stringify(runs, null, 1));
  }

  // The canned file in the seat's own folder is not the seat's work.
  await runInSandbox(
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
