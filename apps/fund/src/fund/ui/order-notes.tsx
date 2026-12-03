"use client";

import { NotePencilIcon } from "@phosphor-icons/react/dist/ssr/NotePencil";
import { postJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { Textarea } from "@tuja/ui/components/textarea";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { OrderNoteView } from "../views/load-meeting.ts";
import { sessionLabel } from "./session-label.ts";
import { useRefusalText } from "./use-refusal-text.ts";

/** The owner's notes on an order, oldest first, each with when it was left. */
export function OrderNotes({ notes }: { notes: readonly OrderNoteView[] }) {
  const locale = useLocale();
  const noteLine = t({
    en: "Your note ({when}): {note}",
    zh: "你的留言（{when}）：{note}",
  });
  if (notes.length === 0) return null;
  return (
    <div css={stack.tight}>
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
    </div>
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
  const router = useRouter();
  const refusalText = useRefusalText();
  const [isOpen, setIsOpen] = useState(false);
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setIsOpen(false);
    setError(null);
  };
  return (
    <>
      <Button
        look="outline"
        size="sm"
        icon={<NotePencilIcon weight="bold" />}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t({ en: "Leave a note", zh: "留言" })}
      </Button>
      <Sheet
        isOpen={isOpen}
        onClose={close}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={title}
      >
        <form
          css={stack.group}
          onSubmit={(event) => {
            event.preventDefault();
            if (body.trim() === "") return;
            setSaving(true);
            setError(null);
            postJson(`/api/orders/${orderId}/notes`, { body: body.trim() })
              .then(() => {
                setSaving(false);
                setBody("");
                close();
                router.refresh();
              })
              .catch((cause: unknown) => {
                setError(refusalText(cause));
                setSaving(false);
              });
          }}
        >
          <Textarea
            label={t({ en: "Note for the team", zh: "给团队的留言" })}
            description={t({
              en: "The portfolio manager reads it with the order: an obstacle at the broker, a wrong price in the order, anything the team should know.",
              zh: "基金经理会和订单一起看到：在券商处遇到的阻碍、订单里算错的价格，或者团队该知道的任何事。",
            })}
            value={body}
            autoGrow
            onChange={(event) => {
              setBody(event.target.value);
            }}
          />
          {error === null ? null : (
            <Callout intent="destructive">{error}</Callout>
          )}
          <FormFooter>
            <Button look="ghost" type="button" onClick={close}>
              {t({ en: "Cancel", zh: "取消" })}
            </Button>
            <Button
              look="primary"
              type="submit"
              loading={saving}
              disabled={body.trim() === "" || saving}
            >
              {t({ en: "Leave the note", zh: "留下留言" })}
            </Button>
          </FormFooter>
        </form>
      </Sheet>
    </>
  );
}
