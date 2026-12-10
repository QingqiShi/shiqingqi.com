/** The label of the launchd job that starts the team's day on the user's Mac. */
export const DAILY_START_LABEL = "paper-fund.daily-start";

/** The days of the week the job starts on, as launchd and `Date.getDay` count them: Monday to Friday. */
export const START_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5];

/**
 * The script that the job runs. It first updates the runner's checkout to
 * the default branch, so that the runner and the deployed server run the
 * same version. `caffeinate -i` keeps the Mac from idle sleep until the day
 * ends.
 */
const START_SCRIPT = [
  "set -e",
  `echo "== $(date '+%Y-%m-%d %H:%M') scheduled start"`,
  `cd "$1"`,
  "git fetch --quiet origin",
  "git checkout --quiet --detach origin/HEAD",
  "pnpm install --frozen-lockfile --filter 'fund...' >/dev/null",
  "cd apps/fund",
  `exec caffeinate -i pnpm --silent fund:runner --scheduled-for "$4" --models live --base-url "$2" --secret-file "$3"`,
].join("\n");

export interface DailyStart {
  /** The runner's own checkout, which the job updates before each start. */
  runnerDir: string;
  baseUrl: string;
  secretFile: string;
  logFile: string;
  /** The start, in the Mac's local time. */
  at: { hour: number; minute: number };
  /** `PATH` with node, pnpm and git, and `LANG`. */
  env: Record<string, string>;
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

/** The property list of the job: one start on each weekday, in the Mac's local time. */
export function launchdPlist(job: DailyStart): string {
  const starts = START_WEEKDAYS.map(
    (weekday) =>
      `    <dict><key>Weekday</key><integer>${String(weekday)}</integer><key>Hour</key><integer>${String(job.at.hour)}</integer><key>Minute</key><integer>${String(job.at.minute)}</integer></dict>`,
  );
  const env = Object.entries(job.env).map(
    ([name, value]) =>
      `    <key>${xml(name)}</key><string>${xml(value)}</string>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${DAILY_START_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${strings(["/bin/sh", "-c", START_SCRIPT, "sh", job.runnerDir, job.baseUrl, job.secretFile, clock(job.at)], "    ")}
  </array>
  <key>StartCalendarInterval</key>
  <array>
${starts.join("\n")}
  </array>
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
