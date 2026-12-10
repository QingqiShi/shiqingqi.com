"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/ssr/DotsThree";
import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { MenuItem } from "@tuja/ui/components/menu-item";
import { Popover } from "@tuja/ui/components/popover";
import { ReorderList, useReorderItem } from "@tuja/ui/components/reorder-list";
import { Text } from "@tuja/ui/components/text";
import { TextField } from "@tuja/ui/components/text-field";
import { Textarea } from "@tuja/ui/components/textarea";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { controlHeight, rhythm } from "@tuja/ui/tokens.stylex";
import { mergeRefs } from "@tuja/ui/utils/merge-refs";
import { useId, useRef, useState } from "react";
import type { ChecklistItem } from "../report/own-todo.ts";
import { spanOfMove } from "../report/reorder.ts";
import { todoLimits } from "../report/todo-limits.ts";
import { checklistProgress } from "./checklist-progress.tsx";
import { TickBox } from "./tick-box.tsx";
import { useFocusAfterMove, type TodoMoves } from "./todo-row-menu.tsx";
import { useTodoStore } from "./todo-store-provider.tsx";
import { oneLine, useEnterOutsideIme } from "./use-enter-outside-ime.ts";
import { useMoveLabels } from "./use-move-labels.ts";

function ChecklistItemMenu({
  item,
  moves,
  onDelete,
}: {
  item: ChecklistItem;
  moves: TodoMoves;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { triggerRef, noteMove } = useFocusAfterMove(open);
  const closeThen = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  const up = noteMove(moves.up);
  const down = noteMove(moves.down);
  const moreActions = t({
    en: "More actions: {item}",
    zh: "更多操作：{item}",
  }).replace("{item}", item.text);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      placement="bottom-end"
      aria-label={t({ en: "Checklist item actions", zh: "清单项操作" })}
      trigger={(triggerProps) => (
        <Button
          {...triggerProps}
          ref={mergeRefs(triggerProps.ref, triggerRef)}
          type="button"
          size="sm"
          look="ghost"
          bleed="end"
          icon={<DotsThreeIcon weight="bold" />}
          aria-label={moreActions}
        />
      )}
    >
      <div css={[stack.rows, styles.menu]}>
        {up ? (
          <MenuItem size="sm" onClick={closeThen(up)}>
            {t({ en: "Move up", zh: "上移" })}
          </MenuItem>
        ) : null}
        {down ? (
          <MenuItem size="sm" onClick={closeThen(down)}>
            {t({ en: "Move down", zh: "下移" })}
          </MenuItem>
        ) : null}
        <MenuItem size="sm" intent="destructive" onClick={closeThen(onDelete)}>
          {t({ en: "Delete", zh: "删除" })}
        </MenuItem>
      </div>
    </Popover>
  );
}

function ChecklistItemRow({
  todoId,
  item,
  place,
  takeFocus,
}: {
  todoId: string;
  item: ChecklistItem;
  place: number;
  takeFocus: boolean;
}) {
  const { changeChecklistItem, removeChecklistItem } = useTodoStore();
  const {
    ref: itemRef,
    css: itemCss,
    handle,
    moveUp,
    moveDown,
  } = useReorderItem(item.id, item.text);
  const [seenText, setSeenText] = useState(item.text);
  const [draft, setDraft] = useState(item.text);
  const textRef = useRef<HTMLTextAreaElement>(null);

  // When the server refuses a change, the item gets its old text back, and the field follows.
  if (seenText !== item.text) {
    setSeenText(item.text);
    setDraft(item.text);
  }

  function saveText() {
    const text = oneLine(draft);
    if (text && text !== item.text) {
      changeChecklistItem(todoId, item.id, { text });
    } else {
      setDraft(item.text);
    }
  }

  const enterKeys = useEnterOutsideIme(() => {
    textRef.current?.blur();
  });

  return (
    <li ref={itemRef} css={[cluster.tight, styles.item, itemCss]}>
      <div css={styles.firstLine}>
        <TickBox
          label={item.text}
          checked={item.done}
          look="done"
          autoFocus={takeFocus}
          onChange={(done) => {
            changeChecklistItem(todoId, item.id, { done });
          }}
        />
      </div>
      <div css={styles.itemText}>
        <Textarea
          label={t({ en: "Item {place}", zh: "第 {place} 项" }).replace(
            "{place}",
            String(place),
          )}
          labelHidden
          ref={textRef}
          size="sm"
          look="ghost"
          rows={1}
          autoGrow
          value={draft}
          maxLength={todoLimits.checklistItemChars}
          tone={item.done ? "muted" : "default"}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onBlur={saveText}
          {...enterKeys}
        />
      </div>
      <div css={styles.actions}>
        {handle}
        <ChecklistItemMenu
          item={item}
          moves={{ up: moveUp, down: moveDown }}
          onDelete={() => {
            removeChecklistItem(todoId, item.id);
          }}
        />
      </div>
    </li>
  );
}

