"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import { fetchJson, postJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { TextField } from "@tuja/ui/components/text-field";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmButton } from "./confirm-button.tsx";
import { CopyBlock } from "./copy-block.tsx";

export interface ApiKeyEntry {
  id: string;
  app: string;
  ending: string;
  /** The day in the words of the page's language, or null for a key that no app used yet. */
  lastUsedOn: string | null;
}

function KeyRow({ entry, onFail }: { entry: ApiKeyEntry; onFail: () => void }) {
  const router = useRouter();
  const [isBusy, startRemoval] = useTransition();
  const lastUsed = t({ en: "Last used {day}", zh: "最近使用：{day}" });
  const use =
    entry.lastUsedOn === null
      ? t({ en: "Not used yet", zh: "还没用过" })
      : lastUsed.replace("{day}", entry.lastUsedOn);
  return (
    <ListRow
      wrap
      detail={`agents_…${entry.ending} · ${use}`}
      actions={
        <ConfirmButton
          label={t({ en: "Remove", zh: "删除" })}
          confirmLabel={t({ en: "Remove for good", zh: "确认删除" })}
          isBusy={isBusy}
          onConfirm={() => {
            startRemoval(async () => {
              try {
                await fetchJson("/api/keys/remove", {
                  method: "POST",
                  body: JSON.stringify({ id: entry.id }),
                });
                router.refresh();
              } catch {
                onFail();
              }
            });
          }}
        />
      }
    >
      {entry.app}
    </ListRow>
  );
}

/** The API keys of the project, and the button that makes one. */
export function ApiKeys({ keys }: { keys: readonly ApiKeyEntry[] }) {
  const router = useRouter();
  const [isMaking, startMaking] = useTransition();
  const [app, setApp] = useState("");
  const [made, setMade] = useState<string | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  function make() {
    setHasFailed(false);
    startMaking(async () => {
      try {
        const { key } = await postJson<{ key: string }>("/api/keys", {
          app,
        });
        setMade(key);
        setApp("");
        router.refresh();
      } catch {
        setHasFailed(true);
      }
    });
  }

  return (
    <div css={stack.item}>
      {made === null ? null : (
        <Callout
          intent="success"
          title={t({
            en: "Copy this key now. It shows only once.",
            zh: "现在就复制这个 key，它只显示这一次。",
          })}
        >
          <CopyBlock text={made} isCode />
        </Callout>
      )}
      {keys.length === 0 ? null : (
        <List>
          {keys.map((entry) => (
            <KeyRow
              key={entry.id}
              entry={entry}
              onFail={() => {
                setHasFailed(true);
              }}
            />
          ))}
        </List>
      )}
      {hasFailed ? (
        <Callout intent="destructive">
          {t({
            en: "That did not work. Nothing has changed. Try again.",
            zh: "没有成功，什么都没变。请重试。",
          })}
        </Callout>
      ) : null}
      <Disclosure
        look="inline"
        summary={t({ en: "Make a key by hand", zh: "手动新建 key" })}
      >
        <form
          css={stack.item}
          onSubmit={(event) => {
            event.preventDefault();
            make();
          }}
        >
          <TextField
            label={t({ en: "Name of the app", zh: "app 的名字" })}
            description={t({
              en: "Keys with the same name open the same agents.",
              zh: "同名的 key 能用同一批智能体。",
            })}
            required
            maxLength={60}
            value={app}
            onChange={(event) => {
              setApp(event.target.value);
            }}
          />
          <div>
            <Button
              type="submit"
              look="outline"
              icon={<PlusIcon weight="bold" />}
              loading={isMaking}
            >
              {t({ en: "Make the key", zh: "新建 key" })}
            </Button>
          </div>
        </form>
      </Disclosure>
    </div>
  );
}
