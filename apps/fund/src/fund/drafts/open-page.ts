import type { SupportedLocale } from "@tuja/i18n/types";
import { constantTimeEqual } from "@tuja/server-auth/constant-time-equal";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import "server-only";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { readDraft } from "./read-draft.ts";
import type { Draft } from "./types.ts";

/** The search parameters of a page that can show a draft. */
export interface DraftSearch {
  draft?: string | string[];
}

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
 * Lets a reader open a page that can show a draft. The investor signs in, as
 * on every page, and gets null. The runner sends the runner secret and names
 * a draft of the portfolio manager, and gets the draft to show in place of
 * the saved text.
 */
export async function openPage(
  locale: SupportedLocale,
  path: string,
  searchParams: Promise<DraftSearch>,
): Promise<Draft | null> {
  const { draft: id } = await searchParams;
  if (typeof id === "string" && (await isRunner())) {
    return (await readDraft(getFundDb(), id)) ?? notFound();
  }
  await requirePageSession(locale, path);
  return null;
}
