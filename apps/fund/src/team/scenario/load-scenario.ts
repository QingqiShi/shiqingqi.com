import { readFileSync } from "node:fs";
import { z } from "zod";
import { RUNNER_TOOL_INPUTS } from "#src/fund/runner/runner-tool-inputs.ts";
import { scenarioPricesSchema } from "#src/scenario/scenario-marker.ts";

const day = z.iso.date();

const actionSchema = z.union([
  /**
   * The PM speaks to the meeting and calls on `next`. `to` is the older
   * form in scenario files: the PM calls on each agent it names, in turn,
   * with the same words.
   */
  z.strictObject({
    speak: z.strictObject({
      message: z.string().min(1),
      next: z.string().min(1).optional(),
      to: z.array(z.string()).min(1).optional(),
    }),
  }),
  /** A file of the team's folder, by its path in that folder. */
  z.strictObject({
    write: z.strictObject({ path: z.string().min(1), text: z.string() }),
  }),
  /** A file of the agent's own folder, by its path in that folder. */
  z.strictObject({
    writeOwn: z.strictObject({ path: z.string().min(1), text: z.string() }),
  }),
  z.strictObject({ propose: RUNNER_TOOL_INPUTS.propose_order.input }),
  z.strictObject({
    signOff: z.strictObject({
      symbol: z.string().min(1),
      verdict: z.enum(["approve", "veto"]),
      note: z.string(),
    }),
  }),
  z.strictObject({ remind: RUNNER_TOOL_INPUTS.set_reminder.input }),
]);

/**
 * One turn of an agent in a past team session: first what the agent does
 * with its tools, then what it writes at the end. `on` says what the turn
 * answers: the PM's message that starts the day, the agenda, a call from
 * the PM, the sign-off request, the sign-off result, or the request for
 * minutes. A script may leave out the turn that starts the day.
 */
const turnSchema = z.strictObject({
  agent: z.string().min(1),
  on: z.enum([
    "opening",
    "agenda",
    "reply",
    "signOff",
    "afterSignOff",
    "minutes",
  ]),
  actions: z.array(actionSchema).default([]),
  say: z.string().min(1),
});

/** A fill the user records after the team session, for the open order of `symbol`. */
const fillSchema = z.strictObject({
  symbol: z.string().min(1),
  quantity: z.number().int().positive(),
  price: z.number().positive(),
  fee: z.number().nonnegative(),
  filledOn: day,
});

const teamSessionSchema = z.strictObject({
  date: day,
  turns: z.array(turnSchema).min(1),
  fills: z.array(fillSchema).default([]),
});

/** A made-up article: a search result for its keywords, and a page at its URL. */
const articleSchema = z.strictObject({
  url: z.url(),
  outlet: z.string().min(1),
  title: z.string().min(1),
  publishedAt: z.iso.datetime(),
  summary: z.string().min(1),
  body: z.string().min(1),
  symbols: z.array(z.string().min(1)),
  /** Search words that find the article, such as the company's name. A phrase matches when the search contains all its words. */
  keywords: z.array(z.string().min(1)).min(1),
});

/** An analyst of a made-up team, with the id that the scenario script gives. */
const analystSchema = z.strictObject({
  id: z.string().regex(/^analyst-[a-z0-9-]+$/),
  name: z.string().min(1),
  brief: z.string().min(1),
});

/** The six sector analysts, which scenario files written before hiring refer to by these ids. */
const SECTOR_ANALYSTS: readonly z.infer<typeof analystSchema>[] = [
  [
    "analyst-tech",
    "Technology and Communications Analyst",
    "Information Technology and Communication Services",
  ],
  ["analyst-health", "Health Care Analyst", "Health Care"],
  [
    "analyst-financials",
    "Financials and Real Estate Analyst",
    "Financials and Real Estate",
  ],
  [
    "analyst-consumer",
    "Consumer Analyst",
    "Consumer Discretionary and Consumer Staples",
  ],
  [
    "analyst-industrials",
    "Industrials and Materials Analyst",
    "Industrials and Materials",
  ],
  ["analyst-energy", "Energy and Utilities Analyst", "Energy and Utilities"],
].map(([id, name, sectors]) => ({
  id,
  name,
  brief: `Cover the ${sectors} names in the S&P 500. Screen them, work the best ideas up into memos, and keep me posted on anything that moves what we hold.`,
}));

const scenarioSchema = z.strictObject({
  name: z.string().min(1),
  /** The analysts the made-up past starts with; the six sector analysts when the file names none. */
  analysts: z.array(analystSchema).default(() => [...SECTOR_ANALYSTS]),
  /** The team's folder for this scenario, in place of the real one. */
  teamDir: z.string().startsWith("/"),
  /**
   * State Street's holdings files of the made-up past, by fund: `spy` for
   * the S&P 500 list and the Select Sector funds (`xlk`…) for the sectors.
   * The `sp500` dataset reads them instead of today's files. Without `spy`
   * the dataset has no list to give, and a stock whose sector has no file
   * has no sector.
   */
  spdrHoldingsFiles: z
    .record(z.string(), z.string().startsWith("/"))
    .default(() => ({})),
  /** The team session the scenario is for. */
  teamSessionDate: day,
  prices: scenarioPricesSchema,
  articles: z.array(articleSchema),
  /** The past team sessions, oldest first, each played with scripted agents. */
  history: z.array(teamSessionSchema).min(1),
});

export type Scenario = z.infer<typeof scenarioSchema>;
export type ScenarioArticle = Scenario["articles"][number];
export type ScenarioTeamSession = Scenario["history"][number];
export type ScenarioTurn = ScenarioTeamSession["turns"][number];
export type ScenarioAction = ScenarioTurn["actions"][number];

const jsonObject = z.record(z.string(), z.unknown());

function renamed(value: unknown, from: string, to: string): unknown {
  const read = jsonObject.safeParse(value);
  if (!read.success || !(from in read.data)) return value;
  const { [from]: kept, ...rest } = read.data;
  return { ...rest, [to]: kept };
}

const earlierTurn = z.looseObject({ actions: z.array(z.unknown()) });
const earlierRemind = z.looseObject({ remind: z.unknown() });
const earlierScenario = z.looseObject({
  history: z.array(z.looseObject({ turns: z.array(z.unknown()) })),
});

/** Converts a scenario file written before seats were agents and meetings were team sessions to today's names. */
function withTodaysNames(file: unknown): unknown {
  const scenario = renamed(file, "meetingDate", "teamSessionDate");
  const read = earlierScenario.safeParse(scenario);
  if (!read.success) return scenario;
  const action = (value: unknown) => {
    const remind = earlierRemind.safeParse(value);
    return remind.success
      ? { ...remind.data, remind: renamed(remind.data.remind, "seat", "agent") }
      : value;
  };
  const turn = (value: unknown) => {
    const moved = renamed(value, "seat", "agent");
    const actions = earlierTurn.safeParse(moved);
    return actions.success
      ? { ...actions.data, actions: actions.data.actions.map(action) }
      : moved;
  };
  return {
    ...read.data,
    history: read.data.history.map((session) => ({
      ...session,
      turns: session.turns.map(turn),
    })),
  };
}

export function loadScenario(file: string): Scenario {
  return scenarioSchema.parse(
    withTodaysNames(JSON.parse(readFileSync(file, "utf8"))),
  );
}
