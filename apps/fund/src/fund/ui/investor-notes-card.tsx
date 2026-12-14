"use client";

import { ArchiveIcon } from "@phosphor-icons/react/dist/ssr/Archive";
import { NotePencilIcon } from "@phosphor-icons/react/dist/ssr/NotePencil";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { List } from "@tuja/ui/components/list";
import { Section } from "@tuja/ui/components/section";
import { Sheet } from "@tuja/ui/components/sheet";
import { Spinner } from "@tuja/ui/components/spinner";
import { Text } from "@tuja/ui/components/text";
import { Textarea } from "@tuja/ui/components/textarea";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { z } from "zod";
import type { InvestorNoteView } from "../views/load-investor-notes.ts";
import { Denied } from "./denied.tsx";
import { FormSheet, useFormSheet } from "./form-sheet.tsx";
import { NoteRow } from "./note-row.tsx";
import { sessionLabel } from "./session-label.ts";
import { useUserSave } from "./use-user-save.ts";

const formerTeamNotesSchema = z.object({
  notes: z.array(
    z.object({
      id: z.string(),
      body: z.string(),
      deliveredAt: z.string().nullable(),
    }),
  ),
});

async function fetchFormerTeamNotes(): Promise<InvestorNoteView[] | null> {
  const response = await fetch("/api/investor-notes/former", {
    cache: "no-store",
  }).catch(() => null);
  if (response === null || !response.ok) return null;
  const answer = formerTeamNotesSchema.safeParse(
    await response.json().catch(() => null),
  );
  return answer.success ? answer.data.notes : null;
}

/**
 * The user's latest notes to the portfolio manager, newest first, and the way
 * to write one. The notes to the former team are out of the list: a button
 * under it opens them in a sheet, which loads them when it first opens.
 */
export function InvestorNotesCard({
  notes,
  formerTeamNotes,
}: {
  notes: readonly InvestorNoteView[];
  formerTeamNotes: number;
}) {
  const locale = useLocale();
  const form = useFormSheet();
  const [draft, setDraft] = useState("");
  const [readingFormer, setReadingFormer] = useState(false);
  const [former, setFormer] = useState<InvestorNoteView[] | "failed" | null>(
    null,
  );
  const delivered = t({
    en: "Delivered at the session of {date}",
    zh: "已在 {date} 那次工作中送达",
  });
  const waiting = t({
    en: "Waiting for the next session",
    zh: "等下一次开工",
  });
  const title = t({
    en: "Notes to the portfolio manager",
    zh: "给基金经理的留言",
  });
  const fullNote = t({ en: "Full note", zh: "全文" });
  const formerTitle = t({
    en: "Notes to the former team",
    zh: "写给前团队的留言",
  });
  const openFormer = () => {
    setReadingFormer(true);
    if (Array.isArray(former)) return;
    setFormer(null);
    void fetchFormerTeamNotes().then((loaded) => {
      setFormer(loaded ?? "failed");
    });
  };

  return (
    <Section level={2} look="heading" title={title}>
      {notes.length === 0 ? null : (
        <List>
          {notes.map((note) => (
            <NoteRow
              key={note.id}
              body={note.body}
              summary={fullNote}
              detail={
                note.deliveredAt === null
                  ? waiting
                  : delivered.replace(
                      "{date}",
                      sessionLabel(
                        { openedAt: new Date(note.deliveredAt) },
                        locale,
                      ),
                    )
              }
            />
          ))}
        </List>
      )}
      <FlowBlock css={cluster.tight}>
        <Button
          look="outline"
          size="sm"
          icon={<NotePencilIcon weight="bold" />}
          onClick={form.open}
        >
          {t({ en: "Write a note", zh: "写留言" })}
        </Button>
        {formerTeamNotes === 0 ? null : (
          <Button
            look="ghost"
            size="sm"
            icon={<ArchiveIcon weight="bold" />}
            onClick={openFormer}
          >
            {t({
              en: "Notes to the former team ({n})",
              zh: "写给前团队的留言（{n} 条）",
            }).replace("{n}", String(formerTeamNotes))}
          </Button>
        )}
      </FlowBlock>
      <FormSheet form={form} title={title}>
        <InvestorNoteForm
          draft={draft}
          onDraft={setDraft}
          onClose={form.close}
        />
      </FormSheet>
      <Sheet
        isOpen={readingFormer}
        onClose={() => {
          setReadingFormer(false);
        }}
        closeLabel={t({ en: "Close", zh: "关闭" })}
        title={formerTitle}
      >
        <FormerTeamNotes notes={former} />
      </Sheet>
    </Section>
  );
}

function NoteItem({ body, caption }: { body: string; caption: string }) {
  return (
    <div css={stack.text}>
      <Text as="p" look="bodySmall" measure="none" verbatim>
        {body}
      </Text>
      <Text as="p" look="caption" tone="muted" measure="none">
        {caption}
      </Text>
    </div>
  );
}

/** The notes to the former team, newest first, each with the former team's session that it reached. */
function FormerTeamNotes({
  notes,
}: {
  /** Null while they load. */
  notes: InvestorNoteView[] | "failed" | null;
}) {
  const locale = useLocale();
  const delivered = t({
    en: "Delivered to the former team at the session of {date}",
    zh: "已在 {date} 那次工作中送达前团队",
  });
  const undelivered = t({
    en: "Never delivered: the former team had no session after it",
    zh: "没有送达：之后前团队没有再开工",
  });
  if (notes === null) {
    return (
      <div css={flex.center}>
        <Spinner label={t({ en: "Loading", zh: "加载中" })} />
      </div>
    );
  }
  if (notes === "failed") {
    return (
      <Text as="p" look="bodySmall" tone="muted">
        {t({
          en: "The notes could not be loaded. Close this and open it again to retry.",
          zh: "留言没能加载。关掉再打开可以重试。",
        })}
      </Text>
    );
  }
  return (
    <div css={stack.item}>
      <Text as="p" look="bodySmall" tone="muted">
        {t({
          en: "You wrote these to the former team. The current portfolio manager does not see them.",
          zh: "这些是你写给前团队的留言，当前的基金经理看不到。",
        })}
      </Text>
      {notes.map((note) => (
        <NoteItem
          key={note.id}
          body={note.body}
          caption={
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
        />
      ))}
    </div>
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
