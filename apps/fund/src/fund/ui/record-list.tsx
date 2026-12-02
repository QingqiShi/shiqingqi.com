"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { Divider } from "@tuja/ui/components/divider";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { Fragment } from "react";
import { EMPTY_BODY } from "../record/empty-body.ts";
import type { MeetingView } from "../views/load-meeting.ts";
import type { SeatNames } from "../views/load-seat-names.ts";
import { MarkdownText } from "./markdown-text.tsx";
import { useSeatName } from "./use-seat-name.ts";

/** The kind of an entry of the record in plain words; a kind the runner made up shows as it is. */
export function useKindName(): (kind: string) => string {
  const names: Record<string, string> = {
    statement: t({ en: "Statement", zh: "发言" }),
    said: t({ en: "At the meeting", zh: "会上发言" }),
    reply: t({ en: "Reply", zh: "回复" }),
    message: t({ en: "Message", zh: "消息" }),
    report: t({ en: "Report", zh: "汇报" }),
    note: t({ en: "Work note", zh: "工作小结" }),
    hand: t({ en: "Raised a hand", zh: "举手" }),
    hand_down: t({ en: "Lowered a hand", zh: "放下手" }),
    opened: t({ en: "Began", zh: "开工" }),
    resumed: t({ en: "Carried on", zh: "继续工作" }),
    interrupted: t({ en: "Cut off", zh: "中断" }),
    abandoned: t({ en: "Not finished", zh: "未开完" }),
    closed: t({ en: "Ended", zh: "结束" }),
    unsolved: t({ en: "Could not work", zh: "没能工作" }),
    hired: t({ en: "Hired", zh: "聘用" }),
    dismissed: t({ en: "Let go", zh: "辞退" }),
    reminder_cancelled: t({ en: "Cancelled a reminder", zh: "取消提醒" }),
  };
  return (kind) => names[kind] ?? kind;
}

const KIND_INTENT: Record<string, "default" | "info" | "warning"> = {
  said: "default",
  statement: "default",
  reply: "default",
  message: "info",
  report: "info",
  hired: "info",
  dismissed: "warning",
  hand: "warning",
  unsolved: "warning",
};

const NO_TEXT = new Set<string>([
  EMPTY_BODY.said,
  EMPTY_BODY.message,
  EMPTY_BODY.note,
]);

function RecordEntry({
  line,
  seatNames,
}: {
  line: MeetingView["record"][number];
  seatNames: SeatNames;
}) {
  const seatName = useSeatName(seatNames);
  const kindName = useKindName();
  const everyone = t({ en: "everyone", zh: "全体成员" });
  const separator = t({ en: ", ", zh: "、" });
  const change = line.kind === "hired" || line.kind === "dismissed";
  const addressees = line.toEveryone
    ? everyone
    : line.toSeats.map(seatName).join(separator);
  const changeLead =
    line.kind === "hired"
      ? t({
          en: "Hired an analyst: {name}. The brief:",
          zh: "聘用了分析师 {name}。职责说明：",
        })
      : t({
          en: "Let {name} go. The reason:",
          zh: "辞退了 {name}。原因：",
        });
  const speaker =
    addressees === "" || change
      ? seatName(line.seat)
      : t({ en: "{from} to {to}", zh: "{from} → {to}" })
          .replace("{from}", seatName(line.seat))
          .replace("{to}", addressees);
  return (
    <article css={stack.tight}>
      <MetaLine
        facts={[
          <Text key="speaker" as="span" look="bodySmall" weight="semibold">
            {speaker}
          </Text>,
          <Badge
            key="kind"
            size="sm"
            intent={KIND_INTENT[line.kind] ?? "neutral"}
          >
            {kindName(line.kind)}
          </Badge>,
        ]}
      />
      {change ? (
        <Text as="p" look="bodySmall">
          {changeLead.replace("{name}", addressees)}
        </Text>
      ) : null}
      {line.body === EMPTY_BODY.hand ||
      line.body === EMPTY_BODY.hand_down ? null : NO_TEXT.has(line.body) ? (
        <Text as="p" look="bodySmall" tone="muted">
          {t({ en: "Wrote nothing.", zh: "没有写内容。" })}
        </Text>
      ) : (
        <MarkdownText>{line.body}</MarkdownText>
      )}
    </article>
  );
}

/** Everything said at a meeting, in order: who spoke, to whom, and what. */
export function RecordList({
  entries,
  seatNames,
}: {
  entries: MeetingView["record"];
  seatNames: SeatNames;
}) {
  return (
    <div css={stack.group}>
      {entries.map((line, index) => (
        <Fragment key={line.id}>
          {index === 0 ? null : <Divider />}
          <RecordEntry line={line} seatNames={seatNames} />
        </Fragment>
      ))}
    </div>
  );
}
