"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import type { Meeting } from "../types.ts";

/** Where a meeting stands. */
export function MeetingStatusBadge({ status }: { status: Meeting["status"] }) {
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
    case "abandoned":
      return (
        <Badge size="sm" intent="neutral">
          {t({ en: "Not finished", zh: "未开完" })}
        </Badge>
      );
  }
}
