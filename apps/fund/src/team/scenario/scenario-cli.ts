import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { LOCAL_DB_DIR } from "#src/db/dev/local-db-dir.ts";
import { reportLanguageFromEnv } from "#src/fund/trade-log/say-in.ts";
import { liveSourceProvider } from "#src/research/live-source-provider.ts";
import {
  APP_DIR,
  DEFAULT_TEAM_DIR,
  DEV_TEAM_DIR,
  teamDir,
} from "#src/research/research-dir.ts";
import type { SourceProvider } from "#src/research/types.ts";
import {
  readScenarioMarker,
  writeScenarioMarker,
} from "#src/scenario/scenario-marker.ts";
import { putLocalPlaybook } from "../dev/put-local-playbook.ts";
import { putMadeUpDeposit } from "../dev/put-made-up-deposit.ts";
import { LogsFolder } from "../logs-folder.ts";
import { ProcessMetricsLog } from "../process-metrics-log.ts";
import { analystAgent, FIXED_AGENTS, fixedAgent, Roster } from "../roster.ts";
import { resetSandbox } from "../run-in-sandbox.ts";
import { runRunnerProcess } from "../run-runner-process.ts";
import { runTeamSession } from "../run-team-session.ts";
import {
  appEnv,
  localBaseUrl,
  ServerClient,
  runnerSecret,
} from "../server-client.ts";
import { SyncedFolders } from "../synced-folders.ts";
import {
  makeTeamFolders,
  teamFolders,
  type TeamFolders,
} from "../team-folders.ts";
import { Team } from "../team.ts";
import { UsageReport } from "../usage-report.ts";
import { checkScenario } from "./check-scenario.ts";
import { loadScenario, type Scenario } from "./load-scenario.ts";
import { scenarioSourceProvider } from "./scenario-source-provider.ts";
import { ScriptedSessions } from "./scripted-sessions.ts";
import { standInWeb } from "./stand-in-web.ts";

const USAGE = `Usage:
  pnpm fund:scenario build --file <scenario.json> --playbook <playbook.md>   plays the scenario's past team sessions on an empty local fund, after putting the playbook and a made-up deposit into it
  pnpm fund:scenario check                          the dry run, with no model
  pnpm fund:scenario runner [--date YYYY-MM-DD] [--dry-run] [--agent <id> --prompt <text>]`;

const teamSessionsSchema = z.object({
  teamSessions: z.array(z.object({ date: z.string() })),
});
const unknownAgentSchema = z.object({
  error: z.object({ code: z.literal("unknown_agent") }),
});
const ordersSchema = z.object({
  orders: z.array(z.object({ id: z.string(), symbol: z.string() })),
});
const barsSchema = z.object({
  bars: z.record(
    z.string(),
    z.array(z.object({ date: z.string(), close: z.number() })),
  ),
});

function log(line: string): void {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
}

/**
 * Throws unless `pnpm dev` uses this worktree's local database. A scenario
 * may change only that database.
 */
function requireLocalFund(env: Partial<Record<string, string>>): void {
  if (env.FUND_DATABASE_URL !== undefined) {
    throw new Error(
      "FUND_DATABASE_URL is set, so `pnpm dev` does not use the local database. A scenario runs only on the local database.",
    );
  }
  if (!existsSync(LOCAL_DB_DIR)) {
    throw new Error(
      `There is no local database at ${LOCAL_DB_DIR}: start \`pnpm dev\` in apps/fund first.`,
    );
  }
}

/** The scenario's team folders, with the other teams' folders hidden from the sandbox. */
function scenarioFolders(
  scenario: Scenario,
  env: Partial<Record<string, string>>,
): TeamFolders {
  const folders = teamFolders({ FUND_TEAM_DIR: scenario.teamDir });
  const others = [...new Set([DEFAULT_TEAM_DIR, DEV_TEAM_DIR, teamDir(env)])];
  if (others.includes(folders.root)) {
    throw new Error(
      `The scenario's team folder (${folders.root}) is another team's. Give it a folder of its own.`,
    );
  }
  return { ...folders, hidden: others };
}

function scenarioResearch(
  scenario: Scenario,
  env: Partial<Record<string, string>>,
): SourceProvider {
  return scenarioSourceProvider(
    liveSourceProvider({ secUserAgent: env.FUND_SEC_USER_AGENT || undefined }),
    scenario,
  );
}

