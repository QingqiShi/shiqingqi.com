import { t } from "@tuja/i18n";
import { Callout } from "@tuja/ui/components/callout";
import { fillTemplate } from "../shell/fill-template.tsx";
import { MailAccountsLink } from "./mail-accounts-link.tsx";

/**
 * Takes the place of a control that needs a mail account while none is connected:
 * says why, and links to Mail accounts.
 */
export function ConnectMailAccountFirst({
  why,
}: {
  /** What the control does with a mail account, as one sentence. */
  why: string;
}) {
  return (
    <Callout
      intent="info"
      role="status"
      title={t({ en: "Connect a mail account first", zh: "请先连接邮箱账户" })}
    >
      {fillTemplate(
        t({
          en: "{why} Connect one in {mailAccounts}.",
          zh: "{why}请在{mailAccounts}中连接一个。",
        }),
        {
          why,
          mailAccounts: <MailAccountsLink />,
        },
      )}
    </Callout>
  );
}
