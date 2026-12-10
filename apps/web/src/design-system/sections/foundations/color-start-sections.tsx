import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { Text } from "@tuja/ui/components/text";
import { DocLink } from "#src/design-system/doc-link.tsx";
import { DocNote } from "#src/design-system/doc-note.tsx";
import { Example } from "#src/design-system/example.tsx";
import { RuleSection } from "#src/design-system/rule-section.tsx";

export function ColorStartSections() {
  return (
    <RuleSection
      title={t({
        en: "Let the component pick the colour.",
        zh: "让组件来选颜色。",
      })}
      lead={t({
        en: "Where a component offers a choice of colour, it is a prop that sets the fill, the text and any edge together. Name a token only when you build or restyle an element yourself.",
        zh: "组件提供颜色选择时，这个选择就是一个 prop，同时设定填充、文字与边缘（如果有）。只有自行构建或改写元素样式时，才需要写出令牌。",
      })}
    >
      <Example>
        <Text tone="muted">
          {t({ en: "Saved 2 minutes ago", zh: "2 分钟前已保存" })}
        </Text>
        <Badge intent="success">{t({ en: "Synced", zh: "已同步" })}</Badge>
      </Example>
      <DocNote>
        {t({
          en: "Only a primary, destructive or isActive Button fills with colour.",
          zh: "只有 primary、destructive 或 isActive 的 Button 才用颜色填充。",
        })}
      </DocNote>
      <DocNote>
        {t({
          en: "To recolour one component, use its css prop or its Tokens, as in ",
          zh: "要给某个组件换颜色，请用它的 css prop 或令牌，见",
        })}
        <DocLink path="/design-system/foundations/customization" />
        {t({ en: ".", zh: "。" })}
      </DocNote>
    </RuleSection>
  );
}
