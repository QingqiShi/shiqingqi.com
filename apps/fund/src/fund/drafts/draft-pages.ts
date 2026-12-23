import type {
  InvestmentCase,
  InvestmentView,
} from "../decisions/decisions-schema.ts";
import { sessionPagePath } from "../ui/session-page-path.ts";
import { stockPagePath } from "../ui/stock-page-path.ts";
import { viewPagePath } from "../ui/view-page-path.ts";
import type { Draft } from "./types.ts";

/** A page of the site that shows a draft. */
export interface DraftPage {
  /** What the page is, for the portfolio manager. */
  title: string;
  path: string;
  /** Set when the page folds texts of the draft away. The runner then opens everything on it that opens. */
  unfold?: true;
}

function casePages(row: InvestmentCase): DraftPage[] {
  const { symbol } = row;
  return [
    { title: `The page of ${symbol}`, path: stockPagePath(symbol) },
    { title: "Its full reason", path: stockPagePath(symbol, "reason") },
    {
      title: "Its signals",
      path: stockPagePath(symbol, "signals"),
    },
    ...(row.bearCase === null
      ? []
      : [
          {
            title: "Its bear case and your answer",
            path: stockPagePath(symbol, "bear"),
          },
        ]),
  ];
}

function viewPages(row: InvestmentView): DraftPage[] {
  const path = viewPagePath(row.name);
  return [
    { title: "The page of the view", path },
    { title: "Its claim", path: `${path}/claim` },
    {
      title: "Its chain, with the evidence of each step opened",
      path: `${path}/chain`,
      unfold: true,
    },
    { title: "Its signals", path: `${path}/signals` },
    ...(row.counterCase === null
      ? []
      : [
          {
            title: "Its counter-case and your answer",
            path: `${path}/counter`,
          },
        ]),
    { title: "What the market believes", path: `${path}/market` },
  ];
}

/** The pages that show the texts of `draft`. */
export function draftPages(draft: Draft): DraftPage[] {
  switch (draft.kind) {
    case "case":
      return casePages(draft.row);
    case "view":
      return viewPages(draft.row);
    case "cashView":
      return [{ title: "The page of the cash view", path: "/research/cash" }];
    case "screen":
      return [
        {
          title: "The page of the screen's conditions",
          path: "/research/screen",
        },
      ];
    case "summary":
      return [
        { title: "The first page, which shows how it opens", path: "/" },
        {
          title: "The page of the session",
          path: sessionPagePath(draft.row.teamSessionId),
        },
      ];
  }
}
