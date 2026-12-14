import { z } from "zod";
import { segmentNameSchema } from "../streams/segment-name.ts";
import { RUNNER_EVENTS_VERSION, runnerEventItem } from "./runner-event-item.ts";
import {
  agentSessionId,
  TRANSCRIPT_VERSION,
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

const day = z.iso.date();
const symbols = z.array(z.string().min(1)).min(1);
const orderStatus = z.enum([
  "proposed",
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
            brief: z.string().optional(),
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
      "Ends the team session. Placed and cancelled orders already took effect when the portfolio manager placed or cancelled them. minutes is the portfolio manager's minutes file, or null when the portfolio manager wrote none. unsolved lists the agents that could not work and were still unavailable at the end, with a reason for each.",
    input: z.strictObject({
      minutes: z.string().nullable(),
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
      "Returns what the portfolio manager's first message in this team session is made of: the scoreboard (as get_scoreboard gives it), and what changed since the previous session began. It lists the views held now, each with its confidence. What changed is the move of each stock with a current case, the case versions, view versions and cash views whose dates have arrived, the signals of held views whose dates have arrived, the orders filled, cancelled or expired, and the counts of the investor's notes, the trading desk's notes, the reminders due and the splits to confirm. It gives no shares, values or weights of the fund in any stock.",
    input: z.strictObject({}),
  },
  session_checks: {
    description:
      "Returns what this team session must have before it ends: whether its ideal portfolio is written, whether its differences are resolved, and the cash share at the latest close, whether it is above 10% of the net asset value, and the latest check date of a cash view that is today or later.",
    input: z.strictObject({}),
  },
  report_start_failure: {
    description:
      "Tells the site that the runner process started but no team session began, and why, so that the Desk shows the failure until a team session begins or resumes.",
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
      "Writes a segment of the transcript stream of one of the calling agent's agent sessions in this team session. The segment holds the entries of the lines fromLine up to, but not including, toLine of the agent session's transcript file, and each entry carries its line. With no name and no etag it creates the segment; with the name and etag of an earlier answer it replaces the segment, only while it is unchanged. A first call with fromLine 0 and no entries asks for the stream's last segment. When the answer's written is false, its tail is the stored segment in the way, or null.",
    input: z.strictObject({
      v: z.literal(TRANSCRIPT_VERSION),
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
      "Returns the latest version of every team file, each with the sha256 of its content. The files of the former team are left out. held maps a path to the sha256 of the content that the runner's folders already hold. A file with that content is returned without its content. owners lists the agents whose own folders the runner holds; when it is given, the files in any other agent's own folder are left out.",
    input: z.strictObject({
      held: z.record(z.string(), z.string().length(64)).optional(),
      owners: z.array(z.string()).optional(),
    }),
  },
  write_file: {
    description:
      "Saves a new version of a team file. Only the portfolio manager can write thesis.md. For any other file, choose the name yourself, for example research/ACME.md. Every version is kept.",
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
      "Sets a reminder for yourself for a date. The reminder is due from that date, and it stays due until someone cancels it with cancel_reminder. get_reminders lists reminders. When the team starts work, the portfolio manager is told how many reminders are due.",
    input: z.strictObject({
      agent: z.string().min(1).optional(),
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
      "Returns the fund's state now: the date in New York; the net asset value (nav) and the close it is as of; cash; the team's expenses; the net value; the return since the start; each holding with its lots (cost, market value and the date from which each lot can be sold); stock splits not yet applied to the holdings; every open order, one line each with its id, status and the shares filled so far; the number of notes that the trading desk has left on orders since the previous session began (get_orders returns them); the number of notes that the fund's investor has written to you since the previous session began; and your reminders, each marked when it is due. nav and cash are the broker account's. The team's model usage is charged to the fund at list price: after each runner process, the cost of the usage is added to teamExpenses, a running total from the fund's start kept apart from cash, given to date and for the latest team session that closed, each by agent on the team, with the agents that left the team in one sum, formerTeam. netValue is nav less teamExpenses. The fund's start (startedOn) is the date of the current team's first session. Its figures are measured from the close before it, with what the fund held then as its initial position, so a lot held then costs its value at that close. returnSinceStartPct is the return of the net value on the money put in, that value first, and sp500ReturnSinceStartPct is the return of the same money put into the S&P 500 on the same dates. Until the portfolio manager writes this session's ideal portfolio, the answer leaves out the fund's shares, values, costs and weights in each stock, and the text of each order or line.",
    input: z.strictObject({}),
  },
  get_reminders: {
    description:
      "Lists the reminders that no one has cancelled, ordered by due date. Each entry says whom the reminder is for, who set it and whether it is due. Give due: true to list only the reminders that are due.",
    input: z.strictObject({ due: z.boolean().optional() }),
  },
  get_orders: {
    description:
      "Returns orders, newest first. Each order comes with its rationale, its plan for the case that it does not fill, its estimated commission, its fills so far and every note that the trading desk left on it. An order of the team that ran the fund before you comes without its text. An open order can fill in parts. The part that has not filled stays open until it fills, its expiry date passes or it is cancelled. An order with no fill recorded has not filled. Filter by status, symbol or session. teamSessionId returns the orders placed in that session. An order whose expiry date has passed is expired. An order with the status proposed was proposed before orders went straight to the trading desk: it can no longer open, and you can cancel it. Until the portfolio manager writes this session's ideal portfolio, the answer leaves out the fund's shares, values, costs and weights in each stock, and the text of each order or line.",
    input: z.strictObject({
      status: z.array(orderStatus).optional(),
      teamSessionId: z.uuid().optional(),
      symbol: z.string().min(1).optional(),
    }),
  },
  get_investor_notes: {
    description:
      "Returns every note that the fund's investor has written to you, newest first, each with the time it was written. The notes written to the team that ran the fund before you are left out.",
    input: z.strictObject({}),
  },
  get_trade_log: {
    description:
      "Returns the trade log, newest first: fills, expired orders, dividends, stock splits and spin-offs, corrections of closes, and decisions with their reasons. A line of the team that ran the fund before you comes without its reasons. Filter by symbol and by date (from, before). Until the portfolio manager writes this session's ideal portfolio, the answer leaves out the fund's shares, values, costs and weights in each stock, and the text of each order or line.",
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
      "Places a limit order, which goes to the trading desk at once when it passes the server's checks. Give the side, the number of whole shares, the limit price, the expiry date, your plan for the case that it does not fill, and your rationale. The checks: the cash covers a buy and its commission after the other open buys, and a sell sells only shares held past the 30-day minimum holding period. A buy needs the market data source to have a price for the symbol and a current case on it that says own. A buy of a stock that the fund neither holds nor has an open buy for needs that case to have a bear case and your answer to it. After a buy, the stock may be at most the purchase limit of the net asset value (get_scoreboard gives it), with its shares valued at the limit price and its open buys counted. The stocks whose cases share its main risk may be at most 60%, with the holdings at the latest close and the open buys counted. The limits apply only when buying, so a rise in price never forces a sale. A denial says which check failed and by how much. A placed order cannot be amended, only cancelled. You learn of a fill once it is recorded in the book.",
    input: z.strictObject({
      symbol: z.string().min(1),
      side: z.enum(["buy", "sell"]),
      quantity: z.number(),
      limitPrice: z.number(),
      validUntil: day,
      unfilledPlan: z.string(),
      rationale: z.string(),
    }),
  },
  cancel_order: {
    description:
      "Cancels an order at once, even one placed in an earlier team session. The order can be an open one, or one with the status proposed from before orders went straight to the trading desk. Give the reason.",
    input: z.strictObject({ orderId: z.uuid(), reason: z.string() }),
  },
  write_case: {
    description:
      "Writes a new version of your case on one stock. A case is the team's memory of why the fund owns, watches or passed on a stock, so that a later session reads the judgement instead of doing the research again. Write a new version when your judgement changes, not when the price moves. Every version is kept. A stock you pass on keeps its case, and the server tracks its price from then on, so that the team can see what passing cost or saved. views names zero to three of your views that the case rests on; each must be a view you hold now (get_views). marketBelieves says what the market believes, and whyWrong says why the market is wrong. For a pass, give whyWrong and edgeKind only when you think the market is wrong and still pass; passReason then says why. edgeKind is fact when the market has a fact wrong, price when sellers who must sell, or who look only at the short term, push the price, and view when the market misjudges how a business or an industry will change, as one of the case's views says: then views names that view, and whyWrong says which step of its chain the market gets wrong. proof names the event that will show who is right, and proofBy is the date by which it should be visible. wrongIf lists one to three conditions that would show the case is wrong, each with a number or an event to check, and checkBy where it has a date. scenarios gives a downside, a base and an upside price, each with the date you expect it by. confidence is your probability, from 0 to 1, that the base scenario or better happens. mainRisk names the main risk in a few words; use the same words for every stock that shares that risk. passReason says why the fund does not own the stock: give it for a pass and only for a pass. bearCase and bearAnswer are the strongest case against owning the stock and your answer to it. The server records the latest close as the price at writing. The answer is the stored case, with each scenario as a yearly return from that price.",
    input: z.strictObject({
      symbol: z.string().min(1),
      decision: z.enum(["own", "watch", "pass"]),
      marketBelieves: z.string(),
      whyWrong: z.string().optional(),
      edgeKind: z.enum(["fact", "price", "view"]).optional(),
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
      scenarios: z.strictObject({
        downside: scenario,
        base: scenario,
        upside: scenario,
      }),
      confidence: z.number(),
      mainRisk: z.string(),
      bearCase: z.string().optional(),
      bearAnswer: z.string().optional(),
      passReason: z.string().optional(),
    }),
  },
  get_cases: {
    description:
      "Returns the team's current case on every stock, grouped by decision: own, watch and pass. A stock's current case is the newest version that the portfolio manager wrote. Each case comes with the stock's latest close, its return since the case was written, the S&P 500's return over the same days, and each scenario as a yearly return from the latest close. Cases on stocks the team passed on are kept, so their returns show what passing cost or saved. Give symbol to get every version of that stock's case instead, newest first, each with its outcome once it is scored.",
    input: z.strictObject({ symbol: z.string().min(1).optional() }),
  },
  score_case: {
    description:
      "Records whether one version of a case was right or wrong, with a note on what showed it. A version can be scored from its proofBy date on, and only once. id is the id of the version, from get_cases.",
    input: z.strictObject({ id: z.uuid(), outcome, note: z.string() }),
  },
  write_view: {
    description:
      "Writes a new version of one of your views: a judgement of how businesses or an industry will change over the coming years, which decides which of them win. A view is the team's memory of why the fund looks for some stocks and not others, and cases rest on it (write_case's views). Write a new version when a signal or news touches the chain, not when prices move. Every version is kept. name is the view's key, such as grid-storage-demand; the server makes it lowercase with hyphens for spaces, and the newest version of a name is the current view. title is the view's title for the investor, who reads your views on the site: a few plain words, like a headline. status is held, or dropped when you no longer hold the view: give dropReason for a dropped view and only for one. claim says what will happen, and by when. marketBelieves says what today's prices imply about it, and the evidence for that reading, such as valuations and consensus estimates. chain lists two to eight steps of cause and effect, in order, each with its evidence and its kind: fact when the evidence shows it, with the sources, or judgement when it is your reading. weakestLink names the step most likely to be wrong, by its position in the chain from 1, and why. signals lists one to three of the earliest things to watch, each with the reading that would show the view wrong and checkBy, the date to check it. When a signal's date arrives, check it and write a new version with what it showed. checkOn is the date from which the claim itself can be judged. confidence is your probability, from 0 to 1, that the claim comes true. counterCase and counterAnswer are the strongest case against the view and your answer to it; a held view needs both. A held view's dates must be after today. The answer is the stored version.",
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
      "Returns the current version of every view, in two groups: held, then dropped. A view is the portfolio manager's judgement of how businesses or an industry will change, as a chain of cause and effect; cases rest on views. Each comes with its outcome once it is scored, and nextSignalBy, the earliest check date among a held view's signals. Give name to get every version of that view instead, newest first.",
    input: z.strictObject({ name: z.string().min(1).optional() }),
  },
  score_view: {
    description:
      "Records whether one version of a view was right or wrong, with a note on what showed it. A version can be scored from its checkOn date on, and only once. id is the id of the version, from get_views.",
    input: z.strictObject({ id: z.uuid(), outcome, note: z.string() }),
  },
  write_cash_view: {
    description:
      "Writes a cash view: the judgement that keeps cash in the fund. Say what you expect the market to do and why, with a level where you can. checkOn is the date after today on which the view can be checked. Every view is kept. The server records the fund's cash share and the S&P 500's close at writing, so that the view can be judged against what the market did.",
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
  get_scoreboard: {
    description:
      "Returns the scoreboard: how the fund stands against its goal, a return after the team's costs far above the S&P 500's. Each session starts from it. It puts what inaction cost next to what mistakes cost. fund is null before the fund's start, the date of the current team's first session. Its figures are measured from the close before that date, with what the fund held then as its initial position, and the team's expenses count from the start. fund.sinceStart and fund.last30Days give the fund's return after the team's expenses (fundPct), the S&P 500's return over the same days (sp500Pct) and the difference in percentage points. fund.last30Days is null until the fund is more than 30 days past its start. fund.investedPct and fund.cashPct are the shares of the net value in stocks and in cash at the latest close. fund.costOfCash is what holding cash cost against the S&P 500 since the start: for each trading day, the cash at the previous close times the index's return that day, added up, in USD and as a percent of the net value. It is negative when the index fell, because the cash then saved money. passed.stocks lists each stock whose current case is pass, with its return since the case was written and the S&P 500's over the same days, the one that beat the index by most first. passed.beatSp500 counts the stocks that beat it. spending gives the team's expenses this calendar month and over the last 30 days. daysCounted is the number of days that the last 30 days' expenses cover: 30, or fewer while the fund's start is less than 30 days ago, counting its first day and today. yearlyReturnToCoverPct is the yearly return that the fund needs just to pay for spending at the rate of those days. judgement counts the case versions and the cash views that were scored right and wrong, and those whose proof date or check date has passed without a score (overdue). purchaseLimit.limitPct is the largest share of the net value that the record supports for one stock at purchase. It is half the Kelly fraction of a bet that gains 100% when the case is right and loses 50% when it is wrong, kept between 20% and 60%. Its hitRate is (hits + 12) / (judged + 20). judged counts the versions of cases that say own, written with a confidence of 0.6 or more, whose base date has passed, also the versions that a later one replaced. hits counts those whose stock closed at or above the base price on the base date, or on the last trading day before it. The server decides each hit from the closes, adjusted for splits; the portfolio manager's own scores of cases do not change it. With no record the hit rate is 0.6 and the limit is 40%.",
    input: z.strictObject({}),
  },
  write_ideal_portfolio: {
    description:
      "Writes this session's ideal portfolio: the portfolio you would build today if the fund were all cash. Write it from the cases, so that it says what you believe and not what the fund holds. Until you write it, the other tools leave out the fund's current shares, values and weights in each stock. items lists each stock with its weight as a fraction of the net asset value. The weights add up to at most 1, and cash is the rest. Every stock in it needs a current case whose decision is own or watch. rationale says how this portfolio follows from your views, and where views pull against each other. The server works out how much weight rests on each view: the sum of the weights of the stocks whose current case names it, so a stock whose case names two views counts in both. The answer gives it in viewWeights, with the weight of the stocks whose case names no view. A session has one ideal portfolio, so a second call is denied. Then compare it with the fund's weights and settle each difference with resolve_differences.",
    input: z.strictObject({
      items: z.array(
        z.strictObject({ symbol: z.string().min(1), weight: z.number() }),
      ),
      rationale: z.string(),
    }),
  },
  resolve_differences: {
    description:
      "Settles each difference between this session's ideal portfolio and the fund's weights at the latest close. A stock in the ideal portfolio or in the fund is a difference when its two weights differ by the value of one share or more. A smaller gap is not a difference, because no order can close it. Give one resolution for each: either orderId, or reason and reviewBy. orderId names an order for that stock that you placed or cancelled in this session. reason says why you do not act now, and reviewBy is the date after today by which you act or look at it again. A call that leaves a difference without a resolution is denied, and the denial lists every difference with its current and ideal weight. The differences are settled once. The answer lists each difference with its current and ideal weight and its resolution.",
    input: z.strictObject({
      resolutions: z.array(
        z.strictObject({
          symbol: z.string().min(1),
          orderId: z.uuid().optional(),
          reason: z.string().optional(),
          reviewBy: day.optional(),
        }),
      ),
    }),
  },
} satisfies Record<string, RunnerToolInput>;

export type RunnerToolName = keyof typeof RUNNER_TOOL_INPUTS;
