"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import type { useLocale } from "@tuja/i18n/use-locale";
import { color } from "@tuja/ui/color.stylex";
import { Badge } from "@tuja/ui/components/badge";
import { Button } from "@tuja/ui/components/button";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Spinner } from "@tuja/ui/components/spinner";
import { Text } from "@tuja/ui/components/text";
import { TextSwap } from "@tuja/ui/components/text-swap";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { quietSurface } from "@tuja/ui/primitives/quiet-surface.stylex";
import { buttonReset } from "@tuja/ui/primitives/reset.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import type { RowComponentProps } from "react-window";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import { TeamText, TeamTextSwap } from "#src/translation/team-text.tsx";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import { isEmptyBody } from "../message-log/empty-body.ts";
import type { PromptPart } from "../runner/transcript-entry.ts";
import type { AgentLook } from "./agent-looks.ts";
import { AgentPortrait } from "./agent-sprite.tsx";
import { MarkdownText } from "./markdown-text.tsx";
import { RowBox } from "./row-list.tsx";
import { displayTime } from "./session-label.ts";
import {
  inputSummary,
  subagentOf,
  type StartedSubagent,
  type TranscriptRow,
} from "./transcript-rows.ts";
import { useSubagentKind } from "./use-agent-label.ts";

/** The most characters of a text that its row shows before it folds. */
const WHOLE = 600;
/** The most lines of a tool's result shown before "show all". */
const RESULT_LINES = 40;

const styles = stylex.create({
  cell: { paddingInline: space._3, paddingBlockEnd: rhythm.tight },
  turn: {
    display: "flex",
    alignItems: "center",
    gap: rhythm.tight,
    paddingBlockStart: rhythm.item,
    "::before": {
      content: "''",
      flexGrow: 1,
      blockSize: 1,
      backgroundColor: color.border,
    },
    "::after": {
      content: "''",
      flexGrow: 1,
      blockSize: 1,
      backgroundColor: color.border,
    },
  },
  row: { display: "flex", alignItems: "flex-start", gap: rhythm.tight },
  avatar: { inlineSize: "2rem", blockSize: "2rem", flexShrink: 0 },
  body: { minInlineSize: 0, flexGrow: 1, alignItems: "flex-start" },
  bubble: {
    textAlign: "start",
    maxInlineSize: "100%",
    paddingBlock: space._2,
    paddingInline: space._3,
  },
  own: { display: "flex", justifyContent: "flex-end" },
  ownBubble: {
    maxInlineSize: "88%",
    paddingBlock: space._2,
    paddingInline: space._3,
    backgroundColor: color.muted,
  },
  quiet: {
    paddingInlineStart: space._3,
    borderInlineStartWidth: 2,
    borderInlineStartStyle: "solid",
    borderInlineStartColor: color.border,
  },
  toggle: {
    display: "flex",
    alignItems: "center",
    gap: rhythm.tight,
    inlineSize: `calc(100% + 2 * ${space._2})`,
    minInlineSize: 0,
    textAlign: "start",
    paddingBlock: space._1,
    paddingInline: space._2,
    marginInline: `calc(-1 * ${space._2})`,
  },
  caret: { flexShrink: 0 },
  caretOpen: { rotate: "90deg" },
  grow: { minInlineSize: 0, flexGrow: 1 },
  name: { flexShrink: 0 },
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
  error: { color: color.destructiveText },
  detail: { paddingBlockStart: space._1 },
  subagent: { alignSelf: "flex-start" },
});

export interface RowProps {
  rows: readonly TranscriptRow[];
  agent: string;
  looks: ReadonlyMap<string, AgentLook>;
  nameOf: (agentId: string) => string;
  kindName: (kind: string) => string;
  locale: ReturnType<typeof useLocale>;
  open: ReadonlySet<string>;
  toggle: (id: string) => void;
  onSubagent: (subagent: StartedSubagent) => void;
}

export function rowKey(index: number, { rows }: RowProps) {
  return rows[index].id;
}

