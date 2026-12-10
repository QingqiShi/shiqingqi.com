import { t } from "@tuja/i18n";
import { Callout } from "@tuja/ui/components/callout";
import type { MailAccountHealth } from "../mail-accounts/read-mail-account-health.ts";
import { ReconnectCause } from "../mail-accounts/reconnect-cause.tsx";
import { ReconnectLink } from "../mail-accounts/reconnect-link.tsx";

/** Asks the user to connect again each mail account that the assistant can no longer sign in to. */
export function ReconnectCallout({ health }: { health: MailAccountHealth }) {
  if (health.reconnect.length === 0) return null;
  return (
    <Callout intent="warning">
      <ReconnectLink
        addresses={health.reconnect.map(({ address }) => address)}
      />
      {t({ en: ". ", zh: "。" })}
      {health.reconnect.length === 1 ? (
        <>
          <ReconnectCause code={health.reconnect[0]?.code} />
          {t({
            en: " Its mail is missing from your reports until you do.",
            zh: "在你重新连接之前，它的邮件不会出现在晨报里。",
          })}
        </>
      ) : (
        t({
          en: "The assistant can no longer sign in to them, so their mail is missing from your reports until you do.",
          zh: "助手已无法登录这些邮箱，在你重新连接之前，它们的邮件不会出现在晨报里。",
        })
      )}
    </Callout>
  );
}
