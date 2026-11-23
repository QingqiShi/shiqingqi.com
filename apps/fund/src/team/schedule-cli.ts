import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  clock,
  DAILY_START_LABEL,
  launchdPlist,
  parseStartTime,
  startTimes,
  type DailyStart,
} from "./launchd-plist.ts";
import { appEnv } from "./platform-client.ts";
import { REPO_DIR } from "./team-folders.ts";

const USAGE = `pnpm fund:schedule install --base-url <the deployed site> [--at HH:MM] [--secret-file <file>] [--dir <folder>]
pnpm fund:schedule print --base-url <the deployed site> [...]   the job, with nothing written
pnpm fund:schedule status
pnpm fund:schedule remove`;

const PLIST_FILE = path.join(
  homedir(),
  "Library/LaunchAgents",
  `${DAILY_START_LABEL}.plist`,
);
const LOG_FILE = path.join(
  homedir(),
  "Library/Logs/paper-fund/daily-start.log",
);
const DEFAULT_RUNNER_DIR = path.join(
  homedir(),
  ".local/share/paper-fund/runner",
);
const DEFAULT_SECRET_FILE = path.join(
  homedir(),
  ".config/paper-fund/runner-secret-production",
);
const SYSTEM_PATH = [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  "/usr/bin",
  "/bin",
  "/usr/sbin",
  "/sbin",
];

function domain(): string {
  return `gui/${String(process.getuid?.())}`;
}

function folderOf(command: string): string {
  return path.dirname(
    execFileSync("/usr/bin/which", [command], { encoding: "utf8" }).trim(),
  );
}

/** launchd gives a job almost no `PATH`, so the job gets the folders of this shell's node, pnpm and git. */
function jobEnv(): Record<string, string> {
  const folders = [
    path.dirname(process.execPath),
    folderOf("pnpm"),
    folderOf("git"),
    ...SYSTEM_PATH,
  ];
  return {
    PATH: [...new Set(folders)].join(":"),
    LANG: "en_GB.UTF-8",
  };
}

function readJob(values: {
  "base-url"?: string;
  at?: string;
  "secret-file"?: string;
  dir?: string;
}): DailyStart {
  if (values["base-url"] === undefined) throw new Error(USAGE);
  const baseUrl = new URL(values["base-url"]);
  if (baseUrl.protocol !== "https:" || baseUrl.pathname !== "/") {
    throw new Error("--base-url takes the deployed site, as https://<host>.");
  }
  return {
    runnerDir: path.resolve(values.dir ?? DEFAULT_RUNNER_DIR),
    baseUrl: baseUrl.origin,
    secretFile: path.resolve(values["secret-file"] ?? DEFAULT_SECRET_FILE),
    logFile: LOG_FILE,
    at: parseStartTime(values.at ?? "11:30"),
    env: jobEnv(),
  };
}

function git(dir: string, ...args: string[]): string {
  return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
}

/** The repository's address over HTTPS: the job has no SSH key. */
function httpsRemote(): string {
  const remote = git(REPO_DIR, "remote", "get-url", "origin");
  const ssh = /^git@([^:]+):(.+)$/.exec(remote);
  return ssh ? `https://${ssh[1]}/${ssh[2]}` : remote;
}

/**
 * Makes the runner's own checkout and installs what the fund needs. The
 * job must not run from a checkout that someone works in, because it
 * moves the checkout to the default branch before each start.
 */
function prepareRunnerDir(runnerDir: string): void {
  if (!existsSync(runnerDir)) {
    mkdirSync(path.dirname(runnerDir), { recursive: true });
    console.log(`Cloning the repository to ${runnerDir}.`);
    execFileSync("git", ["clone", "--quiet", httpsRemote(), runnerDir], {
      stdio: "inherit",
    });
  }
  if (
    git(runnerDir, "rev-parse", "--show-toplevel") ===
    git(REPO_DIR, "rev-parse", "--show-toplevel")
  ) {
    throw new Error("--dir must be a checkout of its own, not this one.");
  }
  if (git(runnerDir, "status", "--porcelain") !== "") {
    throw new Error(
      `${runnerDir} has changes: the job needs a clean checkout.`,
    );
  }
  git(runnerDir, "fetch", "--quiet", "origin");
  git(runnerDir, "checkout", "--quiet", "--detach", "origin/HEAD");
  if (!existsSync(path.join(runnerDir, "apps/fund/package.json"))) {
    throw new Error("The default branch has no apps/fund yet.");
  }
  execFileSync(
    "pnpm",
    ["install", "--frozen-lockfile", "--filter", "fund..."],
    {
      cwd: runnerDir,
      stdio: "inherit",
    },
  );
}

