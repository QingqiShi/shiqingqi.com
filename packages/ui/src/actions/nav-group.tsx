"use client";

import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import * as stylex from "@stylexjs/stylex";
import { use, useId, useRef, useState, type ReactNode } from "react";
import { pointer } from "../breakpoints.stylex.ts";
import { color } from "../color.stylex.ts";
import { useBinding } from "../motion/use-binding.ts";
import { useFlowPanel } from "../motion/use-flow-panel.ts";
import { a11y } from "../primitives/a11y.stylex.ts";
import { corner } from "../primitives/corner.stylex.ts";
import { quietSurface } from "../primitives/quiet-surface.stylex.ts";
import { buttonReset } from "../primitives/reset.stylex.ts";
import { stack } from "../primitives/stack.stylex.ts";
import { typeRole } from "../primitives/type.stylex.ts";
import { FlowBlock } from "../surfaces/flow-block.tsx";
import { border, controlSize, font, rhythm, space } from "../tokens.stylex.ts";
import type { StyleProp } from "../types.ts";
import { NAV_ROW } from "./create-nav-list-motion.ts";
import { NavIcon, NavListContext, navListStyles } from "./nav-list-context.tsx";
import { navListQueries, navListTokens } from "./nav-list.stylex.ts";

interface NavGroupProps {
  /**
   * The group's name. It names the group for a screen reader too. A group in
   * a `NavList` shows it as a quiet section label above its rows. A group in
   * another group shows it as a row that opens and closes the group. Without
   * a label, the group only sets its rows apart from the next group.
   *
   * @zh 分组的名称，同时为读屏软件命名该分组。直接位于 `NavList` 中的分组将其显示为行上方的低调分区标签；位于另一分组中的分组将其显示为一行，用于展开和收起该分组。没有名称时，分组只把其各行与下一组分开。
   */
  label?: ReactNode;
  /**
   * An icon at the start of the row of a group in a group, in the muted
   * colour. A group in a `NavList` does not show it.
   *
   * @zh 位于另一分组中的分组，其行首的图标，以弱化颜色显示。直接位于 `NavList` 中的分组不显示它。
   */
  icon?: ReactNode;
  /**
   * Marks the group in a group that holds the page being read. Such a group
   * is open on the first render, and it opens when it becomes current. Other
   * groups start closed.
   *
   * @zh 标记包含当前页面的嵌套分组。这样的分组在首次渲染时即为展开状态，并在变为当前分组时展开。其他分组初始为收起状态。
   */
  current?: boolean;
  /**
   * The rows: each a `NavLink`, or a `NavGroup` one level down.
   *
   * @zh 各行：每行是一个 `NavLink`，或下一级的 `NavGroup`。
   */
  children: ReactNode;
  /**
   * StyleX styles merged over the group's own.
   *
   * @zh 合并到分组自身样式之上的 StyleX 样式。
   */
  css?: StyleProp;
}

/**
 * Rows in a `NavList` that belong together. A group can nest one level.
 *
 * A group directly in the list is a section. Its label is a quiet caption on
 * the text edge, right above its first row. A group inside another group is a
 * row as tall as a link, with a chevron at its end. A press on the row opens
 * or closes the group: the group's rows grow open from the row on a spring,
 * the rows below follow a moment later, and the chevron turns on the same
 * spring. While the group is closed and holds the current page, the list's
 * marker sits on its row. The rows of an open group are indented under a
 * guide line. The line runs below the centre of the icon, or below the start
 * of the text when there is no icon.
 *
 * The structure sets every space in a `NavList`. Rows touch, because each row
 * pads its own fill. Sections, and a link after a section, are `rhythm.item`
 * apart.
 */
export function NavGroup({
  label,
  icon,
  current = false,
  children,
  css,
}: NavGroupProps) {
  const parent = use(NavListContext);
  const labelId = useId();
  const context = { ...parent, nested: true };

  if (label == null) {
    return (
      <FlowBlock as="li" css={[navListStyles.row, css]}>
        <NavListContext value={context}>
          <ul css={[stack.rows, styles.list]}>{children}</ul>
        </NavListContext>
      </FlowBlock>
    );
  }

  if (!parent.nested) {
    return (
      <FlowBlock as="li" css={[navListStyles.row, css]}>
        <div role="group" aria-labelledby={labelId}>
          <span
            id={labelId}
            css={[typeRole.caption, navListStyles.rowInset, styles.section]}
          >
            {label}
          </span>
          <NavListContext value={context}>
            <ul css={[stack.rows, styles.list]}>{children}</ul>
          </NavListContext>
        </div>
      </FlowBlock>
    );
  }

  return (
    <OpeningGroup label={label} icon={icon} current={current} css={css}>
      {children}
    </OpeningGroup>
  );
}

