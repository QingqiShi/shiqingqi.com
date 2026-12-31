"use client";

import { DeleteAccountSheet } from "@tuja/auth-ui/components/delete-account-sheet";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { useState } from "react";

/** Deletes the account after the user confirms with a passkey, then loads the home page anew. */
export function DeleteAccountButton() {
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
          window.location.assign(getLocalePath("/", locale));
          return Promise.resolve();
        }}
        consequence={t({
          en: "You are signed out on every device, your passkeys stop working, and your apps can no longer read their agents. This site keeps your email, agents and keys. To get everything back, enter the same email on the sign-in page.",
          zh: "你会在所有设备上退出登录，通行密钥失效，你的 app 也读不到智能体了。邮箱、智能体和 key 都会保留在本站。想找回来，在登录页输入同一个邮箱就行。",
        })}
      />
    </>
  );
}
