import { t } from "@tuja/i18n";
import { Checkbox } from "@tuja/ui/components/checkbox";
import { Text } from "@tuja/ui/components/text";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen, SpecimenGrid } from "#src/design-system/specimen.tsx";
import { SelectAllGroup } from "./checkbox-specimens.tsx";

export function CheckboxSections() {
  const exampleLabel = t({ en: "Example option", zh: "示例选项" });
  return (
    <>
      <SpecimenSection label={t({ en: "States", zh: "状态" })}>
        <SpecimenGrid>
          <Specimen caption="unchecked">
            <Checkbox label={exampleLabel} labelHidden />
          </Specimen>
          <Specimen caption="checked">
            <Checkbox label={exampleLabel} labelHidden defaultChecked />
          </Specimen>
          <Specimen caption="indeterminate">
            <Checkbox label={exampleLabel} labelHidden indeterminate />
          </Specimen>
          <Specimen caption="disabled">
            <Checkbox label={exampleLabel} labelHidden disabled />
          </Specimen>
          <Specimen caption="disabled checked">
            <Checkbox
              label={exampleLabel}
              labelHidden
              disabled
              defaultChecked
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Say what the tick means", zh: "说明勾选的含义" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "A ticked done box takes the muted colour of a finished task. A selection box is round and picks an item for an action. A read-only box shows the state with no way to change it. A tick means one of several and a dot means the only choice, so the round box still shows a tick.",
            zh: "已完成的任务退后，为操作选中条目的方框是圆形，预览只显示状态而没有方框。勾表示多个选择中的一个，圆点表示唯一的选择，所以圆形方框勾选后仍显示勾。",
          })}
        </Text>
        <SpecimenGrid>
          <Specimen caption='look="done"'>
            <Checkbox
              look="done"
              label={t({ en: "Renew passport", zh: "续签护照" })}
              defaultChecked
            />
          </Specimen>
          <Specimen caption='look="selection"'>
            <Checkbox
              look="selection"
              label={t({ en: "Select this item", zh: "选择此条目" })}
              defaultChecked
            />
          </Specimen>
          <Specimen caption="readOnly">
            <Checkbox
              readOnly
              label={t({ en: "Open item", zh: "未完成的条目" })}
            />
          </Specimen>
          <Specimen caption="readOnly checked">
            <Checkbox
              readOnly
              label={t({ en: "Done item", zh: "已完成的条目" })}
              defaultChecked
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Label and description", zh: "标签与说明" })}
      >
        <Specimen caption={t({ en: "with description", zh: "带说明文字" })}>
          <Checkbox
            label={t({
              en: "Email me about product updates",
              zh: "向我发送产品更新邮件",
            })}
            description={t({
              en: "Roughly one message a month. Unsubscribe anytime.",
              zh: "大约每月一封，可随时退订。",
            })}
            defaultChecked
          />
        </Specimen>
        <Specimen caption={t({ en: "with error", zh: "带错误提示" })}>
          <Checkbox
            label={t({ en: "Accept the terms", zh: "接受条款" })}
            error={t({
              en: "You must accept the terms to continue.",
              zh: "必须接受条款才能继续。",
            })}
          />
        </Specimen>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Sizes", zh: "尺寸" })}>
        <Specimen caption="sm">
          <Checkbox
            size="sm"
            label={t({ en: "Small checkbox", zh: "小号复选框" })}
            defaultChecked
          />
        </Specimen>
        <Specimen caption="md">
          <Checkbox
            size="md"
            label={t({ en: "Medium checkbox", zh: "中号复选框" })}
            defaultChecked
          />
        </Specimen>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Controlled select-all", zh: "受控的全选" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "A parent checkbox reflects its children: checked when all are on, indeterminate when only some are.",
            zh: "父级复选框反映其子项：全部选中时为已选，部分选中时为中间态。",
          })}
        </Text>
        <Specimen
          caption={t({ en: "indeterminate parent", zh: "父项半选状态" })}
        >
          <SelectAllGroup />
        </Specimen>
      </SpecimenSection>

      <PropsTable component="checkbox" />
    </>
  );
}