/**
 * A group inside another group. Its rows grow open from its row on the
 * spring, and the rows below follow them, with no layout during the motion.
 * The chevron turns on the same spring. A press while the rows are moving
 * turns them around from where they are. Under reduced motion, the rows fade
 * in and out in place.
 */
function OpeningGroup({
  label,
  icon,
  current,
  children,
  css,
}: Omit<NavGroupProps, "current"> & { current: boolean }) {
  const parent = use(NavListContext);
  const labelId = useId();
  const rowsId = useId();
  const [isOpen, setIsOpen] = useState(current);
  const [wasCurrent, setWasCurrent] = useState(current);
  if (current !== wasCurrent) {
    setWasCurrent(current);
    if (current) setIsOpen(true);
  }
  const { motion } = parent;
  const movesId = useId();
  const { panel, contentRef, progress } = useFlowPanel<HTMLUListElement>(
    isOpen,
    {
      onAim: (flow, open) => {
        if (flow === null) motion?.refresh();
        else {
          motion?.moveWithRows(
            movesId,
            (read) => flow.readTarget(!open, read),
            (row) => flow.restRate(row),
          );
        }
      },
      onEnd: () => {
        motion?.endMove(movesId);
      },
    },
  );
  const chevronRef = useRef<HTMLSpanElement>(null);
  useBinding(chevronRef, progress, {
    pose: (at) => ({ rotate: `${(at * 90).toFixed(2)}deg` }),
    reducedPose: () => ({}),
    rest: "clear",
  });

  return (
    <FlowBlock as="li" css={[navListStyles.row, css]}>
      <button
        type="button"
        id={labelId}
        aria-expanded={isOpen}
        aria-controls={rowsId}
        {...{ [NAV_ROW]: "" }}
        onClick={() => {
          setIsOpen((open) => !open);
        }}
        css={[
          typeRole.label,
          buttonReset.base,
          a11y.touchRow,
          corner.radius_2,
          quietSurface.interactive,
          navListStyles.rowInset,
          navListStyles.rowControl,
          styles.toggle,
        ]}
      >
        {icon === undefined ? null : <NavIcon>{icon}</NavIcon>}
        <span css={styles.toggleLabel}>{label}</span>
        <span
          ref={chevronRef}
          css={[
            navListStyles.icon,
            styles.chevron,
            isOpen && styles.chevronOpen,
          ]}
        >
          <CaretRightIcon weight="bold" />
        </span>
      </button>
      <div {...panel}>
        <NavListContext value={{ ...parent, nested: true }}>
          <ul
            ref={contentRef}
            id={rowsId}
            aria-labelledby={labelId}
            css={[
              stack.rows,
              styles.list,
              styles.nested,
              icon === undefined ? styles.underText : styles.underIcon,
            ]}
          >
            {children}
          </ul>
        </NavListContext>
      </div>
    </FlowBlock>
  );
}

const styles = stylex.create({
  list: {
    [navListTokens.step]: 0,
  },
  // Under a coarse pointer a row is taller than its text, so the label
  // takes no space below it there.
  section: {
    display: "block",
    paddingBlockStart: { default: 0, [navListQueries.sidebarPage]: space._3 },
    paddingBlockEnd: {
      default: rhythm.inline,
      [pointer.coarse]: 0,
      [navListQueries.sidebarPage]: space._1,
    },
    fontWeight: font.weight_5,
    color: color.mutedForeground,
  },
  toggle: {
    inlineSize: "100%",
  },
  toggleLabel: {
    flexGrow: 1,
    minInlineSize: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  chevron: {
    fontSize: controlSize._3,
  },
  chevronOpen: {
    rotate: "90deg",
  },
  // With an icon, the rows of the group start after the icon, so their text
  // starts where the text of the group's row starts, and the guide line is
  // below the centre of the icon. Without one, the line is below the start
  // of the text.
  nested: {
    position: "relative",
    "::before": {
      content: '""',
      position: "absolute",
      insetBlock: 0,
      inlineSize: border.size_1,
      backgroundColor: color.border,
    },
  },
  underIcon: {
    paddingInlineStart: `calc(${controlSize._4} + ${rhythm.tight})`,
    "::before": {
      insetInlineStart: `calc(${navListTokens.rowInset} + (${controlSize._4} - ${border.size_1}) / 2)`,
    },
  },
  underText: {
    paddingInlineStart: `calc(${navListTokens.rowInset} + ${rhythm.tight})`,
    "::before": {
      insetInlineStart: navListTokens.rowInset,
    },
  },
});
