import { z } from "zod";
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

/** What the conclusion of a case is, for each tool that writes one. `says` is what the sentence says. */
const conclusionText = (says: string) =>
  `conclusion is for the investor, who reads it before anything else: one plain sentence of at most ${String(CONCLUSION_MAX_CHARACTERS)} characters that says ${says}. Use no jargon. The sentence stands for as long as the version does, so leave out any figure that will be out of date within a week, such as a price.`;

/** What the three prices of a case and its confidence mean. */
const THREE_PRICES =
  "downside is the price when your judgement is wrong, base is the price when things go as the market now expects, and upside is the price when your judgement is right. confidence is your probability, from 0 to 1, that your judgement is right and the stock reaches the upside price by its date.";

const EXPECTED_RETURN =
  "expectedReturn is what the stock gains when your judgement is right: how far the upside price is above the average cost of the fund's shares, in percent, by the upside date. For a stock that the fund does not hold, it is measured from the price at writing. It does not follow the share price; it changes when you change the upside price.";

/** Ends the description of each tool that writes a version with a text for the investor. */
const SEEN_AND_KEPT =
  "The answer shows the investor's page with your words on it and names the other pages that carry them. Judge there how the text reads: its length, its paragraphs, what stands out. Each call writes a new version, whatever it changes; edit_text changes the words of this one.";

/** What the tools that save a question say about the pictures in their answers. */
const QUESTION_SEEN =
  "The site shows findings and answer as Markdown. The answer also shows the investor's page with your words on it.";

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

const day = z.iso.date();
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
  /** What the tool does, for the model that calls it. */
  description: string;
  input: z.ZodObject;
}

