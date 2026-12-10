"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import {
  duration,
  easing,
  motionConstants,
} from "@tuja/ui/primitives/motion.stylex";
import { row } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { controlSize, rhythm } from "@tuja/ui/tokens.stylex";
import { useFinanceRuntime } from "../replica/use-finance-runtime.ts";
import { ReloadButton } from "./reload-button.tsx";
import { useSyncStatusSummary } from "./use-sync-status-summary.tsx";

/**
 * The sync status of the Replica against the server: synced, syncing,
 * offline with changes waiting, or a problem. A problem shows a retry button
 * once a retry can help, or a reload button when the server or another tab
 * runs newer code. `compact` shows only the icon, for the rail, and keeps
 * the text for assistive technology and as the hover title.
 */
export function SyncStatusIndicator({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { status, tone, label, icon, spinning } = useSyncStatusSummary();
  const { runtime } = useFinanceRuntime();

  if (compact) {
    return (
      <span
        css={[typeRole.caption, styles.root, toneStyles[tone]]}
        role="status"
        title={label}
      >
        <span css={[styles.icon, spinning && styles.spin]}>{icon}</span>
        <span css={a11y.srOnly}>{label}</span>
      </span>
    );
  }

  const downloadFailing =
    (status.problem === "server" || status.problem === "busy") &&
    status.failures >= RETRY_AFTER_FAILURES;
  const pushFailing =
    status.problem === null &&
    (status.pushProblem === "server" || status.pushProblem === "busy") &&
    status.pushFailures >= RETRY_AFTER_FAILURES;
  const canRetry =
    status.activity === "idle" && (downloadFailing || pushFailing);

  return (
    <span css={[row.tight, styles.wrap]}>
      <span
        css={[
          typeRole.caption,
          typeModifier.numeric,
          styles.root,
          toneStyles[tone],
        ]}
        role="status"
      >
        <span css={[styles.icon, spinning && styles.spin]}>{icon}</span>
        <span css={styles.label}>{label}</span>
      </span>
      {status.problem === "outdated" ? (
        <ReloadButton size="sm" look="ghost" />
      ) : canRetry ? (
        <Button
          size="sm"
          look="ghost"
          onClick={() => {
            runtime.retry();
          }}
        >
          {t({ en: "Try again", zh: "重试" })}
        </Button>
      ) : null}
    </span>
  );
}

const spinKeyframes = stylex.keyframes({
  to: { transform: "rotate(360deg)" },
});

const RETRY_AFTER_FAILURES = 2;

const styles = stylex.create({
  wrap: {
    minInlineSize: 0,
  },
  root: {
    display: "inline-flex",
    alignItems: "center",
    gap: rhythm.inline,
    minInlineSize: 0,
  },
  icon: {
    display: "inline-flex",
    flexShrink: 0,
    fontSize: controlSize._4,
  },
  spin: {
    animationName: {
      default: spinKeyframes,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: duration._1000,
    animationTimingFunction: easing.linear,
    animationIterationCount: "infinite",
  },
  label: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
});

const toneStyles = stylex.create({
  quiet: { color: color.mutedForeground },
  busy: { color: color.mutedForeground },
  waiting: { color: color.warningText },
  problem: { color: color.destructiveText },
});
