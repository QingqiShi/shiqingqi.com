import { BookOpenTextIcon } from "@phosphor-icons/react/dist/ssr/BookOpenText";
import { TextAlignLeftIcon } from "@phosphor-icons/react/dist/ssr/TextAlignLeft";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/ssr/UsersThree";
import { WrenchIcon } from "@phosphor-icons/react/dist/ssr/Wrench";
import * as stylex from "@stylexjs/stylex";
import type { Label } from "@tuja/agent-harness/types";
import { valueOf } from "@tuja/agent-harness/value-of";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { Link } from "@tuja/next-links/link";
import { color } from "@tuja/ui/color.stylex";
import { cardSurface } from "@tuja/ui/components/card.stylex";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { controlSize, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import { agentPath } from "./agent-path.ts";
import { isFirstPartyAgent } from "./agents-of.ts";
import { modelName } from "./model-name.ts";
import type { OpenedAgent } from "./open-agent.ts";
import { PART_NAMES, type PartPage } from "./part-names.ts";
import { RemoveAgent } from "./remove-agent.tsx";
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

function Tile({
  href,
  icon,
  name,
  count,
}: {
  href: string;
  icon: ReactNode;
  name: string;
  count: string;
}) {
  return (
    <Link
      href={href}
      {...stylex.props(
        cardSurface.base,
        cardSurface.interactive,
        stack.item,
        styles.tile,
      )}
    >
      <span aria-hidden css={styles.icon}>
        {icon}
      </span>
      <span>
        <Text as="span" look="label" css={styles.line}>
          {name}
        </Text>
        <Text as="span" look="bodySmall" tone="muted" css={styles.line}>
          {count}
        </Text>
      </span>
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

/** An agent on one screen: its model, and under it each kind of part that it has, with how many. */
export function AgentOverview({ agent, values, locale }: OpenedAgent) {
  const { model, effort, prompt, tools, skills, subagents } = agent;
  const counts = {
    prompt: prompt.length,
    tools: tools.reduce((sum, group) => sum + group.tools.length, 0),
    skills: skills.length,
    subagents: subagents.length,
  };
  const parts = (["prompt", "tools", "skills", "subagents"] as const).filter(
    (part) => counts[part] > 0,
  );
  const hrefOf = (part: PartPage) =>
    getLocalePath(agentPath(agent.id, part), locale);
  return (
    <>
      <PageHeader
        size="sm"
        title={agent.name[locale]}
        description={agent.purpose?.[locale]}
      />
      <div>
        <Link
          href={hrefOf("model")}
          {...stylex.props(
            cardSurface.base,
            cardSurface.interactive,
            styles.model,
          )}
        >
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
        </Link>
        <Wires isSplit={parts.length > 1} />
        <div css={[styles.tiles, parts.length === 1 ? styles.oneTile : null]}>
          {parts.map((part) => {
            const Icon = ICONS[part];
            return (
              <Tile
                key={part}
                href={hrefOf(part)}
                icon={<Icon weight="bold" />}
                name={PART_NAMES[part][locale]}
                count={`${String(counts[part])}${UNITS[part][locale]}`}
              />
            );
          })}
        </div>
      </div>
      {isFirstPartyAgent(agent.id) ? null : <RemoveAgent agentId={agent.id} />}
    </>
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
