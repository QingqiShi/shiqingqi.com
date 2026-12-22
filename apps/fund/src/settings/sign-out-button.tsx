"use client";

import { SignOutIcon } from "@phosphor-icons/react/dist/ssr/SignOut";
import { postAuth } from "@tuja/auth-ui/passkey-client";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { useState } from "react";
import { keptValuation } from "#src/fund/ui/kept-valuation.ts";

/**
 * Signs out, then loads the sign-in page with a full page load, so that no
 * page that the router cached still shows the fund. It also clears the
 * valuation kept on this device.
 */
export function SignOutButton() {
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      look="outline"
      icon={<SignOutIcon weight="bold" />}
      loading={busy}
      onClick={() => {
        setBusy(true);
        void postAuth("/sign-out")
          .catch(() => undefined)
          .then(() => {
            keptValuation.set(null);
            window.location.assign(getLocalePath("/sign-in", locale));
          });
      }}
    >
      {t({ en: "Sign out", zh: "退出登录" })}
    </Button>
  );
}
