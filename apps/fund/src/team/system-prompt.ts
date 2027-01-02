import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { HarnessValues, PromptSection } from "@tuja/agent-harness/types";
import { promptOf, valueOf } from "@tuja/agent-harness/value-of";

/** What an agent is told about its browser. */
const BROWSER = {
  key: harnessKeys.prompt("playwright-cli"),
  title: { en: "Browser note", zh: "浏览器说明" },
  condition: {
    en: "Only when the agent has a browser. It has one in every real session, and none in a scenario test.",
    zh: "智能体带浏览器时才有。正式开工都带，模拟测试不带。",
  },
  insertedAs: { name: "browserNote", before: "\n- " },
} satisfies PromptSection;

/** The sections of the portfolio manager's system prompt, in their order. */
export const PROMPT_SECTIONS: readonly PromptSection[] = [
  { key: harnessKeys.prompt("role"), title: { en: "Role", zh: "角色" } },
  {
    key: harnessKeys.prompt("how-the-fund-runs"),
    title: { en: "How the fund runs", zh: "基金怎么运作" },
  },
  {
    key: harnessKeys.prompt("mandate"),
    title: { en: "The fund's mandate", zh: "基金的授权范围" },
  },
  {
    key: harnessKeys.prompt("principles"),
    title: { en: "The principles", zh: "投资原则" },
  },
  {
    key: harnessKeys.prompt("work"),
    title: { en: "Your work", zh: "工作内容" },
  },
  BROWSER,
];

/** The variable that puts the note on the browser into a prompt, with `before` in front of it. It is empty for an agent that has no browser. */
export function browserNote(
  values: HarnessValues,
  browser: boolean,
  before: string = BROWSER.insertedAs.before,
): Record<"browserNote", string> {
  const note = valueOf(values, BROWSER.key);
  return {
    browserNote: browser && note.trim() !== "" ? `${before}${note}` : "",
  };
}

/**
 * The portfolio manager's system prompt. It says who the portfolio manager
 * is, how this fund runs, the investor's mandate and principles, and
 * which way to think about its work. What belongs to one session comes with
 * that session's messages, and each tool describes itself. The runner's
 * text names no person, no repository and no site.
 */
export function systemPrompt(
  values: HarnessValues,
  { browser }: { browser: boolean },
): string {
  return promptOf(PROMPT_SECTIONS, values, browserNote(values, browser));
}