/**
 * The input schema and the description of each tool of the runner
 * interface. The route checks each call against the schema, and the runner
 * gives the schemas and descriptions to the agents. This file imports no
 * database code, so the runner can import it.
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
      "Returns what the portfolio manager's first message in this team session is made of, but for the fund's screen (get_screen): the scoreboard (as get_scoreboard gives it) and what changed since the previous session began. It lists the views held now, each with its confidence, and the open questions. What changed is the move of each holding and of each stock whose current case is own or watch, the versions of cases to own, the view versions and the cash views whose dates have arrived, the wrong-if conditions of current cases to own and the waiting-for conditions of current watch cases whose dates have arrived, the signals of held views whose dates have arrived, the orders filled, cancelled or expired, and the counts of the investor's notes, the trading desk's notes, the reminders due and the splits to confirm. It gives no shares, values or weights of the fund in any stock.",
    input: z.strictObject({}),
  },
  session_checks: {
    description:
      "Returns what this team session must have before it ends: the cash share at the latest close, whether it is above 10% of the net asset value, the latest check date of a cash view that is today or later, whether the fund's screen has conditions, and whether the session has a summary.",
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
    description:
      "Sets a reminder for yourself for a date. The reminder is due from that date, and it stays due until you cancel it with cancel_reminder. get_reminders lists your reminders. At the start of each session, you are told how many of them are due.",
    input: z.strictObject({
      dueOn: day,
      body: z.string(),
    }),
  },
  cancel_reminder: {
    description: "Cancels a reminder. Give the reason.",
    input: z.strictObject({ id: z.uuid(), note: z.string() }),
  },
  get_status: {
    description:
      "Returns the fund's state now: the date in New York; the net asset value (nav) and the close it is as of; cash; the team's expenses; the net value; the return since the start; each holding with its lots (cost, market value and the date from which each lot can be sold); stock splits not yet applied to the holdings; every open order, one line each with its id, status and the shares filled so far; the number of notes that the trading desk has left on orders since the previous session began (get_orders returns them); the number of notes that the fund's investor has written to you since the previous session began; and your reminders, each marked when it is due. nav and cash are the broker account's. The team's model usage is charged to the fund at list price: after each runner process, the cost of the usage is added to teamExpenses, a running total from the fund's start kept apart from cash, given to date and for the latest team session that closed, each by agent on the team, with the agents that left the team in one sum, formerTeam. netValue is nav less teamExpenses. The fund's start (startedOn) is the date of the current team's first session. Its figures are measured from the close before it, with what the fund held then as its initial position, so a lot held then costs its value at that close. returnSinceStartPct is the return of the net value on the money put in, that value first, and sp500ReturnSinceStartPct is the return of the same money put into the S&P 500 on the same dates.",
    input: z.strictObject({}),
  },
  get_reminders: {
    description:
      "Lists your reminders that are not cancelled, ordered by due date. Each entry says whether it is due. Give due: true to list only the reminders that are due.",
    input: z.strictObject({ due: z.boolean().optional() }),
  },
  get_orders: {
    description:
      "Returns orders, newest first. Each order comes with its plan for the case that it does not fill, the reason of a sell that gave one or the rationale of an order placed before its stock's case held the reasons, its estimated commission, its fills so far and every note that the trading desk left on it. An order of the team that ran the fund before you comes without its text. An open order can fill in parts. The part that has not filled stays open until it fills, its expiry date passes or it is cancelled. An order with no fill recorded has not filled. Filter by status, symbol or session. teamSessionId returns the orders placed in that session. An order whose expiry date has passed is expired.",
    input: z.strictObject({
      status: z.array(orderStatus).optional(),
      teamSessionId: z.uuid().optional(),
      symbol: z.string().min(1).optional(),
    }),
  },
  get_investor_notes: {
    description:
      "Returns the notes that the fund's investor wrote to you for this session, newest first, each with the time it was written. A later session does not get them again, unless this one stops before it ends.",
    input: z.strictObject({}),
  },
  get_trade_log: {
    description:
      "Returns the trade log, newest first: fills, expired orders, dividends, stock splits and spin-offs, corrections of closes, and decisions: each order placed, with a sell's reason where it gave one and its plan for the case that it does not fill, and each order cancelled, with its reason. A line of the team that ran the fund before you comes without its reasons. Filter by symbol and by date (from, before).",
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
    description:
      "Places a limit order, which goes to the trading desk at once when it passes the server's checks. Give the side, the number of whole shares, the limit price, the expiry date, and your plan for the case that it does not fill. Why the fund buys is in the stock's case, so a buy takes no reason. A sell may give reason: one sentence on what the stock's case does not say, such as the stock that the sale makes room for. The checks: the cash covers a buy and its commission after the other open buys, and a sell sells only shares held past the 30-day minimum holding period. A buy needs the market data source to have a price for the symbol and a current case on it that says own. A buy of a stock that the fund neither holds nor has an open buy for needs that case to have a bear case and your answer to it. After a buy, the stock may be at most the purchase limit of the net asset value (get_scoreboard gives it), with its shares valued at the limit price and its open buys counted. The stocks whose cases share its main risk may be at most 60%, with the holdings at the latest close and the open buys counted. The limits apply only when buying, so a rise in price never forces a sale. A denial says which check failed and by how much. A placed order cannot be amended, only cancelled. You learn of a fill once it is recorded in the book.",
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
    description:
      "Cancels an open order at once, even one placed in an earlier team session. Give the reason.",
    input: z.strictObject({ orderId: z.uuid(), reason: z.string() }),
  },
  write_own_case: {
    description: `Writes a new version of your case to own one stock: why the fund owns it, or should buy it, and how sure you are. A buy needs the stock's current case to be a case to own. Write a new version when your judgement changes, not when the price moves. Each version says what you believe now, so that it can be read without the earlier ones. Every version is kept, and a stock's newest version, of any kind, is its current case. ${conclusionText("why the fund owns the stock, or should buy it")} views names zero to three of your views that the case rests on; each must be a view you hold now (get_views). marketBelieves says what the market believes, and whyWrong says why the market is wrong. edgeKind is fact when the market has a fact wrong, price when sellers who must sell, or who look only at the short term, push the price, and view when the market misjudges how a business or an industry will change, as one of the case's views says: then views names that view, and whyWrong says which step of its chain the market gets wrong. proof names the event that will show who is right, and proofBy is the date after today by which it should be visible. wrongIf lists one to three conditions that would show the case is wrong, each with a number or an event to check, and checkBy where it has a date. scenarios gives three prices, each with the date after today that you expect it by: ${THREE_PRICES} mainRisk names the main risk in a few words; use the same words for every stock that shares that risk. bearCase and bearAnswer are the strongest case against owning the stock and your answer to it. The server records the latest close as the price at writing. The answer is the stored case with its expected return. ${EXPECTED_RETURN} ${SEEN_AND_KEPT}`,
    input: z.strictObject({
      symbol: z.string().min(1),
      conclusion: z.string(),
      marketBelieves: z.string(),
      whyWrong: z.string(),
      edgeKind: z.enum(["fact", "price", "view"]),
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
      confidence: z.number(),
      mainRisk: z.string(),
      bearCase: z.string().optional(),
      bearAnswer: z.string().optional(),
    }),
  },
  write_watch_case: {
    description: `Writes a new version of your watch case on one stock: a stock that you follow in every session without owning it, as you follow the holdings. The first message of each session gives its move since the previous session. Each version says what you believe now, so that it can be read without the earlier ones. Every version is kept, and a stock's newest version, of any kind, is its current case. ${conclusionText("why the fund watches the stock")} whyWatch says why the stock could earn a place in the fund: what the market may have wrong. waitingFor lists one to three things that would make you buy the stock or drop it, each a price, an event or a fact that can be checked, with checkBy, a date after today, where it has a date; the first message of the session on or after that date lists it. views names zero to three of your views that the case rests on; each must be a view you hold now (get_views). scenarios and confidence are optional, and given together or not at all. scenarios gives three prices, each with the date after today that you expect it by: ${THREE_PRICES} The server records the latest close as the price at writing. The answer is the stored case, with its expected return when it has scenarios. ${EXPECTED_RETURN} ${SEEN_AND_KEPT}`,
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
      confidence: z.number().optional(),
    }),
  },
  write_pass_case: {
    description: `Writes a new version of your pass case on one stock: why the fund does not own it. It keeps the reason so that, when the fund's screen lists the stock again, the reason can be checked against what is true then. You do not follow a stock that you passed on. Each version says what you believe now, so that it can be read without the earlier ones. Every version is kept, and a stock's newest version, of any kind, is its current case. ${conclusionText("why the fund passed on the stock")} passReason says why the fund does not own the stock. lookAgainIf lists one to three things that would end that reason, each a number or an event that can be checked. The server records the latest close as the price at writing and tracks the stock's price from then on, so that the scoreboard shows what passing cost or saved. The answer is the stored case. ${SEEN_AND_KEPT}`,
    input: z.strictObject({
      symbol: z.string().min(1),
      conclusion: z.string(),
      passReason: z.string(),
      lookAgainIf: z.array(z.string()).min(1).max(3),
    }),
  },
  get_cases: {
    description: `Returns your cases. A case is your written judgement on one stock. There are three kinds of case: own, watch and pass. Without parameters, the tool returns a list with the current case of each stock, grouped by kind. In the list, an own or watch case has its confidence, its main risk, expectedReturn, the stock's latest close, two returns and checkDates. ${EXPECTED_RETURN} One return is the stock's since the case was written, and the other is the S&P 500's over the same days. checkDates has every date on which something in the case is due to be checked. In the list, a pass case has only the date it was written and the two returns. Pass cases are kept, so their returns show what passing cost or saved. The list leaves out what a case says, such as its conclusion, its reasoning and the views that it rests on. The full case has all of that, and the stock's latest close. With symbol, the tool returns that stock's current case in full, and one line for each earlier version, with the version's id. With symbol and version, it returns that version in full. A version of an own case has its outcome once it has been scored. A watch or pass version that was written before each kind had its own fields also has the own-case fields that were filled in then.`,
    input: z.strictObject({
      symbol: z.string().min(1).optional(),
      version: z.number().int().positive().optional(),
    }),
  },
  score_case: {
    description:
      "Records whether one version of a case to own was right or wrong, with a note on what showed it. Only a case to own has a proof, so only its versions are scored. A version can be scored from its proofBy date on, and only once. id is the id of the version, from get_cases.",
    input: z.strictObject({ id: z.uuid(), outcome, note: z.string() }),
  },
  write_view: {
    description: `Writes a new version of one of your views: a judgement of how businesses or an industry will change over the coming years, which decides which of them win. A view is the team's memory of why the fund looks for some stocks and not others, and cases rest on it (the views of write_own_case and write_watch_case). Write a new version when a signal or news touches the chain, not when prices move. Each version says what you believe now, so that it can be read without the earlier ones. Every version is kept. name is the view's key, such as grid-storage-demand; the server makes it lowercase with hyphens for spaces, and the newest version of a name is the current view. title is the view's title for the investor, who reads your views on the site: a few plain words, like a headline. status is held, or dropped when you no longer hold the view: give dropReason for a dropped view and only for one. claim says what will happen, and by when. marketBelieves says what today's prices imply about it, and the evidence for that reading, such as valuations and consensus estimates. chain lists two to eight steps of cause and effect, in order, each with its evidence and its kind: fact when the evidence shows it, with the sources, or judgement when it is your reading. weakestLink names the step most likely to be wrong, by its position in the chain from 1, and why. signals lists one to three of the earliest things to watch, each with the reading that would show the view wrong and checkBy, the date to check it. When a signal's date arrives, check it and write a new version with what it showed. checkOn is the date from which the claim itself can be judged. confidence is your probability, from 0 to 1, that the claim comes true. counterCase and counterAnswer are the strongest case against the view and your answer to it; a held view needs both. A held view's dates must be after today. The answer is the stored version. ${SEEN_AND_KEPT}`,
    input: z.strictObject({
      name: z.string().min(1),
      title: z.string(),
      status: z.enum(["held", "dropped"]),
      claim: z.string(),
      marketBelieves: z.string(),
      chain: z
        .array(
          z.strictObject({
            step: z.string(),
            evidence: z.string(),
            kind: z.enum(["fact", "judgement"]),
          }),
        )
        .min(2)
        .max(8),
      weakestLink: z.strictObject({ step: z.number().int(), why: z.string() }),
      signals: z
        .array(z.strictObject({ signal: z.string(), checkBy: day }))
        .min(1)
        .max(3),
      checkOn: day,
      confidence: z.number(),
      counterCase: z.string().optional(),
      counterAnswer: z.string().optional(),
      dropReason: z.string().optional(),
    }),
  },
  get_views: {
    description:
      "Returns your views. A view is your written judgement on how businesses or an industry will change, as a chain of cause and effect. Your cases rest on your views. Without parameters, the tool returns a list with the current version of each view, in two groups: held and dropped. In the list, each view has its name, its title and the date it was written. A held view also has its confidence, checkOn and nextSignalBy. checkOn is the date from which the view can be scored. nextSignalBy is the earliest check date among the view's signals. The list leaves out what a view says, such as its claim, its chain, its evidence, its signals and why it was dropped. The full view has all of that. With name, the tool returns that view's current version in full, and one line for each earlier version, with the version's id. With name and version, it returns that version in full. A version has its outcome once it has been scored.",
    input: z.strictObject({
      name: z.string().min(1).optional(),
      version: z.number().int().positive().optional(),
    }),
  },
  score_view: {
    description:
      "Records whether one version of a view was right or wrong, with a note on what showed it. A version can be scored from its checkOn date on, and only once. id is the id of the version, from get_views.",
    input: z.strictObject({ id: z.uuid(), outcome, note: z.string() }),
  },
  open_question: {
    description: `Opens a question that you have not settled: one whose answer decides your case on a stock or one of your views. Give symbol or view, the name of a view, and not both. A stock needs no case. question is the question, so that the investor understands it without reading the case. findings is what you know about it so far. The question stays open until close_question closes it, and the first message of each session lists the open ones. An open question holds back no case and no order. The answer is the stored question with its id. ${QUESTION_SEEN}`,
    input: z.strictObject({
      symbol: z.string().min(1).optional(),
      view: z.string().min(1).optional(),
      question: z.string(),
      findings: z.string().optional(),
    }),
  },
  update_question: {
    description: `Replaces the findings of an open question: all that is known about it now, with the sources and the calculations, and what is still to find out. The first message of a later session gives only the question; get_questions returns the findings. id is the id of the question, from get_questions. The answer is the stored question. ${QUESTION_SEEN}`,
    input: z.strictObject({
      id: z.uuid(),
      findings: z.string(),
    }),
  },
  close_question: {
    description: `Closes an open question. result is answered when facts or your own calculation answer it, does_not_matter when your decision is the same whatever the answer is, and judged when no one can know the answer yet and you have judged it. answer says, for answered, the answer and what it rests on; for does_not_matter, why the decision stays the same; and for judged, which way you judge it, with the reasons in the case or the view. Until the session ends, on the same day, a second call for the same question replaces the result and the answer. After that a closed question stays as it is. The answer is the stored question. ${QUESTION_SEEN}`,
    input: z.strictObject({
      id: z.uuid(),
      result: z.enum(["answered", "does_not_matter", "judged"]),
      answer: z.string(),
    }),
  },
  get_questions: {
    description:
      "Returns the questions that you opened on your cases and views. Without id, the tool returns two lists: the open questions in full, the oldest first, and the closed ones, the newest first, each with its result and without its findings and its answer. With id, it returns that question in full.",
    input: z.strictObject({ id: z.uuid().optional() }),
  },
  write_cash_view: {
    description: `Writes a cash view: the judgement that keeps cash in the fund. Say what you expect the market to do and why, with a level where you can. checkOn is the date after today on which the view can be checked. Every view is kept. The server records the fund's cash share and the S&P 500's close at writing, so that the view can be judged against what the market did. ${SEEN_AND_KEPT}`,
    input: z.strictObject({ view: z.string(), checkOn: day }),
  },
  score_cash_view: {
    description:
      "Records whether a cash view was right or wrong, with a note on what the market did. A view can be scored from its checkOn date on, and only once. id is the id of the view, from get_cash_views.",
    input: z.strictObject({ id: z.uuid(), outcome, note: z.string() }),
  },
  get_cash_views: {
    description:
      "Returns every cash view, newest first. A cash view is the portfolio manager's judgement that keeps cash in the fund, with the date on which it can be checked. Each comes with the fund's cash share and the S&P 500's close when it was written, the S&P 500's return since, and its outcome once it is scored.",
    input: z.strictObject({}),
  },
  write_screen: {
    description: `Sets the conditions of the fund's screen, which the fund runs before every session. conditions say what a stock must show to be on the first list: each names a measure with above, below or both, and a stock must pass all of them. movers sets the second list: the stocks that moved movePct percent or more, up or down, in the latest trading session, with a market value above minMarketValueUsd, the largest moves first. reason says what you are looking for and why these conditions find it. The screen covers the equities listed on the NYSE and Nasdaq, warrants and units included, of any size unless a condition says otherwise. Both lists are saved whole as a file in the research folder, the first list largest first (the 1,000 largest of a longer list); your first message gives their sizes and the file's path. Every version is kept, and the investor reads them. The answer is the stored version. The measures come from the market data source's figures, of the last twelve months unless the name says otherwise, and are not checked: market_value_usd, the market value of the shares now, in USD; return_on_capital_pct, the return on total capital, in percent; return_on_equity_pct, net income over shareholders' equity, in percent; gross_margin_pct, ebitda_margin_pct and net_margin_pct, gross profit, EBITDA and net income as a percent of revenue; revenue_growth_pct, the growth of revenue over the twelve months before, in percent; quarterly_revenue_growth_pct, the growth of the latest quarter's revenue over the same quarter a year before, in percent; eps_growth_pct, the growth of diluted earnings per share over the twelve months before, in percent; ev_to_ebit, ev_to_ebitda and ev_to_revenue, the enterprise value at the last close divided by EBIT, EBITDA and revenue; price_to_earnings, the price divided by earnings per share; price_to_book, the price at the last close divided by book value per share; net_debt_to_ebitda, debt less cash divided by EBITDA; year_change_pct, the move of the price over the last 52 weeks, in percent. ev_to_ebit, ev_to_ebitda and price_to_earnings are negative when the business loses money, so above: 0 leaves those out. ev_to_revenue is negative when the company holds more cash than its market value and its debt, price_to_book when its book value is negative, and net_debt_to_ebitda when it holds more cash than debt or its EBITDA is negative. Call get_screen to run the screen with the new conditions now. ${SEEN_AND_KEPT}`,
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
    description:
      "Saves the summary of this session: what the investor reads about it. Write it when your other work is done; a later call replaces it whole until the session ends, and edit_text changes a passage of it. The site shows it as Markdown on the session's page, and only how it opens on the first page and in the lists of sessions. The answer shows those pages.",
    input: z.strictObject({ text: z.string() }),
  },
  edit_text: {
    description:
      "Replaces one passage in a text that you wrote for the investor and leaves everything else as it is: the version, its dates, its prices and its confidence stay the same. path is the page behind which the text is. The page of a stock or a view, or any part of it, stands for the whole of its current case or view, and its /questions part for the questions about it. /research/questions stands for every question, /research/cash for the newest cash view, /research/screen for the reason of the screen's conditions, and / or this session's page for this session's summary. oldText is the passage as you wrote it, with its Markdown, and it must be in exactly one place in the texts behind the page. newText takes its place; an empty one deletes the passage. A text can change until the session that wrote it ends, on the same day; the summary until the session ends; and the findings of a question also in later sessions, while the question is open. The name of a view and the main risk of a case are keys and not texts, so they cannot change here. When oldText is not found, the answer gives the texts behind the page as they are stored. Otherwise it shows the investor's page with your new words on it.",
    input: z.strictObject({
      path: z.string().min(1),
      oldText: z.string().min(1),
      newText: z.string(),
    }),
  },
  get_screen: {
    description:
      "Runs the fund's screen now with your conditions. Saves both lists whole as a file in the research folder and returns the summary that your first message gives.",
    input: z.strictObject({}),
  },
  get_scoreboard: {
    description:
      "Returns the scoreboard: how the fund stands against its goal, a return after the team's costs far above the S&P 500's. Each session starts from it. It puts what inaction cost next to what mistakes cost. fund is null before the fund's start, the date of the current team's first session. Its figures are measured from the close before that date, with what the fund held then as its initial position, and the team's expenses count from the start. fund.sinceStart and fund.last30Days give the fund's return after the team's expenses (fundPct), the S&P 500's return over the same days (sp500Pct) and the difference in percentage points. fund.last30Days is null until the fund is more than 30 days past its start. fund.investedPct and fund.cashPct are the shares of the net value in stocks and in cash at the latest close. fund.costOfCash is what holding cash cost against the S&P 500 since the start: for each trading day, the cash at the previous close times the index's return that day, added up, in USD and as a percent of the net value. It is negative when the index fell, because the cash then saved money. passed.stocks lists each stock whose current case is pass, with its return since the case was written and the S&P 500's over the same days, the one that beat the index by most first. passed.beatSp500 counts the stocks that beat it. spending gives the team's expenses this calendar month and over the last 30 days. judgement counts the versions of cases to own and the cash views that were scored right and wrong, and those whose proof date or check date has passed without a score (overdue). purchaseLimit.limitPct is the largest share of the net value that the record supports for one stock at purchase. It is half the Kelly fraction of a bet that gains 100% when the case is right and loses 50% when it is wrong, kept between 20% and 60%. Its hitRate is (hits + 12) / (judged + 20). judged counts the versions of cases that say own, written with a confidence of 0.6 or more, whose upside date has passed, also the versions that a later one replaced. hits counts those whose stock closed at or above the upside price on the upside date, or on the last trading day before it. The server decides each hit from the closes, adjusted for splits; the portfolio manager's own scores of cases do not change it. With no record the hit rate is 0.6 and the limit is 40%.",
    input: z.strictObject({}),
  },
} satisfies Record<string, RunnerToolInput>;

export type RunnerToolName = keyof typeof RUNNER_TOOL_INPUTS;
