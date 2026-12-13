import * as stylex from "@stylexjs/stylex";
import type { ComponentProps, ReactNode } from "react";
import { color } from "../color.stylex.ts";
import { Text } from "../content/text.tsx";
import { cluster, row, stack } from "../primitives/stack.stylex.ts";
import { typeRole } from "../primitives/type.stylex.ts";
import { border, space } from "../tokens.stylex.ts";
import type { StyleProp } from "../types.ts";
import { FlowBlock } from "./flow-block.tsx";
import { SectionHeading } from "./section-heading.tsx";

export type SectionLevel = 2 | 3 | 4 | 5 | 6;

export type SectionLook = "label" | "heading";

interface SectionProps extends Omit<
  ComponentProps<"section">,
  "title" | "children" | "className" | "style"
> {
  /**
   * The block's label. Rendered as a real heading, so keep it to a phrase.
   *
   * @zh 区块的标签。以真实的标题元素渲染，因此应保持为一个短语。
   */
  title: ReactNode;
  /**
   * A muted line under the label that says what the block holds. The label and
   * this line are lines of one item, so no gap separates them.
   *
   * @zh 标签下方说明区块内容的弱化文字。标签与这行文字属于同一项，因此二者之间没有间距。
   */
  description?: ReactNode;
  /**
   * Section body. Leave it out when the description says all there is.
   *
   * @zh 区块正文。若说明文字已经足够，可以省略。
   */
  children?: ReactNode;
  /**
   * Decorative icon before the label, rendered `aria-hidden`.
   *
   * @zh 标签前的装饰性图标，以 `aria-hidden` 渲染。
   */
  icon?: ReactNode;
  /**
   * Controls at the end of the heading row, such as a "see all" link or a filter.
   * Unlike `icon` these are real content, so they stay in the accessibility
   * tree and may be interactive. When the row is too narrow for the title and
   * the actions side by side, they move under the title and the description.
   *
   * @zh 置于标题行末尾的控件——例如「查看全部」链接、筛选器。与 `icon` 不同，这些是真实内容，因此会保留在无障碍树中并可交互。标题行宽度不足以让标题与操作并排时，操作移到标题和说明下方。
   */
  actions?: ReactNode;
  /**
   * Heading rank for the label. Defaults to `3`; set it to keep the document
   * outline honest when the section nests deeper or shallower than usual.
   *
   * @zh 标签的标题层级；当区块的嵌套层级比通常更深或更浅时，设置它以保持文档大纲的正确性。
   */
  level?: SectionLevel;
  /**
   * How the title reads. `"label"`, the default, is a quiet muted label for
   * wayfinding, such as a group of settings. `"heading"` is a real heading in
   * the `h3` type role, for a block that is a part of the page, such as the
   * day of a timeline, with the description under it.
   *
   * @default "label"
   * @zh 标题的呈现方式。默认的 `"label"` 是低调的弱化标签，用于导引，例如一组设置。`"heading"` 是 `h3` 字体角色的真实标题，用于构成页面一部分的区块，例如时间线中的某一天，说明文字位于其下方。
   */
  look?: SectionLook;
  /**
   * Rules the section off from what precedes it. Use it when sections follow
   * one another directly and the label alone isn't enough of a break.
   *
   * @zh 用分隔线将该区块与前面的内容分开。当多个区块紧密相连、仅凭标签不足以构成断点时使用。
   */
  divider?: boolean;
  /**
   * StyleX overrides merged over the root — composed last so a caller wins.
   *
   * @zh 合并在根元素之上的 StyleX 覆盖样式——最后合成，因此调用方总能获胜。
   */
  css?: StyleProp;
}

/**
 * A labelled block of content: a heading row — optional icon, the title,
 * optional trailing controls — above whatever it holds.
 * By default the title reads as muted small text on purpose (wayfinding, not
 * hierarchy) while staying a real heading; `look="heading"` makes it a
 * prominent title.
 */
export function Section({
  title,
  description,
  children,
  icon,
  actions,
  level = 3,
  look = "label",
  divider,
  css,
  ref,
  ...restProps
}: SectionProps) {
  const parts = lookParts[look];
  return (
    <FlowBlock
      {...restProps}
      as="section"
      ref={ref}
      css={[parts.block, divider === true && styles.divided, css]}
    >
      <div css={[cluster.tight, description ? styles.described : null]}>
        <div
          css={[
            row.tight,
            styles.heading,
            description ? [styles.described, styles.headingDescribed] : null,
          ]}
        >
          {/* Truthiness: `icon={cond && <X/>}` / `actions={cond && <Y/>}` then
              render no slot. `!= null` would keep an empty box and the gap. */}
          {icon ? (
            <span css={[parts.icon, styles.icon]} aria-hidden>
              {icon}
            </span>
          ) : null}
          <div css={[stack.text, styles.titles]}>
            <SectionHeading level={level} look={look}>
              {title}
            </SectionHeading>
            {description ? (
              <Text look="bodySmall" tone="muted">
                {description}
              </Text>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div css={[cluster.tight, styles.actions]}>{actions}</div>
        ) : null}
      </div>
      {children ? <div css={stack.item}>{children}</div> : null}
    </FlowBlock>
  );
}

// The gap under the title row, and the type role that sizes the icon.
const lookParts = {
  label: { block: stack.tight, icon: typeRole.label },
  heading: { block: stack.item, icon: typeRole.h3 },
} as const;

const styles = stylex.create({
  divided: {
    borderBlockStartWidth: border.size_1,
    borderBlockStartStyle: "solid",
    borderBlockStartColor: color.border,
    paddingBlockStart: space._5,
  },
  // The icon box takes the type role of the title, so the icon tracks the
  // label rather than whatever the section's contents happen to set. It is one
  // line tall, so it centres on the first line of the label.
  icon: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    inlineSize: "1em",
    blockSize: "1lh",
    color: color.mutedForeground,
  },
  // The description makes the text two lines, so the icon and the actions
  // align with the label at the top.
  described: {
    alignItems: "flex-start",
  },
  heading: {
    flexGrow: 1,
    flexShrink: 1,
    minInlineSize: 0,
  },
  // A description wraps at any width, so the title and the description keep
  // room for a few words a line. Where the actions do not fit beside that, they
  // move under the description instead of squeezing it.
  headingDescribed: {
    flexBasis: "14rem",
  },
  titles: {
    minInlineSize: 0,
  },
  actions: {
    flexShrink: 0,
    maxInlineSize: "100%",
  },
});
