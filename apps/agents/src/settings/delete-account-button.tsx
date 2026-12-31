"use client";

import { DeleteAccountSheet } from "@tuja/auth-ui/components/delete-account-sheet";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Text } from "@tuja/ui/components/text";
import { useState } from "react";
import { draftStore } from "#src/console/draft-store.ts";

/** Deletes the account after the user confirms with a passkey, then loads the home page anew. */
export function DeleteAccountButton({ projectId }: { projectId: string }) {
  const locale = useLocale();
  const [isConfirming, setIsConfirming] = useState(false);
  return (
    <>
      <Button
        look="ghost"
        intent="destructive"
        onClick={() => {
          setIsConfirming(true);
        }}
      >
        {t({ en: "Delete account", zh: "删除账号" })}
      </Button>
      <DeleteAccountSheet
        isOpen={isConfirming}
        onClose={() => {
          setIsConfirming(false);
        }}
        onDeleted={() => {
          draftStore.removeProject(projectId);
          window.location.assign(getLocalePath("/", locale));
          return Promise.resolve();
        }}
      >
        <Text>
          {t({
            en: "This deletes your agents, their texts with every earlier version, and your keys. Apps that read them stop getting an answer.",
            zh: "你的智能体、所有文字和历史版本，还有 key 都会删掉。正在读取它们的 app 会读不到。",
          })}
        </Text>
      </DeleteAccountSheet>
    </>
  );
}
