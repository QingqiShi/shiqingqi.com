"use client";

import { CalendarBlankIcon } from "@phosphor-icons/react/dist/ssr/CalendarBlank";
import { PlayIcon } from "@phosphor-icons/react/dist/ssr/Play";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import type { SupportedLocale } from "@tuja/i18n/types";
import { useLocale } from "@tuja/i18n/use-locale";
import { Button } from "@tuja/ui/components/button";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import type { ReactNode } from "react";
import type { TeamStart } from "../team-start/types.ts";
import { officeStage } from "./office-stage.stylex.ts";
import { displayTime, sessionLabel } from "./session-label.ts";
import { useUserSave } from "./use-user-save.ts";

const styles = stylex.create({
  // Two buttons share the width of a phone. The second goes to its own line
  // where the labels do not fit side by side.
  action: {
    display: "grid",
    minInlineSize: "max-content",
    flexGrow: { default: 1, [officeStage.framed]: 0 },
    flexBasis: { default: 0, [officeStage.framed]: "auto" },
  },
});

/** A key for the start control. The key changes each time the request changes state, so React mounts the control again, with no save in progress. */
function teamStartKey(start: TeamStart): string {
  return start.state === "none"
    ? "none"
    : `${start.state}:${start.at.toISOString()}`;
}

function clockTime(at: Date, locale: SupportedLocale): string {
  const time = displayTime(at, locale);
  return locale === "zh" ? `美东时间 ${time}` : `${time} ET`;
}

/**
 * What the manager's page says about the user's latest start request, and the button
 * that starts the team or withdraws the request. `resume` is true when the
 * latest team session was interrupted and is not the former team's, so that a
 * start resumes it.
 */
function useTeamStart(
  start: TeamStart,
  resume: boolean,
): { note: string | null; error: string | null; button: ReactNode } {
  const locale = useLocale();
  const { save, saving, error } = useUserSave<"start" | "cancel">(
    () => undefined,
  );
  const startButton = (
    <Button
      look="primary"
      icon={<PlayIcon weight="bold" />}
      loading={saving === "start"}
      disabled={saving !== null}
      onClick={() => {
        save("start", "/api/team-start");
      }}
    >
      {resume
        ? t({ en: "Resume work", zh: "接着工作" })
        : t({ en: "Start work", zh: "开工" })}
    </Button>
  );
  switch (start.state) {
    case "none":
      return { note: null, error, button: startButton };
    case "pending":
      return {
        note: t({
          en: "Requested at {time}. Your computer starts the team once it picks up the request, so it must be on and awake. The request lapses after 15 minutes.",
          zh: "{time} 发出了开工请求。电脑接到请求后团队才会开工，所以电脑要开着、没有睡着。15 分钟内没被接到，请求就作废。",
        }).replace("{time}", clockTime(start.at, locale)),
        error,
        button: (
          <Button
            look="outline"
            loading={saving === "cancel"}
            disabled={saving !== null}
            onClick={() => {
              save("cancel", "/api/team-start/cancel");
            }}
          >
            {t({ en: "Cancel the request", zh: "取消请求" })}
          </Button>
        ),
      };
    case "claimed":
      return {
        note: t({
          en: "Your computer picked up the request at {time}. The team is starting.",
          zh: "电脑在 {time} 接到了请求，团队正在开工。",
        }).replace("{time}", clockTime(start.at, locale)),
        error,
        button: null,
      };
    case "stalled":
      return {
        note: t({
          en: "Your computer picked up the request at {when}, but no session has begun since. The log on your computer says why.",
          zh: "电脑在 {when} 接到了请求，但之后没有开始工作。原因见电脑上的日志。",
        }).replace("{when}", sessionLabel({ openedAt: start.at }, locale)),
        error,
        button: startButton,
      };
    case "expired":
      return {
        note: t({
          en: "No computer picked up the request made {when}, so it lapsed after 15 minutes.",
          zh: "{when} 发出的开工请求 15 分钟内没有电脑接到，已经作废。",
        }).replace("{when}", sessionLabel({ openedAt: start.at }, locale)),
        error,
        button: startButton,
      };
  }
}

/** The page's first button with the one that goes beside it, of one width on a phone. */
export function ActionRow({
  first,
  second,
}: {
  first: ReactNode;
  second: ReactNode;
}) {
  return (
    <FlowBlock css={cluster.tight}>
      {first === null ? null : <div css={styles.action}>{first}</div>}
      <div css={styles.action}>{second}</div>
    </FlowBlock>
  );
}

/**
 * While no session runs: the button that starts the team, with `children`
 * beside it, and over them what became of the latest start request.
 */
export function TeamStartActions({
  start,
  resume,
  children,
}: {
  start: TeamStart;
  resume: boolean;
  children: ReactNode;
}) {
  return (
    <StartActions key={teamStartKey(start)} start={start} resume={resume}>
      {children}
    </StartActions>
  );
}

function StartActions({
  start,
  resume,
  children,
}: {
  start: TeamStart;
  resume: boolean;
  children: ReactNode;
}) {
  const { note, error, button } = useTeamStart(start, resume);
  return (
    <div css={stack.item}>
      {note === null ? null : (
        <Text as="p" look="bodySmall" measure="none">
          {note}
        </Text>
      )}
      {error === null ? null : (
        <Text as="p" look="bodySmall" tone="destructive" measure="none">
          {error}
        </Text>
      )}
      <ActionRow first={button} second={children} />
    </div>
  );
}

/** The team area before the team's first session, with the start control and `children` beside it. */
export function TeamStartEmptyState({
  start,
  children,
}: {
  start: TeamStart;
  children: ReactNode;
}) {
  return (
    <StartEmptyState key={teamStartKey(start)} start={start}>
      {children}
    </StartEmptyState>
  );
}

function StartEmptyState({
  start,
  children,
}: {
  start: TeamStart;
  children: ReactNode;
}) {
  const { note, error, button } = useTeamStart(start, false);
  return (
    <EmptyState
      icon={<CalendarBlankIcon weight="bold" />}
      title={t({
        en: "The team has not started yet",
        zh: "团队还没有开过工",
      })}
      description={
        error === null ? (
          (note ??
          t({
            en: "The team works on your computer. While your computer is on and awake, the button below starts it.",
            zh: "团队在你的电脑上工作。电脑开着、没有睡着时，点下面的按钮就能让它开工。",
          }))
        ) : (
          <Text as="span" look="bodySmall" tone="destructive">
            {error}
          </Text>
        )
      }
      action={<ActionRow first={button} second={children} />}
    />
  );
}
