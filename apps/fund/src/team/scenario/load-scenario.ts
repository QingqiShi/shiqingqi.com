import { readFileSync } from "node:fs";
import { z } from "zod";
import { RUNNER_TOOL_INPUTS } from "#src/fund/runner/runner-tool-inputs.ts";
import { scenarioPricesSchema } from "#src/scenario/scenario-marker.ts";

const day = z.iso.date();

const actionSchema = z.union([
  /** A speech at a meeting of the former team. The team has no meetings now, so it is skipped. */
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
  /** A script from before cases had a conclusion, or from before a case to own named its bet, needs them added, and a confidence that is a number needs its level instead, because the server refuses the case otherwise. */
  z.strictObject({ ownCase: RUNNER_TOOL_INPUTS.write_own_case.input }),
  z.strictObject({ watchCase: RUNNER_TOOL_INPUTS.write_watch_case.input }),
  z.strictObject({ passCase: RUNNER_TOOL_INPUTS.write_pass_case.input }),
  /** A case to own in the form of the time when one tool wrote every kind of case. A watch or pass case of that form has no fields of its kind, so it must be written again as `watchCase` or `passCase`. */
  z.strictObject({
    case: RUNNER_TOOL_INPUTS.write_own_case.input.extend({
      decision: z.literal("own"),
    }),
  }),
  /** An order the PM places. `propose` is the older name, from when an order waited for the risk officer's sign-off. */
  z.strictObject({ place: RUNNER_TOOL_INPUTS.place_order.input }),
  z.strictObject({ propose: RUNNER_TOOL_INPUTS.place_order.input }),
  /** The risk officer's sign-off of the former team. A veto cancels the order; an approval leaves it open. */
  z.strictObject({
    signOff: z.strictObject({
      symbol: z.string().min(1),
      verdict: z.enum(["approve", "veto"]),
      note: z.string(),
    }),
  }),
  /** A reminder. `agent`, whom a reminder of the former team was for, is ignored: an agent now sets reminders only for itself. */
  z.strictObject({
    remind: RUNNER_TOOL_INPUTS.set_reminder.input.extend({
      agent: z.string().min(1).optional(),
    }),
  }),
]);

/**
 * One turn of an agent in a past team session: first what the agent does
 * with its tools, then what it writes at the end. `on` says what the turn
 * answers: the PM's message that starts the day, the agenda, a call from
 * the PM, the sign-off request, the sign-off result, or the request for
 * minutes. Only `opening` remains in a team of one PM; the other kinds come
 * from scripts of the former team, and the PM plays them on its opening
 * turn. A script may leave out the turn that starts the day.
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

const scenarioSchema = z.strictObject({
  name: z.string().min(1),
  /** The analysts of a scenario written for the former team. The team is one PM now, so they are ignored. */
  analysts: z.array(z.unknown()).optional(),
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
