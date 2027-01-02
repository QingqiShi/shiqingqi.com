import { writeFileSync } from "node:fs";
import { readCliOptions } from "@tuja/dev-tools/read-cli-options";
import { z } from "zod";
import { addDays } from "#src/fund/ledger/add-days.ts";
import { addTradingDays } from "#src/fund/market/add-trading-days.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { liveSourceProvider } from "#src/research/live-source-provider.ts";
import { LogsFolder } from "../logs-folder.ts";
import { ProcessMetricsLog } from "../process-metrics-log.ts";
import { EARLIER_HEADING, WORK_HEADING } from "../resume-line.ts";
import { FIXED_AGENTS, Roster } from "../roster.ts";
import { resetSandbox } from "../run-in-sandbox.ts";
import {
  RESUME_LINE,
  runTeamSession,
  setBackLine,
} from "../run-team-session.ts";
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
import { runInOwnFolder } from "./call-tool.ts";
import { checkDay } from "./check-day.ts";
import { checkLateFill } from "./check-late-fill.ts";
import {
  filesSchema,
  note,
  opensPmProcess,
  turnsOf,
  type Received,
} from "./check-message-log.ts";
import { metricsProcesses } from "./check-metrics.ts";
import { checkSetBack } from "./check-set-back.ts";
import { Checks } from "./checks.ts";
import { putMadeUpDeposit } from "./put-made-up-deposit.ts";
import {
  draftPlan,
  firstId,
  heldView,
  ownFile,
  openQuestion,
  ownText,
  pm,
  PROCESS,
  reminder,
  scriptedDates,
  scriptedPm,
  teamFile,
  toldCashView,
} from "./scripted-pm.ts";
import { ScriptedStop, type ScriptedProcess } from "./scripted-waits.ts";
import { timeLimit } from "./time-limit.ts";
import { toolProblems } from "./tool-problems.ts";
import { userSetsBack } from "./user-sets-back.ts";

const teamSessionsSchema = z.object({
  teamSessions: z.array(z.object({ date: z.string(), status: z.string() })),
});
const ordersSchema = z.object({
  orders: z.array(
    z
      .object({
        id: z.string(),
        symbol: z.string(),
        status: z.string(),
        quantity: z.number().optional(),
      })
      .loose(),
  ),
});

