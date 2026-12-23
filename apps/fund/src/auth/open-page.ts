import type { SupportedLocale } from "@tuja/i18n/types";
import { constantTimeEqual } from "@tuja/server-auth/constant-time-equal";
import { headers } from "next/headers";
import "server-only";
import { requirePageSession } from "./require-page-session.ts";

/** Who opened a page: the investor, or the runner on behalf of the portfolio manager. */
export type PageReader = "investor" | "runner";

async function isRunner(): Promise<boolean> {
  const secret = process.env.FUND_RUNNER_SECRET;
  return (
    !!secret &&
    constantTimeEqual(
      (await headers()).get("Authorization") ?? "",
      `Bearer ${secret}`,
    )
  );
}

/**
 * Opens a page to the investor, who signs in as on every page, and to the
 * runner, which photographs it for the portfolio manager and sends the
 * runner secret. No agent sees a text of the former team, so a page must
 * leave each one out for the runner, or not open through this.
 */
export async function openPage(
  locale: SupportedLocale,
  path: string,
): Promise<PageReader> {
  if (await isRunner()) return "runner";
  await requirePageSession(locale, path);
  return "investor";
}
