"use client";

import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { useState } from "react";

/**
 * A dismissible callout that can be brought back, so the close button can be
 * tried more than once. Every `t()` call runs at the top of render, so the
 * conditional return below never changes the order of hook calls.
 */
export function CalloutDismissSpecimen() {
  const [dismissed, setDismissed] = useState(false);
  const title = t({ en: "Storage almost full", zh: "存储空间即将用满" });
  const body = t({
    en: "You're using 92% of your plan's space. Free up room or upgrade before uploads start failing.",
    zh: "你已使用套餐 92% 的空间。请在上传开始失败前清理空间或升级套餐。",
  });
  const dismissLabel = t({ en: "Dismiss", zh: "关闭" });
  const restoreLabel = t({ en: "Restore callout", zh: "恢复提示框" });

  return dismissed ? (
    <Button
      onClick={() => {
        setDismissed(false);
      }}
    >
      {restoreLabel}
    </Button>
  ) : (
    <Callout
      intent="warning"
      title={title}
      onDismiss={() => {
        setDismissed(true);
      }}
      dismissLabel={dismissLabel}
    >
      {body}
    </Callout>
  );
}