/**
 * The runner's checkout has no env file of its own, so the SEC tools
 * would answer `not_configured` there. This writes only the SEC identity
 * of this checkout's env into it, and never prints it.
 */
function passSecIdentity(runnerDir: string): void {
  const envFile = path.join(runnerDir, "apps/fund/.env.local");
  if (existsSync(envFile)) return;
  const identity = appEnv().FUND_SEC_USER_AGENT;
  if (identity === undefined || identity === "") {
    console.log(
      "FUND_SEC_USER_AGENT is not set here: put it in apps/fund/.env.local of the runner's checkout, or the SEC tools stay off.",
    );
    return;
  }
  if (/['\n$\\]/.test(identity)) {
    throw new Error(
      "FUND_SEC_USER_AGENT holds a character that an env file cannot keep as it is: write apps/fund/.env.local of the runner's checkout by hand.",
    );
  }
  writeFileSync(envFile, `FUND_SEC_USER_AGENT='${identity}'\n`, {
    mode: 0o600,
  });
  console.log("Wrote the SEC identity to the runner's apps/fund/.env.local.");
}

function bootout(): void {
  spawnSync("launchctl", ["bootout", `${domain()}/${DAILY_START_LABEL}`], {
    stdio: "ignore",
  });
}

function install(job: DailyStart): void {
  if (!existsSync(job.secretFile)) {
    throw new Error(`There is no runner secret at ${job.secretFile}.`);
  }
  prepareRunnerDir(job.runnerDir);
  passSecIdentity(job.runnerDir);
  mkdirSync(path.dirname(job.logFile), { recursive: true });
  mkdirSync(path.dirname(PLIST_FILE), { recursive: true });
  writeFileSync(PLIST_FILE, launchdPlist(job));
  bootout();
  execFileSync("launchctl", ["bootstrap", domain(), PLIST_FILE], {
    stdio: "inherit",
  });
  const [first, second] = startTimes(job.at).map(clock);
  console.log(
    `Installed. Monday to Friday at ${first} of this Mac's clock the team starts the day on the live models against ${job.baseUrl}; at ${second} a day that was cut off carries on. A start that the Mac sleeps through runs when it wakes, and does nothing once the market has opened or on a later morning before the first start. The Mac must be on, with this user logged in. Log: ${job.logFile}`,
  );
}

function remove(): void {
  bootout();
  rmSync(PLIST_FILE, { force: true });
  console.log(
    "Removed the job. The runner's checkout and the log stay where they are.",
  );
}

function status(): void {
  if (!existsSync(PLIST_FILE)) {
    console.log("Not installed.");
    return;
  }
  const printed = spawnSync(
    "launchctl",
    ["print", `${domain()}/${DAILY_START_LABEL}`],
    { encoding: "utf8" },
  );
  if (printed.status !== 0) {
    console.log(`${PLIST_FILE} is there, but launchd has not loaded the job.`);
  } else {
    for (const line of printed.stdout.split("\n")) {
      if (/^\s*(state|runs|last exit code) = /.test(line)) {
        console.log(line.trim());
      }
    }
  }
  if (existsSync(LOG_FILE)) {
    console.log(`The end of ${LOG_FILE}:`);
    console.log(
      readFileSync(LOG_FILE, "utf8")
        .trimEnd()
        .split("\n")
        .slice(-20)
        .join("\n"),
    );
  }
}

/**
 * `pnpm fund:schedule`: installs, shows or removes the job of this Mac
 * that starts the team's day on each weekday with no one at the keyboard.
 */
function main(): void {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    allowPositionals: true,
    options: {
      "base-url": { type: "string" },
      at: { type: "string" },
      "secret-file": { type: "string" },
      dir: { type: "string" },
    },
  });
  const [command] = positionals;
  if (command === "install") install(readJob(values));
  else if (command === "print")
    process.stdout.write(launchdPlist(readJob(values)));
  else if (command === "status") status();
  else if (command === "remove") remove();
  else throw new Error(USAGE);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