/** The scenario that `build` marked the local database with. */
function markedScenario(): { file: string; scenario: Scenario } {
  const marker = readScenarioMarker(LOCAL_DB_DIR);
  if (marker === null) {
    throw new Error(
      "The local database was not built from a scenario. Run `pnpm fund:scenario build --file <scenario.json>` on an empty local fund first.",
    );
  }
  return { file: marker.file, scenario: loadScenario(marker.file) };
}

/** The user's sign-in session cookie from `fund:session`, for the routes that need a signed-in user. */
function userCookie(): string {
  const printed = execFileSync("pnpm", ["--silent", "fund:session"], {
    cwd: APP_DIR,
    encoding: "utf8",
  });
  const cookie = /^Cookie: (\S+=\S+)$/m.exec(printed)?.[1];
  if (cookie === undefined) throw new Error("fund:session printed no cookie.");
  return cookie;
}

async function recordFill(
  baseUrl: string,
  cookie: string,
  orderId: string,
  fill: { quantity: number; price: number; fee: number; filledOn: string },
): Promise<void> {
  const response = await fetch(`${baseUrl}/api/orders/${orderId}/fill`, {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: new URL(baseUrl).origin,
      Referer: `${baseUrl}/`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(fill),
  });
  if (!response.ok) {
    throw new Error(
      `The fill of ${orderId} was denied (${String(response.status)}): ${(await response.text()).slice(0, 300)}`,
    );
  }
}

async function build(file: string, playbookFile: string): Promise<void> {
  const env = appEnv();
  requireLocalFund(env);
  const scenarioFile = path.resolve(file);
  const scenario = loadScenario(scenarioFile);
  const folders = scenarioFolders(scenario, env);
  const baseUrl = localBaseUrl();
  // The server's clock is set to the morning of each past team session's
  // date in New York, so that the orders it places start on that date.
  const clock = { base: 0, from: Date.now() };
  const server = new ServerClient(baseUrl, runnerSecret(env), {
    clock: () => new Date(clock.base + Date.now() - clock.from),
  });
  const pm = fixedAgent("pm");
  // The scenario's analysts are sent each time a team session opens. The
  // server adds them only once, and the team it returns is the roster from
  // then on.
  const roster = new Roster({ seeded: scenario.analysts.map(analystAgent) });

  // A fund that has never opened a team session has no roster, so the server answers unknown_agent.
  const listed = await server.call("list_team_sessions", {}, pm.id);
  if (!listed.ok && !unknownAgentSchema.safeParse(listed.body).success) {
    throw new Error(
      `list_team_sessions failed with ${String(listed.status)}: ${JSON.stringify(listed.body).slice(0, 300)}`,
    );
  }
  const teamSessions = listed.ok
    ? teamSessionsSchema.parse(listed.body).teamSessions
    : [];
  if (teamSessions.length > 0) {
    throw new Error(
      `The local fund has ${String(teamSessions.length)} team session(s). Build a scenario on an empty local fund: stop \`pnpm dev\`, delete apps/fund/.fund-db and start it again.`,
    );
  }
  const put = putLocalPlaybook(path.resolve(playbookFile));
  log(
    put
      ? "Put the playbook into the local fund."
      : "The local fund has a playbook already: left as it is.",
  );
  // Marked first, so that the deposit buys the benchmark at the scenario's price.
  writeScenarioMarker(LOCAL_DB_DIR, {
    file: scenarioFile,
    prices: scenario.prices,
  });
  log(`Marked the local database as the scenario ${scenario.name}.`);
  log(putMadeUpDeposit(scenario.history[0].date));

  for (const dir of [
    folders.files,
    folders.logs,
    folders.private,
    folders.agents,
    folders.research,
  ]) {
    rmSync(dir, { recursive: true, force: true });
  }
  makeTeamFolders(
    folders,
    FIXED_AGENTS.map((agent) => agent.id),
  );

  const sessions = new ScriptedSessions(folders, roster, server);
  const research = scenarioResearch(scenario, env);
  const cookie = userCookie();
  for (const [index, teamSession] of scenario.history.entries()) {
    log(`== The team session of ${teamSession.date}`);
    const files = new SyncedFolders(folders, server, log);
    const logs = new LogsFolder(server, folders, pm.id, roster.nameOf, log);
    clock.base = Date.parse(`${teamSession.date}T13:00:00Z`);
    clock.from = Date.now();
    const metrics = new ProcessMetricsLog();
    const team = new Team({
      folders,
      roster,
      server,
      files,
      logs,
      research,
      sessions,
      language: reportLanguageFromEnv(env.FUND_REPORT_LANGUAGE),
      metrics,
      log,
      web: standInWeb(scenario.articles),
    });
    sessions.play(teamSession);
    await runTeamSession({
      agents: team,
      server,
      folders,
      files,
      logs,
      roster,
      usage: new UsageReport(),
      metrics,
      log,
      language: reportLanguageFromEnv(env.FUND_REPORT_LANGUAGE),
    });
    sessions.checkDone();
    server.teamSessionId = undefined;
    // The server knows the agents only after the first team session opens.
    if (index === 0) await checkBars(server, scenario, teamSession.date);
    if (teamSession.fills.length === 0) continue;
    const { orders } = ordersSchema.parse(
      await server.must("get_orders", { status: ["open"] }, pm.id),
    );
    for (const { symbol, ...fill } of teamSession.fills) {
      const order = orders.find((candidate) => candidate.symbol === symbol);
      if (order === undefined) {
        throw new Error(`No open order of ${symbol} to fill.`);
      }
      await recordFill(baseUrl, cookie, order.id, fill);
      log(
        `Filled ${symbol}: ${String(fill.quantity)} at ${String(fill.price)} on ${fill.filledOn}.`,
      );
    }
  }
  log(
    `Built: ${String(scenario.history.length)} team sessions. The scenario's team session is ${scenario.teamSessionDate}: pnpm fund:scenario runner`,
  );
}

