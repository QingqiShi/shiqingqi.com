"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { FormFooter } from "@tuja/ui/components/form-footer";
import { Section } from "@tuja/ui/components/section";
import { Sheet } from "@tuja/ui/components/sheet";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useProjectId } from "#src/projects/project-provider.tsx";
import { draftStore, type Draft } from "./draft-store.ts";
import { saveDrafts } from "./save-drafts.ts";
import { settingLabel } from "./setting-label.ts";
import { TextDiff } from "./text-diff.tsx";
import { useDrafts } from "./use-draft.ts";

function DraftChange({ draft }: { draft: Draft }) {
  const locale = useLocale();
  const { key, before, after } = draft;
  const from = settingLabel(key, before);
  const to = settingLabel(key, after);
  return (
    <Section
      look="heading"
      title={draft.title[locale]}
      description={draft.agentName[locale]}
      actions={
        <Button
          size="sm"
          look="ghost"
          onClick={() => {
            draftStore.remove(draft);
          }}
        >
          {t({ en: "Discard", zh: "撤销" })}
        </Button>
      }
    >
      {from === null || to === null ? (
        <TextDiff before={before} after={after} />
      ) : (
        <Text>
          {from[locale]} → {to[locale]}
        </Text>
      )}
    </Section>
  );
}

/** The button that shows while there are unsaved changes. It opens a sheet with each change, where the user saves them. The changes of a deleted agent wait until it is restored. */
export function ReviewButton({ agentIds }: { agentIds: readonly string[] }) {
  const projectId = useProjectId();
  const drafts = useDrafts().filter(({ agentId }) =>
    agentIds.includes(agentId),
  );
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  const close = () => {
    setIsOpen(false);
    setHasFailed(false);
  };
  const save = async () => {
    setIsSaving(true);
    setHasFailed(false);
    const isSaved = await saveDrafts(projectId, drafts);
    router.refresh();
    setIsSaving(false);
    if (isSaved) close();
    else setHasFailed(true);
  };

  return (
    <>
      {drafts.length === 0 ? null : (
        <Button
          look="primary"
          onClick={() => {
            setIsOpen(true);
          }}
        >
          {t({ en: "Review changes", zh: "看看改动" })} · {drafts.length}
        </Button>
      )}
      <Sheet
        isOpen={isOpen && drafts.length > 0}
        onClose={close}
        title={t({ en: "Unsaved changes", zh: "没保存的改动" })}
        closeLabel={t({ en: "Close", zh: "关闭" })}
      >
        <div css={stack.group}>
          {drafts.map((draft) => (
            <DraftChange key={`${draft.agentId} ${draft.key}`} draft={draft} />
          ))}
          {hasFailed ? (
            <Callout intent="destructive">
              {t({
                en: "Some changes were not saved. Nothing is lost. Try again.",
                zh: "有改动没保存成功，都还留在这里。请重试。",
              })}
            </Callout>
          ) : null}
          <FormFooter>
            <Button
              look="primary"
              loading={isSaving}
              onClick={() => {
                void save();
              }}
            >
              {t({ en: "Save", zh: "保存" })}
            </Button>
          </FormFooter>
        </div>
      </Sheet>
    </>
  );
}
