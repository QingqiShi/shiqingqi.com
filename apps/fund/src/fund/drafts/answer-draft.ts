import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { ToolContext } from "../runner/tool.ts";
import { ServerError } from "../server-error.ts";
import { draftPages, type DraftPage } from "./draft-pages.ts";
import type { Draft } from "./types.ts";

/** The answer to a call that gives a draft. The server keeps it as the answer of the call, where `readDraft` finds the draft. */
export interface DraftAnswer {
  draft: Draft;
  /** The pages that show the draft, each with its path on this server. */
  pages: DraftPage[];
}

/** Answers a call with `draft` and the pages that show it, in the language that the team works in. */
export function answerDraft(
  { requestId, language }: Pick<ToolContext, "requestId" | "language">,
  draft: Draft,
): DraftAnswer {
  if (requestId === null) {
    throw new ServerError(
      400,
      "no_request_id",
      "A draft is found again by the request id of its call, and this call has none.",
    );
  }
  return {
    draft,
    pages: draftPages(draft).map((page) => ({
      ...page,
      path: `${getLocalePath(page.path, language)}?draft=${requestId}`,
    })),
  };
}
