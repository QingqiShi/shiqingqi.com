import { SuitcaseIcon } from "@phosphor-icons/react/dist/ssr/Suitcase";
import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { FlowBlock } from "@tuja/ui/components/flow-block";
import { Text } from "@tuja/ui/components/text";
import { fill } from "@tuja/ui/primitives/layout.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen } from "#src/design-system/specimen.tsx";
import { UsageSnippet } from "#src/design-system/usage-snippet.tsx";
import { DisclosureHeadlessSpecimen } from "./disclosure-specimens.tsx";

export function DisclosureSections() {
  return (
    <>
      <SpecimenSection label={t({ en: "Looks", zh: "外观" })}>
        <div css={stack.item}>
          <Specimen caption="plain">
            <Disclosure
              summary={t({ en: "Packing list", zh: "行李清单" })}
              css={fill.inline}
            >
              <Text look="bodySmall" tone="muted">
                {t({
                  en: "Passport, EU driving licence, and the rental confirmation printed out.",
                  zh: "护照、欧盟驾照，以及打印好的租车确认单。",
                })}
              </Text>
            </Disclosure>
          </Specimen>
          <Specimen caption="card">
            <Disclosure
              look="card"
              summary={t({ en: "Packing list", zh: "行李清单" })}
              css={fill.inline}
            >
              <Text look="bodySmall" tone="muted">
                {t({
                  en: "Passport, EU driving licence, and the rental confirmation printed out.",
                  zh: "护照、欧盟驾照，以及打印好的租车确认单。",
                })}
              </Text>
            </Disclosure>
          </Specimen>
          <Specimen caption="inline">
            <Disclosure
              look="inline"
              summary={t({ en: "3 documents", zh: "3 份文件" })}
              css={fill.inline}
            >
              <Text look="bodySmall" tone="muted">
                {t({
                  en: "Passport, EU driving licence, and the rental confirmation printed out.",
                  zh: "护照、欧盟驾照，以及打印好的租车确认单。",
                })}
              </Text>
            </Disclosure>
          </Specimen>
        </div>
        <FlowBlock data-prose>
          <Text look="bodySmall" tone="muted">
            {t({
              en: "Plain has no chrome, for a disclosure inside a surface that something else already draws. Card wraps both parts in the shared bordered surface and separates the panel from the header with a line. In both, the header is the whole row and the caret ends it. Inline keeps the caret right after the label, for a small expander inside a row whose far end holds something else; its panel still takes the full width.",
              zh: "简洁样式不带外框，适用于外层已有表面的场景。卡片样式将标题与面板一同包进共享的描边表面，并用分隔线将面板与标题分开。这两种样式的标题都占满整行，箭头位于行尾。行内样式让箭头紧跟标签，适用于行内的小型展开控件，而该行末端另有他用；它的面板仍占满整个宽度。",
            })}
          </Text>
        </FlowBlock>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Slots", zh: "插槽" })}>
        <Specimen caption="icon + trailing">
          <Disclosure
            look="card"
            defaultOpen
            icon={<SuitcaseIcon weight="bold" />}
            trailing={<Badge intent="neutral">2/5</Badge>}
            summary={t({ en: "Packing list", zh: "行李清单" })}
            css={fill.inline}
          >
            <Text look="bodySmall" tone="muted">
              {t({
                en: "Passport, EU driving licence, and the rental confirmation printed out.",
                zh: "护照、欧盟驾照，以及打印好的租车确认单。",
              })}
            </Text>
          </Disclosure>
        </Specimen>
        <FlowBlock data-prose>
          <Text look="bodySmall" tone="muted">
            {t({
              en: "Both slots render inside the trigger, so neither may be interactive: use a count or a status badge, never a button. The icon is hidden from assistive technology but trailing is not, because a count is content. The trigger announces as “Packing list 2/5”. defaultOpen starts this one expanded.",
              zh: "两个插槽都渲染在触发器内部，因此都不能是可交互元素——只能是计数或状态标记，绝不能是按钮。图标对辅助技术隐藏，但 trailing 不隐藏：计数属于内容，触发器会被朗读为「Packing list 2/5」。defaultOpen 让该示例默认展开。",
            })}
          </Text>
        </FlowBlock>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Headless", zh: "无头用法" })}>
        <Specimen caption="useDisclosure">
          <DisclosureHeadlessSpecimen />
        </Specimen>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "When the header holds its own link, the whole row can't be a button. useDisclosure hands the same aria-expanded and aria-controls wiring to a separate toggle beside it.",
            zh: "当标题行自身包含链接时，整行不能是按钮。useDisclosure 会把同样的 aria-expanded 与 aria-controls 关联交给旁边独立的开关按钮。",
          })}
        </Text>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Usage", zh: "用法" })}>
        <UsageSnippet
          code={`import { useDisclosure } from "@tuja/ui/hooks/use-disclosure";

// When the header holds its own control, drop to the hook.
const { open, triggerProps, panelProps } = useDisclosure();

<li>
  <a href={route.href}>{route.label}</a>
  <button {...triggerProps}>Map</button>
  <div {...panelProps}>{open ? <MapEmbed src={route.src} /> : null}</div>
</li>`}
          label="tsx"
        />
        <Text look="bodySmall" tone="muted">
          {t({
            en: "What sits below the panel moves with it only as a block. Card, List, each ListRow, Section, Divider and each Disclosure are blocks. Put anything else in a FlowBlock, at the coarsest level that moves as one, or it jumps at the press.",
            zh: "面板下方的内容只有作为区块才会随面板移动。Card、List、每个 ListRow、Section、Divider 和每个 Disclosure 都是区块。其他内容请放进 FlowBlock，并选择能整体移动的最外一层，否则按下时它会跳动。",
          })}
        </Text>
        <UsageSnippet
          code={`import { FlowBlock } from "@tuja/ui/components/flow-block";

<Disclosure summary="Route">{stops}</Disclosure>
<FlowBlock>
  <p>Next stop: the harbour at nine.</p>
</FlowBlock>`}
          label="tsx"
        />
      </SpecimenSection>

      <PropsTable component="disclosure" />
    </>
  );
}
