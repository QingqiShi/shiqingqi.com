import type { z } from "zod";
import { requirePm } from "../agents/require-pm.ts";
import { addConclusion } from "../decisions/add-conclusion.ts";
import { caseList, caseVersionLine } from "../decisions/case-list.ts";
import { caseRecord, trackedRecord } from "../decisions/case-record.ts";
import { cashViewRecord, loadCashViews } from "../decisions/load-cash-views.ts";
import {
  loadCaseHistory,
  loadCurrentCases,
  type TrackedCase,
} from "../decisions/load-current-cases.ts";
import {
  loadCurrentViews,
  loadViewHistory,
  viewRecord,
  listedView,
  viewVersionLine,
} from "../decisions/load-current-views.ts";
import { oneVersion, requireNoVersion } from "../decisions/one-version.ts";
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
import { closeQuestion } from "../questions/close-question.ts";
import { listQuestions } from "../questions/list-questions.ts";
import { loadQuestion } from "../questions/load-question.ts";
import {
  fetchQuestionStock,
  openQuestion,
} from "../questions/open-question.ts";
import { questionRecord } from "../questions/question-record.ts";
import { updateQuestion } from "../questions/update-question.ts";
import { loadScoreboard } from "../scoreboard/load-scoreboard.ts";
import { loadCurrentScreen } from "../screen/load-current-screen.ts";
import { writeScreenCriteria } from "../screen/write-screen-criteria.ts";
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
  | "open_question"
  | "update_question"
  | "close_question"
  | "get_questions"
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
      const valued = async (cases: readonly TrackedCase[]) =>
        withExpectedReturns(ctx.db, cases.map(trackedRecord), {
          today: ctx.today,
        });
      if (input.symbol === undefined) {
        requireNoVersion(input.version, "symbol");
        const cases = await valued(await loadCurrentCases(ctx.db, deps));
        return { date: ctx.today, ...caseList(cases) };
      }
      const versions = await valued(
        await loadCaseHistory(ctx.db, input.symbol, deps),
      );
      const { chosen, earlierVersions } = oneVersion(versions, input.version, {
        code: "no_case",
        noun: `case on ${input.symbol.trim().toUpperCase()}`,
        line: caseVersionLine,
      });
      return {
        date: ctx.today,
        ...chosen,
        ...(earlierVersions && { earlierVersions }),
      };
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
      if (input.name === undefined) {
        requireNoVersion(input.version, "name");
        const views = await loadCurrentViews(ctx.db);
        const of = (status: "held" | "dropped") =>
          views.filter((view) => view.status === status).map(listedView);
        return { date: ctx.today, held: of("held"), dropped: of("dropped") };
      }
      const { chosen, earlierVersions } = oneVersion(
        await loadViewHistory(ctx.db, input.name),
        input.version,
        {
          code: "no_view",
          noun: `view named ${input.name.trim()}`,
          line: viewVersionLine,
        },
      );
      return {
        date: ctx.today,
        ...viewRecord(chosen),
        ...(earlierVersions && { earlierVersions }),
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

  open_question: fetchingTool(
    RUNNER_TOOL_INPUTS.open_question.input,
    (ctx, input) =>
      fetchQuestionStock(ctx.db, {
        writer: agentOf(ctx),
        symbol: input.symbol,
        provider: ctx.provider(),
        now: ctx.now,
      }),
    async (ctx, input, stock) =>
      questionRecord(
        await openQuestion(
          ctx.db,
          {
            writer: agentOf(ctx),
            teamSessionId: ctx.teamSession?.id ?? null,
            input,
            now: ctx.now,
          },
          stock,
        ),
      ),
  ),

  update_question: tool(
    RUNNER_TOOL_INPUTS.update_question.input,
    async (ctx, input) =>
      questionRecord(
        await updateQuestion(ctx.db, {
          writer: agentOf(ctx),
          teamSessionId: ctx.teamSession?.id ?? null,
          ...input,
          today: ctx.today,
          now: ctx.now,
        }),
      ),
  ),

  close_question: tool(
    RUNNER_TOOL_INPUTS.close_question.input,
    async (ctx, input) =>
      questionRecord(
        await closeQuestion(ctx.db, {
          writer: agentOf(ctx),
          teamSessionId: ctx.teamSession?.id ?? null,
          ...input,
          today: ctx.today,
          now: ctx.now,
        }),
      ),
  ),

  get_questions: tool(
    RUNNER_TOOL_INPUTS.get_questions.input,
    async (ctx, { id }) =>
      id === undefined
        ? { date: ctx.today, ...(await listQuestions(ctx.db)) }
        : { date: ctx.today, ...(await loadQuestion(ctx.db, id)) },
    { reads: true },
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
