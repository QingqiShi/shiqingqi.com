"use client";

import { fetchJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Callout } from "@tuja/ui/components/callout";
import { Section } from "@tuja/ui/components/section";
import { useState, useTransition } from "react";
import { ConfirmButton } from "#src/connect/confirm-button.tsx";
import { useProjectId } from "#src/projects/project-provider.tsx";
import { draftStore } from "./draft-store.ts";

/** Deletes an agent that an app registered. Then it loads the first page anew, so that no page that the router kept still shows the agent. */
export function RemoveAgent({ agentId }: { agentId: string }) {
  const locale = useLocale();
  const projectId = useProjectId();
  const [isBusy, startRemoval] = useTransition();
  const [hasFailed, setHasFailed] = useState(false);
  return (
    <Section
      title={t({ en: "Remove this agent", zh: "删除这个智能体" })}
      description={t({
        en: "This deletes its texts and their history. The app that runs the agent can no longer read them.",
        zh: "它的文字和历史版本都会删掉，运行它的 app 也读不到了。",
      })}
      actions={
        <ConfirmButton
          label={t({ en: "Remove", zh: "删除" })}
          confirmLabel={t({ en: "Remove for good", zh: "确认删除" })}
          isBusy={isBusy}
          onConfirm={() => {
            startRemoval(async () => {
              try {
                await fetchJson("/api/agents/remove", {
                  method: "POST",
                  body: JSON.stringify({ projectId, agentId }),
                });
                draftStore.removeAgent(projectId, agentId);
                window.location.assign(getLocalePath("/", locale));
              } catch {
                setHasFailed(true);
              }
            });
          }}
        />
      }
    >
      {hasFailed ? (
        <Callout intent="destructive">
          {t({
            en: "The agent was not removed. Try again.",
            zh: "没有删除成功，请重试。",
          })}
        </Callout>
      ) : null}
    </Section>
  );
}
