"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { StatusDot } from "@tuja/ui/components/status-dot";
import { Text } from "@tuja/ui/components/text";
import { row } from "@tuja/ui/primitives/stack.stylex";

function useLiveTexts() {
  return {
    live: t({ en: "Live", zh: "实时" }),
    ended: t({ en: "The session has ended", zh: "这次工作已结束" }),
  };
}

/** Over the room of a session that runs: live, or ended. */
export function LiveBadge({ ended }: { ended: boolean }) {
  const texts = useLiveTexts();
  return (
    <Badge size="sm" icon={ended ? undefined : <StatusDot intent="success" />}>
      {ended ? texts.ended : texts.live}
    </Badge>
  );
}

/** How many minutes the runner process has reported nothing. */
export function QuietNotice({ minutes }: { minutes: number }) {
  const quietText = t({
    en: "The runner process has reported nothing for {minutes} min. It may have stopped.",
    zh: "团队程序已有 {minutes} 分钟没有消息，可能已经停下。",
  });
  return (
    <Text as="p" look="bodySmall" tone="warning" align="center">
      {quietText.replace("{minutes}", String(minutes))}
    </Text>
  );
}

/** Under the room of a session that runs: live, ended, or how many minutes the runner process has reported nothing. */
export function LiveStatus({
  ended,
  quietMinutes,
}: {
  ended: boolean;
  quietMinutes: number;
}) {
  const texts = useLiveTexts();
  if (quietMinutes > 0) return <QuietNotice minutes={quietMinutes} />;
  return (
    <div css={row.tight}>
      {ended ? null : <StatusDot intent="success" />}
      <Text as="span" look="bodySmall" tone="muted">
        {ended ? texts.ended : texts.live}
      </Text>
    </div>
  );
}
