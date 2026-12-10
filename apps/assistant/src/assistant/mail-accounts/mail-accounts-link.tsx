"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Anchor } from "#src/links/anchor.tsx";

/** A link to the Mail accounts settings, labelled "Mail accounts", for use inside a sentence. */
export function MailAccountsLink() {
  const locale = useLocale();
  return (
    <Anchor href={getLocalePath("/settings/mail-accounts", locale)}>
      {t({ en: "Mail accounts", zh: "邮箱账户" })}
    </Anchor>
  );
}
