"use client";

import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { Text } from "@tuja/ui/components/text";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import type { ReactNode } from "react";

/** The mark beside a field's name. It shows where the value came from, that the value needs a check, or that a save needs a value. */
export type LabelMark =
  | { type: "ai" }
  | { type: "lastTime" }
  /** `runnerUp` is the next best value, in the form the Member reads. */
  | { type: "unsure"; runnerUp?: string }
  | { type: "missing" };

/** A quiet badge when the AI or the Payee's last Transaction filled the value, a warning badge when the value needs a check, and an outlined badge when a save needs the value. */
export function MarkBadge({ mark }: { mark: LabelMark }) {
  const notSure = t({ en: "Not sure", zh: "不确定" });
  const or = t({ en: "or", zh: "或" });
  switch (mark.type) {
    case "ai":
      return (
        <Badge intent="neutral" size="sm">
          {t({ en: "AI", zh: "AI" })}
        </Badge>
      );
    case "lastTime":
      return (
        <Badge intent="neutral" size="sm">
          {t({ en: "From last time", zh: "沿用上次" })}
        </Badge>
      );
    case "unsure":
      return (
        <Badge intent="warning" size="sm">
          {mark.runnerUp === undefined
            ? notSure
            : `${notSure} · ${or} ${mark.runnerUp}`}
        </Badge>
      );
    case "missing":
      return (
        <Badge intent="default" size="sm">
          {t({ en: "Missing", zh: "缺少" })}
        </Badge>
      );
  }
}

interface FieldLabelProps {
  id?: string;
  mark?: LabelMark;
  children: ReactNode;
}

/** The name above an editor field, with a mark that shows where its value came from. */
export function FieldLabel({ id, mark, children }: FieldLabelProps) {
  return (
    <span css={cluster.tight}>
      <Text as="span" id={id} look="control" weight="semibold">
        {children}
      </Text>
      {mark ? <MarkBadge mark={mark} /> : null}
    </span>
  );
}
