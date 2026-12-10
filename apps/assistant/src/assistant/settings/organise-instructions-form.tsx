"use client";

import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { Textarea } from "@tuja/ui/components/textarea";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { assistantFetch } from "../http/assistant-fetch.ts";
import { ORGANISE_INSTRUCTIONS_MAX_CHARS } from "../organise/organise-instructions-max-chars.ts";

/** The organise instructions: the user's instructions on where mail goes, for the model that picks a folder. */
export function OrganiseInstructionsForm({ initial }: { initial: string }) {
  const router = useRouter();
  const [instructions, setInstructions] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"saved" | "failed" | null>(null);

  return (
    <form
      css={stack.item}
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        assistantFetch("/api/settings/organise-instructions", {
          method: "PUT",
          body: JSON.stringify({ instructions }),
        })
          .then(() => {
            setNotice("saved");
            router.refresh();
          })
          .catch(() => {
            setNotice("failed");
          })
          .finally(() => {
            setBusy(false);
          });
      }}
    >
      <Textarea
        label={t({ en: "Your instructions", zh: "你的指令" })}
        description={t({
          en: "Tell the assistant where mail goes, for example: “Bank and card mail goes to Finance.” Your instructions come before its own judgement.",
          zh: "告诉助手邮件该放到哪里，例如：“银行和信用卡邮件放进‘财务’。”你的指令优先于它自己的判断。",
        })}
        rows={4}
        autoGrow
        maxLength={ORGANISE_INSTRUCTIONS_MAX_CHARS}
        value={instructions}
        onChange={(event) => {
          setInstructions(event.target.value);
          setNotice(null);
        }}
      />
      {notice === "saved" ? (
        <Callout intent="success" role="status">
          {t({ en: "Instructions saved.", zh: "指令已保存。" })}
        </Callout>
      ) : null}
      {notice === "failed" ? (
        <Callout intent="destructive" role="alert">
          {t({
            en: "The instructions were not saved. Try again.",
            zh: "指令没有保存成功，请重试。",
          })}
        </Callout>
      ) : null}
      <div>
        <Button type="submit" look="primary" loading={busy}>
          {t({ en: "Save instructions", zh: "保存指令" })}
        </Button>
      </div>
    </form>
  );
}
