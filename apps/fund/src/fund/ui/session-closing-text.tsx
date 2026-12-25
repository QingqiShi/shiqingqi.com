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
  lines,
}: {
  closing: NonNullable<ClosingOpening>;
  /** The most lines it shows. */
  lines?: number;
}) {
  return closing.kind === "text" ? (
    <FirstSentence of={closing.opening} lines={lines} />
  ) : (
    <CouldNotWorkText />
  );
}
