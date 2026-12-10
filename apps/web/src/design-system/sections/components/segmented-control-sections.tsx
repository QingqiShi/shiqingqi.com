import { GridFourIcon } from "@phosphor-icons/react/dist/ssr/GridFour";
import { ListIcon } from "@phosphor-icons/react/dist/ssr/List";
import { RowsIcon } from "@phosphor-icons/react/dist/ssr/Rows";
import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen, SpecimenGrid } from "#src/design-system/specimen.tsx";
import { UsageSnippet } from "#src/design-system/usage-snippet.tsx";
import {
  IconOnlyViewControl,
  SortControl,
  ViewControl,
} from "./segmented-control-specimens.tsx";

export function SegmentedControlSections() {
  const viewOptions = [
    { value: "grid", label: t({ en: "Grid", zh: "网格" }) },
    { value: "list", label: t({ en: "List", zh: "列表" }) },
    { value: "compact", label: t({ en: "Compact", zh: "紧凑" }) },
  ];

  return (
    <>
      <SpecimenSection label={t({ en: "Sizes", zh: "尺寸" })}>
        <SpecimenGrid>
          <Specimen caption="sm">
            <ViewControl
              size="sm"
              options={[
                { value: "grid", label: t({ en: "Grid", zh: "网格" }) },
                { value: "list", label: t({ en: "List", zh: "列表" }) },
              ]}
            />
          </Specimen>
          <Specimen caption="md">
            <ViewControl
              size="md"
              options={[
                { value: "grid", label: t({ en: "Grid", zh: "网格" }) },
                { value: "list", label: t({ en: "List", zh: "列表" }) },
              ]}
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "With icons", zh: "带图标" })}>
        <Specimen caption={t({ en: "decorative icons", zh: "装饰性图标" })}>
          <ViewControl
            options={[
              {
                value: "grid",
                label: t({ en: "Grid", zh: "网格" }),
                icon: <GridFourIcon weight="bold" />,
              },
              {
                value: "list",
                label: t({ en: "List", zh: "列表" }),
                icon: <ListIcon weight="bold" />,
              },
              {
                value: "compact",
                label: t({ en: "Compact", zh: "紧凑" }),
                icon: <RowsIcon weight="bold" />,
              },
            ]}
          />
        </Specimen>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "Each icon is decorative and sits beside its label. Keep the label visible wherever there is room: an icon alone leaves a reader guessing at what the view is.",
            zh: "每个图标都是装饰性的，位于标签旁边。只要有空间就保留可见标签：只有图标会让读者猜测该视图究竟是什么。",
          })}
        </Text>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Selected-only icon", zh: "仅选中时的图标" })}
      >
        <Specimen caption="selectedIcon">
          <SortControl />
        </Specimen>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "selectedIcon shows on the selected segment only. In this control it is the sort direction, and activating the segment again flips it. Its space grows in and shrinks away, so the segments beside it never jump. The selected segment's aria-label includes the direction too, because an arrow means nothing to a screen reader.",
            zh: "selectedIcon 只出现在选中的分段上——在这个控件里是排序方向，再次点击即可翻转。它的位置会展开、也会收起，因此旁边的分段不会跳动。选中分段的 aria-label 同样带上方向，因为箭头对屏幕阅读器什么也没说。",
          })}
        </Text>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Icon-only", zh: "纯图标" })}>
        <Specimen caption="hideLabels">
          <IconOnlyViewControl />
        </Specimen>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "hideLabels collapses every segment to its icon, for a compact bar. Each label still names its segment in the accessibility tree, so every option needs an icon. This is the movie database's own poster grid / table switch.",
            zh: "hideLabels 会将每个分段收起为图标，用于紧凑的控件条——每个 label 仍在无障碍树中为其分段命名，因此每个选项也都需要提供 icon。这正是影视数据库自身的海报网格／表格切换控件。",
          })}
        </Text>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Full width", zh: "撑满宽度" })}>
        <Specimen caption={t({ en: "equal shares", zh: "等分宽度" })}>
          <ViewControl
            fullWidth
            options={[
              { value: "grid", label: t({ en: "Grid", zh: "网格" }) },
              { value: "list", label: t({ en: "List", zh: "列表" }) },
              { value: "compact", label: t({ en: "Compact", zh: "紧凑" }) },
            ]}
          />
        </Specimen>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "Without fullWidth, the track is as wide as its segments, also in a column. With it, the track fills its container, and the segments share it evenly instead of in proportion to their labels, so the widths stay stable when the copy is translated.",
            zh: "不设置 fullWidth 时，轨道与其分段同宽，在纵向排列的容器中也是如此。设置后，轨道撑满容器，各分段均分宽度，而非按标签长短分配，因此文案翻译后宽度保持稳定。",
          })}
        </Text>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Keyboard", zh: "键盘操作" })}>
        <Specimen caption="radiogroup">
          <ViewControl
            options={[
              { value: "grid", label: t({ en: "Grid", zh: "网格" }) },
              { value: "list", label: t({ en: "List", zh: "列表" }) },
              { value: "compact", label: t({ en: "Compact", zh: "紧凑" }) },
              { value: "table", label: t({ en: "Table", zh: "表格" }) },
            ]}
          />
        </Specimen>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "A full WAI-ARIA radiogroup. Tab reaches the selected segment only, arrow keys move and select, Home and End jump to the first and last segment, and focus follows selection, so each choice is announced as you land on it.",
            zh: "完整的 WAI-ARIA 单选组：Tab 只会进入已选中的分段，方向键移动并选择，Home 与 End 跳到两端，焦点跟随选择，因此每次落点都会被朗读。",
          })}
        </Text>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Effect", zh: "效果" })}>
        <SpecimenGrid>
          <Specimen caption="liquid">
            <ViewControl options={viewOptions} />
          </Specimen>
          <Specimen caption="none">
            <ViewControl effect="none" options={viewOptions} />
          </Specimen>
        </SpecimenGrid>
        <Text look="bodySmall" tone="muted">
          {t({
            en: 'By default the indicator is plain and solid at rest. While a pointer is over the control, a light lands on the top edge of the indicator and leans toward the pointer. When you select a segment, by pointer or by arrow key, the indicator melts into water, pours to that segment, keeps flowing for a moment after it arrives and then sets solid again, as the effect prop below describes. The labels stay above it. effect="none" keeps the plain Glass indicator, and so does a control without an EffectLayerProvider or WebGPU.',
            zh: '默认情况下，指示块在静止时是普通的实心块。指针停在控件上时，光落在它的上缘，并偏向指针。你用指针或方向键选择分段时，它会融化成水并涌向该分段，到位后继续流动片刻，再重新凝固，详见下方的 effect prop。标签始终位于其上。设置 effect="none" 会保留普通的玻璃指示块；没有 EffectLayerProvider 或 WebGPU 时也是如此。',
          })}
        </Text>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Usage", zh: "用法" })}>
        <UsageSnippet
          code={`import { SegmentedControl } from "@tuja/ui/components/segmented-control";

const [view, setView] = useState<"grid" | "list">("grid");

<SegmentedControl
  aria-label="View"
  value={view}
  onChange={setView}
  options={[
    { value: "grid", label: "Grid" },
    { value: "list", label: "List" },
  ]}
/>

// For an option row that needs its own layout, use the hook the
// control is built on and keep the same keyboard model.
import { useRadioGroup } from "@tuja/ui/hooks/use-radio-group";`}
          label="tsx"
        />
      </SpecimenSection>

      <PropsTable component="segmented-control" />
    </>
  );
}
