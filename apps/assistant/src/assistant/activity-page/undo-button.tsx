"use client";

import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ArrowCounterClockwise";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { Button } from "@tuja/ui/components/button";
import { Text } from "@tuja/ui/components/text";
import { shrink } from "@tuja/ui/primitives/flex.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { controlHeight, controlSize, rhythm } from "@tuja/ui/tokens.stylex";
import type { StyleProp } from "@tuja/ui/types";
import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  use,
  useState,
  useTransition,
} from "react";
import type {
  UndoOutcome,
  UndoDenied,
} from "../activity/undo-agent-actions.ts";
import { assistantFetch } from "../http/assistant-fetch.ts";
import { AddressText } from "../mail-accounts/address-text.tsx";
import { MailAccountsLink } from "../mail-accounts/mail-accounts-link.tsx";
import { ReconnectCause } from "../mail-accounts/reconnect-cause.tsx";
import { fillTemplate } from "../shell/fill-template.tsx";

type Denied = Extract<UndoOutcome, { undone: false }>;

/**
 * Denials that a later try can succeed after: once some time has passed, or
 * once the user connects the mail account again. The others are final, such as
 * a to-do that changed since.
 */
const RETRYABLE: ReadonlySet<UndoDenied> = new Set([
  "login-refused",
  "login-failed",
  "failed",
]);

/**
 * A short state that replaces an Undo button. Its end lines up with the end of
 * the glyph or label of the button that it replaces.
 */
export function UndoStateBadge({ children }: { children: ReactNode }) {
  return (
    <Badge size="sm" intent="neutral" css={[shrink._0, styles.stateBadge]}>
      {children}
    </Badge>
  );
}

function UndoGlyph() {
  return <ArrowCounterClockwiseIcon weight="bold" />;
}

/**
 * Shows why an undo was denied. A denial that a later try can succeed after is
 * in the destructive tone, to get the user's attention. A final denial is
 * muted.
 */
function DenialText({ outcome }: { outcome: Denied }) {
  const retryable = RETRYABLE.has(outcome.denial);
  return (
    <Text
      as="p"
      look="bodySmall"
      tone={retryable ? "destructive" : "muted"}
      measure="none"
    >
      {denialText(outcome)}
    </Text>
  );
}

function denialText(outcome: Denied): ReactNode {
  const folder = outcome.folder ?? "";
  const address = <AddressText address={outcome.address ?? ""} />;
  const mailAccounts = <MailAccountsLink />;
  switch (outcome.denial) {
    case "mail-gone":
      return t({
        en: "The mail is no longer in {folder}, so it stays where it is now.",
        zh: "这封邮件已经不在“{folder}”里了，所以留在现在的位置。",
      }).replace("{folder}", folder);
    case "folder-gone":
      return t({
        en: "The folder {folder} no longer exists.",
        zh: "文件夹“{folder}”已经不存在了。",
      }).replace("{folder}", folder);
    case "folder-not-empty":
      return t({
        en: "{folder} holds mail now, so it stays.",
        zh: "“{folder}”里现在有邮件，所以保留它。",
      }).replace("{folder}", folder);
    case "folder-has-folders":
      return t({
        en: "{folder} holds other folders now, so it stays.",
        zh: "“{folder}”里现在有其他文件夹，所以保留它。",
      }).replace("{folder}", folder);
    case "folder-exists":
      return t({
        en: "A folder named {folder} exists already.",
        zh: "已经有名为“{folder}”的文件夹了。",
      }).replace("{folder}", folder);
    case "event-gone":
      return t({
        en: "The event is no longer in your calendar.",
        zh: "这个日程已经不在日历里了。",
      });
    case "event-changed":
      return t({
        en: "The event has changed in your calendar since, so it stays as it is.",
        zh: "这个日程之后在日历里改过，所以保持现状。",
      });
    case "todo-gone":
      return t({
        en: "That to-do has been deleted.",
        zh: "这个待办已经删除了。",
      });
    case "todo-changed":
      return t({
        en: "That to-do has changed since, so it stays as it is.",
        zh: "这个待办之后改过，所以保持现状。",
      });
    case "todo-closed":
      return t({
        en: "That to-do is closed now, so it stays as it is.",
        zh: "这个待办已经关闭了，所以保持现状。",
      });
    case "account-gone":
      return t({
        en: "That mail account is no longer connected.",
        zh: "这个邮箱账户已经断开连接了。",
      });
    case "login-refused":
      return fillTemplate(
        t({
          en: "Could not log in to {address}, so nothing changed. {cause} Connect it again in {mailAccounts}, then undo.",
          zh: "无法登录 {address}，所以没有改动。{cause}请在{mailAccounts}中重新连接后再撤销。",
        }),
        {
          address,
          mailAccounts,
          cause: <ReconnectCause code={outcome.code} />,
        },
      );
    case "login-failed":
      return fillTemplate(
        t({
          en: "Could not log in to {address}, so nothing changed. Try again later.",
          zh: "暂时登录不了 {address}，所以没有改动。请稍后再试。",
        }),
        { address },
      );
    case "failed":
      return outcome.address
        ? fillTemplate(
            t({
              en: "The server of {address} did not complete the undo. Try again later.",
              zh: "{address} 的服务器没有完成操作，请稍后再试。",
            }),
            { address },
          )
        : t({
            en: "The mail or calendar server did not complete the undo. Try again later.",
            zh: "邮件或日历服务器没有完成操作，请稍后再试。",
          });
  }
}

