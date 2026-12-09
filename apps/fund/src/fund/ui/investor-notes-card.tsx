"use client";

import { NotePencilIcon } from "@phosphor-icons/react/dist/ssr/NotePencil";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { Textarea } from "@tuja/ui/components/textarea";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import type { InvestorNoteView } from "../views/load-investor-notes.ts";
import { FormSheet, useFormSheet } from "./form-sheet.tsx";
import { Refusal } from "./refusal.tsx";
import { sessionLabel } from "./session-label.ts";
import { useUserSave } from "./use-user-save.ts";

/** The user's notes to the portfolio manager, newest first, and the way to write one. */
export function InvestorNotesCard({
  notes,
}: {
  notes: readonly InvestorNoteView[];
}) {
  const locale = useLocale();
  const form = useFormSheet();
  const [draft, setDraft] = useState("");
  const delivered = t({
    en: "Delivered at the session of {date}",
    zh: "已在 {date} 的会上送达",
  });
  const waiting = t({
    en: "Waiting for the next session",
    zh: "等下一次开会",
  });
  const title = t({
    en: "Notes to the portfolio manager",
    zh: "给基金经理的留言",
  });

  return (
    <Section level={2} look="heading" title={title}>
      <Card padding="sm">
        <div css={stack.item}>
          {notes.map((note) => (
            <div key={note.id} css={stack.text}>
              <Text as="p" look="bodySmall" measure="none" verbatim>
                {note.body}
              </Text>
              <Text as="p" look="caption" tone="muted" measure="none">
                {note.deliveredAt === null
                  ? waiting
                  : delivered.replace(
                      "{date}",
                      sessionLabel(
                        { openedAt: new Date(note.deliveredAt) },
                        locale,
                      ),
                    )}
              </Text>
            </div>
          ))}
          <div css={cluster.tight}>
            <Button
              look="outline"
              size="sm"
              icon={<NotePencilIcon weight="bold" />}
              onClick={form.open}
            >
              {t({ en: "Write a note", zh: "写留言" })}
            </Button>
          </div>
        </div>
      </Card>
      <FormSheet form={form} title={title}>
        <InvestorNoteForm
          draft={draft}
          onDraft={setDraft}
          onClose={form.close}
        />
      </FormSheet>
    </Section>
  );
}

/** The form in which the user writes to the portfolio manager. The draft lives outside, so that it stays when the sheet closes. */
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
          zh: "基金经理会在下一次开会时读到。",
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
