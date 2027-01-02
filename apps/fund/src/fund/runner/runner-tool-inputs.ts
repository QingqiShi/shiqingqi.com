import { z } from "zod";
import { CONFIDENCE_LEVELS } from "../decisions/confidence-levels.ts";
import { segmentNameSchema } from "../streams/segment-name.ts";
import { RUNNER_EVENTS_VERSION, runnerEventItem } from "./runner-event-item.ts";
import {
  agentSessionId,
  subagentId,
  TRANSCRIPT_VERSION,
  TRANSCRIPT_VERSION_WITHOUT_MODEL,
  transcriptEntry,
} from "./transcript-entry.ts";

/** The cost of one agent in one runner process, as the runner's metrics file records it. */
const teamExpenseEntry = z.strictObject({
  /** The team session's key: its name in the runner's files. */
  teamSession: z.string().min(1).max(100),
  /** The runner process's position in the team session's metrics file, from 0. */
  process: z.number().int().min(0).max(10_000),
  agent: z.string().min(1).max(200),
  /** USD at list price. */
  usd: z.number().positive().max(1_000_000),
});
export type TeamExpenseEntry = z.infer<typeof teamExpenseEntry>;

/** The most entries that one `record_expenses` call can book. */
export const EXPENSES_PER_CALL = 1000;

/** Above this share of the net asset value in cash, in percent, holding the cash needs a cash view with a date to check it. */
export const CASH_VIEW_ABOVE_PCT = 10;

/** The most characters that the conclusion of a case can have: room for one English sentence. */
export const CONCLUSION_MAX_CHARACTERS = 200;

/** The name of the view of the whole market. The pages show it before the other views. */
export const MARKET_VIEW = "market";

/** The most steps that the map of a view can have. With more, a reader cannot follow it. */
export const VIEW_STEPS_MAX = 15;
/** The most links that the map of a view can have. */
export const VIEW_LINKS_MAX = 20;
/** The most lines that the reasoning of a view can have: what fits side by side on a phone, with the whole map and what would turn the conclusion round. */
export const VIEW_LINES_MAX = 3;
/** The most steps, and the most links, in the map of what would turn the conclusion of a view round. */
export const IF_WRONG_MAX = 5;
/** The most characters that the label of a step can have: what fits in a cell of the map, a third of a phone wide. */
export const STEP_LABEL_MAX_CHARACTERS = 28;
/** The most characters that the area of a step can have: what fits in a line of a cell. */
export const STEP_AREA_MAX_CHARACTERS = 14;
/** The most characters that the figure of a step can have. */
export const STEP_FIGURE_MAX_CHARACTERS = 10;
/** The most characters that the name of a line can have: what fits on its button on a phone. */
export const LINE_NAME_MAX_CHARACTERS = 8;
/** The most characters that the title of a line can have. */
export const LINE_TITLE_MAX_CHARACTERS = 80;
/** The most characters that the story of a line can have: a few sentences, so that the map stays in sight. */
export const LINE_STORY_MAX_CHARACTERS = 450;

/** The figures that a condition of the fund's screen can name. Each name carries its unit. */
export const SCREEN_MEASURES = [
  "market_value_usd",
  "return_on_capital_pct",
  "return_on_equity_pct",
  "gross_margin_pct",
  "ebitda_margin_pct",
  "net_margin_pct",
  "revenue_growth_pct",
  "quarterly_revenue_growth_pct",
  "eps_growth_pct",
  "ev_to_ebit",
  "ev_to_ebitda",
  "ev_to_revenue",
  "price_to_earnings",
  "price_to_book",
  "net_debt_to_ebitda",
  "year_change_pct",
] as const;
export type ScreenMeasure = (typeof SCREEN_MEASURES)[number];

const screenCondition = z
  .strictObject({
    measure: z.enum(SCREEN_MEASURES),
    above: z.number().optional(),
    below: z.number().optional(),
  })
  .refine(
    (condition) =>
      condition.above !== undefined || condition.below !== undefined,
    "A condition needs above, below or both.",
  )
  .refine(
    (condition) =>
      condition.above === undefined ||
      condition.below === undefined ||
      condition.above < condition.below,
    "above must be less than below.",
  );

