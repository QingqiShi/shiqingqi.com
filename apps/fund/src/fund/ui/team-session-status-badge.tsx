"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import type { TeamSession } from "../types.ts";

/** The status of a session. */
export function TeamSessionStatusBadge({
  status,
}: {
  status: TeamSession["status"];
}) {
  switch (status) {
    case "open":
      return (
        <Badge size="sm" intent="info">
          {t({ en: "In progress", zh: "进行中" })}
        </Badge>
      );
    case "interrupted":
      return (
        <Badge size="sm" intent="warning">
          {t({ en: "Interrupted", zh: "已中断" })}
        </Badge>
      );
    case "closed":
      return (
        <Badge size="sm" intent="success">
          {t({ en: "Closed", zh: "已结束" })}
        </Badge>
      );
  }
}
