import { BookOpenTextIcon } from "@phosphor-icons/react/dist/ssr/BookOpenText";
import { TextAlignLeftIcon } from "@phosphor-icons/react/dist/ssr/TextAlignLeft";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/ssr/UsersThree";
import { WrenchIcon } from "@phosphor-icons/react/dist/ssr/Wrench";
import * as stylex from "@stylexjs/stylex";
import type { Label } from "@tuja/agent-harness/types";
import { valueOf } from "@tuja/agent-harness/value-of";
import { t } from "@tuja/i18n";
import { Link } from "@tuja/next-links/link";
import { color } from "@tuja/ui/color.stylex";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { controlSize, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { StyleProp } from "@tuja/ui/types";
import type { ReactNode } from "react";
import { modelName } from "./model-name.ts";
import type { OpenedAgent } from "./open-agent.ts";
import { PART_NAMES, type PartPage } from "./part-names.ts";
import { settingLabel } from "./setting-label.ts";

const ICONS = {
  prompt: TextAlignLeftIcon,
  tools: WrenchIcon,
  skills: BookOpenTextIcon,
  subagents: UsersThreeIcon,
} satisfies Partial<Record<PartPage, unknown>>;

const ITEMS: Label = { en: "", zh: " 个" };

const UNITS = {
  prompt: { en: " sections", zh: " 段" },
  tools: ITEMS,
  skills: ITEMS,
  subagents: ITEMS,
} satisfies Partial<Record<PartPage, Label>>;

/** A box of the map: a link to its page, or only a picture of it without `href`. */
function Box({
  href,
  css,
  children,
}: {
  href: string | undefined;
  css: StyleProp;
  children: ReactNode;
}) {
  return href === undefined ? (
    <div css={[cardSurface.base, css]}>{children}</div>
  ) : (
    <Link
      href={href}
      {...stylex.props(cardSurface.base, cardSurface.interactive, css)}
    >
      {children}
    </Link>
  );
}

/** The lines from the model to the parts under it: two columns of them, or one part alone. */
function Wires({ isSplit }: { isSplit: boolean }) {
  return (
    <svg
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      aria-hidden
      css={styles.wires}
    >
      <path
        d={isSplit ? "M50 0V12M25 24V12H75V24" : "M50 0V24"}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** The model of an agent, and under it each kind of part that it has, with how many. */
export function AgentMap({
  agent: { model, effort, prompt, tools, skills, subagents },
  values,
  locale,
  hrefOf,
}: Pick<OpenedAgent, "agent" | "values" | "locale"> & {
  /** Without it, the map is a picture and opens nothing. */
  hrefOf?: (part: PartPage) => string;
}) {
  const counts = {
    prompt: prompt.length,
    tools: tools.reduce((sum, group) => sum + group.tools.length, 0),
    skills: skills.length,
    subagents: subagents.length,
  };
  const parts = (["prompt", "tools", "skills", "subagents"] as const).filter(
    (part) => counts[part] > 0,
  );
  return (
    <div>
      <Box href={hrefOf?.("model")} css={styles.model}>
        <Text as="span" look="label">
          {modelName(
            model.options.length === 1
              ? model.options[0]
              : valueOf(values, model.key),
          )}
        </Text>
        {effort ? (
          <Text as="span" look="bodySmall" tone="muted">
            {t({ en: "Effort: ", zh: "思考强度：" })}
            {settingLabel(effort.key, valueOf(values, effort.key))?.[locale]}
          </Text>
        ) : null}
      </Box>
      <Wires isSplit={parts.length > 1} />
      <div css={[styles.tiles, parts.length === 1 ? styles.oneTile : null]}>
        {parts.map((part) => {
          const Icon = ICONS[part];
          return (
            <Box
              key={part}
              href={hrefOf?.(part)}
              css={[stack.item, styles.tile]}
            >
              <span aria-hidden css={styles.icon}>
                <Icon weight="bold" />
              </span>
              <span>
                <Text as="span" look="label" css={styles.line}>
                  {PART_NAMES[part][locale]}
                </Text>
                <Text as="span" look="bodySmall" tone="muted" css={styles.line}>
                  {`${String(counts[part])}${UNITS[part][locale]}`}
                </Text>
              </span>
            </Box>
          );
        })}
      </div>
    </div>
  );
}

const styles = stylex.create({
  model: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    marginInline: "auto",
    maxInlineSize: "16rem",
    paddingBlock: space._3,
    paddingInline: space._4,
    color: color.cardForeground,
    textDecoration: "none",
  },
  wires: {
    display: "block",
    inlineSize: "100%",
    blockSize: space._6,
    fill: "none",
    stroke: color.input,
    strokeWidth: 1.5,
  },
  tiles: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: rhythm.item,
  },
  oneTile: {
    gridTemplateColumns: "minmax(0, 16rem)",
    justifyContent: "center",
  },
  tile: {
    padding: space._4,
    color: color.cardForeground,
    textDecoration: "none",
  },
  icon: {
    display: "block",
    fontSize: controlSize._6,
    lineHeight: 0,
  },
  line: {
    display: "block",
  },
});
