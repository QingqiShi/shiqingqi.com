/** The label of the launchd job that starts the team's day on the user's Mac. */
export const DAILY_START_LABEL = "paper-fund.daily-start";

/** The label of the launchd job that asks the site every 30 seconds whether the user asked the team to start or a planned session is due, and starts it. */
export const START_ON_REQUEST_LABEL = "paper-fund.start-on-request";

const POLL_SECONDS = 30;

/** The days of the week the job starts on, as launchd and `Date.getDay` count them: Monday to Friday. */
export const START_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5];

/**
 * The steps before a start. They update the runner's checkout to the
 * default branch, so that the runner and the deployed server run the same
 * version. `caffeinate -i` in the start that follows keeps the Mac from idle
 * sleep until the runner process ends.
 */
const UPDATE_CHECKOUT = [
  `cd "$1"`,
  "git fetch --quiet origin",
  "git checkout --quiet --detach origin/HEAD",
  "pnpm install --frozen-lockfile --filter 'fund...' >/dev/null",
  "cd apps/fund",
];

/** The script of the daily job. */
const START_SCRIPT = [
  "set -e",
  `echo "== $(date '+%Y-%m-%d %H:%M') scheduled start"`,
  ...UPDATE_CHECKOUT,
  `exec caffeinate -i pnpm --silent fund:runner --scheduled-for "$4" --models live --base-url "$2" --secret-file "$3"`,
].join("\n");

/**
 * The script of the listener. curl reads the secret as a config line from
 * its standard input, and `printf` is a shell builtin, so the secret is in
 * no process's arguments, which every user of the Mac can list. When the
 * site answers `wait`, or cannot be reached, the script prints nothing, so
 * that a poll every 30 seconds does not fill the log. Only an error answer
 * of the site, such as a wrong secret, leaves a line.
 */
const LISTEN_SCRIPT = [
  `answer=$(printf 'header = "Authorization: Bearer %s"\\n' "$(cat "$3")" | curl --silent --fail --max-time 20 --request POST --config - "$2/api/runner/start") || {`,
  `  [ $? -eq 22 ] && echo "== $(date '+%Y-%m-%d %H:%M') the site refused the poll"`,
  "  exit 0",
  "}",
  `[ "$answer" = start ] || exit 0`,
  "set -e",
  `echo "== $(date '+%Y-%m-%d %H:%M') start on request"`,
  ...UPDATE_CHECKOUT,
  `exec caffeinate -i pnpm --silent fund:runner --on-request --models live --base-url "$2" --secret-file "$3"`,
].join("\n");

/** A job that starts a runner process against the deployed site. */
export interface RunnerJob {
  /** The runner's own checkout, which the job updates before each start. */
  runnerDir: string;
  baseUrl: string;
  secretFile: string;
  logFile: string;
  /** `PATH` with node, pnpm and git, and `LANG`. */
  env: Record<string, string>;
}

export interface DailyStart extends RunnerJob {
  /** The start, in the Mac's local time. */
  at: { hour: number; minute: number };
}

/** Parses `HH:MM` into an hour and a minute. The latest start is 21:59, so that the two hours after a start fall on the same day. */
export function parseStartTime(value: string): DailyStart["at"] {
  const match = /^([01]\d|2[01]):([0-5]\d)$/.exec(value);
  if (!match) {
    throw new Error(
      `The start time must be HH:MM, from 00:00 to 21:59, not ${value}`,
    );
  }
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/** An hour and a minute as `HH:MM`. */
export function clock({ hour, minute }: DailyStart["at"]): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function xml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function strings(values: readonly string[], indent: string): string {
  return values
    .map((value) => `${indent}<string>${xml(value)}</string>`)
    .join("\n");
}

/** When launchd starts a job: on given weekdays at a time of the Mac's clock, or every so many seconds. */
type Schedule =
  | { weekdays: readonly number[]; at: DailyStart["at"] }
  | { everySeconds: number };

function scheduleKeys(schedule: Schedule): string {
  if ("everySeconds" in schedule) {
    return `  <key>StartInterval</key><integer>${String(schedule.everySeconds)}</integer>`;
  }
  const { hour, minute } = schedule.at;
  return [
    "  <key>StartCalendarInterval</key>",
    "  <array>",
    ...schedule.weekdays.map(
      (weekday) =>
        `    <dict><key>Weekday</key><integer>${String(weekday)}</integer><key>Hour</key><integer>${String(hour)}</integer><key>Minute</key><integer>${String(minute)}</integer></dict>`,
    ),
    "  </array>",
  ].join("\n");
}

/**
 * Both jobs update the same checkout and then run from it, so each holds
 * this lock from before its update until its runner process ends. Otherwise
 * one job could change the checkout while a runner process that the other
 * job started runs from it. The runner lock in the team folder cannot
 * prevent that, because a runner process takes it only after the update.
 */
function checkoutLock(job: RunnerJob): string {
  return `${job.runnerDir}.lock`;
}

function plist({
  label,
  script,
  args,
  schedule,
  job,
  quietWhenLocked,
}: {
  label: string;
  script: string;
  args: readonly string[];
  schedule: Schedule;
  job: RunnerJob;
  /** True for the listener, which finds the lock held on every poll while a runner process works. */
  quietWhenLocked: boolean;
}): string {
  const lockf = [
    "/usr/bin/lockf",
    ...(quietWhenLocked ? ["-s"] : []),
    "-k",
    "-t",
    "0",
    checkoutLock(job),
  ];
  const env = Object.entries(job.env).map(
    ([name, value]) =>
      `    <key>${xml(name)}</key><string>${xml(value)}</string>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key>
  <array>
${strings([...lockf, "/bin/sh", "-c", script, "sh", job.runnerDir, job.baseUrl, job.secretFile, ...args], "    ")}
  </array>
${scheduleKeys(schedule)}
  <key>EnvironmentVariables</key>
  <dict>
${env.join("\n")}
  </dict>
  <key>StandardOutPath</key><string>${xml(job.logFile)}</string>
  <key>StandardErrorPath</key><string>${xml(job.logFile)}</string>
</dict>
</plist>
`;
}

/** The property list of the daily job: one start on each weekday, in the Mac's local time. */
export function launchdPlist(job: DailyStart): string {
  return plist({
    label: DAILY_START_LABEL,
    script: START_SCRIPT,
    args: [clock(job.at)],
    schedule: { weekdays: START_WEEKDAYS, at: job.at },
    job,
    quietWhenLocked: false,
  });
}

/** The property list of the listener: a poll of the site every 30 seconds. It does not poll while either job's runner process works, so a request that the user makes then waits on the site. */
export function listenerPlist(job: RunnerJob): string {
  return plist({
    label: START_ON_REQUEST_LABEL,
    script: LISTEN_SCRIPT,
    args: [],
    schedule: { everySeconds: POLL_SECONDS },
    job,
    quietWhenLocked: true,
  });
}
