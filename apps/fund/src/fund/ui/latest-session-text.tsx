"use client";

import { t } from "@tuja/i18n";
import type { TeamSession } from "../types.ts";
import {
  SessionClosingText,
  type ClosingOpening,
} from "./session-closing-text.tsx";

/** The latest session, with only the opening of how it ended. */
export type LatestSession = Pick<TeamSession, "id" | "status" | "openedAt"> & {
  closing: ClosingOpening;
};

/** What the manager says about its latest session, the same on each page that shows it. */
export function LatestSessionText({
  session: { status, closing },
  lines,
}: {
  session: Pick<LatestSession, "status" | "closing">;
  /** The most lines it shows. */
  lines?: number;
}) {
  switch (status) {
    case "open":
      return closing === null ? (
        t({ en: "The team is working now.", zh: "团队正在工作。" })
      ) : (
        <SessionClosingText closing={closing} lines={lines} />
      );
    case "interrupted":
      return t({
        en: "The latest session was interrupted.",
        zh: "最近一次工作中断了。",
      });
    case "closed":
      return closing === null ? (
        t({
          en: "The latest session left no summary.",
          zh: "最近一次工作没有留下小结。",
        })
      ) : (
        <SessionClosingText closing={closing} lines={lines} />
      );
  }
}
