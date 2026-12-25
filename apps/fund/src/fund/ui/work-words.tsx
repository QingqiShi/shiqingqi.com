"use client";

import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import { useTeamText, useTeamTexts } from "#src/translation/use-team-texts.ts";
import { MANAGER_LOOK, subagentLook } from "./agent-looks.ts";
import { ChatBubble } from "./chat-bubble.tsx";
import { ChatEvent } from "./chat-event.tsx";
import { plainText } from "./plain-text.ts";
import type { StartedSubagent } from "./transcript-rows.ts";
import type { WorkItem } from "./work-items.ts";

/** What the manager or one of its sub-agents thought or wrote. */
export function WorkWords({
  words: { text: written, subagent },
  grouped,
  speaker,
  time,
  onOpen,
}: {
  words: Extract<WorkItem, { kind: "words" }>;
  grouped: boolean;
  speaker: string;
  time: string;
  onOpen: (from: HTMLElement) => void;
}) {
  const { text } = useTeamText(written);
  const about = subagent?.about ?? "";
  const task = useTeamTexts(about === "" ? [] : [about]).at(0)?.text;
  return (
    <ChatBubble
      look={subagent === null ? MANAGER_LOOK : subagentLook(subagent)}
      heading={
        grouped
          ? null
          : [speaker, task, time]
              .filter((part) => part !== undefined)
              .join(" · ")
      }
      text={plainText(text)}
      onOpen={onOpen}
    >
      <TeamMarkdown>{written}</TeamMarkdown>
    </ChatBubble>
  );
}

/** A sub-agent that the manager sent to do a task. A tap opens its transcript. */
export function WorkSent({
  subagent,
  time,
  onSubagent,
}: {
  subagent: StartedSubagent;
  time: string;
  onSubagent: (subagent: StartedSubagent, from: HTMLElement) => void;
}) {
  const task = useTeamText(subagent.about).text;
  const sentTexts: Partial<Record<string, string>> = {
    researcher: t({
      en: "{time} · Sent a researcher: {task}",
      zh: "{time} · 派研究员去查：{task}",
    }),
    "bear-case": t({
      en: "{time} · Asked for the bear case: {task}",
      zh: "{time} · 派人唱反调：{task}",
    }),
  };
  const otherText = t({
    en: "{time} · Sent a sub-agent: {task}",
    zh: "{time} · 派出子代理：{task}",
  });
  return (
    <ChatEvent
      lines={2}
      onOpen={(from) => {
        onSubagent(subagent, from);
      }}
    >
      {(sentTexts[subagent.type] ?? otherText)
        .replace("{time}", time)
        .replace("{task}", task)}
    </ChatEvent>
  );
}

/** A message that set a sub-agent to work again. A tap opens it in full. */
export function WorkAskedAgain({
  message,
  time,
  onOpen,
}: {
  message: string;
  time: string;
  onOpen: (from: HTMLElement) => void;
}) {
  const { text } = useTeamText(message);
  return (
    <ChatEvent lines={2} onOpen={onOpen}>
      {t({
        en: "{time} · Asked a sub-agent to go on: {message}",
        zh: "{time} · 让子代理接着查：{message}",
      })
        .replace("{time}", time)
        .replace("{message}", plainText(text))}
    </ChatEvent>
  );
}

/** The whole of a sub-agent's or the manager's words, or of the summary, in the sheet. */
export function OpenedWork({ work, time }: { work: WorkItem; time: string }) {
  const task =
    work.kind === "words" && work.subagent !== null ? work.subagent.about : "";
  const shownTask = useTeamTexts(task === "" ? [] : [task]).at(0)?.text;
  const text =
    work.kind === "words" || work.kind === "askedAgain"
      ? work.text
      : work.kind === "decided" && "text" in work.decision
        ? work.decision.text
        : "";
  return (
    <div css={stack.item}>
      <Text as="p" look="bodySmall" tone="muted">
        {shownTask === undefined ? time : `${time} · ${shownTask}`}
      </Text>
      <TeamMarkdown>{text}</TeamMarkdown>
    </div>
  );
}
