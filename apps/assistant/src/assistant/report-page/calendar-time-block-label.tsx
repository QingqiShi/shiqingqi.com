"use client";

import { CalendarBlankIcon } from "@phosphor-icons/react/dist/ssr/CalendarBlank";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { rhythm } from "@tuja/ui/tokens.stylex";
import { formatTimeBlockTime } from "./format-day.ts";
import type { CalendarTimeBlock } from "./to-todo-item-data.ts";
import { useTodoStore } from "./todo-store-provider.tsx";

/** The time that a to-do holds on the calendar. `stillHeld` is for a closed to-do whose event is still on the calendar. */
export function CalendarTimeBlockLabel({
  timeBlock,
  stillHeld,
}: {
  timeBlock: CalendarTimeBlock;
  stillHeld: boolean;
}) {
  const { today, locale, timeZone } = useTodoStore();
  return (
    <Text look="caption" tone="muted" css={styles.label}>
      <CalendarBlankIcon weight="bold" aria-hidden />
      {(stillHeld
        ? t({ en: "Still on your calendar: {time}", zh: "仍在日历上：{time}" })
        : t({ en: "On your calendar: {time}", zh: "日历：{time}" })
      ).replace(
        "{time}",
        formatTimeBlockTime(timeBlock, { today, locale, timeZone }),
      )}
    </Text>
  );
}

const styles = stylex.create({
  label: {
    display: "inline-flex",
    alignItems: "center",
    gap: rhythm.inline,
  },
});
