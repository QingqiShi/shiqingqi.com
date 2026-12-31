"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/ssr/Check";
import { ApiError } from "@tuja/auth-ui/api-error";
import { fetchJson } from "@tuja/auth-ui/fetch-json";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { PageHeader } from "@tuja/ui/components/page-header";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { useState, useTransition } from "react";

/** The key that a coding agent asked for, and the button that lets it open the account. */
export function ApproveKey({
  id,
  app,
  projectId,
  ending,
  email,
  agents,
}: {
  id: string;
  app: string;
  projectId: string;
  ending: string;
  email: string;
  /** The names of the agents that an earlier key of the same app registered. */
  agents: readonly string[];
}) {
  const [isBusy, startApproval] = useTransition();
  const [isApproved, setIsApproved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const failures: Partial<Record<string, string>> = {
    too_many_keys: t({
      en: "Your account has the most keys that it can have. Remove one on the page “Connect an app”, then try again.",
      zh: "你账号里的 key 已经满了。请先在「接入 app」页删掉一个，再试一次。",
    }),
    no_such_request: t({
      en: "This link no longer works. Ask your coding agent for a new one.",
      zh: "这个链接已经失效。请让编程助手给你一个新的。",
    }),
    other_account: t({
      en: "You are now signed in to another account. Load this page again.",
      zh: "你现在登录的是另一个账号。请重新加载这个页面。",
    }),
  };
  const unknownFailure = t({
    en: "That did not work. Nothing has changed. Try again.",
    zh: "没有成功，什么都没变。请重试。",
  });

  function approve() {
    setFailure(null);
    startApproval(async () => {
      try {
        await fetchJson("/api/keys/approve", {
          method: "POST",
          body: JSON.stringify({ projectId, id }),
        });
        setIsApproved(true);
      } catch (error) {
        setFailure(error instanceof ApiError ? error.code : "request_failed");
      }
    });
  }

  if (isApproved) {
    return (
      <PageHeader
        title={t({ en: "“{app}” is connected", zh: "「{app}」已接入" }).replace(
          "{app}",
          () => app,
        )}
        description={t({
          en: "You have nothing more to do. Your agents show up on this site when the app registers them, which it does when it is deployed.",
          zh: "你要做的都做完了。app 部署时会登记智能体，之后就能在这里看到它们。",
        })}
      />
    );
  }
  return (
    <div css={stack.group}>
      <PageHeader
        title={t({ en: "Connect “{app}”?", zh: "接入「{app}」？" }).replace(
          "{app}",
          () => app,
        )}
        description={t({
          en: "The app can then register, read and delete its own agents in your account. It cannot reach the agents of your other apps.",
          zh: "同意后，这个 app 能在你的账号里登记、读取和删除它自己的智能体，碰不到你其他 app 的。",
        })}
      />
      <List>
        <ListRow wrap value={email}>
          {t({ en: "Your account", zh: "你的账号" })}
        </ListRow>
        <ListRow value={`…${ending}`}>
          {t({ en: "The key ends in", zh: "key 的结尾" })}
        </ListRow>
        {agents.length === 0 ? null : (
          <ListRow wrap detail={agents.join(t({ en: ", ", zh: "、" }))}>
            {t({
              en: "Agents that it gets, because their app has the same name",
              zh: "它会接管这些智能体，因为登记它们的 app 同名",
            })}
          </ListRow>
        )}
      </List>
      <Callout intent="warning">
        {t({
          en: "Approve only when your own coding agent gave you this link and named the same ending. If someone else sent it to you, close this page.",
          zh: "只有当这个链接是你自己的编程助手给的，而且它说的结尾也一样时，才点同意。如果是别人发给你的，直接关掉这个页面。",
        })}
      </Callout>
      {failure === null ? null : (
        <Callout intent="destructive">
          {failures[failure] ?? unknownFailure}
        </Callout>
      )}
      <div>
        <Button
          look="primary"
          icon={<CheckIcon weight="bold" />}
          loading={isBusy}
          onClick={approve}
        >
          {t({ en: "Approve", zh: "同意接入" })}
        </Button>
      </div>
    </div>
  );
}