export function TranscriptRowView({
  ariaAttributes,
  style,
  index,
  ...props
}: RowComponentProps<RowProps>) {
  const row = props.rows[index];
  return (
    <RowBox ariaAttributes={ariaAttributes} style={style}>
      <div css={styles.cell}>
        <RowBody row={row} {...props} />
      </div>
    </RowBox>
  );
}

function RowBody({
  row,
  looks,
  nameOf,
  kindName,
  locale,
  open,
  toggle,
  onSubagent,
}: { row: TranscriptRow } & RowProps) {
  const isOpen = open.has(row.id);
  const flip = () => {
    toggle(row.id);
  };
  const time = displayTime(new Date(row.at), locale);
  switch (row.kind) {
    case "turn":
      return (
        <div css={styles.turn}>
          <Text as="span" look="caption" tone="muted">
            {(row.midTurn
              ? t({ en: "During the turn · {time}", zh: "工作中收到 · {time}" })
              : t({ en: "Turn · {time}", zh: "新一轮 · {time}" })
            ).replace("{time}", time)}
          </Text>
        </div>
      );
    case "part":
      return (
        <PartRow
          part={row.part}
          look={"agent" in row.part ? looks.get(row.part.agent) : undefined}
          nameOf={nameOf}
          kindName={kindName}
          isOpen={isOpen}
          flip={flip}
        />
      );
    case "text":
      return (
        <div css={styles.own}>
          <FlowBlock surface css={[corner.radius_3, styles.ownBubble]}>
            <TeamMarkdown>{row.text}</TeamMarkdown>
          </FlowBlock>
        </div>
      );
    case "thinking":
      return <ThinkingRow text={row.text} isOpen={isOpen} flip={flip} />;
    case "tool":
      return (
        <ToolRow
          use={row.use}
          result={row.result}
          isOpen={isOpen}
          flip={flip}
          isWhole={open.has(`${row.id}-whole`)}
          showWhole={() => {
            toggle(`${row.id}-whole`);
          }}
          onSubagent={onSubagent}
        />
      );
    case "system":
      return (
        <SystemRow
          label={row.label}
          text={row.text}
          isOpen={isOpen}
          flip={flip}
        />
      );
  }
}

/** A button that folds and unfolds what follows it, with a caret that turns. */
function Toggle({
  isOpen,
  flip,
  children,
}: {
  isOpen: boolean;
  flip: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      onClick={flip}
      css={[
        buttonReset.base,
        typeRole.caption,
        quietSurface.interactive,
        corner.radius_2,
        styles.toggle,
      ]}
    >
      <CaretRightIcon
        aria-hidden
        weight="bold"
        {...stylex.props(styles.caret, isOpen && styles.caretOpen)}
      />
      {children}
    </button>
  );
}

function FoldedText({
  text,
  translating = false,
  isOpen,
  flip,
}: {
  text: string;
  translating?: boolean;
  isOpen: boolean;
  flip: () => void;
}) {
  return (
    <div css={stack.tight}>
      <TextSwap text={text} pending={translating}>
        {(words) =>
          isOpen || words.length <= WHOLE ? (
            <MarkdownText>{words}</MarkdownText>
          ) : (
            <Text as="p" look="bodySmall" lines={6} measure="none">
              {words}
            </Text>
          )
        }
      </TextSwap>
      {text.length <= WHOLE ? null : (
        <Button size="sm" look="ghost" onClick={flip}>
          {isOpen
            ? t({ en: "Show less", zh: "收起" })
            : t({
                en: "Show all {n} characters",
                zh: "展开全部 {n} 字",
              }).replace("{n}", text.length.toLocaleString("en-GB"))}
        </Button>
      )}
    </div>
  );
}