interface UndoState {
  confirm: string | undefined;
  asking: boolean;
  busy: boolean;
  denied: Denied[];
  undone: number;
  failed: boolean;
  run: () => void;
  setAsking: (asking: boolean) => void;
}

const UndoContext = createContext<UndoState | null>(null);

function useUndo() {
  const undo = use(UndoContext);
  if (!undo) throw new Error("UndoButton and UndoStatus need an UndoScope");
  return undo;
}

/**
 * Holds the state of one undo, for some actions or a whole run. `UndoButton`
 * starts it, and `UndoStatus` shows what could not be undone and why, so that
 * the two can sit in different columns of a row. When `confirm` is set, such
 * as for a whole run, the user confirms first. When the undo is done, the page
 * refreshes.
 */
export function UndoScope({
  target,
  confirm,
  children,
}: {
  target: { actionIds: string[] } | { runId: string };
  /** Asked before a larger undo, such as a whole run. */
  confirm?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();
  const [denied, setDenied] = useState<Denied[]>([]);
  const [undone, setUndone] = useState(0);
  const [failed, setFailed] = useState(false);

  function run() {
    setAsking(false);
    setBusy(true);
    setFailed(false);
    assistantFetch("/api/activity/undo", {
      method: "POST",
      body: JSON.stringify(target),
    })
      .then(async (response) => {
        const { outcomes } = (await response.json()) as {
          outcomes: UndoOutcome[];
        };
        setDenied(outcomes.filter((outcome) => !outcome.undone));
        setUndone(outcomes.filter((outcome) => outcome.undone).length);
        startTransition(() => {
          router.refresh();
        });
      })
      .catch(() => {
        setFailed(true);
      })
      .finally(() => {
        setBusy(false);
      });
  }

  return (
    <UndoContext
      value={{
        confirm,
        asking,
        busy,
        denied,
        undone,
        failed,
        run,
        setAsking,
      }}
    >
      {children}
    </UndoContext>
  );
}

/**
 * The Undo button of the nearest `UndoScope`. A "Can’t undo" badge replaces it
 * when every denial is final.
 */
export function UndoButton({
  label,
  compact = false,
  describedBy,
}: {
  label: string;
  /** Show only the icon below `md`, so the row's text gets the width. */
  compact?: boolean;
  /** The id of the text that says what the undo takes back. */
  describedBy?: string;
}) {
  const { confirm, asking, busy, denied, run, setAsking } = useUndo();
  const stuck =
    denied.length > 0 &&
    denied.every((outcome) => !RETRYABLE.has(outcome.denial));
  return (
    <div css={[typeRole.body, styles.buttons]}>
      {stuck ? (
        <UndoStateBadge>
          {t({ en: "Can’t undo", zh: "无法撤销" })}
        </UndoStateBadge>
      ) : asking ? (
        <>
          <Button size="sm" look="outline" onClick={run}>
            {confirm}
          </Button>
          <Button
            size="sm"
            look="ghost"
            onClick={() => {
              setAsking(false);
            }}
          >
            {t({ en: "Keep", zh: "保留" })}
          </Button>
        </>
      ) : (
        <Button
          size="sm"
          look="ghost"
          loading={busy}
          icon={<UndoGlyph />}
          hideLabelOnMobile={compact}
          aria-describedby={describedBy}
          onClick={() => {
            if (confirm) setAsking(true);
            else run();
          }}
        >
          {label}
        </Button>
      )}
    </div>
  );
}

/**
 * Shows what the undo of the nearest `UndoScope` could not do, and why, under
 * the text of its row. It is empty until the undo answers.
 */
export function UndoStatus({ css }: { css?: StyleProp }) {
  const { denied, undone, failed } = useUndo();
  const distinct = [
    ...new Map(
      denied.map((outcome) => [
        `${outcome.denial}:${outcome.folder ?? ""}:${outcome.address ?? ""}`,
        outcome,
      ]),
    ),
  ];
  return (
    <div role="status" css={[stack.text, styles.status, css]}>
      {denied.length > 0 && undone > 0 ? (
        <Text as="p" look="bodySmall" tone="muted" measure="none">
          {t({
            en: "Undid {done} of {all}.",
            zh: "撤销了 {all} 项中的 {done} 项。",
          })
            .replace("{done}", String(undone))
            .replace("{all}", String(undone + denied.length))}
        </Text>
      ) : null}
      {distinct.map(([key, outcome]) => (
        <DenialText key={key} outcome={outcome} />
      ))}
      {failed ? (
        <Text as="p" look="bodySmall" tone="destructive" measure="none">
          {t({
            en: "That did not go through. Try again.",
            zh: "没有成功，请重试。",
          })}
        </Text>
      ) : null}
    </div>
  );
}

const styles = stylex.create({
  buttons: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: rhythm.inline,
    whiteSpace: "nowrap",
    marginBlock: `calc((1lh - ${controlHeight.sm}) / 2)`,
  },
  status: {
    marginBlockStart: { default: 0, ":not(:empty)": rhythm.inline },
  },
  stateBadge: {
    marginInlineEnd: controlSize._2,
  },
});
