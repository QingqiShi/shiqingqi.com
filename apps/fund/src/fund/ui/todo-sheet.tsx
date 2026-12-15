"use client";

import { ArrowLeftIcon } from "@phosphor-icons/react/dist/ssr/ArrowLeft";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { useState } from "react";
import type { AgentNames } from "../views/load-agent-names.ts";
import { CancelledOrder } from "./cancelled-order.tsx";
import { useDividendTitle, WaitingDividend } from "./dividend-form.tsx";
import { FillForm, useFillTitle } from "./fill-sheet.tsx";
import { FormSheet, type FormSheetState } from "./form-sheet.tsx";
import { orderName } from "./order-name.ts";
import { NoteForm, useNoteTitle } from "./order-notes.tsx";
import { OrderTicket } from "./order-ticket.tsx";
import { SpinOffForm } from "./spin-off-form.tsx";
import { useSplitTitle, UnconfirmedSplit } from "./split-form.tsx";
import type { TodoItem } from "./todo-items.ts";
import {
  useStepLeads,
  type StepLead,
  type TodoStep,
} from "./use-step-leads.ts";
import { WaitingOrder } from "./waiting-order.tsx";

/** The form that records a fill of the item, or null when the item takes no fill. */
export function fillOf(item: TodoItem) {
  return item.kind === "ticket" || item.kind === "cancelled"
    ? item.order.fill
    : null;
}

/** `step` when the item has that step, otherwise the detail step. */
function shownStep(item: TodoItem, step: TodoStep): TodoStep {
  switch (step) {
    case "detail":
      return "detail";
    case "fill":
      return fillOf(item) === null ? "detail" : "fill";
    case "note":
      return "order" in item ? "note" : "detail";
    case "spinOff":
      return item.kind === "split" ? "spinOff" : "detail";
  }
}

interface DetailProps {
  item: TodoItem;
  today: string;
  agentNames: AgentNames;
  leads: { fill: StepLead; note: StepLead; spinOff: StepLead };
  onClose: () => void;
}

function Detail({ item, today, agentNames, leads, onClose }: DetailProps) {
  switch (item.kind) {
    case "ticket":
      return (
        <OrderTicket
          ticket={item.order}
          agentNames={agentNames}
          fillLead={leads.fill}
          noteLead={leads.note}
        />
      );
    case "cancelled":
      return (
        <CancelledOrder
          order={item.order}
          fillLead={leads.fill}
          noteLead={leads.note}
          onClose={onClose}
        />
      );
    case "waiting":
      return <WaitingOrder order={item.order} noteLead={leads.note} />;
    case "dividend":
      return (
        <WaitingDividend
          dividend={item.dividend}
          today={today}
          onClose={onClose}
        />
      );
    case "split":
      return (
        <UnconfirmedSplit
          split={item.split}
          spinOffLead={leads.spinOff}
          onClose={onClose}
        />
      );
  }
}

/**
 * The item and the forms of its steps. A step that the user has visited stays
 * mounted and hidden while another step shows, so that it keeps what the user
 * opened and typed in it.
 */
function Steps({
  step,
  drafts,
  onDraft,
  ...detail
}: DetailProps & {
  step: TodoStep;
  drafts: Readonly<Record<string, string>>;
  onDraft: (orderId: string, draft: string) => void;
}) {
  const { item, onClose } = detail;
  const [visited, setVisited] = useState<readonly TodoStep[]>(["detail"]);
  if (!visited.includes(step)) setVisited([...visited, step]);
  const order = "order" in item ? item.order : null;
  const fill = fillOf(item);
  return (
    <>
      <div hidden={step !== "detail"}>
        <Detail {...detail} />
      </div>
      {fill !== null && visited.includes("fill") ? (
        <div hidden={step !== "fill"}>
          <FillForm order={fill} onClose={onClose} />
        </div>
      ) : null}
      {order !== null && visited.includes("note") ? (
        <div hidden={step !== "note"}>
          <NoteForm
            orderId={order.id}
            draft={drafts[order.id] ?? ""}
            onDraft={(draft) => {
              onDraft(order.id, draft);
            }}
            onClose={onClose}
          />
        </div>
      ) : null}
      {item.kind === "split" && visited.includes("spinOff") ? (
        <div hidden={step !== "spinOff"}>
          <SpinOffForm
            parent={{ symbol: item.split.symbol, date: item.split.date }}
            onClose={onClose}
          />
        </div>
      ) : null}
    </>
  );
}

/** The title of the sheet for an item at a step. */
function useTodoTitle() {
  const noteTitle = useNoteTitle();
  const fillTitle = useFillTitle();
  const dividendTitle = useDividendTitle();
  const splitTitle = useSplitTitle();
  const waitTitle = t({ en: "Do not place it", zh: "不要下单" });
  return (item: TodoItem, step: TodoStep): string => {
    if (item.kind === "dividend") return dividendTitle(item.dividend);
    if (item.kind === "split") {
      return splitTitle(item.split, step === "spinOff");
    }
    if (step === "note") return noteTitle(item.order);
    if (step === "fill") return fillTitle(item.order);
    return item.kind === "waiting" ? waitTitle : orderName(item.order);
  };
}

/**
 * The one sheet of the Desk's list. It shows an item, and the steps of the
 * item replace each other, because a sheet cannot open inside a sheet.
 */
export function TodoSheet({
  form,
  item,
  step: pickedStep,
  onStep,
  today,
  agentNames,
  drafts,
  onDraft,
  liftFrom,
}: {
  form: FormSheetState;
  item: TodoItem | null;
  step: TodoStep;
  onStep: (step: TodoStep) => void;
  today: string;
  agentNames: AgentNames;
  /** The notes not yet left, keyed by order id. */
  drafts: Readonly<Record<string, string>>;
  onDraft: (orderId: string, draft: string) => void;
  liftFrom: () => HTMLElement | null;
}) {
  const todoTitle = useTodoTitle();
  const step = item === null ? "detail" : shownStep(item, pickedStep);
  const { titleRef, leads } = useStepLeads({
    isOpen: form.isOpen,
    opening: form.opening,
    step,
    onStep,
  });

  return (
    <FormSheet
      form={form}
      title={
        <span ref={titleRef} tabIndex={-1} css={a11y.focusRing}>
          {item === null ? "" : todoTitle(item, step)}
        </span>
      }
      leading={
        step === "detail" ? undefined : (
          <Button
            look="ghost"
            size="sm"
            icon={<ArrowLeftIcon weight="bold" />}
            aria-label={t({ en: "Back", zh: "返回" })}
            disabled={form.isSaving}
            onClick={() => {
              onStep("detail");
            }}
          />
        )
      }
      liftFrom={liftFrom}
    >
      {item === null ? null : (
        <Steps
          item={item}
          step={step}
          today={today}
          agentNames={agentNames}
          leads={leads}
          drafts={drafts}
          onDraft={onDraft}
          onClose={form.close}
        />
      )}
    </FormSheet>
  );
}