/** Throws unless the server's bars for each symbol match the scenario's closes up to `through`, the date the server treats as today. */
async function checkBars(
  server: ServerClient,
  scenario: Scenario,
  through: string,
): Promise<void> {
  const pm = fixedAgent("pm");
  for (const [symbol, prices] of Object.entries(scenario.prices)) {
    const { bars } = barsSchema.parse(
      await server.must(
        "get_bars",
        { symbols: [symbol], from: prices.from },
        pm.id,
      ),
    );
    const stored = bars[symbol] ?? [];
    const wrong = prices.bars.filter(
      (bar) =>
        stored.find((given) => given.date === bar.date)?.close !== bar.close &&
        bar.date <= through,
    );
    if (wrong.length > 0) {
      throw new Error(
        `The server's closes for ${symbol} differ from the scenario's (${wrong.map((bar) => bar.date).join(", ")}). Either it did not read the scenario, or the database already held real bars. Restart \`pnpm dev\` with an empty .fund-db and build again.`,
      );
    }
  }
  log("The server's bars match the scenario's.");
}

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    allowPositionals: true,
    options: {
      file: { type: "string" },
      playbook: { type: "string" },
      date: { type: "string" },
      "dry-run": { type: "boolean" },
      agent: { type: "string" },
      prompt: { type: "string" },
    },
  });
  const [command] = positionals;
  if (command === "build") {
    if (values.file === undefined || values.playbook === undefined) {
      throw new Error(USAGE);
    }
    await build(values.file, values.playbook);
    return;
  }
  if (command !== "check" && command !== "runner") throw new Error(USAGE);
  const env = appEnv();
  requireLocalFund(env);
  const { file, scenario } = markedScenario();
  log(`Scenario ${scenario.name} (${file}).`);
  const folders = scenarioFolders(scenario, env);
  const research = scenarioResearch(scenario, env);
  const base = Date.parse(
    `${values.date ?? scenario.teamSessionDate}T13:00:00Z`,
  );
  const from = Date.now();
  const clock = () => new Date(base + Date.now() - from);
  if (command === "check") {
    makeTeamFolders(
      folders,
      FIXED_AGENTS.map((agent) => agent.id),
    );
    const failures = await checkScenario({
      scenario,
      folders,
      research,
      server: new ServerClient(localBaseUrl(), runnerSecret(env), {
        clock,
      }),
      log,
    });
    if (failures > 0) process.exitCode = 1;
    return;
  }
  await runRunnerProcess({
    values: { agent: values.agent, prompt: values.prompt },
    env,
    folders,
    research,
    web: standInWeb(scenario.articles),
    dryRun: values["dry-run"] === true,
    clock,
    log,
  });
}

main()
  .catch((error: unknown) => {
    log(
      `FAILED: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
    );
    process.exitCode = 1;
  })
  .finally(() => resetSandbox());
