export type UsageDay = {
  day: string;
  tokens: number;
  costUsd: number;
  cacheRead?: number;
  promptTokens?: number;
};

export type PetLimit = { pct: number; resetsAt: number | null };

export type PetSample = { at: number; fiveHour?: number; sevenDay?: number };

export type PetQuota = {
  at: number | null;
  fiveHour: PetLimit | null;
  sevenDay: PetLimit | null;
  samples: PetSample[];
};

export type PetGithub = {
  fetchedAt: number;
  total: number;
  start: string;
  levels: string;
  /** The contributions of each day, beside `levels`. Older Mac apps do not send them. */
  counts?: number[];
};

export type PetMergeDay = {
  day: string;
  prs: number;
  additions: number;
  deletions: number;
};

export type PetMerges = { from: string; days: PetMergeDay[] };

export type PetCelebration = { number: number; until: number };

export type PetLevel = {
  highest: number | null;
  levelUp: { level: number; until: number } | null;
};

export type PetCounters = { watered: number; patted: number };

/**
 * What the public read API returns and the page renders. `days` is the sum over all Macs.
 * `updatedAt` is the newest upload from any Mac, or null before the first upload. `macCare` counts
 * the presses on the Macs, `pageCare` the presses on the web page, including the owner's.
 */
export type PublicPetState = {
  publicId: string;
  updatedAt: number | null;
  tzOffsetMin: number | null;
  firstDay: string | null;
  days: UsageDay[];
  quota: PetQuota | null;
  github: PetGithub | null;
  merges: PetMerges | null;
  prCelebration: PetCelebration | null;
  level: PetLevel;
  macCare: PetCounters;
  pageCare: PetCounters;
};

/**
 * What `GET /api/account/pet` returns to the owner: the public state plus the number of connected
 * Macs, which only the owner sees. The page uses it while the first upload is still to come.
 */
export type OwnerPetState = PublicPetState & { connectedMacs: number };

export type LineKind =
  | "happy"
  | "worry"
  | "sleep"
  | "away"
  | "celebrating"
  | "night"
  | "streak"
  | "levelup"
  | "broken"
  | "water"
  | "pat";

/** The pure modules take their text as data, because `t()` can only run in render. */
export type PetCopy = {
  petName: string;
  /** Sunday first. */
  weekdays: readonly string[];
  /** January first. */
  months: readonly string[];
  minutes: string;
  hours: string;
  hoursMinutes: string;
  agoMinutes: string;
  agoHours: string;
  agoDays: string;
  /** Level 1 first. */
  levelNames: readonly string[];
  levelLabel: string;
  lines: Record<LineKind, readonly string[]>;
  quotaBar: { usedUp: string; over: string };
  tiles: {
    cost: string;
    streak: string;
    streakUnit: string;
    cacheHit: string;
  };
  trend: { peak: string; average: string };
  merges: {
    added: string;
    deleted: string;
    prs: string;
    noneToday: string;
    today: string;
  };
  heatmap: {
    less: string;
    more: string;
    date: string;
    tokens: string;
    contributions: string;
    contributed: string;
    notStarted: string;
  };
  view: {
    fiveHour: string;
    sevenDay: string;
    resetDone: string;
    resetIn: string;
    resetAt: string;
    usedUp: string;
    usedUpUntil: string;
    basisFiveHourRecent: string;
    basisFiveHourAverage: string;
    basisSevenDayRecent: string;
    basisSevenDayAverage: string;
    forecastUsedUp: string;
    forecastFiveHour: string;
    forecastSevenDay: string;
    recent: string;
    sinceThisYear: string;
    sinceOtherYear: string;
    tokensRecent: string;
    tokensAll: string;
    merged: string;
    used: string;
    nextLevel: string;
    trend: string;
    github: string;
    updated: string;
  };
};

export type Range = "30" | "all";
