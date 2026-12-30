import { z } from "zod";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import { sessionPagePath } from "#src/fund/ui/session-page-path.ts";
import { stockPagePath } from "#src/fund/ui/stock-page-path.ts";
import { viewPagePath } from "#src/fund/ui/view-page-path.ts";

/** Where a text that a tool saved shows. */
export interface ShownOn {
  /** The pages that the tool's answer shows. */
  seen: string[];
  /** The other pages that carry the text, each with what it shows of it. */
  also: string[];
}

const caseBody = z.object({
  symbol: z.string(),
  decision: z.enum(["own", "watch", "pass"]),
  version: z.number(),
  bearCase: z.string().nullish(),
});
const viewBody = z.object({
  name: z.string(),
  status: z.enum(["held", "dropped"]),
  counterCase: z.string().nullish(),
  fundDoes: z.string().nullish(),
});
const questionBody = z.object({
  symbol: z.string().nullable(),
  view: z.string().nullable(),
});
const summaryBody = z.object({ teamSessionId: z.string() });
const editBody = z.object({ pages: z.array(z.string()) });

function caseShownOn(body: unknown): ShownOn {
  const { symbol, decision, version, bearCase } = caseBody.parse(body);
  const part = (name: string) => stockPagePath(symbol, name);
  return {
    seen: [stockPagePath(symbol), part("reason")],
    also: [
      `${part("signals")}: what would change your mind`,
      ...(bearCase == null
        ? []
        : [`${part("bear")}: the bear case and your answer`]),
      ...(version > 1 ? [`${part("versions")}: every version`] : []),
      ...(decision === "pass"
        ? []
        : ["/research: the conclusion, while the fund does not own the stock"]),
    ],
  };
}

function viewShownOn(body: unknown): ShownOn {
  const { name, status, counterCase, fundDoes } = viewBody.parse(body);
  const path = viewPagePath(name);
  return {
    seen: [path, `${path}/chain`],
    also: [
      `${path}/weighing: why the steps lead to this conclusion`,
      ...(fundDoes == null
        ? []
        : [`${path}/fund: what the fund does because of it`]),
      `${path}/claim: the claim`,
      `${path}/signals: the signals`,
      ...(counterCase == null
        ? []
        : [`${path}/counter: the counter-case and your answer`]),
      `${path}/market: what the market believes`,
      status === "held"
        ? "/research: the title, and the map in small for the view of the whole market"
        : "/research/dropped: the title",
      "The page of each stock whose case rests on the view: the title",
    ],
  };
}

function questionShownOn(body: unknown): ShownOn {
  const { symbol, view } = questionBody.parse(body);
  const page =
    symbol === null ? viewPagePath(view ?? "") : stockPagePath(symbol);
  return {
    seen: [`${page}/questions`],
    also: ["/research/questions: every question"],
  };
}

function summaryShownOn(body: unknown): ShownOn {
  const { teamSessionId } = summaryBody.parse(body);
  return {
    seen: [sessionPagePath(teamSessionId), "/"],
    also: [
      "/manager and /manager/sessions: how it opens, on the first of them once the session has ended",
    ],
  };
}

const SHOWN_ON: Partial<Record<RunnerToolName, (body: unknown) => ShownOn>> = {
  write_own_case: caseShownOn,
  write_watch_case: caseShownOn,
  write_pass_case: caseShownOn,
  write_view: viewShownOn,
  open_question: questionShownOn,
  update_question: questionShownOn,
  close_question: questionShownOn,
  write_cash_view: () => ({ seen: ["/research/cash"], also: [] }),
  write_screen: () => ({ seen: ["/research/screen"], also: [] }),
  write_summary: summaryShownOn,
  plan_session: () => ({ seen: ["/manager"], also: [] }),
  edit_text: (body) => ({ seen: editBody.parse(body).pages, also: [] }),
};

/** Where the text shows that the call `tool` saved, from the server's answer to it; null for a tool that saves no text for the investor. */
export function shownOn(tool: RunnerToolName, body: unknown): ShownOn | null {
  return SHOWN_ON[tool]?.(body) ?? null;
}
