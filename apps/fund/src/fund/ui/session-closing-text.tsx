"use client";

import type { SessionClosing } from "../message-log/session-closing.ts";
import { CouldNotWorkText } from "./could-not-work-text.tsx";
import { FirstSentence, type TextOpening } from "./first-sentence.tsx";

/** How a session ended (`SessionClosing`), with only the opening of its text. */
export type ClosingOpening =
  | { kind: "text"; opening: TextOpening }
  | Exclude<SessionClosing, { kind: "text" }>;

export function SessionClosingText({
  closing,
}: {
  closing: NonNullable<ClosingOpening>;
}) {
  return closing.kind === "text" ? (
    <FirstSentence of={closing.opening} />
  ) : (
    <CouldNotWorkText />
  );
}
