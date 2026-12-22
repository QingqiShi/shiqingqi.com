import { t } from "@tuja/i18n";
import { Callout } from "@tuja/ui/components/callout";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { TeamSession } from "../types.ts";
import { MarkdownText } from "./markdown-text.tsx";

/** That a team session stopped, why, and what the next start does. `note` is the server's reason. */
export function InterruptedCallout({
  title,
  session,
  note,
}: {
  title: string;
  session: Pick<TeamSession, "archived">;
  note: string | null;
}) {
  return (
    <Callout intent="warning" title={title}>
      <div css={stack.item}>
        {note === null ? null : <MarkdownText>{note}</MarkdownText>}
        <Text as="p" look="bodySmall" measure="none">
          {session.archived
            ? t({
                en: "This was the former team's session. The next start, by hand or scheduled, ends it and begins a new one.",
                zh: "这是前一个团队的工作。下一次开工，不论手动还是定时，都会结束它，开始新的一次。",
              })
            : t({
                en: "The orders placed before the interruption stay open. Starting the team by hand resumes this session; the scheduled start begins a new one.",
                zh: "中断前下的订单仍然有效。手动开工会接着这次继续，定时开工则开始新的一次。",
              })}
        </Text>
      </div>
    </Callout>
  );
}
