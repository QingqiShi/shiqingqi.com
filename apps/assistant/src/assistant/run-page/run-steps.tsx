"use client";

import { BrainIcon } from "@phosphor-icons/react/dist/ssr/Brain";
import { WrenchIcon } from "@phosphor-icons/react/dist/ssr/Wrench";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Badge } from "@tuja/ui/components/badge";
import { Button } from "@tuja/ui/components/button";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Spinner } from "@tuja/ui/components/spinner";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { flex, shrink } from "@tuja/ui/primitives/flex.stylex";
import { row, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, rhythm, space } from "@tuja/ui/tokens.stylex";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { AgentRunProgress } from "../agent/agent-activity.ts";
import type { RunStatus } from "../agent/status-of.ts";
import type { AgentStepRecord } from "../agent/types.ts";
import { ActivitySentence } from "../home-page/activity-sentence.tsx";
import { assistantFetch } from "../http/assistant-fetch.ts";
import { startPolling } from "../http/start-polling.ts";
import { fillTemplate } from "../shell/fill-template.tsx";
import type { RunUpdate } from "./read-run.ts";
import { prettyValue, stepRows, type StepRow } from "./step-rows.ts";

const POLL_MS = 3000;
/** The most characters of the model's text shown before it folds. */
const TEXT_WHOLE = 1200;
/** The most lines and characters of a tool's value shown before "show all", which a value only a little longer does not need. */
const VALUE_LINES = 40;
const VALUE_CHARS = 4000;
const FOLD_OVER = 1.25;

interface LiveRun {
  status: RunStatus;
  steps: AgentStepRecord[];
  progress: AgentRunProgress | null;
}

async function readUpdate(
  path: string,
  signal: AbortSignal,
): Promise<RunUpdate | null> {
  try {
    const response = await assistantFetch(path, { cache: "no-store", signal });
    return (await response.json()) as RunUpdate;
  } catch {
    return null;
  }
}

