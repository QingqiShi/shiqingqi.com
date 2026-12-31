"use client";

import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ArrowCounterClockwise";
import { toApiError } from "@tuja/auth-ui/api-error";
import { fetchJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export interface DeletedEntry {
  kind: "agents" | "keys";
  id: string;
  name: string;
  detail: string;
}

function DeletedRow({
  projectId,
  entry: { kind, id, name, detail },
  onFail,
}: {
  projectId: string;
  entry: DeletedEntry;
  onFail: (code: string | null) => void;
}) {
  const router = useRouter();
  const [isBusy, startRestore] = useTransition();
  return (
    <ListRow
      wrap
      detail={detail}
      actions={
        <Button
          size="sm"
          look="ghost"
          icon={<ArrowCounterClockwiseIcon weight="bold" />}
          loading={isBusy}
          onClick={() => {
            onFail(null);
            startRestore(async () => {
              try {
                await fetchJson(`/api/${kind}/restore`, {
                  method: "POST",
                  body: JSON.stringify({ projectId, id }),
                });
                router.refresh();
              } catch (error) {
                onFail(toApiError(error).code);
              }
            });
          }}
        >
          {t({ en: "Restore", zh: "恢复" })}
        </Button>
      }
    >
      {name}
    </ListRow>
  );
}

/** The agents and keys that the user deleted, each with a button that brings it back. */
export function DeletedList({
  projectId,
  entries,
}: {
  projectId: string;
  entries: readonly DeletedEntry[];
}) {
  const [failure, setFailure] = useState<string | null>(null);
  const isFull = failure === "too_many_agents" || failure === "too_many_keys";
  return (
    <div css={stack.item}>
      <List>
        {entries.map((entry) => (
          <DeletedRow
            key={`${entry.kind} ${entry.id}`}
            projectId={projectId}
            entry={entry}
            onFail={setFailure}
          />
        ))}
      </List>
      {failure === null ? null : (
        <Callout intent="destructive">
          {isFull
            ? t({
                en: "Your account has no room for one more. Remove another one first.",
                zh: "数量已经到上限了，先删掉一个别的再恢复。",
              })
            : t({
                en: "It was not restored. Try again.",
                zh: "没有恢复成功，请重试。",
              })}
        </Callout>
      )}
    </div>
  );
}
