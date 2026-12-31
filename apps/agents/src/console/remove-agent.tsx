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
        en: "The app that runs it can no longer read it. Its texts and their history stay, and you can restore it in Settings.",
        zh: "运行它的 app 会读不到它。文字和历史版本都会保留，可以在设置里恢复。",
      })}
      actions={
        <ConfirmButton
          label={t({ en: "Remove", zh: "删除" })}
          confirmLabel={t({ en: "Yes, remove", zh: "确认删除" })}
          isBusy={isBusy}
          onConfirm={() => {
            startRemoval(async () => {
              try {
                await fetchJson("/api/agents/remove", {
                  method: "POST",
                  body: JSON.stringify({ projectId, agentId }),
                });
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
