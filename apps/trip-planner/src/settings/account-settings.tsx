"use client";

import { AddPasskeyButton } from "@tuja/auth-ui/components/add-passkey-button";
import { DeleteAccountSheet } from "@tuja/auth-ui/components/delete-account-sheet";
import { EmailChangeForm } from "@tuja/auth-ui/components/email-change-form";
import { postAuth } from "@tuja/auth-ui/passkey-client";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import { useState } from "react";
import { forgetAccountPages } from "./forget-account-pages.ts";
import { SettingsSection } from "./settings-section.tsx";

export interface AccountTrip {
  id: string;
  title: string;
}

interface AccountSettingsProps {
  email: string;
  /** The trips that only this user owns. Deleting the account closes them for everyone. */
  tripsThatGo: AccountTrip[];
  /** The trips that stay for their other members when the account is deleted. */
  tripsThatStay: AccountTrip[];
}

function TripList({
  title,
  description,
  trips,
}: {
  title: string;
  description: string;
  trips: AccountTrip[];
}) {
  if (trips.length === 0) return null;
  return (
    <Section title={title} description={description}>
      <List aria-label={title}>
        {trips.map((trip) => (
          <ListRow key={trip.id} wrap>
            {trip.title}
          </ListRow>
        ))}
      </List>
    </Section>
  );
}

/** The signed-in account: its email and passkeys, signing out, and deleting the account, which closes the trips that only it owns. */
export function AccountSettings({
  email,
  tripsThatGo,
  tripsThatStay,
}: AccountSettingsProps) {
  const locale = useLocale();
  const [signingOut, setSigningOut] = useState(false);
  const [confirming, setConfirming] = useState(false);

  /** A full page load, so that no page that the router cached still shows the account. */
  const leave = async (path: string) => {
    await forgetAccountPages().catch(() => undefined);
    window.location.assign(getLocalePath(path, locale));
  };

  return (
    <SettingsSection level={2} title={t({ en: "Account", zh: "账号" })}>
      <SettingsSection
        level={3}
        title={t({ en: "Email", zh: "邮箱" })}
        description={t({
          en: "The address of your account.",
          zh: "你账号的邮箱地址。",
        })}
      >
        <EmailChangeForm email={email} />
      </SettingsSection>
      <SettingsSection
        level={3}
        title={t({ en: "Passkeys", zh: "通行密钥" })}
        description={t({
          en: "Add a passkey to sign in on another device or with another password manager.",
          zh: "添加通行密钥，以便在其他设备上或用其他密码管理器登录。",
        })}
      >
        <AddPasskeyButton />
      </SettingsSection>
      <div css={cluster.tight}>
        <Button
          look="outline"
          loading={signingOut}
          onClick={() => {
            setSigningOut(true);
            void postAuth("/sign-out")
              .catch(() => undefined)
              .then(() => leave("/settings"));
          }}
        >
          {t({ en: "Sign out", zh: "退出登录" })}
        </Button>
        <Button
          look="ghost"
          intent="destructive"
          disabled={signingOut}
          onClick={() => {
            setConfirming(true);
          }}
        >
          {t({ en: "Delete account", zh: "删除账号" })}
        </Button>
      </div>
      <DeleteAccountSheet
        isOpen={confirming}
        onClose={() => {
          setConfirming(false);
        }}
        onDeleted={() => leave("/")}
        consequence={t({
          en: "You are signed out on every device, and your passkeys stop working. This site keeps your email, trips and conversations. To get everything back, enter the same email on the sign-in page.",
          zh: "你会在所有设备上退出登录，通行密钥失效。邮箱、行程和对话都会保留在本站。想找回来，在登录页输入同一个邮箱就行。",
        })}
      >
        <TripList
          title={t({ en: "Trips that close", zh: "会关闭的行程" })}
          description={t({
            en: "Only you own these. The people you shared them with cannot open them either, until you get your account back.",
            zh: "这些行程只有你是所有者。在你找回账号之前，你邀请的人也打不开。",
          })}
          trips={tripsThatGo}
        />
        <TripList
          title={t({ en: "Trips that stay open", zh: "照常使用的行程" })}
          description={t({
            en: "Their other members keep using these. You are back in them once you get your account back.",
            zh: "其他成员可以继续使用。找回账号后，你也会回到这些行程里。",
          })}
          trips={tripsThatStay}
        />
      </DeleteAccountSheet>
    </SettingsSection>
  );
}
