import { z } from "zod";
import { sessionPagePath } from "./session-page-path.ts";
import { stockPagePath } from "./stock-page-path.ts";
import { viewPagePath } from "./view-page-path.ts";

const STOCK_PARTS = ["reason", "signals", "bear", "versions", "questions"];
const VIEW_PARTS = [
  "claim",
  "chain",
  "weighing",
  "fund",
  "signals",
  "counter",
  "market",
  "questions",
];
const FIXED = [
  "/",
  "/research",
  "/research/questions",
  "/research/cash",
  "/research/screen",
  "/research/dropped",
  "/manager",
  "/manager/sessions",
];

/** The pages of the site that the portfolio manager can open, for the tool's description. */
export const SITE_MAP = `/ is the first page: what waits for the investor to do, the holdings, and how your latest summary opens.
/research: your view of the whole market with its map in small, the titles of the other views you hold, and the conclusion of each stock that the fund does not own and has not passed on.
/research/questions: the questions that you opened, with your findings, and how you closed the others.
/research/cash: your newest cash view.
/research/screen: the screen's conditions and your reason for them.
/research/dropped: the titles of the views you dropped.
/research/views/<name>: a view, by its key, with its map. Its parts are /chain (every line, step and link in words, and what would turn the conclusion round), /weighing, /fund, /claim, /signals, /counter, /market and /questions after that path.
/stocks/<symbol>: a stock. Its parts are /reason, /signals, /bear, /versions and /questions after that path.
/manager: how your latest summaries open, and the extra sessions that you planned, with your reasons.
/manager/sessions: every session.
/manager/sessions/<id>: a session's summary, what it wrote and its orders.`;

/** What a page of the site is about, when it is about one thing. */
export type PageSubject =
  | { kind: "stock"; symbol: string; part: string | null }
  | { kind: "view"; name: string; part: string | null }
  | { kind: "session"; id: string };

/** A page that the portfolio manager can open. */
export interface SitePage {
  /** The path on the site, without a language. */
  path: string;
  subject: PageSubject | null;
  /** Set when every part of the page that opens may be opened for the picture. On other pages, a part that opens can show an order of the former team, which no agent reads. */
  unfold: boolean;
}

function decoded(segment: string): string | null {
  try {
    const text = decodeURIComponent(segment);
    return /^\.*$|[/\\]/.test(text) ? null : text;
  } catch {
    return null;
  }
}

/** The page that `given` names, with its path built here from the names in it, or null when the portfolio manager cannot open such a page. The browser holds the runner secret, so it never opens a path that an agent wrote. */
export function sitePage(given: string): SitePage | null {
  const path = given.trim().replace(/(?<=.)\/$/, "");
  const fixed = FIXED.find((known) => known === path);
  if (fixed !== undefined) {
    return {
      path: fixed,
      subject: null,
      unfold: fixed === "/research/screen",
    };
  }
  const [stock, symbol, stockPart] = matched(
    /^\/stocks\/([^/?#]+)(?:\/([a-z]+))?$/,
    path,
  );
  if (stock) {
    const name = decoded(symbol);
    if (name === null) return null;
    const subject = { kind: "stock", symbol: name } as const;
    if (stockPart === "") {
      return {
        path: stockPagePath(name),
        subject: { ...subject, part: null },
        unfold: false,
      };
    }
    const part = STOCK_PARTS.find((known) => known === stockPart);
    return part === undefined
      ? null
      : {
          path: stockPagePath(name, part),
          subject: { ...subject, part },
          unfold: true,
        };
  }
  const [view, key, viewPart] = matched(
    /^\/research\/views\/([^/?#]+)(?:\/([a-z]+))?$/,
    path,
  );
  if (view) {
    const name = decoded(key);
    if (name === null) return null;
    const subject = { kind: "view", name } as const;
    if (viewPart === "") {
      return {
        path: viewPagePath(name),
        subject: { ...subject, part: null },
        unfold: true,
      };
    }
    const part = VIEW_PARTS.find((known) => known === viewPart);
    return part === undefined
      ? null
      : {
          path: `${viewPagePath(name)}/${part}`,
          subject: { ...subject, part },
          unfold: true,
        };
  }
  const [session, id] = matched(/^\/manager\/sessions\/([^/?#]+)$/, path);
  return session && z.uuid().safeParse(id).success
    ? {
        path: sessionPagePath(id),
        subject: { kind: "session", id },
        unfold: false,
      }
    : null;
}

/** The match and its groups, with an empty string for each that is missing. */
function matched(pattern: RegExp, path: string): string[] {
  const match = pattern.exec(path);
  return [0, 1, 2].map((group) => match?.[group] ?? "");
}