/**
 * Plays two trading days with a scripted portfolio manager and no model,
 * through the real `Team`, the sandbox, the file sync and `logs/`. Each day
 * is one team session (`scriptedPm` says what the PM does in each).
 *
 * Day 1 takes two runner processes. A scripted stop interrupts the first
 * after the PM has placed one buy and had three refused. The second resumes
 * the team session in a new process. There the PM is told once that cash
 * has no current cash view, writes none, and the day ends anyway. Before
 * day 2 the user sets the PM's plan in the team's folder back to the draft,
 * and the PM's file in its own folder is deleted on disk. On day 2 the PM
 * writes a cash view, so the day ends after its first turn with no
 * reminder.
 * Then the user records fills of an open order.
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
  const [d1, d2] = dates;
  log(putMadeUpDeposit(d1));
  const roster = new Roster();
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
  const play = scriptedPm({ folders, dates, answers, now: () => state });
  const harness = await server.harnessValues();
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
    const metrics = new ProcessMetricsLog();
    const files = new SyncedFolders(folders, server, log);
    const logs = new LogsFolder(server, folders, pm.id, roster.nameOf, log);
    const team = new Team({
      folders,
      roster,
      server,
      values: harness,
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
          }
        },
        stop: () => {
          state.stoppedAt ??= Date.now();
        },
      },
      files,
      logs,
      metrics,
      log,
    });
    log(`\n=== Runner process ${String(index + 1)} (${date})`);
    const limit = state.slow ? 900_000 : 180_000;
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
          agents: team,
        }),
        limit,
        () =>
          `Runner process ${String(index + 1)} took more than ${String(limit / 1000)} s.`,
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
  const statusOf = async (date: string) =>
    teamSessionsSchema
      .parse(await server.must("list_team_sessions", {}, pm.id))
      .teamSessions.find((teamSession) => teamSession.date === date)?.status;
  const finishDay = (
    dayIndex: number,
    dayProcesses: readonly Received[][],
    expected: Parameters<typeof checkDay>[0]["expected"],
  ) =>
    checkDay({
      server,
      folders,
      date: dates[dayIndex],
      pmId: pm.id,
      nameOf: roster.nameOf,
      processesBefore: processesBefore[dayIndex],
      dayProcesses,
      expected,
      checks,
    });
  const answer = (key: string) => answers.get(key) ?? "";

  // Day 1: a scripted stop interrupts the first runner process; the second resumes the team session.
  await playProcess(PROCESS.day1Cut, 0, true);
  const opening = answer("d1-opening");
  checks.check(
    "5. the PM's first message is the date and time, the goal, the scoreboard and that this is the first session, with no screen, no playbook line and no meeting",
    opensPmProcess(opening, d1) &&
      (opening.split("\n\n", 1)[0] ?? "").endsWith(
        " Today is a trading day.",
      ) &&
      opening.includes(
        "\n\nThe scoreboard (get_status with scoreboard: true):\n- Return after costs since the start",
      ) &&
      opening.includes("\n\nThis is the team's first session.\n\n") &&
      !opening.includes("screen") &&
      !opening.includes("playbook") &&
      !/meeting/i.test(opening),
    opening,
  );
  checks.check(
    "N. run_screen stores conditions, saves its lists as a file in the research folder and says where the file is",
    /research folder at screen\/\S+\.json/.test(answer("screen")),
    answer("screen"),
  );
  const aapl = firstId(answer("order-aapl"));
  checks.check(
    "O. a buy that passes the server's checks is open at once, with no sign-off",
    aapl !== undefined &&
      ordersSchema
        .parse(await server.must("get_orders", {}, pm.id))
        .orders.some((order) => order.id === aapl && order.status === "open"),
    answer("order-aapl"),
  );
  const refused = (key: string, reason: string) =>
    answer(key).includes("message: The order was not placed.") &&
    answer(key).includes(reason);
  const refusals: [string, string, string][] = [
    ["refused-no-case", "with no case", "NVDA has no case"],
    [
      "refused-no-bear-case",
      "of a new holding whose case has no bear case",
      "its current case has no bear case",
    ],
    [
      "refused-purchase-limit",
      "above the purchase limit",
      "The purchase limit for one stock is",
    ],
  ];
  for (const [key, what, reason] of refusals) {
    checks.check(
      `O. the server refuses a buy ${what}, and the PM gets the refusal as its tool answer`,
      refused(key, reason),
      answer(key),
    );
  }
  checks.check(
    "V. the server refuses a case that rests on a view the PM dropped",
    answer("refused-dropped-view").includes("The view old-markets is dropped."),
    answer("refused-dropped-view"),
  );
  checks.check(
    "12. with cash above 10% and no current cash view, the PM is told to write one",
    toldCashView(answer("d1-told")),
    answer("d1-told").slice(0, 300),
  );
  const kept = filesSchema
    .parse(await server.must("read_all_files", {}, pm.id))
    .files.find((file) => file.path === `${ownPrefix(pm.id)}${ownFile}`);
  checks.check(
    "F. the server keeps a file of the PM's own folder at the end of its turn",
    kept?.content === `${ownText}\n`,
  );

  await playProcess(PROCESS.day1Resume, 0, false);
  const resume = answer("d1-resume");
  checks.check(
    "13. the PM starts again when the team session resumes, with the same opening, the resume line, what it wrote earlier and what the book shows it did",
    opensPmProcess(resume, d1) &&
      resume.includes(`\n\n${RESUME_LINE}\n\n${EARLIER_HEADING}`) &&
      resume.includes("[note-pm-d1-1]") &&
      resume.includes(WORK_HEADING) &&
      resume.includes(
        `- You placed: buy 2 AAPL at a limit of $100 (${aapl ?? "?"})`,
      ),
    resume.slice(-600),
  );
  checks.check(
    "O. the server refuses a buy above the limit for one main risk, and the PM gets the refusal as its tool answer",
    refused("refused-main-risk", "The limit for one main risk is"),
    answer("refused-main-risk"),
  );
  checks.check(
    "O. the PM cancels an order it placed",
    answer("cancelled") !== "" && !answer("cancelled").includes("error"),
    answer("cancelled"),
  );
  checks.check(
    "W. get_status gives the quantity of each open order",
    /quantity: 2\b/.test(answer("orders")),
    answer("orders").slice(0, 300),
  );
  checks.check(
    "12. the PM is told once of each check that fails; when it leaves the cash view unwritten, the team session ends anyway",
    turnsOf(processes[PROCESS.day1Resume], pm.id)
      .map((turn) => toldCashView(turn.prompt))
      .join() === "false,true" && (await statusOf(d1)) === "closed",
    String(await statusOf(d1)),
  );
  await finishDay(
    0,
    [processes[PROCESS.day1Cut], processes[PROCESS.day1Resume]],
    [
      note(pm.id, "note-pm-d1-1"),
      note(pm.id, "note-pm-d1-2"),
      note(pm.id, "note-pm-d1-3"),
    ],
  );

  // Day 2: the user set the PM's plan back, and the PM's own file is gone from the disk.
  await userSetsBack()(teamFile, 1);
  const removed = await runInOwnFolder(folders, pm, `rm ${ownFile}`);
  checks.check(
    "F. the PM's own file is deleted on disk",
    removed.exitCode === 0,
  );
  await playProcess(PROCESS.day2, 1, false);
  const day2 = processes[PROCESS.day2];
  await checkSetBack({
    server,
    folders,
    pmId: pm.id,
    checks,
    name: "F. when the user sets a file back between two days, the folder has the user's version before the first turn, and the PM is told",
    path: teamFile,
    version: 3,
    content: `${draftPlan}\n`,
    told: answer("d2-opening"),
  });
  checks.check(
    "F. at the next open the file is back in the PM's own folder",
    answer("d2-own-file").includes(ownText) &&
      (await readOwnFiles(folders, pm, [ownFile]))
        .get(ownFile)
        ?.toString("utf8") === `${ownText}\n`,
    answer("d2-own-file"),
  );
  checks.check(
    "V. the PM's opening lists the views it holds, with their confidence",
    answer("d2-opening").includes(
      `\n\nViews held (get_judgements): ${heldView} (medium confidence).\n`,
    ),
    answer("d2-opening").slice(0, 1200),
  );
  checks.check(
    "Q. the PM's opening lists the question that it left open the day before",
    answer("d2-opening").includes(
      `\n- MSFT: ${openQuestion} (opened on ${dates[0]}, no findings yet; `,
    ),
    answer("d2-opening").slice(0, 2400),
  );
  checks.check(
    "R. a due reminder is counted in the PM's opening without its text, and get_status lists it",
    answer("d2-opening").includes("- Reminders due: 1 (get_status).") &&
      !answer("d2-opening").includes(reminder) &&
      answer("d2-reminders").includes(reminder),
    answer("d2-opening").slice(0, 600),
  );
  checks.check(
    "12. when every check passes, the day ends after the PM's first turn with no reminder",
    turnsOf(day2, pm.id).length === 1 && (await statusOf(d2)) === "closed",
    String(await statusOf(d2)),
  );
  checks.check(
    "S. the opening of the second day tells the PM that the file was set back",
    answer("d2-opening").includes(setBackLine(teamFile)),
  );
  await finishDay(1, [day2], [note(pm.id, "note-pm-d2-1")]);

  checks.check(
    "T. every turn has the PM's tools and the built-in tools of the Claude Agent SDK, no tool of the former team, and no tool that returns the whole message log",
    problemsWithTools.length === 0,
    problemsWithTools.slice(0, 5).join("; "),
  );
  const nextOpening = await checkLateFill(server, pm.id, d2, checks);
  if (values.transcript !== undefined) {
    writeFileSync(
      values.transcript,
      JSON.stringify({ processes, nextOpening }, null, 1),
    );
  }

  // The scripted file in the PM's own folder is not the PM's work.
  await runInOwnFolder(
    folders,
    pm,
    `rm -f ${ownFile}; rmdir notes 2>/dev/null; true`,
  );

  console.log(
    checks.failures === 0
      ? `\nEvery case of the scripted days holds (${dates.join(", ")}; ${String(processes.flat().length)} turns).`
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
