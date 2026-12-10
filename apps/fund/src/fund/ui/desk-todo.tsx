"use client";

import { CheckCircleIcon } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import { t } from "@tuja/i18n";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import type { DeskView } from "../views/load-desk.ts";
import { useFormSheet } from "./form-sheet.tsx";
import { todoItems, type TodoItem } from "./todo-items.ts";
import { TodoRow } from "./todo-row.tsx";
import { fillOf, TodoSheet } from "./todo-sheet.tsx";
import { useRowFocus } from "./use-row-focus.ts";
import type { TodoStep } from "./use-step-leads.ts";

interface Picked {
  key: string;
  step: TodoStep;
  /** The item as it was when a form of this step sent it. The form keeps it, so that it can show a denial even when the item leaves the list meanwhile. */
  sent: TodoItem | null;
}

/**
 * What the user has to act on, one row each, with what is not for the user
 * yet under it. A row opens a sheet with the full detail and the form to
 * answer.
 */
export function DeskTodo({
  today,
  agentNames,
  ...desk
}: Pick<
  DeskView,
  | "open"
  | "cancelled"
  | "waiting"
  | "pastLastDay"
  | "dividends"
  | "splits"
  | "agentNames"
> & { today: string }) {
  const form = useFormSheet();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const { toDo, notYet, ended } = todoItems(desk);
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

  return (
    <div css={stack.group}>
      <Section
        level={2}
        look="heading"
        title={
          <span ref={headingRef} tabIndex={-1} css={a11y.focusRing}>
            {t({ en: "For you to do", zh: "要你处理" })}
          </span>
        }
        description={
          desk.open.length === 0
            ? undefined
            : t({
                en: "An order with no fill recorded has not filled.",
                zh: "没有录入成交的订单就是没有成交。",
              })
        }
      >
        <List>
          {toDo.length === 0 ? (
            <ListRow
              leading={<CheckCircleIcon weight="bold" />}
              leadingSize="sm"
            >
              {t({ en: "Nothing to do", zh: "没有要处理的事" })}
            </ListRow>
          ) : (
            toDo.map(row)
          )}
        </List>
      </Section>
      {notYet.length === 0 ? null : (
        <Section
          level={2}
          look="heading"
          title={t({ en: "Do not place yet", zh: "还不能下单" })}
        >
          <List>{notYet.map(row)}</List>
        </Section>
      )}
      {ended.length === 0 ? null : (
        <Disclosure
          look="card"
          summary={t({
            en: "Past their last day: {count}",
            zh: "已过最后一天的订单：{count} 笔",
          }).replace("{count}", String(ended.length))}
        >
          <List>{ended.map(row)}</List>
        </Disclosure>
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
    </div>
  );
}
