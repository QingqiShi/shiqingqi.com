"use client";

import { t } from "@tuja/i18n";
import { StatusDot } from "@tuja/ui/components/status-dot";
import { Text } from "@tuja/ui/components/text";
import { row } from "@tuja/ui/primitives/stack.stylex";

/** Under the room of a session that runs: live, ended, or for how many minutes nothing was heard. */
export function LiveStatus({
  ended,
  quietMinutes,
}: {
  ended: boolean;
  quietMinutes: number;
}) {
  const liveText = t({ en: "Live", zh: "实时" });
  const endedText = t({
    en: "The session has ended",
    zh: "这次工作已结束",
  });
  const quietText = t({
    en: "The team's program has reported nothing for {minutes} min. It may have stopped.",
    zh: "团队程序已有 {minutes} 分钟没有消息，可能已经停下。",
  });
  if (quietMinutes > 0) {
    return (
      <Text as="p" look="bodySmall" tone="warning" align="center">
        {quietText.replace("{minutes}", String(quietMinutes))}
      </Text>
    );
  }
  return (
    <div css={row.tight}>
      {ended ? null : <StatusDot intent="success" />}
      <Text as="span" look="bodySmall" tone="muted">
        {ended ? endedText : liveText}
      </Text>
    </div>
  );
}
