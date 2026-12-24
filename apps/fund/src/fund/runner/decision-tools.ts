import type { z } from "zod";
import { requirePm } from "../agents/require-pm.ts";
import { addConclusion } from "../decisions/add-conclusion.ts";
import {
  byDecision,
  caseRecord,
  trackedRecord,
} from "../decisions/case-record.ts";
import { cashViewRecord, loadCashViews } from "../decisions/load-cash-views.ts";
import {
  loadCaseHistory,
  loadCurrentCases,
} from "../decisions/load-current-cases.ts";
import {
  loadCurrentViews,
  loadViewHistory,
  viewRecord,
} from "../decisions/load-current-views.ts";
import { scoreCase } from "../decisions/score-case.ts";
import { scoreCashView } from "../decisions/score-cash-view.ts";
import { scoreView } from "../decisions/score-view.ts";
import { withExpectedReturns } from "../decisions/with-expected-returns.ts";
import {
  fetchCasePrice,
  writeFetchedCase,
  type CaseInput,
} from "../decisions/write-fetched-case.ts";
import {
  fetchBenchmarkClose,
  writeFetchedCashView,
} from "../decisions/write-fetched-cash-view.ts";
import { writeView } from "../decisions/write-view.ts";
import { loadScoreboard } from "../scoreboard/load-scoreboard.ts";
import { loadCurrentScreen } from "../screen/load-current-screen.ts";
import { writeScreenCriteria } from "../screen/write-screen-criteria.ts";
import { ServerError } from "../server-error.ts";
import { screenCriteriaRecord } from "../views/load-screen-criteria.ts";
import {
  RUNNER_TOOL_INPUTS,
  type RunnerToolName,
} from "./runner-tool-inputs.ts";
import { agentOf, fetchingTool, tool, type RunnerTool } from "./tool.ts";

type DecisionToolName = Extract<
  RunnerToolName,
  | "write_own_case"
  | "write_watch_case"
  | "write_pass_case"
  | "write_conclusion"
  | "get_cases"
  | "score_case"
  | "write_view"
  | "get_views"
  | "score_view"
  | "write_cash_view"
  | "score_cash_view"
  | "get_cash_views"
  | "write_screen"
  | "get_screen"
  | "get_scoreboard"
>;

/** A tool that writes a case of one kind, with `toCase` adding its decision to the input. */
function caseWriter<S extends z.ZodType>(
  input: S,
  toCase: (input: z.output<S>) => CaseInput,
): RunnerTool {
  return fetchingTool(
    input,
    (ctx, given) =>
      fetchCasePrice(ctx.db, {
        writer: agentOf(ctx),
        input: toCase(given),
        today: ctx.today,
        provider: ctx.provider(),
        now: ctx.now,
      }),
    async (ctx, given, price) => {
      const { row, reworded } = await writeFetchedCase(
        ctx.db,
        {
          writer: agentOf(ctx),
          teamSessionId: ctx.teamSession?.id ?? null,
          input: toCase(given),
          today: ctx.today,
          now: ctx.now,
        },
        price,
      );
      const [record] = await withExpectedReturns(ctx.db, [caseRecord(row)], {
        today: ctx.today,
      });
      return { reworded, ...record };
    },
  );
}

/** The tools that write and read the records of the team's decisions (cases, views, cash views and the screen's conditions), the screen, and the scoreboard that judges them. */
export const DECISION_TOOLS: Record<DecisionToolName, RunnerTool> = {
  write_own_case: caseWriter(
    RUNNER_TOOL_INPUTS.write_own_case.input,
    (input) => ({ ...input, decision: "own" }),
  ),
  write_watch_case: caseWriter(
    RUNNER_TOOL_INPUTS.write_watch_case.input,
    (input) => ({ ...input, decision: "watch" }),
  ),
  write_pass_case: caseWriter(
    RUNNER_TOOL_INPUTS.write_pass_case.input,
    (input) => ({ ...input, decision: "pass" }),
  ),

  write_conclusion: tool(
    RUNNER_TOOL_INPUTS.write_conclusion.input,
    async (ctx, input) =>
      caseRecord(
        await addConclusion(ctx.db, { writer: agentOf(ctx), ...input }),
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
          versions: await withExpectedReturns(
            ctx.db,
            versions.map(trackedRecord),
            { today: ctx.today },
          ),
        };
      }
      const cases = await withExpectedReturns(
        ctx.db,
        (await loadCurrentCases(ctx.db, deps)).map(trackedRecord),
        { today: ctx.today },
      );
      return { date: ctx.today, ...byDecision(cases) };
    },
    { reads: true },
  ),

  score_case: tool(RUNNER_TOOL_INPUTS.score_case.input, async (ctx, input) =>
    caseRecord(
      await scoreCase(ctx.db, {
        scorer: agentOf(ctx),
        ...input,
        today: ctx.today,
        now: ctx.now,
      }),
    ),
  ),

  write_view: tool(RUNNER_TOOL_INPUTS.write_view.input, async (ctx, input) => {
    const { row, reworded } = await writeView(ctx.db, {
      writer: agentOf(ctx),
      teamSessionId: ctx.teamSession?.id ?? null,
      input,
      today: ctx.today,
      now: ctx.now,
    });
    return { reworded, ...viewRecord(row) };
  }),

  get_views: tool(
    RUNNER_TOOL_INPUTS.get_views.input,
    async (ctx, input) => {
      if (input.name !== undefined) {
        const versions = await loadViewHistory(ctx.db, input.name);
        if (versions.length === 0) {
          throw new ServerError(
            404,
            "no_view",
            `There is no view named ${input.name.trim()}.`,
          );
        }
        return {
          date: ctx.today,
          name: versions[0].name,
          versions: versions.map(viewRecord),
        };
      }
      const views = (await loadCurrentViews(ctx.db)).map(viewRecord);
      return {
        date: ctx.today,
        held: views.filter((view) => view.status === "held"),
        dropped: views.filter((view) => view.status === "dropped"),
      };
    },
    { reads: true },
  ),

  score_view: tool(RUNNER_TOOL_INPUTS.score_view.input, async (ctx, input) =>
    viewRecord(
      await scoreView(ctx.db, {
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
    async (ctx, input, benchmark) => {
      const { row, reworded } = await writeFetchedCashView(
        ctx.db,
        {
          writer: agentOf(ctx),
          ...input,
          today: ctx.today,
          teamSessionId: ctx.teamSession?.id ?? null,
          now: ctx.now,
        },
        benchmark,
      );
      return { reworded, ...cashViewRecord(row, null) };
    },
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

  write_screen: tool(
    RUNNER_TOOL_INPUTS.write_screen.input,
    async (ctx, input) => {
      const { row, reworded } = await writeScreenCriteria(ctx.db, {
        writer: agentOf(ctx),
        teamSessionId: ctx.teamSession?.id ?? null,
        input,
        today: ctx.today,
        now: ctx.now,
      });
      return { reworded, ...screenCriteriaRecord(row) };
    },
  ),

  get_screen: tool(
    RUNNER_TOOL_INPUTS.get_screen.input,
    (ctx) => {
      requirePm(agentOf(ctx), "run the fund's screen");
      return loadCurrentScreen(ctx.db, {
        provider: ctx.provider(),
        today: ctx.today,
      });
    },
    { reads: true },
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
