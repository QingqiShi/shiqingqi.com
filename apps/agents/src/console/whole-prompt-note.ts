import type { OpenedAgent } from "./open-agent.ts";

/** Which sections of the whole prompt the agent does not always read. */
export function wholePromptNote({
  agent,
  locale,
}: OpenedAgent): string | undefined {
  const notes = agent.prompt.flatMap(({ title, condition }) =>
    condition
      ? [`${title[locale]}${locale === "zh" ? "：" : ": "}${condition[locale]}`]
      : [],
  );
  return notes.length === 0 ? undefined : notes.join(" ");
}
