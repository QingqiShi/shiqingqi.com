"use client";

import { t } from "@tuja/i18n";
import type { SupportedLocale } from "@tuja/i18n/types";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { TextField } from "@tuja/ui/components/text-field";
import { fill } from "@tuja/ui/primitives/layout.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useId, useState, type ReactNode } from "react";
import { toApiError, type ApiError } from "../api-error.ts";
import { useAuthErrorMessage } from "../use-auth-error-message.ts";

interface EmailCodeFormProps {
  /** The text above the email field. */
  intro: ReactNode;
  label: string;
  submitLabel: string;
  /** The status above the code field, which names the address. */
  sentMessage: (email: string) => string;
  send: (email: string, locale: SupportedLocale) => Promise<void>;
  /**
   * Checks the typed code. When it resolves, the flow moves on to another
   * page or to a view that replaces this form, so the form stays busy.
   */
  verify: (code: string) => Promise<void>;
  /** The copy for error codes that mean something else in this flow. */
  messages?: Record<string, string>;
  /** Shows a Cancel button under the email field that calls it. */
  onCancel?: () => void;
}

/**
 * Asks for an email address, then for the code that is sent to it. The email
 * also holds a link, which works on any device.
 */
export function EmailCodeForm({
  intro,
  label,
  submitLabel,
  sentMessage,
  send,
  verify,
  messages,
  onCancel,
}: EmailCodeFormProps) {
  const locale = useLocale();
  const messageOf = useAuthErrorMessage(messages);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const sentMessageId = useId();

  const errorCallout =
    error === null ? null : (
      <Callout intent="destructive" role="alert">
        {messageOf(error)}
      </Callout>
    );

  if (step === "email") {
    return (
      <form
        key="email"
        css={stack.item}
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          send(email, locale)
            .then(() => {
              setCode("");
              setStep("code");
            })
            .catch((caught: unknown) => {
              setError(toApiError(caught));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        {intro}
        {errorCallout}
        <TextField
          label={label}
          type="email"
          autoComplete="email"
          autoFocus={email !== ""}
          required
          maxLength={254}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />
        <Button type="submit" look="outline" loading={busy} css={fill.inline}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button
            look="ghost"
            disabled={busy}
            css={fill.inline}
            onClick={onCancel}
          >
            {t({ en: "Cancel", zh: "取消" })}
          </Button>
        ) : null}
      </form>
    );
  }

  return (
    <form
      key="code"
      css={stack.item}
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        verify(code).catch((caught: unknown) => {
          const apiError = toApiError(caught);
          setError(apiError);
          if (apiError.code === "code_expired") setStep("email");
          setBusy(false);
        });
      }}
    >
      <Callout intent="info" role="status" id={sentMessageId}>
        {sentMessage(email.trim())}
      </Callout>
      {errorCallout}
      <TextField
        label={t({ en: "Code", zh: "验证码" })}
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-describedby={sentMessageId}
        autoFocus
        required
        maxLength={12}
        value={code}
        onChange={(event) => {
          setCode(event.target.value);
        }}
      />
      <Button type="submit" look="primary" loading={busy} css={fill.inline}>
        {t({ en: "Continue", zh: "继续" })}
      </Button>
      <Button
        look="ghost"
        disabled={busy}
        css={fill.inline}
        onClick={() => {
          setError(null);
          setStep("email");
        }}
      >
        {t({ en: "Use another email", zh: "换一个邮箱" })}
      </Button>
    </form>
  );
}