/** A text that `format` accepts. Its JSON Schema names the format without the format's regular expression, which takes hundreds of tokens in an agent's context. */
const formatted = (format: z.ZodType<string>, name: string) =>
  z
    .string()
    .refine((text) => format.safeParse(text).success, `Invalid ${name}`)
    .meta({ format: name });

const day = formatted(z.iso.date(), "date");
const id = formatted(z.uuid(), "uuid");
const symbols = z.array(z.string().min(1)).min(1);
const orderStatus = z.enum([
  "withdrawn",
  "vetoed",
  "dropped",
  "open",
  "filled",
  "expired",
  "cancelled",
]);

const scenario = z.strictObject({
  /** USD per share. */
  price: z.number(),
  by: day,
});
export const confidenceLevel = z.enum(CONFIDENCE_LEVELS);

const scenarios = z.strictObject({
  downside: scenario,
  base: scenario,
  upside: scenario,
});
const outcome = z.enum(["right", "wrong"]);

/**
 * Given when the runner did not see which agent changed a file. It lists the
 * agents among which one made the change, and is empty when the runner cannot
 * narrow it down. The version then has no author.
 */
const authorAmong = z.array(z.string().min(1)).optional();
/** The version of the file that the runner's folder holds, taken from the server. */
const folderHolds = z.number().int().positive().optional();

export interface RunnerToolInput {
  /** What the tool does, for a tool that only the runner calls. An agent reads the description of its tools from the database of the Agents app. */
  description?: string;
  input: z.ZodObject;
}

const viewStep = z.strictObject({
  id: z.string().min(1),
  label: z.string(),
  area: z.string(),
  figure: z.string().optional(),
  step: z.string(),
  evidence: z.string(),
  kind: z.enum(["fact", "judgement"]),
  push: z.enum(["up", "down", "mixed"]),
  view: z.string().optional(),
});

const viewLink = z.strictObject({
  from: z.string(),
  to: z.string(),
  how: z.string(),
});

/**
 * The input schema of each tool of the runner interface. The route checks
 * each call against the schema, and the runner gives the schemas to the
 * agents. This file imports no database code, so the runner can import it.
 */