function sameProgress(
  a: AgentRunProgress | null,
  b: AgentRunProgress | null,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The run as the server rendered it, and while it runs, the steps that end
 * after: it polls for the steps it lacks, and at the run's end refreshes the
 * page, whose head then has the run's tokens, changes and last words.
 */
function useLiveRun(runId: string, seed: LiveRun): LiveRun {
  const router = useRouter();
  const [live, setLive] = useState(seed);
  if (
    seed.steps.length > live.steps.length ||
    (live.status === "running" && seed.status !== "running")
  ) {
    setLive(seed);
  }
  const running = live.status === "running";
  const from = live.steps.length;

  useEffect(() => {
    if (!running) return;
    return startPolling({
      read: (signal) =>
        readUpdate(`/api/activity/runs/${runId}?from=${String(from)}`, signal),
      then: (update) => {
        if (!update) return POLL_MS;
        setLive((previous) => {
          const steps =
            update.steps.length > 0 && from === previous.steps.length
              ? [...previous.steps, ...update.steps]
              : previous.steps;
          return steps === previous.steps &&
            update.status === previous.status &&
            sameProgress(update.progress, previous.progress)
            ? previous
            : { status: update.status, steps, progress: update.progress };
        });
        if (update.status === "running") return POLL_MS;
        router.refresh();
        return null;
      },
      firstDelayMs: POLL_MS,
    });
  }, [runId, running, from, router]);

  return live;
}

/** A Disclosure whose panel mounts on its first opening, so that a long run does not hold every value in the page. */
function LazyDisclosure({
  summary,
  openSummary = summary,
  icon,
  trailing,
  children,
}: {
  summary: ReactNode;
  /** The summary while open, when the panel shows what the summary previews. */
  openSummary?: ReactNode;
  icon: ReactNode;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState<boolean | null>(null);
  return (
    <Disclosure
      summary={open ? openSummary : summary}
      icon={icon}
      trailing={trailing}
      open={open === true}
      onOpenChange={setOpen}
    >
      {open === null ? null : children}
    </Disclosure>
  );
}

/** Text that a model or a tool wrote, as plain text: it can come from mail, so it never becomes a link or an image. */
function Plain({
  text,
  lines,
  muted,
}: {
  text: string;
  lines?: number;
  muted?: boolean;
}) {
  return (
    <Text
      as="p"
      look="bodySmall"
      tone={muted ? "muted" : undefined}
      measure="none"
      verbatim
      lines={lines}
      css={styles.plain}
    >
      {text}
    </Text>
  );
}

function ShowAll({
  whole,
  flip,
  label,
}: {
  whole: boolean;
  flip: () => void;
  label: ReactNode;
}) {
  return (
    <div>
      <Button size="sm" look="ghost" onClick={flip}>
        {whole ? t({ en: "Show less", zh: "收起" }) : label}
      </Button>
    </div>
  );
}

function ModelText({ text }: { text: string }) {
  const [whole, setWhole] = useState(false);
  if (text.length <= TEXT_WHOLE) return <Plain text={text} />;
  return (
    <div css={stack.tight}>
      <Plain text={text} lines={whole ? undefined : 8} />
      <ShowAll
        whole={whole}
        flip={() => {
          setWhole(!whole);
        }}
        label={fillTemplate(
          t({
            en: "Show all {count} characters",
            zh: "展开全部 {count} 字",
          }),
          { count: text.length },
        )}
      />
    </div>
  );
}

/** A stored tool input or result, pretty-printed, cut to its first lines until the owner asks for all. */
function Value({ stored, error }: { stored: string; error?: boolean }) {
  const [whole, setWhole] = useState(false);
  const text = prettyValue(stored);
  const lines = text.split("\n");
  const manyLines = lines.length > VALUE_LINES * FOLD_OVER;
  const long = manyLines || text.length > VALUE_CHARS * FOLD_OVER;
  const shown = whole
    ? text
    : lines.slice(0, VALUE_LINES).join("\n").slice(0, VALUE_CHARS);
  return (
    <div css={stack.tight}>
      <pre
        css={[
          typeRole.caption,
          corner.radius_2,
          styles.pre,
          error && styles.error,
        ]}
      >
        {long && !whole ? `${shown}\n…` : shown}
      </pre>
      {long ? (
        <ShowAll
          whole={whole}
          flip={() => {
            setWhole(!whole);
          }}
          label={
            manyLines
              ? fillTemplate(
                  t({
                    en: "Show all {count} lines",
                    zh: "展开全部 {count} 行",
                  }),
                  { count: lines.length },
                )
              : fillTemplate(
                  t({
                    en: "Show all {count} characters",
                    zh: "展开全部 {count} 字",
                  }),
                  { count: text.length },
                )
          }
        />
      ) : null}
    </div>
  );
}

function ToolName({ tool }: { tool: string }) {
  if (tool === "tool_search") {
    return t({ en: "Looked for a tool", zh: "查找了工具" });
  }
  return <span css={styles.mono}>{tool}</span>;
}

function ToolRow({ row }: { row: Extract<StepRow, { kind: "tool" }> }) {
  const { call, result, error } = row;
  const failed = error !== null;
  const tool = call?.tool ?? result?.tool ?? "";
  const activity = call?.activity;
  return (
    <LazyDisclosure
      icon={<WrenchIcon weight="regular" />}
      summary={
        error === null ? (
          <Text as="span" look="bodySmall" verbatim>
            {activity && activity.kind !== "other" ? (
              <ActivitySentence activity={activity} ended />
            ) : (
              <ToolName tool={tool} />
            )}
          </Text>
        ) : (
          <Text as="span" look="bodySmall" verbatim lines={2}>
            <ToolName tool={tool} />
            {` · ${error}`}
          </Text>
        )
      }
      trailing={
        failed ? (
          <Badge intent="destructive" size="sm">
            {t({ en: "Error", zh: "出错" })}
          </Badge>
        ) : null
      }
    >
      <div css={[stack.tight, styles.panel]}>
        <Text as="p" look="caption" tone="muted">
          {t({ en: "Tool", zh: "工具" })} <span css={styles.mono}>{tool}</span>
        </Text>
        {call ? (
          <>
            <Text as="p" look="caption" tone="muted">
              {t({ en: "Input", zh: "输入" })}
            </Text>
            <Value stored={call.input} />
          </>
        ) : null}
        <Text as="p" look="caption" tone="muted">
          {t({ en: "Result", zh: "结果" })}
        </Text>
        {result ? (
          <Value stored={result.output} error={failed} />
        ) : (
          <Text as="p" look="caption" tone="muted">
            {t({ en: "No result was kept.", zh: "没有保存结果。" })}
          </Text>
        )}
      </div>
    </LazyDisclosure>
  );
}

function ThinkingRow({ text }: { text: string }) {
  const thought = t({ en: "Thought", zh: "思考" });
  return (
    <LazyDisclosure
      icon={<BrainIcon weight="regular" />}
      openSummary={
        <Text as="span" look="bodySmall" tone="muted">
          {thought}
        </Text>
      }
      summary={
        <Text as="span" look="bodySmall" tone="muted" verbatim lines={1}>
          {`${thought} · ${text}`}
        </Text>
      }
    >
      <div css={[styles.panel, styles.thought]}>
        <Plain text={text} muted />
      </div>
    </LazyDisclosure>
  );
}

function StepLine({ index }: { index: number }) {
  return (
    <FlowBlock css={[row.tight, styles.stepLine]}>
      <Text as="span" look="caption" tone="muted" numeric css={shrink._0}>
        {fillTemplate(t({ en: "Step {n}", zh: "第 {n} 步" }), {
          n: index + 1,
        })}
      </Text>
      <span css={styles.rule} aria-hidden />
    </FlowBlock>
  );
}

function RowView({ row }: { row: StepRow }) {
  switch (row.kind) {
    case "step":
      return <StepLine index={row.index} />;
    case "thinking":
      return <ThinkingRow text={row.text} />;
    case "text":
      return (
        <FlowBlock>
          <ModelText text={row.text} />
        </FlowBlock>
      );
    case "tool":
      return <ToolRow row={row} />;
  }
}

function NowRow({
  children,
  verbatim,
}: {
  children: ReactNode;
  verbatim?: boolean;
}) {
  return (
    <div css={[row.inline, styles.now]}>
      <span css={[typeRole.bodySmall, flex.row, shrink._0]}>
        <Spinner size="inline" tone="primary" aria-hidden />
      </span>
      <Text look="bodySmall" verbatim={verbatim}>
        {children}
      </Text>
    </div>
  );
}

function NowLine({ progress }: { progress: AgentRunProgress | null }) {
  const inFlight = progress?.inFlight ?? [];
  return (
    <FlowBlock role="status" css={stack.tight}>
      <Text as="p" look="caption" tone="muted">
        {t({ en: "Now", zh: "现在" })}
      </Text>
      {inFlight.length === 0 ? (
        <NowRow>
          {t({
            en: "Thinking about the next step",
            zh: "正在考虑下一步",
          })}
        </NowRow>
      ) : (
        inFlight.map((activity, index) => (
          <NowRow key={index} verbatim>
            <ActivitySentence activity={activity} ended={false} />
          </NowRow>
        ))
      )}
    </FlowBlock>
  );
}

/**
 * A run's steps in order, as plain text: what the model thought, folded to
 * one line; what it wrote; and each tool call in words, which opens on its
 * input and result. While the run goes on, the steps come in as they end,
 * with what it does now below them.
 */
export function RunSteps({
  runId,
  status,
  steps,
  progress,
  finalText,
}: LiveRun & { runId: string; finalText: string | null }) {
  const live = useLiveRun(runId, { status, steps, progress });
  const running = live.status === "running";
  const rows = stepRows(live.steps);
  const saidAtEnd =
    finalText !== null &&
    !live.steps.some((step) => step.text?.trim() === finalText.trim())
      ? finalText
      : null;
  return (
    <div css={stack.tight}>
      {live.steps.length === 0 ? (
        <FlowBlock>
          <Text as="p" look="bodySmall" tone="muted">
            {running
              ? t({
                  en: "No step has ended yet.",
                  zh: "还没有完成的步骤。",
                })
              : t({
                  en: "No steps were kept for this run: it ended before its first step did, or it ran before steps were kept as they ended.",
                  zh: "这次运行没有保存步骤：它在第一步完成前就结束了，或者它运行时还不会在每步完成时保存步骤。",
                })}
          </Text>
        </FlowBlock>
      ) : null}
      {rows.map((stepRow) => (
        <RowView key={stepRow.id} row={stepRow} />
      ))}
      {running ? <NowLine progress={live.progress} /> : null}
      {saidAtEnd === null ? null : (
        <FlowBlock css={stack.tight}>
          <Text as="p" look="caption" tone="muted">
            {t({ en: "What it said at the end", zh: "最后说的话" })}
          </Text>
          <ModelText text={saidAtEnd} />
        </FlowBlock>
      )}
    </div>
  );
}

const styles = stylex.create({
  plain: {
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
  pre: {
    margin: 0,
    fontFamily: font.familyMono,
    paddingBlock: space._2,
    paddingInline: space._3,
    backgroundColor: color.muted,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    maxInlineSize: "100%",
  },
  error: {
    color: color.destructiveText,
  },
  mono: {
    fontFamily: font.familyMono,
  },
  panel: {
    paddingBlockStart: space._1,
    paddingInlineStart: `calc(1em + ${space._2})`,
  },
  thought: {
    borderInlineStartWidth: border.size_2,
    borderInlineStartStyle: "solid",
    borderInlineStartColor: color.border,
    paddingInlineStart: space._3,
    marginInlineStart: `calc(0.5em - 1px)`,
  },
  stepLine: {
    paddingBlockStart: rhythm.tight,
  },
  rule: {
    flexGrow: 1,
    borderBlockStartWidth: border.size_1,
    borderBlockStartStyle: "solid",
    borderBlockStartColor: color.border,
  },
  now: {
    alignItems: "baseline",
  },
});
