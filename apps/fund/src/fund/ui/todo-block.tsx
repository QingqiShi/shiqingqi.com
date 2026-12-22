"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { List } from "@tuja/ui/components/list";
import { Text } from "@tuja/ui/components/text";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { useState } from "react";
import { scheme } from "#src/theme/inverse-scheme.stylex.ts";
import type { TodoView } from "../views/load-desk.ts";
import { useFormSheet } from "./form-sheet.tsx";
import { todoItems, type TodoItem } from "./todo-items.ts";
import { TodoRow } from "./todo-row.tsx";
import { fillOf, TodoSheet } from "./todo-sheet.tsx";
import { useRowFocus } from "./use-row-focus.ts";
import type { TodoStep } from "./use-step-leads.ts";

const styles = stylex.create({
  // The one strong block of a page: the colours of the other theme.
  block: {
    colorScheme: scheme.inverse,
    backgroundColor: color.card,
    color: color.foreground,
    padding: space._4,
    paddingBlockEnd: space._3,
  },
  title: { margin: 0 },
});

interface Picked {
  key: string;
  step: TodoStep;
  /** The item as it was when a form of this step sent it. The form keeps it, so that it can show a denial even when the item leaves the list meanwhile. */
  sent: TodoItem | null;
}

function useBlockTitle() {
  const texts = {
    oneOrder: t({ en: "1 order for you to place", zh: "1 笔订单等你去下" }),
    orders: t({
      en: "{n} orders for you to place",
      zh: "{n} 笔订单等你去下",
    }),
    oneThing: t({ en: "1 thing for you to do", zh: "1 件事等你处理" }),
    things: t({ en: "{n} things for you to do", zh: "{n} 件事等你处理" }),
    notYet: t({ en: "Do not place", zh: "不要下单" }),
  };
  return (toDo: readonly TodoItem[]) => {
    const n = toDo.length;
    if (n === 0) return texts.notYet;
    const areOrders = toDo.every((item) => item.kind === "ticket");
    if (n === 1) return areOrders ? texts.oneOrder : texts.oneThing;
    return (areOrders ? texts.orders : texts.things).replace("{n}", String(n));
  };
}

/**
 * What waits for the user, one row each, in the one strong block of the page,
 * with what the user must not place yet under it. A row opens a sheet with
 * the full detail and the form to answer. With nothing to do the block does
 * not show, and orders past their last day, which can still take a late
 * fill, are one quiet line.
 */
export function TodoBlock({
  today,
  agentNames,
  ...todo
}: TodoView & { today: string }) {
  const form = useFormSheet();
  const [picked, setPicked] = useState<Picked | null>(null);
  const blockTitle = useBlockTitle();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const { toDo, notYet, ended } = todoItems(todo);
  const all = [...toDo, ...notYet, ...ended];
  const { headingRef, rowRef, rowOf } = useRowFocus({
    isOpen: form.isOpen,
    pickedKey: picked?.key ?? null,
    keys: all.map((entry) => entry.key),
  });

  const listed =
    picked === null
      ? null
      : (all.find((entry) => entry.key === picked.key) ?? null);
  const isUsable =
    listed !== null && (picked?.step !== "fill" || fillOf(listed) !== null);
  const item = isUsable ? listed : (picked?.sent ?? listed);
  if (form.isOpen && item === null) form.close();

  const onPick = (key: string) => () => {
    setPicked({ key, step: "detail", sent: null });
    form.open();
  };
  const reportSaving = (isSaving: boolean) => {
    if (isSaving && item !== null) {
      setPicked((current) =>
        current !== null && current.key === item.key
          ? { ...current, sent: item }
          : current,
      );
    }
    form.reportSaving(isSaving);
  };
  const row = (rowItem: TodoItem) => (
    <TodoRow
      key={rowItem.key}
      item={rowItem}
      today={today}
      ref={rowRef(rowItem.key)}
      onPick={onPick(rowItem.key)}
    />
  );

  const past =
    ended.length === 0 ? null : (
      <Disclosure
        summary={t({
          en: "Past their last day: {count}",
          zh: "已过最后一天的订单：{count} 笔",
        }).replace("{count}", String(ended.length))}
      >
        <List form="plain">{ended.map(row)}</List>
      </Disclosure>
    );
  const isWaiting = toDo.length + notYet.length > 0;

  return (
    <>
      {isWaiting ? (
        <FlowBlock
          as="section"
          surface
          css={[corner.radius_3, stack.tight, styles.block]}
        >
          <h2 css={[typeRole.h3, styles.title]}>
            <span ref={headingRef} tabIndex={-1} css={a11y.focusRing}>
              {blockTitle(toDo)}
            </span>
          </h2>
          {toDo.length === 0 ? null : <List form="plain">{toDo.map(row)}</List>}
          {notYet.length === 0 ? null : (
            <>
              {toDo.length === 0 ? null : (
                <Text as="p" look="label" tone="muted">
                  {t({ en: "Do not place", zh: "不要下单" })}
                </Text>
              )}
              <List form="plain">{notYet.map(row)}</List>
            </>
          )}
          {past}
        </FlowBlock>
      ) : (
        past
      )}
      <TodoSheet
        form={{ ...form, reportSaving }}
        item={item}
        step={picked?.step ?? "detail"}
        onStep={(step) => {
          setPicked((current) =>
            current === null ? null : { ...current, step, sent: null },
          );
        }}
        today={today}
        agentNames={agentNames}
        drafts={drafts}
        onDraft={(orderId, draft) => {
          setDrafts((current) => ({ ...current, [orderId]: draft }));
        }}
        liftFrom={() => (picked === null ? null : rowOf(picked.key))}
      />
    </>
  );
}
