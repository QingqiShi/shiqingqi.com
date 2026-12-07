import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import type { RunStatus } from "../agent/status-of.ts";
import type { AgentTask } from "../db/schema.ts";

/** The name of a run's task, as Activity and the run's page call it. */
export function TaskName({ task }: { task: AgentTask }) {
  switch (task) {
    case "report":
      return t({ en: "Morning report", zh: "晨报" });
    case "report-preview":
      return t({ en: "Morning report preview", zh: "晨报预览" });
    case "organise":
      return t({ en: "Inbox tidy", zh: "整理收件箱" });
  }
}

/** A run's status, when it is not a plain `done`. */
export function StatusBadge({ status }: { status: RunStatus }) {
  switch (status) {
    case "failed":
      return (
        <Badge size="sm" intent="destructive">
          {t({ en: "Failed", zh: "失败" })}
        </Badge>
      );
    case "interrupted":
      return (
        <Badge size="sm" intent="warning">
          {t({ en: "Interrupted", zh: "中断" })}
        </Badge>
      );
    case "stopped":
      return (
        <Badge size="sm" intent="neutral">
          {t({ en: "Ran out of time", zh: "时间用完" })}
        </Badge>
      );
    case "running":
      return (
        <Badge size="sm" intent="info">
          {t({ en: "Running", zh: "运行中" })}
        </Badge>
      );
    case "done":
      return null;
  }
}

export function RunCutOff() {
  return t({
    en: "The run was cut off before it finished.",
    zh: "这次运行没有完成就被中断了。",
  });
}
