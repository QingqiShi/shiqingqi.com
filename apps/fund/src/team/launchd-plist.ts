/** The launchd job that starts the team's day on the owner's Mac. */
export const DAILY_START_LABEL = "paper-fund.daily-start";

/** Minutes from the first start of a day to the second, which resumes a day that was cut off. */
const SECOND_START_AFTER = 90;

/**
 * What the job runs. It brings the runner's checkout to the default
 * branch first, so that the runner and the deployed platform are the same
 * version. `caffeinate -i` keeps the Mac from idle sleep until the day ends.
 */
const START_SCRIPT = [
  "set -e",
  `echo "== $(date '+%Y-%m-%d %H:%M') daily start"`,
  `cd "$1"`,
  "git fetch --quiet origin",
  "git checkout --quiet --detach origin/HEAD",
  "pnpm install --frozen-lockfile --filter 'fund...' >/dev/null",
  "cd apps/fund",
  `exec caffeinate -i pnpm --silent fund:meeting --before-open --not-before "$4" --models live --base-url "$2" --secret-file "$3"`,
].join("\n");

export interface DailyStart {
  /** The runner's own checkout, which the job updates before each start. */
  runnerDir: string;
  baseUrl: string;
  secretFile: string;
  logFile: string;
  /** The first start, in the Mac's local time. */
  at: { hour: number; minute: number };
  /** `PATH` with node, pnpm and git, and `LANG`. */
  env: Record<string, string>;
}

/** `HH:MM` as an hour and a minute. */
export function parseStartTime(value: string): DailyStart["at"] {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) throw new Error(`--at takes a time as HH:MM, not ${value}`);
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/** The two starts of a day: the first, and the one that resumes a day that was cut off. */
export function startTimes(at: DailyStart["at"]): DailyStart["at"][] {
  const second = at.hour * 60 + at.minute + SECOND_START_AFTER;
  if (second >= 24 * 60) {
    throw new Error(
      "The second start, 90 minutes later, must be the same day.",
    );
  }
  return [at, { hour: Math.floor(second / 60), minute: second % 60 }];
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

/** The property list of the job: two starts on each weekday, in the Mac's local time. */
export function launchdPlist(job: DailyStart): string {
  const starts = [1, 2, 3, 4, 5].flatMap((weekday) =>
    startTimes(job.at).map(
      ({ hour, minute }) =>
        `    <dict><key>Weekday</key><integer>${String(weekday)}</integer><key>Hour</key><integer>${String(hour)}</integer><key>Minute</key><integer>${String(minute)}</integer></dict>`,
    ),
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
