"use client";

import { NotePencilIcon } from "@phosphor-icons/react/dist/ssr/NotePencil";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { Text } from "@tuja/ui/components/text";
import { Textarea } from "@tuja/ui/components/textarea";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState, type Ref } from "react";
import type { OrderNoteView } from "../views/load-meeting.ts";
import { FormSheet, useFormSheet } from "./form-sheet.tsx";
import { orderName } from "./order-name.ts";
import { Refusal } from "./refusal.tsx";
import { sessionLabel } from "./session-label.ts";
import { useOwnerSave } from "./use-owner-save.ts";

/** The owner's notes on an order, oldest first, each with when it was left. */
export function OrderNotes({ notes }: { notes: readonly OrderNoteView[] }) {
  const locale = useLocale();
  const noteLine = t({
    en: "Your note ({when}): {note}",
    zh: "你的留言（{when}）：{note}",
  });
  if (notes.length === 0) return null;
  return (
    <FlowBlock css={stack.tight}>
      {notes.map((note) => (
        <Text
          key={note.at}
          as="p"
          look="bodySmall"
          tone="muted"
          measure="none"
          verbatim
        >
          {noteLine
            .replace(
              "{when}",
              sessionLabel({ openedAt: new Date(note.at) }, locale),
            )
            .replace("{note}", () => note.body)}
        </Text>
      ))}
    </FlowBlock>
  );
}

/** The title over the note form of an order. */
export function useNoteTitle() {
  const buy = t({ en: "Note on the buy of {order}", zh: "留言：买入 {order}" });
  const sell = t({
    en: "Note on the sell of {order}",
    zh: "留言：卖出 {order}",
  });
  return (order: { side: "buy" | "sell"; quantity: number; symbol: string }) =>
    (order.side === "buy" ? buy : sell).replace("{order}", orderName(order));
}

/** The form in which the owner leaves a note on the order for the team. The draft lives outside, so that it stays when the sheet closes. */
export function NoteForm({
  orderId,
  draft,
  onDraft,
  onClose,
}: {
  orderId: string;
  draft: string;
  onDraft: (draft: string) => void;
  onClose: () => void;
}) {
  const { save, saving, error } = useOwnerSave<"note">(() => {
    onDraft("");
    onClose();
  });
  const body = draft.trim();
  return (
    <form
      css={stack.group}
      onSubmit={(event) => {
        event.preventDefault();
        if (body === "") return;
        save("note", `/api/orders/${orderId}/notes`, { body });
      }}
    >
      <Textarea
        label={t({ en: "Note for the team", zh: "给团队的留言" })}
        description={t({
          en: "The portfolio manager reads it with the order: an obstacle at the broker, a wrong price in the order, anything the team should know.",
          zh: "基金经理会和订单一起看到：在券商处遇到的阻碍、订单里算错的价格，或者团队该知道的任何事。",
        })}
        value={draft}
        autoGrow
        readOnly={saving !== null}
        onChange={(event) => {
          onDraft(event.target.value);
        }}
      />
      <Refusal error={error} />
      <FormFooter>
        <Button
          look="ghost"
          type="button"
          disabled={saving !== null}
          onClick={onClose}
        >
          {t({ en: "Cancel", zh: "取消" })}
        </Button>
        <Button
          look="primary"
          type="submit"
          loading={saving !== null}
          disabled={body === "" || saving !== null}
        >
          {t({ en: "Leave the note", zh: "留下留言" })}
        </Button>
      </FormFooter>
    </form>
  );
}

/** The button that leads to the note form. */
export function LeaveNoteButton({
  onClick,
  ref,
}: {
  onClick: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <Button
      ref={ref}
      look="outline"
      size="sm"
      icon={<NotePencilIcon weight="bold" />}
      onClick={onClick}
    >
      {t({ en: "Leave a note", zh: "留言" })}
    </Button>
  );
}

/** A button that opens a sheet in which the owner leaves a note on the order for the team. */
export function NoteButton({
  orderId,
  title,
}: {
  orderId: string;
  /** What the sheet is about, such as the order in a few words. */
  title: string;
}) {
  const form = useFormSheet();
  const [draft, setDraft] = useState("");
  return (
    <>
      <LeaveNoteButton onClick={form.open} />
      <FormSheet form={form} title={title}>
        <NoteForm
          orderId={orderId}
          draft={draft}
          onDraft={setDraft}
          onClose={form.close}
        />
      </FormSheet>
    </>
  );
}