export const RUNNER_TOOL_INPUTS = {
  open_team_session: {
    description:
      "Starts the team's work with the agents of the roster. Every stored agent that is not in the roster leaves the team, and its name stays on file. When the latest team session did not close and is not the former team's, it resumes that team session. Otherwise it begins a new one, dated today in New York. Returns the team session and the team on it, and formerTeamCutover, the migration that last marked everything as the former team's. dailyStartAt is given only by a start of the scheduled job, and is the instant of the job's time today. When a team session began at or after that instant, nothing is done and the answer is alreadyBegan. Otherwise a new team session begins, and a latest team session that did not close is ended as it is. The same happens at any start to a session of the former team that did not close.",
    input: z.strictObject({
      dailyStartAt: z.iso.datetime({ offset: true }).optional(),
      roster: z
        .array(
          z.strictObject({
            id: z.string().min(1),
            role: z.string().min(1),
            name: z.string().optional(),
          }),
        )
        .min(1),
    }),
  },
  interrupt_team_session: {
    description:
      "Marks the team session as interrupted. note says why. unsolved lists the agents that could not work and were still unavailable when the runner process stopped, with a reason for each.",
    input: z.strictObject({
      note: z.string().default(""),
      unsolved: z
        .array(
          z.strictObject({
            agentId: z.string().min(1),
            reason: z.string().min(1),
          }),
        )
        .default([]),
    }),
  },
  close_team_session: {
    description:
      "Ends the team session. Placed and cancelled orders already took effect when the portfolio manager placed or cancelled them. minutes replaces the summary that write_summary stored when given; the current runner sends none. unsolved lists the agents that could not work and were still unavailable at the end, with a reason for each.",
    input: z.strictObject({
      minutes: z.string().nullable().default(null),
      usage: z.json().optional(),
      unsolved: z
        .array(
          z.strictObject({
            agentId: z.string().min(1),
            reason: z.string().min(1),
          }),
        )
        .default([]),
    }),
  },
  list_team_sessions: {
    description:
      "Lists every team session since the former team's, in the order the team sessions began. Each entry has the team session's id, date, start time, status, minutes and key, which is its name in the files. read_message_log returns the message log of a team session.",
    input: z.strictObject({}),
  },
  session_work: {
    description:
      "Returns what the book records that the calling agent did in a team session: the orders it placed (each with its status now), the orders from earlier sessions that it cancelled, the reminders it set (each with its status now) and the reminders it cancelled. A session of the former team is refused as unknown.",
    input: z.strictObject({ teamSessionId: z.uuid() }),
  },
  session_opening: {
    description:
      "Returns what the portfolio manager's first message in this team session is made of: the scoreboard (as get_scoreboard gives it) and what changed since the previous session began. It lists the views held now, each with its confidence, and the open questions. What changed is the move of each holding and of each stock whose current case is own or watch, the versions of cases to own, the view versions and the cash views whose dates have arrived, the wrong-if conditions of current cases to own and the waiting-for conditions of current watch cases whose dates have arrived, the signals of held views whose dates have arrived, the orders filled, cancelled or expired, and the counts of the investor's notes, the trading desk's notes, the reminders due and the splits to confirm. It also lists the planned sessions whose time came since the team last started before this session, and those that still wait. It gives no shares, values or weights of the fund in any stock.",
    input: z.strictObject({}),
  },
  session_checks: {
    description:
      "Returns what this team session must have before it ends: the cash share at the latest close, whether it is above 10% of the net asset value, the latest check date of a cash view that is today or later, and whether the session has a summary.",
    input: z.strictObject({}),
  },
  report_start_failure: {
    description:
      "Tells the site that the runner process started but no team session began, and why, so that the site shows the failure until a team session begins or resumes.",
    input: z.strictObject({ reason: z.string().min(1) }),
  },
  record_expenses: {
    description:
      "Books what the team's model usage cost, from the runner's metrics files: one entry for each agent with a cost in one runner process. teamSession is the team session's key, process is the runner process's position in that team session's metrics file, from 0, and usd is the cost at list price. An entry that is already booked stays as it is, so the runner sends every entry each time. Entries of a team session that the server does not know are not booked, and the answer lists those keys.",
    input: z.strictObject({
      expenses: z.array(teamExpenseEntry).max(EXPENSES_PER_CALL),
    }),
  },
  write_events_segment: {
    description:
      "Writes a segment of the events stream of this runner process: turns, tool calls, whom the portfolio manager called on and how full each agent's context window is, without any text. The page of a team session shows from them who is busy and how full each context window is. processStartedAt is the instant at which this runner process started, and names its stream. The segment holds the events of the lines fromLine up to, but not including, toLine, one line per event. With no name and no etag it creates the segment; with the name and etag of an earlier answer it replaces the segment, only while it is unchanged. When the answer's written is false, its tail is the stored segment in the way, or null.",
    input: z.strictObject({
      v: z.literal(RUNNER_EVENTS_VERSION),
      processStartedAt: z.iso.datetime({ offset: true }),
      name: segmentNameSchema.nullable(),
      etag: z.string().min(1).max(200).nullable(),
      fromLine: z.number().int().min(0).max(2_147_483_647),
      toLine: z.number().int().min(0).max(2_147_483_647),
      sealed: z.boolean(),
      items: z.array(runnerEventItem).max(100_000),
    }),
  },
  write_transcript_segment: {
    description:
      "Writes a segment of the transcript stream of one of the calling agent's agent sessions in this team session. The segment holds the entries of the lines fromLine up to, but not including, toLine of the agent session's transcript file, and each entry carries its line. With no name and no etag it creates the segment; with the name and etag of an earlier answer it replaces the segment, only while it is unchanged. A first call with fromLine 0 and no entries asks for the stream's last segment. When the answer's written is false, its tail is the stored segment in the way, or null. With subagent, the stream is that of the sub-agent that the calling agent started with that call.",
    input: z.strictObject({
      v: z.literal([TRANSCRIPT_VERSION, TRANSCRIPT_VERSION_WITHOUT_MODEL]),
      subagent: subagentId.optional(),
      agentSessionId,
      name: segmentNameSchema.nullable(),
      etag: z.string().min(1).max(200).nullable(),
      fromLine: z.number().int().min(0).max(2_147_483_647),
      toLine: z.number().int().min(0).max(2_147_483_647),
      sealed: z.boolean(),
      items: z.array(transcriptEntry).max(100_000),
    }),
  },
  refresh_data: {
    description:
      "Fetches the latest prices, dividends and stock splits, either for everything in the portfolio or for the symbols you name.",
    input: z.strictObject({ symbols: symbols.optional() }),
  },
  add_to_message_log: {
    description:
      "Adds an entry to the message log of this team session. Entries cannot be changed or removed afterwards.",
    input: z.strictObject({
      kind: z.string(),
      body: z.string(),
      toAgents: z.array(z.string().min(1)).optional(),
      toEveryone: z.boolean().optional(),
    }),
  },
  read_message_log: {
    description:
      "Returns every entry of a team session's message log, in order. By default that is this team session; teamSessionId names another one. A session of the former team is refused as unknown. With after, it returns only the entries after that position.",
    input: z.strictObject({
      teamSessionId: z.uuid().optional(),
      after: z.number().int().min(0).max(2_147_483_647).optional(),
    }),
  },
  read_all_files: {
    description:
      "Returns the latest version of every team file, each with the sha256 of its content. A file whose latest version is the investor's delete comes with deleted: true, its version and staleSha256s, the sha256 of each of its versions that has content, and with no sha256 or content. The files of the former team are left out. held maps a path to the sha256 of the content that the runner's folders already hold. A file with that content is returned without its content. owners lists the agents whose own folders the runner holds; when it is given, the files in any other agent's own folder are left out.",
    input: z.strictObject({
      held: z.record(z.string(), z.string().length(64)).optional(),
      owners: z.array(z.string()).optional(),
    }),
  },
  write_file: {
    description:
      "Saves a new version of a team file. Choose the name yourself, for example research/ACME.md. Every version is kept.",
    input: z.strictObject({
      path: z.string(),
      content: z.string(),
      reason: z.string().default(""),
      authorAmong,
      folderHolds,
    }),
  },
  delete_file: {
    description: "Deletes a team file. Its earlier versions remain readable.",
    input: z.strictObject({
      path: z.string(),
      reason: z.string().default(""),
      authorAmong,
      folderHolds,
    }),
  },
  set_reminder: {
    input: z.strictObject({
      dueOn: day,
      body: z.string(),
    }),
  },
  cancel_reminder: {
    input: z.strictObject({ id, note: z.string() }),
  },
  plan_session: {
    input: z.strictObject({
      startAt: formatted(z.iso.datetime({ offset: true }), "date-time"),
      reason: z.string(),
    }),
  },
  cancel_planned_session: {
    input: z.strictObject({ id }),
  },
  get_status: {
    input: z.strictObject({}),
  },
  get_reminders: {
    input: z.strictObject({ due: z.boolean().optional() }),
  },
  get_orders: {
    input: z.strictObject({
      status: z.array(orderStatus).optional(),
      teamSessionId: id.optional(),
      symbol: z.string().min(1).optional(),
    }),
  },
  get_investor_notes: {
    input: z.strictObject({}),
  },
  get_trade_log: {
    input: z.strictObject({
      symbol: z.string().min(1).optional(),
      from: day.optional(),
      before: day.optional(),
    }),
  },
  get_bars: {
    description:
      "Returns daily price bars (open, high, low, close, volume) for the symbols you name, as traded on each date, together with their dividends and stock splits. By default the data runs up to the latest close.",
    input: z.strictObject({
      symbols,
      from: day.optional(),
      before: day.optional(),
      tradingDays: z.number().int().positive().optional(),
    }),
  },
  get_dividends: {
    description:
      "Returns the dividends of the symbols you name, as paid on each date.",
    input: z.strictObject({
      symbols,
      from: day.optional(),
      before: day.optional(),
    }),
  },
  place_order: {
    input: z.strictObject({
      symbol: z.string().min(1),
      side: z.enum(["buy", "sell"]),
      quantity: z.number(),
      limitPrice: z.number(),
      validUntil: day,
      unfilledPlan: z.string(),
      reason: z.string().optional(),
    }),
  },
  cancel_order: {
    input: z.strictObject({ orderId: id, reason: z.string() }),
  },
  write_own_case: {
    input: z.strictObject({
      symbol: z.string().min(1),
      conclusion: z.string(),
      marketBelieves: z.string(),
      bet: z.string(),
      views: z.array(z.string()).max(3).optional(),
      proof: z.string(),
      proofBy: day,
      wrongIf: z
        .array(
          z.strictObject({
            condition: z.string(),
            checkBy: day.nullable().optional(),
          }),
        )
        .min(1)
        .max(3),
      scenarios,
      confidence: confidenceLevel,
      mainRisk: z.string(),
      bearCase: z.string().optional(),
      bearAnswer: z.string().optional(),
    }),
  },
  write_watch_case: {
    input: z.strictObject({
      symbol: z.string().min(1),
      conclusion: z.string(),
      whyWatch: z.string(),
      waitingFor: z
        .array(
          z.strictObject({
            condition: z.string(),
            checkBy: day.nullable().optional(),
          }),
        )
        .min(1)
        .max(3),
      views: z.array(z.string()).max(3).optional(),
      scenarios: scenarios.optional(),
      confidence: confidenceLevel.optional(),
    }),
  },
  write_pass_case: {
    input: z.strictObject({
      symbol: z.string().min(1),
      conclusion: z.string(),
      passReason: z.string(),
      lookAgainIf: z.array(z.string()).min(1).max(3),
    }),
  },
  get_cases: {
    input: z.strictObject({
      symbol: z.string().min(1).optional(),
      version: z.number().int().positive().optional(),
    }),
  },
  score_case: {
    input: z.strictObject({ id, outcome, note: z.string() }),
  },
  write_view: {
    input: z.strictObject({
      name: z.string().min(1),
      title: z.string(),
      status: z.enum(["held", "dropped"]),
      claim: z.string(),
      marketBelieves: z.string(),
      lines: z
        .array(
          z.strictObject({
            name: z.string(),
            title: z.string(),
            story: z.string(),
            steps: z.array(z.string()).min(1),
          }),
        )
        .min(2)
        .max(VIEW_LINES_MAX),
      steps: z.array(viewStep).min(2).max(VIEW_STEPS_MAX),
      links: z.array(viewLink).max(VIEW_LINKS_MAX),
      ifWrong: z.strictObject({
        title: z.string(),
        story: z.string(),
        steps: z.array(viewStep).min(1).max(IF_WRONG_MAX),
        links: z.array(viewLink).max(IF_WRONG_MAX),
      }),
      weakest: z.strictObject({
        step: z.string(),
        from: z.string().optional(),
        why: z.string(),
      }),
      weighing: z.string(),
      fundDoes: z.string().optional(),
      signals: z
        .array(z.strictObject({ signal: z.string(), checkBy: day }))
        .min(1)
        .max(3),
      checkOn: day,
      confidence: confidenceLevel,
      counterCase: z.string().optional(),
      counterAnswer: z.string().optional(),
      dropReason: z.string().optional(),
    }),
  },
  get_views: {
    input: z.strictObject({
      name: z.string().min(1).optional(),
      version: z.number().int().positive().optional(),
    }),
  },
  score_view: {
    input: z.strictObject({ id, outcome, note: z.string() }),
  },
  open_question: {
    input: z.strictObject({
      symbol: z.string().min(1).optional(),
      view: z.string().min(1).optional(),
      question: z.string(),
      findings: z.string().optional(),
    }),
  },
  update_question: {
    input: z.strictObject({
      id,
      findings: z.string(),
    }),
  },
  close_question: {
    input: z.strictObject({
      id,
      result: z.enum(["answered", "does_not_matter", "judged"]),
      answer: z.string(),
    }),
  },
  get_questions: {
    input: z.strictObject({ id: id.optional() }),
  },
  write_cash_view: {
    input: z.strictObject({ view: z.string(), checkOn: day }),
  },
  score_cash_view: {
    input: z.strictObject({ id, outcome, note: z.string() }),
  },
  get_cash_views: {
    input: z.strictObject({}),
  },
  write_screen: {
    input: z.strictObject({
      conditions: z.array(screenCondition).min(1).max(8),
      movers: z.strictObject({
        movePct: z.number().positive(),
        minMarketValueUsd: z.number().min(0),
      }),
      reason: z.string(),
    }),
  },
  write_summary: {
    input: z.strictObject({ text: z.string() }),
  },
  edit_text: {
    input: z.strictObject({
      path: z.string().min(1),
      oldText: z.string().min(1),
      newText: z.string(),
    }),
  },
  get_screen: {
    input: z.strictObject({}),
  },
  get_scoreboard: {
    input: z.strictObject({}),
  },
} satisfies Record<string, RunnerToolInput>;

export type RunnerToolName = keyof typeof RUNNER_TOOL_INPUTS;
