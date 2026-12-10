import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { TextField } from "@tuja/ui/components/text-field";
import { DocNote } from "#src/design-system/doc-note.tsx";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen, SpecimenGrid } from "#src/design-system/specimen.tsx";

export function TextFieldSections() {
  return (
    <>
      <SpecimenSection label={t({ en: "Sizes", zh: "尺寸" })}>
        <SpecimenGrid>
          <Specimen caption="sm">
            <TextField
              size="sm"
              label={t({ en: "Small", zh: "小" })}
              placeholder={t({ en: "sm", zh: "小" })}
            />
          </Specimen>
          <Specimen caption="md">
            <TextField
              size="md"
              label={t({ en: "Medium", zh: "中" })}
              placeholder={t({ en: "md", zh: "中" })}
            />
          </Specimen>
          <Specimen caption="lg">
            <TextField
              size="lg"
              label={t({ en: "Large", zh: "大" })}
              placeholder={t({ en: "lg", zh: "大" })}
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Description", zh: "说明文字" })}>
        <Specimen caption="description">
          <div css={styles.single}>
            <TextField
              label={t({ en: "Display name", zh: "显示名称" })}
              defaultValue={t({ en: "Ada Lovelace", zh: "阿达·洛芙莱斯" })}
              description={t({
                en: "Shown on your public profile and in reviews.",
                zh: "将显示在你的公开资料和评论中。",
              })}
            />
          </div>
        </Specimen>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Status", zh: "状态文字" })}>
        <Specimen caption="status">
          <div css={styles.single}>
            <TextField
              label={t({ en: "Quick add", zh: "快速记账" })}
              defaultValue="12.50 Tesco"
              status={t({
                en: "Expense · £12.50 · Groceries · Enter saves",
                zh: "支出 · £12.50 · 日用杂货 · 按 Enter 保存",
              })}
            />
          </div>
        </Specimen>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Adornments", zh: "装饰图标" })}>
        <SpecimenGrid>
          <Specimen caption={t({ en: "leading unit", zh: "前置单位" })}>
            <TextField
              label={t({ en: "Amount", zh: "金额" })}
              inputMode="decimal"
              placeholder="0.00"
              leading="$"
            />
          </Specimen>
          <Specimen caption={t({ en: "trailing unit", zh: "后置单位" })}>
            <TextField
              label={t({ en: "Weight", zh: "重量" })}
              inputMode="decimal"
              placeholder="0"
              trailing="kg"
            />
          </Specimen>
          <Specimen caption={t({ en: "leading icon", zh: "前置图标" })}>
            <TextField
              label={t({ en: "Search", zh: "搜索" })}
              type="search"
              placeholder={t({ en: "Search movies", zh: "搜索电影" })}
              leading={<MagnifyingGlassIcon weight="bold" />}
            />
          </Specimen>
        </SpecimenGrid>
        <DocNote>
          {t({
            en: "In Safari and Chrome, a search field shows a clear button in the colours of the theme. Firefox shows none, so give the field your own clear button when every user needs one.",
            zh: "在 Safari 和 Chrome 中，搜索字段会显示一个随主题配色的清除按钮。Firefox 不显示，因此当每位访客都需要清除时，请为字段自行提供清除按钮。",
          })}
        </DocNote>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "States", zh: "状态" })}>
        <SpecimenGrid>
          <Specimen caption="required">
            <TextField
              required
              label={t({ en: "Full name", zh: "全名" })}
              placeholder={t({ en: "Required field", zh: "必填字段" })}
            />
          </Specimen>
          <Specimen caption="error">
            <TextField
              label={t({ en: "Email", zh: "电子邮箱" })}
              type="email"
              defaultValue="not-an-email"
              error={t({
                en: "Enter a valid email address.",
                zh: "请输入有效的电子邮箱地址。",
              })}
            />
          </Specimen>
          <Specimen caption="disabled">
            <TextField
              disabled
              label={t({ en: "Account ID", zh: "账户 ID" })}
              defaultValue="usr_8f3a21"
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <PropsTable component="text-field" />
    </>
  );
}

const styles = stylex.create({
  single: {
    inlineSize: "100%",
    maxInlineSize: "26rem",
  },
});