function PartRow({
  part,
  look,
  nameOf,
  kindName,
  isOpen,
  flip,
}: {
  part: PromptPart;
  look: AgentLook | undefined;
  nameOf: (agentId: string) => string;
  kindName: (kind: string) => string;
  isOpen: boolean;
  flip: () => void;
}) {
  const fromProgram = t({ en: "From the system", zh: "系统发来" });
  if (
    part.kind === "private_message" ||
    part.kind === "report" ||
    part.kind === "said"
  ) {
    return (
      <ColleaguePart
        part={part}
        look={look}
        nameOf={nameOf}
        kindName={kindName}
        isOpen={isOpen}
        flip={flip}
      />
    );
  }
  return (
    <div css={[stack.text, styles.quiet]}>
      {part.kind === "note" ? (
        <Text as="span" look="caption" tone="muted">
          {fromProgram}
        </Text>
      ) : null}
      <Text as="div" look="bodySmall" tone="muted" measure="none">
        <FoldedText text={part.text} isOpen={isOpen} flip={flip} />
      </Text>
    </div>
  );
}

/** What a colleague wrote to the agent. */
function ColleaguePart({
  part,
  look,
  nameOf,
  kindName,
  isOpen,
  flip,
}: {
  part: Extract<PromptPart, { kind: "private_message" | "report" | "said" }>;
  look: AgentLook | undefined;
  nameOf: (agentId: string) => string;
  kindName: (kind: string) => string;
  isOpen: boolean;
  flip: () => void;
}) {
  const everyone = t({ en: "everyone", zh: "全体 agent" });
  const separator = t({ en: ", ", zh: "、" });
  const body = useTeamText(part.body, !isEmptyBody(part.body));
  const to = part.toEveryone ? everyone : part.to.map(nameOf).join(separator);
  return (
    <div css={styles.row}>
      <div css={styles.avatar} aria-hidden>
        {look === undefined ? null : (
          <svg viewBox="-1 -18 18 19" width="100%" height="100%">
            <AgentPortrait look={look} />
          </svg>
        )}
      </div>
      <div css={[stack.tight, styles.body]}>
        <Text as="span" look="caption" tone="muted">
          {`${nameOf(part.agent)} → ${to} · ${kindName(part.kind)}`}
        </Text>
        <FlowBlock surface css={[cardSurface.base, styles.bubble]}>
          <FoldedText {...body} isOpen={isOpen} flip={flip} />
        </FlowBlock>
      </div>
    </div>
  );
}

function ThinkingRow({
  text,
  isOpen,
  flip,
}: {
  text: string;
  isOpen: boolean;
  flip: () => void;
}) {
  const thought = t({ en: "Thought", zh: "思考" });
  const shown = useTeamText(text);
  if (text === "") {
    return (
      <Text as="p" look="caption" tone="muted">
        {t({ en: "Thought (not shown)", zh: "思考了（未显示内容）" })}
      </Text>
    );
  }
  return (
    <div css={stack.tight}>
      <Toggle isOpen={isOpen} flip={flip}>
        <Text as="span" look="caption" tone="muted" css={styles.grow}>
          {isOpen ? (
            thought
          ) : (
            <TeamTextSwap
              text={`${thought} · ${shown.text}`}
              translating={shown.translating}
              lines={1}
            />
          )}
        </Text>
      </Toggle>
      {isOpen ? (
        <div css={styles.quiet}>
          <Text as="div" look="bodySmall" tone="muted" measure="none">
            <TeamMarkdown>{text}</TeamMarkdown>
          </Text>
        </div>
      ) : null}
    </div>
  );
}

function prettyInput(input: unknown): string {
  if (typeof input === "object" && input !== null) {
    const values = Object.entries(input);
    if (values.length === 1 && typeof values[0][1] === "string") {
      return values[0][1];
    }
  }
  return JSON.stringify(input, null, 2);
}

