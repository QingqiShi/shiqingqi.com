import { trackedRecord, writtenCase } from "../decisions/case-record.ts";
import { cashViewRecord, loadCashViews } from "../decisions/load-cash-views.ts";
import {
  loadCaseHistory,
  loadCurrentCases,
} from "../decisions/load-current-cases.ts";
import {
  fetchIdealPrices,
  resolveDifferences,
} from "../decisions/resolve-differences.ts";
import { scoreCase } from "../decisions/score-case.ts";
import { scoreCashView } from "../decisions/score-cash-view.ts";
import {
  fetchCasePrice,
  writeFetchedCase,
} from "../decisions/write-fetched-case.ts";
import {
  fetchBenchmarkClose,
  writeFetchedCashView,
} from "../decisions/write-fetched-cash-view.ts";
import {
  idealRecord,
  writeIdealPortfolio,
} from "../decisions/write-ideal-portfolio.ts";
import { loadScoreboard } from "../scoreboard/load-scoreboard.ts";
import { ServerError } from "../server-error.ts";
import {
  RUNNER_TOOL_INPUTS,
  type RunnerToolName,
} from "./runner-tool-inputs.ts";
import {
  agentOf,
  fetchingTool,
  teamSessionOf,
  tool,
  type RunnerTool,
} from "./tool.ts";

type DecisionToolName = Extract<
  RunnerToolName,
  | "write_case"
  | "get_cases"
  | "score_case"
  | "write_cash_view"
  | "score_cash_view"
  | "get_cash_views"
  | "write_ideal_portfolio"
  | "resolve_differences"
  | "get_scoreboard"
>;

/** The tools that write and read the records of the team's decisions (cases, cash views and the ideal portfolio of each session) and the scoreboard that judges them. */
export const DECISION_TOOLS: Record<DecisionToolName, RunnerTool> = {
  write_case: fetchingTool(
    RUNNER_TOOL_INPUTS.write_case.input,
    (ctx, input) =>
      fetchCasePrice(ctx.db, {
        writer: agentOf(ctx),
        input,
        today: ctx.today,
        provider: ctx.provider(),
        now: ctx.now,
      }),
    async (ctx, input, price) =>
      writtenCase(
        await writeFetchedCase(
          ctx.db,
          {
            writer: agentOf(ctx),
            teamSessionId: ctx.teamSession?.id ?? null,
            input,
            today: ctx.today,
            now: ctx.now,
          },
          price,
        ),
      ),
  ),

  get_cases: tool(
    RUNNER_TOOL_INPUTS.get_cases.input,
    async (ctx, input) => {
      const deps = { provider: ctx.provider(), now: ctx.now, today: ctx.today };
      if (input.symbol !== undefined) {
        const versions = await loadCaseHistory(ctx.db, input.symbol, deps);
        if (versions.length === 0) {
          throw new ServerError(
            404,
            "no_case",
            `There is no case on ${input.symbol.trim().toUpperCase()}.`,
          );
        }
        return {
          date: ctx.today,
          symbol: versions[0].row.symbol,
          versions: versions.map((entry) => trackedRecord(entry, ctx.today)),
        };
      }
      const cases = (await loadCurrentCases(ctx.db, deps)).map((entry) =>
        trackedRecord(entry, ctx.today),
      );
      return {
        date: ctx.today,
        own: cases.filter((entry) => entry.decision === "own"),
        watch: cases.filter((entry) => entry.decision === "watch"),
        pass: cases.filter((entry) => entry.decision === "pass"),
      };
    },
    { reads: true },
  ),

  score_case: tool(RUNNER_TOOL_INPUTS.score_case.input, async (ctx, input) =>
    writtenCase(
      await scoreCase(ctx.db, {
        scorer: agentOf(ctx),
        ...input,
        today: ctx.today,
        now: ctx.now,
      }),
    ),
  ),

  write_cash_view: fetchingTool(
    RUNNER_TOOL_INPUTS.write_cash_view.input,
    (ctx, input) =>
      fetchBenchmarkClose(ctx.db, {
        writer: agentOf(ctx),
        ...input,
        today: ctx.today,
        provider: ctx.provider(),
        now: ctx.now,
      }),
    async (ctx, input, benchmark) =>
      cashViewRecord(
        await writeFetchedCashView(
          ctx.db,
          {
            writer: agentOf(ctx),
            ...input,
            today: ctx.today,
            teamSessionId: ctx.teamSession?.id ?? null,
            now: ctx.now,
          },
          benchmark,
        ),
        null,
      ),
  ),

  score_cash_view: tool(
    RUNNER_TOOL_INPUTS.score_cash_view.input,
    async (ctx, input) =>
      cashViewRecord(
        await scoreCashView(ctx.db, {
          scorer: agentOf(ctx),
          ...input,
          today: ctx.today,
          now: ctx.now,
        }),
        null,
      ),
  ),

  get_cash_views: tool(
    RUNNER_TOOL_INPUTS.get_cash_views.input,
    async (ctx) => {
      const { views, benchmarkNow } = await loadCashViews(ctx.db, {
        provider: ctx.provider(),
        now: ctx.now,
        today: ctx.today,
      });
      return {
        date: ctx.today,
        views: views.map((view) => cashViewRecord(view, benchmarkNow)),
      };
    },
    { reads: true },
  ),

  write_ideal_portfolio: tool(
    RUNNER_TOOL_INPUTS.write_ideal_portfolio.input,
    async (ctx, input) =>
      idealRecord(
        await writeIdealPortfolio(ctx.db, {
          writer: agentOf(ctx),
          teamSessionId: teamSessionOf(ctx).id,
          ...input,
          now: ctx.now,
        }),
      ),
    { teamSession: "required" },
  ),

  resolve_differences: fetchingTool(
    RUNNER_TOOL_INPUTS.resolve_differences.input,
    (ctx) =>
      fetchIdealPrices(ctx.db, {
        teamSessionId: teamSessionOf(ctx).id,
        provider: ctx.provider(),
        now: ctx.now,
      }),
    async (ctx, input, idealPrices) => ({
      differences: await resolveDifferences(ctx.db, {
        resolver: agentOf(ctx),
        teamSessionId: teamSessionOf(ctx).id,
        resolutions: input.resolutions,
        today: ctx.today,
        idealPrices,
      }),
    }),
    { teamSession: "required" },
  ),

  get_scoreboard: tool(
    RUNNER_TOOL_INPUTS.get_scoreboard.input,
    (ctx) =>
      loadScoreboard(ctx.db, {
        provider: ctx.provider(),
        now: ctx.now,
        today: ctx.today,
      }),
    { reads: true },
  ),
};
