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
  listenerPlist,
  parseStartTime,
  START_ON_REQUEST_LABEL,
  type DailyStart,
} from "./launchd-plist.ts";
import { appEnv } from "./server-client.ts";
import { REPO_DIR } from "./team-folders.ts";

const USAGE = `pnpm fund:schedule install --base-url <the deployed site> [--at HH:MM] [--secret-file <file>] [--dir <folder>]
pnpm fund:schedule print --base-url <the deployed site> [...]   shows the jobs without writing anything
pnpm fund:schedule status
pnpm fund:schedule remove`;

/** What the user chose for the jobs: the daily job without its log. */
type Setup = Omit<DailyStart, "logFile">;

interface Job {
  label: string;
  plistFile: string;
  logFile: string;
  plist: (setup: Setup, logFile: string) => string;
}

function job(
  label: string,
  logName: string,
  plist: (setup: Setup, logFile: string) => string,
): Job {
  return {
    label,
    plistFile: path.join(homedir(), "Library/LaunchAgents", `${label}.plist`),
    logFile: path.join(homedir(), "Library/Logs/paper-fund", logName),
    plist,
  };
}

const DAILY_START = job(
  DAILY_START_LABEL,
  "daily-start.log",
  (setup, logFile) => launchdPlist({ ...setup, logFile }),
);
const LISTENER = job(
  START_ON_REQUEST_LABEL,
  "start-on-request.log",
  (setup, logFile) => listenerPlist({ ...setup, logFile }),
);
const JOBS: readonly Job[] = [DAILY_START, LISTENER];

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

/** launchd gives a job almost no `PATH`, so the job's `PATH` holds the folders of this shell's node, pnpm and git. */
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

function readSetup(values: {
  "base-url"?: string;
  at?: string;
  "secret-file"?: string;
  dir?: string;
}): Setup {
  if (values["base-url"] === undefined) throw new Error(USAGE);
  const baseUrl = new URL(values["base-url"]);
  if (baseUrl.protocol !== "https:" || baseUrl.pathname !== "/") {
    throw new Error("--base-url takes the deployed site, as https://<host>.");
  }
  return {
    runnerDir: path.resolve(values.dir ?? DEFAULT_RUNNER_DIR),
    baseUrl: baseUrl.origin,
    secretFile: path.resolve(values["secret-file"] ?? DEFAULT_SECRET_FILE),
    at: parseStartTime(values.at ?? "11:30"),
    env: jobEnv(),
  };
}

function git(dir: string, ...args: string[]): string {
  return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
}

/** The repository's HTTPS URL, because the job has no SSH key. */
function httpsRemote(): string {
  const remote = git(REPO_DIR, "remote", "get-url", "origin");
  const ssh = /^git@([^:]+):(.+)$/.exec(remote);
  return ssh ? `https://${ssh[1]}/${ssh[2]}` : remote;
}

/**
 * Clones the runner's own checkout when it is missing, moves it to the
 * default branch and installs the fund's dependencies. The job must not run
 * from a checkout that someone works in, because the job moves the checkout
 * to the default branch before each start.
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
 * The runner's checkout has no env file, so the SEC tools would answer
 * `not_configured` there. This copies only the SEC identity from this
 * checkout's env into a new env file in the runner's checkout, and never
 * prints it.
 */
function passSecIdentity(runnerDir: string): void {
  const envFile = path.join(runnerDir, "apps/fund/.env.local");
  if (existsSync(envFile)) return;
  const identity = appEnv().FUND_SEC_USER_AGENT;
  if (identity === undefined || identity === "") {
    console.log(
      "FUND_SEC_USER_AGENT is not set here. Put it in apps/fund/.env.local in the runner's checkout, or the SEC tools stay off.",
    );
    return;
  }
  if (/['\n$\\]/.test(identity)) {
    throw new Error(
      "FUND_SEC_USER_AGENT contains a character that an env file cannot hold unescaped. Write apps/fund/.env.local in the runner's checkout by hand.",
    );
  }
  writeFileSync(envFile, `FUND_SEC_USER_AGENT='${identity}'\n`, {
    mode: 0o600,
  });
  console.log("Wrote the SEC identity to the runner's apps/fund/.env.local.");
}

function bootout(label: string): void {
  spawnSync("launchctl", ["bootout", `${domain()}/${label}`], {
    stdio: "ignore",
  });
}

function install(setup: Setup): void {
  if (!existsSync(setup.secretFile)) {
    throw new Error(`There is no runner secret at ${setup.secretFile}.`);
  }
  prepareRunnerDir(setup.runnerDir);
  passSecIdentity(setup.runnerDir);
  for (const { label, plistFile, logFile, plist } of JOBS) {
    mkdirSync(path.dirname(logFile), { recursive: true });
    mkdirSync(path.dirname(plistFile), { recursive: true });
    writeFileSync(plistFile, plist(setup, logFile));
    bootout(label);
    execFileSync("launchctl", ["bootstrap", domain(), plistFile], {
      stdio: "inherit",
    });
  }
  console.log(
    `Installed two jobs, which run the team on the live models against ${setup.baseUrl}. The Mac must be on, with this user logged in.`,
  );
  console.log(
    `${DAILY_START.label}: from Monday to Friday at ${clock(setup.at)} by this Mac's clock, it starts the team's work. When the Mac sleeps through a start, the job runs when the Mac wakes, but only if that is a weekday within two hours of ${clock(setup.at)}. It begins a new team session even when the latest one was interrupted. Log: ${DAILY_START.logFile}`,
  );
  console.log(
    `${LISTENER.label}: every 30 seconds while the Mac is awake, it asks the site whether you asked the team to start on the Manager page, or whether a session that the portfolio manager planned is due, and then starts it. That start resumes an interrupted team session. Log: ${LISTENER.logFile}`,
  );
}

function remove(): void {
  for (const { label, plistFile } of JOBS) {
    bootout(label);
    rmSync(plistFile, { force: true });
  }
  console.log(
    "Removed both jobs. The runner's checkout and the logs stay where they are.",
  );
}

function status(): void {
  for (const job of JOBS) {
    console.log(`== ${job.label}`);
    jobStatus(job);
  }
}

function jobStatus({ label, plistFile, logFile }: Job): void {
  if (!existsSync(plistFile)) {
    console.log("Not installed.");
    return;
  }
  const printed = spawnSync("launchctl", ["print", `${domain()}/${label}`], {
    encoding: "utf8",
  });
  if (printed.status !== 0) {
    console.log(`${plistFile} is there, but launchd has not loaded the job.`);
  } else {
    for (const line of printed.stdout.split("\n")) {
      if (/^\s*(state|runs|last exit code) = /.test(line)) {
        console.log(line.trim());
      }
    }
  }
  if (existsSync(logFile)) {
    console.log(`The end of ${logFile}:`);
    console.log(
      readFileSync(logFile, "utf8").trimEnd().split("\n").slice(-20).join("\n"),
    );
  }
}

/**
 * `pnpm fund:schedule`: installs, shows or removes this Mac's two jobs. One
 * starts the team's day each weekday with no one at the keyboard. The other
 * starts the team when the user asks for it on the Manager page, and when a
 * session that the portfolio manager planned is due.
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
  if (command === "install") install(readSetup(values));
  else if (command === "print") {
    const setup = readSetup(values);
    process.stdout.write(
      JOBS.map(({ plist, logFile }) => plist(setup, logFile)).join("\n"),
    );
  } else if (command === "status") status();
  else if (command === "remove") remove();
  else throw new Error(USAGE);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
