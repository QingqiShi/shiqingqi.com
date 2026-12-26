import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { HarnessValues, PromptSection } from "@tuja/agent-harness/types";
import { promptOf, valueOf } from "@tuja/agent-harness/value-of";
import type { ReportLanguage } from "#src/fund/trade-log/say-in.ts";

/** Only a team that writes in Chinese gets it. */
const LANGUAGE: PromptSection = {
  key: harnessKeys.prompt("language"),
  title: { en: "Language, for a Chinese team", zh: "语言（团队用中文时）" },
};

/** What an agent is told about its browser. */
const BROWSER = {
  key: harnessKeys.prompt("browser"),
  title: { en: "Browser note", zh: "浏览器说明" },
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
  LANGUAGE,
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
 * is, how this fund runs, the investor's mandate and principles, and the
 * work that this fund asks of it. What belongs to one session comes with
 * that session's messages, and each tool describes itself. The runner's
 * text names no person, no repository and no site.
 */
export function systemPrompt(
  values: HarnessValues,
  { language, browser }: { language: ReportLanguage; browser: boolean },
): string {
  return promptOf(
    PROMPT_SECTIONS.filter(
      (section) => language === "zh" || section !== LANGUAGE,
    ),
    values,
    browserNote(values, browser),
  );
}
