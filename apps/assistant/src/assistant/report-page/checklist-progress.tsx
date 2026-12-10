"use client";

import { ListChecksIcon } from "@phosphor-icons/react/dist/ssr/ListChecks";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Text } from "@tuja/ui/components/text";
import { rhythm } from "@tuja/ui/tokens.stylex";
import type { ChecklistItem } from "../report/own-todo.ts";

/** The done items out of all items of a checklist, such as 2/5. Undefined when it has no items. */
export function checklistProgress(items: readonly ChecklistItem[]) {
  return items.length === 0
    ? undefined
    : `${String(items.filter((item) => item.done).length)}/${String(items.length)}`;
}

/** The progress of a to-do's checklist. When `onOpen` is set, it is a button that opens the checklist in the editor. */
export function ChecklistProgress({
  items,
  onOpen,
}: {
  items: readonly ChecklistItem[];
  onOpen?: () => void;
}) {
  const label = t({
    en: "Checklist: {progress} done",
    zh: "清单：已完成 {progress}",
  }).replace("{progress}", checklistProgress(items) ?? "");
  return onOpen ? (
    <Button
      look="ghost"
      size="xs"
      icon={<ListChecksIcon weight="bold" />}
      aria-label={label}
      onClick={onOpen}
    >
      {checklistProgress(items)}
    </Button>
  ) : (
    <Text look="caption" tone="muted" aria-label={label} css={styles.label}>
      <ListChecksIcon weight="bold" aria-hidden />
      <span>{checklistProgress(items)}</span>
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
