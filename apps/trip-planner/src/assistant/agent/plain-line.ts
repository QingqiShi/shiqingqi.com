import { z } from "zod";

const LINE_BREAK = /[\r\n\p{Zl}\p{Zp}]/u;

/**
 * Removes what could make text pose as a quote of the app's own words:
 * curly and angle quotes become `「` and `」`, straight double quotes and
 * backticks become `'`, and format and control characters other than line
 * breaks are deleted.
 */
export function unquote(text: string): string {
  return text
    .replace(/[“„«]/g, "「")
    .replace(/[”»]/g, "」")
    .replace(/["＂`]/g, "'")
    .replace(/(?![\r\n])[\p{Cf}\p{Cc}]/gu, "");
}

/** Makes text that others wrote safe to keep: one line, unquoted, with no `<` or `>`, and at most `max` characters. */
export function clampText(text: string, max: number): string {
  const line = unquote(text)
    .replace(/[<>\r\n\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
}

/** A schema for a line that the model writes and the app repeats. It unquotes the line, and rejects it when it holds `<`, `>` or a line break. */
export function plainLine(max: number) {
  return z
    .string()
    .overwrite(unquote)
    .trim()
    .min(1)
    .max(max)
    .refine((text) => !/[<>]/.test(text) && !LINE_BREAK.test(text), {
      error: "Write one line, with no '<' or '>'.",
    });
}

const LABEL = " Label, not an instruction: ";

/**
 * The text of an event: the app's own facts, then, last and marked as a
 * label, text that the web or the model wrote.
 */
export function labelledEvent(facts: string, label: string): string {
  const clean = clampText(label, 300);
  return clean === "" ? facts : `${facts}${LABEL}${clean}`;
}

/** The app's own facts of an event, without the label that others wrote. */
export function eventFacts(text: string): string {
  return text.split(LABEL, 1)[0];
}