/**
 * The items of a to-do, in its editor. Each change to an item saves at once, as
 * a tick must. Only the text in the field for a new item waits for Save.
 */
export function TodoChecklist({
  todoId,
  items,
  takeFocus,
  newChecklistItem,
  onNewChecklistItemChange,
}: {
  todoId: string;
  items: readonly ChecklistItem[];
  /** Whether the editor opened on the checklist, so that the checklist takes the focus. */
  takeFocus: boolean;
  newChecklistItem: string;
  onNewChecklistItemChange: (text: string) => void;
}) {
  const { addChecklistItem, reorderChecklistItems } = useTodoStore();
  const labels = useMoveLabels();
  const headingId = useId();
  const ids = items.map((item) => item.id);
  const firstOpen = items.find((item) => !item.done)?.id;
  const addLabel = t({ en: "Add an item", zh: "添加一项" });

  function addNewChecklistItem() {
    const text = newChecklistItem.trim();
    if (!text) return;
    addChecklistItem(todoId, text);
    onNewChecklistItemChange("");
  }

  const enterKeys = useEnterOutsideIme(addNewChecklistItem);

  return (
    <div role="group" aria-labelledby={headingId} css={stack.tight}>
      <div css={[cluster.tight, styles.heading]}>
        <Text as="span" id={headingId} look="control" weight="semibold">
          {t({ en: "Checklist", zh: "清单" })}
        </Text>
        <Text look="caption" tone="muted">
          {checklistProgress(items)}
        </Text>
      </div>
      {items.length > 0 ? (
        <ReorderList
          {...labels}
          ids={ids}
          keyboard={false}
          onMove={(from, to) => {
            reorderChecklistItems(todoId, spanOfMove(ids, from, to));
          }}
        >
          <ul css={styles.items}>
            {items.map((item, index) => (
              <ChecklistItemRow
                key={item.id}
                todoId={todoId}
                item={item}
                place={index + 1}
                takeFocus={takeFocus && item.id === firstOpen}
              />
            ))}
          </ul>
        </ReorderList>
      ) : null}
      <TextField
        label={addLabel}
        labelHidden
        placeholder={addLabel}
        size="sm"
        leading={<PlusIcon weight="bold" />}
        value={newChecklistItem}
        maxLength={todoLimits.checklistItemChars}
        autoFocus={takeFocus && firstOpen === undefined}
        onChange={(event) => {
          onNewChecklistItemChange(event.target.value);
        }}
        {...enterKeys}
      />
    </div>
  );
}

const styles = stylex.create({
  menu: {
    minInlineSize: "10rem",
  },
  heading: {
    alignItems: "baseline",
  },
  items: {
    listStyleType: "none",
    margin: 0,
    padding: 0,
  },
  item: {
    flexWrap: "nowrap",
    alignItems: "flex-start",
    gap: rhythm.inline,
  },
  firstLine: {
    display: "flex",
    alignItems: "center",
    flexShrink: 0,
    minBlockSize: controlHeight.sm,
  },
  itemText: {
    flexGrow: 1,
    minInlineSize: 0,
  },
  actions: {
    display: "flex",
    flexShrink: 0,
  },
});
