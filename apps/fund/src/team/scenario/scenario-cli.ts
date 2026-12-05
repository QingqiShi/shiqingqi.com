import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { LOCAL_DB_DIR } from "#src/db/dev/local-db-dir.ts";
import { reportLanguageFromEnv } from "#src/fund/journal/say-in.ts";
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
import { KeptFolders } from "../kept-folders.ts";
import { OperationsLog } from "../operations-log.ts";
import {
  appEnv,
  localBaseUrl,
  PlatformClient,
  runnerSecret,
} from "../platform-client.ts";
import { Records } from "../records.ts";
import { analystSeat, FIXED_SEATS, fixedSeat, Roster } from "../roster.ts";
import { resetSandbox } from "../run-in-sandbox.ts";
import { runMeetingCli } from "../run-meeting-cli.ts";
import { runMeeting } from "../run-meeting.ts";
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
  pnpm fund:scenario build --file <scenario.json> --playbook <playbook.md>   plays the past meetings on an empty local fund, which gets the playbook and a made-up deposit first
  pnpm fund:scenario check                          the dry run, with no model
  pnpm fund:scenario meeting [--date YYYY-MM-DD] [--dry-run] [--seat <id> --prompt <text>]`;

const meetingsSchema = z.object({
  meetings: z.array(z.object({ date: z.string() })),
});
const unknownSeatSchema = z.object({
  error: z.object({ code: z.literal("unknown_seat") }),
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
 * Refuses unless `pnpm dev` runs on this worktree's local database, the
 * only database a scenario may change.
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

/** The scenario's team folders, which hide the folders of the other teams from the sandbox. */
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

/** The scenario of the local database, as `build` marked it. */
function markedScenario(): { file: string; scenario: Scenario } {
  const marker = readScenarioMarker(LOCAL_DB_DIR);
  if (marker === null) {
    throw new Error(
      "The local database is not a scenario's: run `pnpm fund:scenario build --file <scenario.json>` on an empty local fund first.",
    );
  }
  return { file: marker.file, scenario: loadScenario(marker.file) };
}

/** A session cookie of the owner for the owner's routes, from `fund:session`. */
function ownerCookie(): string {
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
      `The fill of ${orderId} was refused (${String(response.status)}): ${(await response.text()).slice(0, 300)}`,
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
  // The platform takes each past session as worked on the morning of its
  // date in New York, so that its orders' first days are its date.
  const clock = { base: 0, from: Date.now() };
  const platform = new PlatformClient(baseUrl, runnerSecret(env), {
    clock: () => new Date(clock.base + Date.now() - clock.from),
  });
  const pm = fixedSeat("pm");
  // The made-up past's analysts go with each open; the platform adds them
  // once, and the team it gives back is the roster from then on.
  const roster = new Roster({ seeded: scenario.analysts.map(analystSeat) });

  // A fund that never opened a meeting has no roster, so it refuses the seat.
  const listed = await platform.call("list_meetings", {}, pm.id);
  if (!listed.ok && !unknownSeatSchema.safeParse(listed.body).success) {
    throw new Error(
      `list_meetings failed with ${String(listed.status)}: ${JSON.stringify(listed.body).slice(0, 300)}`,
    );
  }
  const meetings = listed.ok ? meetingsSchema.parse(listed.body).meetings : [];
  if (meetings.length > 0) {
    throw new Error(
      `The local fund has ${String(meetings.length)} meeting(s). Build a scenario on an empty local fund: stop \`pnpm dev\`, delete apps/fund/.fund-db and start it again.`,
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
    folders.records,
    folders.private,
    folders.seats,
    folders.research,
  ]) {
    rmSync(dir, { recursive: true, force: true });
  }
  makeTeamFolders(
    folders,
    FIXED_SEATS.map((seat) => seat.id),
  );

  const sessions = new ScriptedSessions(folders, roster, platform);
  const research = scenarioResearch(scenario, env);
  const cookie = ownerCookie();
  for (const [index, meeting] of scenario.history.entries()) {
    log(`== The meeting of ${meeting.date}`);
    const files = new KeptFolders(folders, platform, log);
    const records = new Records(platform, folders, pm.id, roster.nameOf, log);
    clock.base = Date.parse(`${meeting.date}T13:00:00Z`);
    clock.from = Date.now();
    const operations = new OperationsLog();
    const team = new Team({
      folders,
      roster,
      platform,
      files,
      records,
      research,
      sessions,
      language: reportLanguageFromEnv(env.FUND_REPORT_LANGUAGE),
      operations,
      log,
      web: standInWeb(scenario.articles),
    });
    sessions.play(meeting);
    await runMeeting({
      seats: team,
      platform,
      folders,
      files,
      records,
      roster,
      usage: new UsageReport(),
      operations,
      log,
      language: reportLanguageFromEnv(env.FUND_REPORT_LANGUAGE),
    });
    sessions.checkDone();
    platform.meetingId = undefined;
    // The platform knows the seats only after the first meeting opens.
    if (index === 0) await checkBars(platform, scenario, meeting.date);
    if (meeting.fills.length === 0) continue;
    const { orders } = ordersSchema.parse(
      await platform.must("get_orders", { status: ["open"] }, pm.id),
    );
    for (const { symbol, ...fill } of meeting.fills) {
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
    `Built: ${String(scenario.history.length)} meetings. The scenario's meeting is ${scenario.meetingDate}: pnpm fund:scenario meeting`,
  );
}

/** Throws unless the platform gives the scenario's closes for each of its symbols. */
/** Checks that the platform reads the scenario's bars through `through`, the date it takes as today. */
async function checkBars(
  platform: PlatformClient,
  scenario: Scenario,
  through: string,
): Promise<void> {
  const pm = fixedSeat("pm");
  for (const [symbol, prices] of Object.entries(scenario.prices)) {
    const { bars } = barsSchema.parse(
      await platform.must(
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
        `The platform gives other closes than the scenario for ${symbol} (${wrong.map((bar) => bar.date).join(", ")}): the server did not read the scenario, or the database held real bars before. Restart \`pnpm dev\` with an empty .fund-db and build again.`,
      );
    }
  }
  log("The platform gives the scenario's bars.");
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
      seat: { type: "string" },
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
  if (command !== "check" && command !== "meeting") throw new Error(USAGE);
  const env = appEnv();
  requireLocalFund(env);
  const { file, scenario } = markedScenario();
  log(`Scenario ${scenario.name} (${file}).`);
  const folders = scenarioFolders(scenario, env);
  const research = scenarioResearch(scenario, env);
  const base = Date.parse(`${values.date ?? scenario.meetingDate}T13:00:00Z`);
  const from = Date.now();
  const clock = () => new Date(base + Date.now() - from);
  if (command === "check") {
    makeTeamFolders(
      folders,
      FIXED_SEATS.map((seat) => seat.id),
    );
    const failures = await checkScenario({
      scenario,
      folders,
      research,
      platform: new PlatformClient(localBaseUrl(), runnerSecret(env), {
        clock,
      }),
      log,
    });
    if (failures > 0) process.exitCode = 1;
    return;
  }
  await runMeetingCli({
    values: { seat: values.seat, prompt: values.prompt },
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
