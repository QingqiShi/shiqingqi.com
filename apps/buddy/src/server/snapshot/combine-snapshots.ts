import { DAY_MS } from "#src/pet/local-time.ts";
import type { PetGithub, PublicPetState, UsageDay } from "#src/pet/types.ts";
import type { MacSnapshot } from "./parse-snapshot.ts";

/**
 * Each day summed over every Mac that has it. An optional count is summed
 * only when every Mac that has the day reports it, because a partial sum
 * would look like a drop.
 */
function sumDays(macs: readonly (readonly UsageDay[])[]): UsageDay[] {
  const byDay = new Map<string, UsageDay[]>();
  for (const days of macs) {
    for (const day of days) {
      const list = byDay.get(day.day);
      if (list) list.push(day);
      else byDay.set(day.day, [day]);
    }
  }
  const sumOf = (days: UsageDay[], key: "cacheRead" | "promptTokens") =>
    days.every((day) => day[key] !== undefined)
      ? days.reduce((sum, day) => sum + (day[key] ?? 0), 0)
      : undefined;
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([day, days]) => {
      const cacheRead = sumOf(days, "cacheRead");
      const promptTokens = sumOf(days, "promptTokens");
      return {
        day,
        tokens: days.reduce((sum, d) => sum + d.tokens, 0),
        costUsd: days.reduce((sum, d) => sum + d.costUsd, 0),
        ...(cacheRead === undefined ? {} : { cacheRead }),
        ...(promptTokens === undefined ? {} : { promptTokens }),
      };
    });
}

/** The value from the Mac that saw it last. A Mac without a value is ignored. */
function newest<T>(
  snapshots: readonly MacSnapshot[],
  valueOf: (snapshot: MacSnapshot) => T | null,
  seenAt: (value: T, snapshot: MacSnapshot) => number = (_, s) => s.at,
): T | null {
  let best: { value: T; at: number } | null = null;
  for (const snapshot of snapshots) {
    const value = valueOf(snapshot);
    if (value === null) continue;
    const at = seenAt(value, snapshot);
    if (!best || at > best.at) best = { value, at };
  }
  return best?.value ?? null;
}

function largest(values: readonly (number | null)[]): number | null {
  const known = values.filter((value) => value !== null);
  return known.length === 0 ? null : Math.max(...known);
}

/**
 * A calendar with counts wins over one without for a day, so that an older app
 * on a second Mac does not hide the counts each time it fetches.
 */
function githubSeenAt({ fetchedAt, counts }: PetGithub) {
  return counts === undefined ? fetchedAt - DAY_MS : fetchedAt;
}

/** What the Macs of an account add up to: the public state without the page care. */
export type MacsState = Omit<PublicPetState, "pageCare">;

/** The public state of an account, from the snapshots of every Mac it ever connected. */
export function combineSnapshots(
  publicId: string,
  snapshots: readonly MacSnapshot[],
): MacsState {
  const firstDays = snapshots
    .map((snapshot) => snapshot.firstDay)
    .filter((day) => day !== null)
    .sort();
  return {
    publicId,
    updatedAt: largest(snapshots.map((snapshot) => snapshot.receivedAt)),
    tzOffsetMin: newest(snapshots, (snapshot) => snapshot.tzOffsetMin),
    firstDay: firstDays.at(0) ?? null,
    days: sumDays(snapshots.map((snapshot) => snapshot.days)),
    quota: newest(
      snapshots,
      (snapshot) => snapshot.quota,
      (quota, snapshot) => quota.at ?? snapshot.at,
    ),
    github: newest(snapshots, (snapshot) => snapshot.github, githubSeenAt),
    merges: newest(snapshots, (snapshot) => snapshot.merges),
    prCelebration: newest(snapshots, (snapshot) => snapshot.prCelebration),
    level: {
      highest: largest(snapshots.map((snapshot) => snapshot.level.highest)),
      levelUp: newest(snapshots, (snapshot) => snapshot.level.levelUp),
    },
    macCare: {
      watered:
        largest(snapshots.map((snapshot) => snapshot.macCare.watered)) ?? 0,
      patted:
        largest(snapshots.map((snapshot) => snapshot.macCare.patted)) ?? 0,
    },
  };
}
