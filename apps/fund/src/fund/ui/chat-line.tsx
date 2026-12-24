"use client";

import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import { useTeamTexts } from "#src/translation/use-team-texts.ts";
import { isEmptyBody } from "../message-log/empty-body.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import type { AgentLook } from "./agent-looks.ts";
import { ChatBubble } from "./chat-bubble.tsx";
import { ChatEvent } from "./chat-event.tsx";
import { MarkdownText } from "./markdown-text.tsx";
import { plainText } from "./plain-text.ts";

const BUBBLES = new Set([
  "said",
  "private_message",
  "report",
  "statement",
  "reply",
]);
/** The kinds whose body an agent wrote. The server writes the others. */
const TEAM_KINDS = new Set([
  "said",
  "private_message",
  "report",
  "statement",
  "reply",
  "note",
  "hand",
  "hand_down",
  "meeting_start",
  "meeting_end",
  "hired",
  "dismissed",
  "reminder_cancelled",
]);

function teamWrote(line: MessageLogLine): boolean {
  return TEAM_KINDS.has(line.kind) && !isEmptyBody(line.body);
}

/** The whole body of an entry of the message log. */
export function LineBody({ line }: { line: MessageLogLine }) {
  return teamWrote(line) ? (
    <TeamMarkdown>{line.body}</TeamMarkdown>
  ) : (
    <MarkdownText>{line.body}</MarkdownText>
  );
}

/** An entry of the message log. */
export function ChatLine({
  line,
  before,
  look,
  nameOf,
  kindName,
  time,
  onOpen,
}: {
  line: MessageLogLine;
  before: MessageLogLine | null;
  look: AgentLook | undefined;
  nameOf: (id: string) => string;
  kindName: (kind: string) => string;
  time: string;
  onOpen: (from: HTMLElement) => void;
}) {
  const everyone = t({ en: "everyone", zh: "全体 agent" });
  const separator = t({ en: ", ", zh: "、" });
  const colon = t({ en: ": ", zh: "：" });
  const body =
    useTeamTexts(teamWrote(line) ? [line.body] : []).at(0)?.text ?? line.body;
  const text = plainText(body);
  const to = line.toEveryone
    ? everyone
    : line.toAgents.map(nameOf).join(separator);

  if (!BUBBLES.has(line.kind) || look === undefined) {
    const starts = line.kind === "opened" || line.kind === "resumed";
    const readable = !starts && !isEmptyBody(line.body);
    // The server wrote the body of these in the team's language, which may not be the reader's.
    const kindOnly = starts || line.kind === "closed";
    const label = kindOnly
      ? `${time} · ${kindName(line.kind)}`
      : `${time} · ${nameOf(line.agent)} · ${kindName(line.kind)}${
          line.kind === "hired" || line.kind === "dismissed" ? ` ${to}` : ""
        }`;
    return readable ? (
      <ChatEvent onOpen={onOpen}>
        {kindOnly ? label : `${label}${colon}${text}`}
      </ChatEvent>
    ) : (
      <ChatEvent>{label}</ChatEvent>
    );
  }

  const grouped =
    before !== null &&
    before.agent === line.agent &&
    before.kind === line.kind &&
    before.toAgents.join() === line.toAgents.join();
  return (
    <ChatBubble
      look={look}
      heading={
        grouped
          ? null
          : `${nameOf(line.agent)}${to === "" ? "" : ` → ${to}`} · ${time}${
              line.kind === "report" ? ` · ${kindName(line.kind)}` : ""
            }`
      }
      text={text}
      onOpen={onOpen}
    >
      {isEmptyBody(line.body) ? (
        <Text as="p" look="bodySmall" tone="muted">
          {t({ en: "Wrote nothing.", zh: "没有写内容。" })}
        </Text>
      ) : (
        <LineBody line={line} />
      )}
    </ChatBubble>
  );
}
