import { t } from "@tuja/i18n";
import { Select } from "@tuja/ui/components/select";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen, SpecimenGrid } from "#src/design-system/specimen.tsx";
import { LiveSelect } from "./select-specimens.tsx";

export function SelectSections() {
  const sortOptions = [
    { value: "newest", label: t({ en: "Newest", zh: "最新" }) },
    { value: "popular", label: t({ en: "Popular", zh: "热门" }) },
    { value: "top", label: t({ en: "Top rated", zh: "高分" }) },
  ];
  const planOptions = [
    { value: "free", label: t({ en: "Free", zh: "免费" }) },
    { value: "pro", label: t({ en: "Pro", zh: "专业版" }) },
    {
      value: "enterprise",
      label: t({ en: "Enterprise (contact us)", zh: "企业版（联系我们）" }),
      disabled: true,
    },
  ];
  return (
    <>
      <SpecimenSection label={t({ en: "From options", zh: "使用 options" })}>
        <SpecimenGrid>
          <Specimen caption={t({ en: "label and options", zh: "标签与选项" })}>
            <Select
              label={t({ en: "Sort by", zh: "排序方式" })}
              options={sortOptions}
              defaultValue="newest"
            />
          </Specimen>
          <Specimen caption={t({ en: "with description", zh: "带说明文字" })}>
            <Select
              label={t({ en: "Plan", zh: "套餐" })}
              description={t({
                en: "A disabled option stays listed but can't be picked.",
                zh: "禁用的选项仍会列出，但无法被选择。",
              })}
              options={planOptions}
              defaultValue="pro"
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Placeholder and error", zh: "占位与错误" })}
      >
        <SpecimenGrid>
          <Specimen caption="placeholder">
            <Select
              label={t({ en: "Country", zh: "国家/地区" })}
              placeholder={t({ en: "Select a country", zh: "选择国家/地区" })}
              options={[
                {
                  value: "us",
                  label: t({ en: "United States", zh: "美国" }),
                },
                { value: "cn", label: t({ en: "China", zh: "中国" }) },
                {
                  value: "gb",
                  label: t({ en: "United Kingdom", zh: "英国" }),
                },
              ]}
            />
          </Specimen>
          <Specimen caption="error">
            <Select
              label={t({ en: "Rating", zh: "评级" })}
              placeholder={t({ en: "Choose a rating", zh: "选择评级" })}
              error={t({
                en: "Select a rating to continue.",
                zh: "请选择评级以继续。",
              })}
              options={[
                { value: "g", label: "G" },
                { value: "pg", label: "PG" },
                { value: "r", label: "R" },
              ]}
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Sizes and option groups", zh: "尺寸与选项分组" })}
      >
        <SpecimenGrid>
          <Specimen caption="sm">
            <Select
              size="sm"
              label={t({ en: "Small", zh: "小" })}
              options={sortOptions}
              defaultValue="newest"
            />
          </Specimen>
          <Specimen caption="lg">
            <Select
              size="lg"
              label={t({ en: "Large", zh: "大" })}
              options={sortOptions}
              defaultValue="newest"
            />
          </Specimen>
          <Specimen caption="optgroup">
            <Select
              label={t({ en: "Timezone", zh: "时区" })}
              description={t({
                en: "Pass <option> children to use optgroups. This is the escape hatch.",
                zh: "传入 <option> 子元素以使用 optgroup——逃生舱口。",
              })}
              defaultValue="gmt"
            >
              <optgroup label={t({ en: "Americas", zh: "美洲" })}>
                <option value="est">Eastern (UTC-5)</option>
                <option value="pst">Pacific (UTC-8)</option>
              </optgroup>
              <optgroup label={t({ en: "Europe", zh: "欧洲" })}>
                <option value="gmt">London (UTC+0)</option>
                <option value="cet">Berlin (UTC+1)</option>
              </optgroup>
            </Select>
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Interactive", zh: "交互" })}>
        <Specimen caption={t({ en: "controlled", zh: "受控" })}>
          <LiveSelect />
        </Specimen>
      </SpecimenSection>

      <PropsTable component="select" />
    </>
  );
}
