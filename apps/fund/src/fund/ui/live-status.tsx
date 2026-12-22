"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { StatusDot } from "@tuja/ui/components/status-dot";
import { Text } from "@tuja/ui/components/text";

/** Over the room of a session that runs: live, or ended. */
export function LiveBadge({ ended }: { ended: boolean }) {
  return (
    <Badge size="sm" icon={ended ? undefined : <StatusDot intent="success" />}>
      {ended
        ? t({ en: "The session has ended", zh: "这次工作已结束" })
        : t({ en: "Live", zh: "实时" })}
    </Badge>
  );
}

/** How many minutes the runner process has reported nothing. */
export function QuietNotice({
  minutes,
  align = "center",
}: {
  minutes: number;
  align?: "start" | "center";
}) {
  const quietText = t({
    en: "The runner process has reported nothing for {minutes} min. It may have stopped.",
    zh: "团队程序已有 {minutes} 分钟没有消息，可能已经停下。",
  });
  return (
    <Text as="p" look="bodySmall" tone="warning" align={align}>
      {quietText.replace("{minutes}", String(minutes))}
    </Text>
  );
}

/** What a press on the words about a running session opens. */
export function WatchLiveText() {
  return t({ en: "Watch it live", zh: "点开看直播" });
}

/** Under what the manager says while a session runs: that a press shows it live or, once it has ended, how it went, or else how many minutes the runner process has reported nothing. */
export function LiveStatus({
  ended,
  quietMinutes,
}: {
  ended: boolean;
  quietMinutes: number;
}) {
  if (quietMinutes > 0) {
    return <QuietNotice minutes={quietMinutes} align="start" />;
  }
  if (ended) return t({ en: "See how it went", zh: "点开看经过" });
  return (
    <>
      <StatusDot intent="success" />
      <WatchLiveText />
    </>
  );
}
