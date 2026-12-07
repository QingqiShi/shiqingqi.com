import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import { Callout } from "@tuja/ui/components/callout";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Heading } from "@tuja/ui/components/heading";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { font } from "@tuja/ui/tokens.stylex";
import { Anchor } from "#src/links/anchor.tsx";
import {
  RunCutOff,
  StatusBadge,
  TaskName,
} from "../activity-page/task-name.tsx";
import type { AgentUsage } from "../agent/types.ts";
import { formatTimeInZone } from "../report-page/format-day.ts";
import { fillTemplate } from "../shell/fill-template.tsx";
import type { DateLocale } from "../shell/write-date.ts";
import type { RunDetail } from "./read-run.ts";
import { RunSteps } from "./run-steps.tsx";

interface Place {
  today: string;
  timeZone: string;
  locale: SupportedLocale;
  dateLocale: DateLocale;
}

function Duration({ ms }: { ms: number }) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes === 0
    ? fillTemplate(t({ en: "{s} s", zh: "{s} 秒" }), { s: seconds })
    : fillTemplate(t({ en: "{m} min {s} s", zh: "{m} 分 {s} 秒" }), {
        m: minutes,
        s: seconds % 60,
      });
}

/** The tokens of each model of the run, the main agent's first. */
function Tokens({
  usage,
  modelId,
  dateLocale,
}: {
  usage: AgentUsage;
  modelId: string;
  dateLocale: DateLocale;
}) {
  const number = new Intl.NumberFormat(dateLocale.tag);
  const models = Object.entries(usage).toSorted(
    ([a], [b]) => Number(b === modelId) - Number(a === modelId),
  );
  const tokensIn = t({ en: "{count} tokens in", zh: "输入 {count} 词元" });
  const fromCache = t({
    en: "{count} from the cache",
    zh: "其中 {count} 来自缓存",
  });
  const tokensOut = t({ en: "{count} out", zh: "输出 {count}" });
  if (models.length === 0) return null;
  return (
    <div css={stack.text}>
      {models.map(([model, tokens]) => (
        <Text key={model} as="p" look="caption" tone="muted" numeric>
          <MetaLine
            facts={[
              <span key="model" css={styles.mono}>
                {model}
              </span>,
              fillTemplate(tokensIn, {
                count: number.format(tokens.inputTokens),
              }),
              tokens.cacheReadTokens > 0 &&
                fillTemplate(fromCache, {
                  count: number.format(tokens.cacheReadTokens),
                }),
              fillTemplate(tokensOut, {
                count: number.format(tokens.outputTokens),
              }),
            ]}
          />
        </Text>
      ))}
    </div>
  );
}

function RunNotice({ run }: { run: RunDetail }) {
  switch (run.status) {
    case "failed":
      return (
        <Callout
          intent="destructive"
          title={t({ en: "It stopped on an error", zh: "因出错而停止" })}
        >
          {run.errorMessage ? (
            <Text as="span" verbatim css={styles.plain}>
              {run.errorMessage}
            </Text>
          ) : (
            t({ en: "No message was kept.", zh: "没有保存错误信息。" })
          )}
        </Callout>
      );
    case "interrupted":
      return (
        <Callout intent="warning">
          <RunCutOff />
        </Callout>
      );
    case "stopped":
      return (
        <Callout intent="neutral">
          {t({
            en: "It reached its step or time limit before it finished.",
            zh: "它在完成前用完了步数或时间。",
          })}
        </Callout>
      );
    case "running":
    case "done":
      return null;
  }
}

/**
 * The page of one agent run: its head, what it was told, and its steps,
 * which come in while it runs. Every text that a model or a tool wrote is
 * plain text, because it can come from mail.
 */
export function RunPageView({ run, place }: { run: RunDetail; place: Place }) {
  const changes =
    run.actions === 1
      ? t({ en: "See its change", zh: "查看它做的更改" })
      : fillTemplate(
          t({
            en: "See its {count} changes",
            zh: "查看它做的 {count} 项更改",
          }),
          { count: run.actions },
        );
  // `before` is the first instant after the run's start, so Activity starts with this run.
  const changesHref = `${getLocalePath("/activity", place.locale)}?before=${encodeURIComponent(
    new Date(run.startedAt.getTime() + 1).toISOString(),
  )}`;
  return (
    <div css={stack.group}>
      <div css={stack.item}>
        <PageHeader
          eyebrow={formatTimeInZone(run.startedAt.toISOString(), {
            today: place.today,
            timeZone: place.timeZone,
            locale: place.dateLocale,
          })}
          title={<TaskName task={run.task} />}
          actions={<StatusBadge status={run.status} />}
          description={
            <MetaLine
              facts={[
                run.endedAt ? (
                  <Duration
                    key="duration"
                    ms={run.endedAt.getTime() - run.startedAt.getTime()}
                  />
                ) : null,
                run.status === "running"
                  ? null
                  : run.steps.length === 1
                    ? t({ en: "1 step", zh: "1 步" })
                    : fillTemplate(
                        t({ en: "{count} steps", zh: "{count} 步" }),
                        {
                          count: run.steps.length,
                        },
                      ),
                run.usage ? null : (
                  <span key="model" css={styles.mono}>
                    {run.modelId}
                  </span>
                ),
              ]}
            />
          }
        />
        {run.usage ? (
          <Tokens
            usage={run.usage}
            modelId={run.modelId}
            dateLocale={place.dateLocale}
          />
        ) : null}
        <RunNotice run={run} />
        {run.actions > 0 ? (
          <Text as="p" look="bodySmall">
            <Anchor href={changesHref}>{changes}</Anchor>
          </Text>
        ) : null}
      </div>
      {run.prompt === null ? null : (
        <Disclosure
          look="card"
          summary={t({ en: "What it was told", zh: "它收到的任务" })}
        >
          <Text
            as="p"
            look="bodySmall"
            measure="none"
            verbatim
            css={styles.plain}
          >
            {run.prompt}
          </Text>
        </Disclosure>
      )}
      <FlowBlock as="section" css={stack.tight}>
        <Heading level={2}>{t({ en: "Steps", zh: "步骤" })}</Heading>
        <RunSteps
          runId={run.id}
          status={run.status}
          steps={run.steps}
          progress={run.progress}
          finalText={run.finalText}
        />
      </FlowBlock>
    </div>
  );
}

const styles = stylex.create({
  plain: {
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
  mono: {
    fontFamily: font.familyMono,
  },
});
