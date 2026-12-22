"use client";

import { NotePencilIcon } from "@phosphor-icons/react/dist/ssr/NotePencil";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import { Textarea } from "@tuja/ui/components/textarea";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import type { InvestorNoteView } from "../views/load-investor-notes.ts";
import { Denied } from "./denied.tsx";
import { FormSheet, useFormSheet } from "./form-sheet.tsx";
import { sessionLabel } from "./session-label.ts";
import { useUserSave } from "./use-user-save.ts";

/** A button that opens a sheet in which the user writes a note to the portfolio manager. */
export function WriteNoteButton() {
  const form = useFormSheet();
  const [draft, setDraft] = useState("");
  return (
    <>
      <Button
        look="outline"
        icon={<NotePencilIcon weight="bold" />}
        onClick={form.open}
      >
        {t({ en: "Leave a note", zh: "留言" })}
      </Button>
      <FormSheet
        form={form}
        title={t({ en: "Leave the manager a note", zh: "给经理留言" })}
      >
        <InvestorNoteForm
          draft={draft}
          onDraft={setDraft}
          onClose={form.close}
        />
      </FormSheet>
    </>
  );
}

/** The user's notes to one team, each with the session at which the team read it. */
export function InvestorNoteList({
  notes,
  undelivered,
}: {
  notes: readonly InvestorNoteView[];
  /** What to say of a note that no session of its team has read. */
  undelivered: string;
}) {
  const locale = useLocale();
  const delivered = t({
    en: "Read at the session of {date}",
    zh: "{date} 那次工作时读到",
  });
  return (
    <List form="plain">
      {notes.map((note) => (
        <ListRow
          key={note.id}
          wrap
          detail={
            note.deliveredAt === null
              ? undelivered
              : delivered.replace(
                  "{date}",
                  sessionLabel(
                    { openedAt: new Date(note.deliveredAt) },
                    locale,
                  ),
                )
          }
        >
          <Text as="span" look="body" verbatim>
            {note.body}
          </Text>
        </ListRow>
      ))}
    </List>
  );
}

/** The form where the user writes to the portfolio manager. The parent holds the draft, so that it stays when the sheet closes. */
function InvestorNoteForm({
  draft,
  onDraft,
  onClose,
}: {
  draft: string;
  onDraft: (draft: string) => void;
  onClose: () => void;
}) {
  const { save, saving, error } = useUserSave<"note">(() => {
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
        save("note", "/api/investor-notes", { body });
      }}
    >
      <Textarea
        label={t({ en: "Note from the investor", zh: "投资者留言" })}
        description={t({
          en: "The portfolio manager reads it when the next session starts.",
          zh: "基金经理会在下一次开工时读到。",
        })}
        value={draft}
        autoGrow
        readOnly={saving !== null}
        onChange={(event) => {
          onDraft(event.target.value);
        }}
      />
      <Denied error={error} />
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