function ToolRow({
  use,
  result,
  isOpen,
  flip,
  isWhole,
  showWhole,
  onSubagent,
}: {
  use: Extract<TranscriptRow, { kind: "tool" }>["use"];
  result: Extract<TranscriptRow, { kind: "tool" }>["result"];
  isOpen: boolean;
  flip: () => void;
  isWhole: boolean;
  showWhole: () => void;
  onSubagent: (subagent: StartedSubagent) => void;
}) {
  const subagentKind = useSubagentKind();
  const subagent = use === null ? null : subagentOf(use);
  const failed = result?.isError === true;
  const lines = result?.content.split("\n") ?? [];
  const cut = !isWhole && lines.length > RESULT_LINES;
  return (
    <div css={stack.tight}>
      <Toggle isOpen={isOpen} flip={flip}>
        <Text as="span" look="caption" weight="semibold" css={styles.name}>
          {subagent !== null
            ? subagentKind(subagent.type)
            : (use?.name ?? t({ en: "Tool result", zh: "工具结果" }))}
        </Text>
        <Text
          as="span"
          look="caption"
          tone="muted"
          lines={subagent === null ? 1 : undefined}
          css={styles.grow}
        >
          {subagent !== null ? (
            <TeamText lines={1}>{subagent.about}</TeamText>
          ) : use === null ? (
            ""
          ) : (
            inputSummary(use.input)
          )}
        </Text>
        {failed ? (
          <Badge intent="destructive" size="sm">
            {t({ en: "Error", zh: "出错" })}
          </Badge>
        ) : result === null ? (
          <Spinner size="sm" label={t({ en: "Running", zh: "运行中" })} />
        ) : null}
      </Toggle>
      {subagent === null ? null : (
        <Button
          size="sm"
          look="outline"
          css={styles.subagent}
          onClick={() => {
            onSubagent(subagent);
          }}
        >
          {t({ en: "Open its transcript", zh: "看它的完整记录" })}
        </Button>
      )}
      {isOpen ? (
        <div css={[stack.tight, styles.detail]}>
          {use === null ? null : (
            <>
              <Text as="span" look="caption" tone="muted">
                {t({ en: "Input", zh: "输入" })}
              </Text>
              <pre css={[typeRole.caption, corner.radius_2, styles.pre]}>
                {prettyInput(use.input)}
              </pre>
            </>
          )}
          <Text as="span" look="caption" tone="muted">
            {t({ en: "Result", zh: "结果" })}
          </Text>
          {result === null ? (
            <Text as="p" look="caption" tone="muted">
              {t({ en: "Nothing yet.", zh: "还没有结果。" })}
            </Text>
          ) : (
            <>
              <pre
                css={[
                  typeRole.caption,
                  corner.radius_2,
                  styles.pre,
                  failed && styles.error,
                ]}
              >
                {cut ? lines.slice(0, RESULT_LINES).join("\n") : result.content}
              </pre>
              {lines.length > RESULT_LINES ? (
                <Button size="sm" look="ghost" onClick={showWhole}>
                  {isWhole
                    ? t({ en: "Show less", zh: "收起" })
                    : t({
                        en: "Show all {n} lines",
                        zh: "展开全部 {n} 行",
                      }).replace("{n}", lines.length.toLocaleString("en-GB"))}
                </Button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function SystemRow({
  label,
  text,
  isOpen,
  flip,
}: {
  label: string;
  text: string;
  isOpen: boolean;
  flip: () => void;
}) {
  const names: Partial<Record<string, string>> = {
    compaction: t({ en: "Summary of the earlier work", zh: "之前工作的摘要" }),
    compact_boundary: t({ en: "Context compacted", zh: "上下文已压缩" }),
    interrupted: t({ en: "Interrupted", zh: "被打断" }),
    api_error: t({ en: "Model error", zh: "模型出错" }),
  };
  const name =
    names[label] ??
    t({ en: "Note from Claude Code", zh: "Claude Code 的提示" });
  return (
    <div css={stack.tight}>
      <Toggle isOpen={isOpen} flip={flip}>
        <Text as="span" look="caption" tone="muted" lines={1} css={styles.grow}>
          {isOpen ? name : `${name} · ${text}`}
        </Text>
      </Toggle>
      {isOpen ? (
        <pre css={[typeRole.caption, corner.radius_2, styles.pre]}>{text}</pre>
      ) : null}
    </div>
  );
}
