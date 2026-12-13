"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import type { TeamSession } from "../types.ts";

/** The status of a session that has not finished. A finished session shows no status. */
export function TeamSessionStatusBadge({
  status,
}: {
  status: Exclude<TeamSession["status"], "closed">;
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
  }
}
