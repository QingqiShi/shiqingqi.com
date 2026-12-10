import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { Slider } from "@tuja/ui/components/slider";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { fill } from "@tuja/ui/primitives/layout.stylex";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, font, rhythm, space } from "@tuja/ui/tokens.stylex";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen, SpecimenGrid } from "#src/design-system/specimen.tsx";
import {
  BoundedSliders,
  BudgetSlider,
  ChangeVersusCommit,
  DisabledSlider,
  FieldContractSliders,
  KeyboardSlider,
} from "./slider-specimens.tsx";

interface KeyHintProps {
  /** One cluster of interchangeable keys, as a reader would press them. */
  keys: string[];
  effect: string;
}

/** One key cluster and what pressing it does. */
function KeyHint({ keys, effect }: KeyHintProps) {
  return (
    <div css={styles.keyRow}>
      <dt css={cluster.tight}>
        {keys.map((key) => (
          <kbd key={key} css={[typeRole.caption, corner.radius_1, styles.key]}>
            {key}
          </kbd>
        ))}
      </dt>
      <Text as="dd" look="bodySmall" tone="muted">
        {effect}
      </Text>
    </div>
  );
}

export function SliderSections() {
  const smallLabel = t({ en: "Small", zh: "小" });
  const mediumLabel = t({ en: "Medium", zh: "中" });
  const largeLabel = t({ en: "Large", zh: "大" });
  const hints = [
    {
      keys: ["←", "→", "↑", "↓"],
      effect: t({ en: "Moves by one step.", zh: "移动一个步长。" }),
    },
    {
      keys: ["Home", "End"],
      effect: t({ en: "Jumps to min or to max.", zh: "跳到 min 或 max。" }),
    },
    {
      keys: ["PageUp", "PageDown"],
      effect: t({
        en: "Jumps by a larger increment the browser picks.",
        zh: "按浏览器选定的较大幅度跳变。",
      }),
    },
  ];
  return (
    <>
      <SpecimenSection label={t({ en: "Sizes", zh: "尺寸" })}>
        <SpecimenGrid>
          <Specimen caption="sm">
            <Slider
              size="sm"
              label={smallLabel}
              defaultValue={60}
              css={fill.inline}
            />
          </Specimen>
          <Specimen caption="md">
            <Slider
              size="md"
              label={mediumLabel}
              defaultValue={60}
              css={fill.inline}
            />
          </Specimen>
          <Specimen caption="lg">
            <Slider
              size="lg"
              label={largeLabel}
              defaultValue={60}
              css={fill.inline}
            />
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Readout", zh: "数值显示" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "readout is a slot, not a formatter. The Slider shows whatever you pass at the end of the groove (the track), and moves it onto the panel (the filled part that you drag) once the panel covers it. You choose the currency, the units and the decimal places. Build the string with Intl.NumberFormat so that it follows the reader's locale.",
            zh: "readout 是一个插槽，而不是格式化器：滑块把你传入的内容印在凹槽末端，面板盖住它时再把它移到面板上。货币、单位和小数位都由你决定。请用 Intl.NumberFormat 生成字符串，让它跟随读者的地区设置。",
          })}
        </Text>
        <div css={styles.column}>
          <Specimen caption={t({ en: "currency", zh: "货币" })}>
            <BudgetSlider />
          </Specimen>
        </div>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Range and step", zh: "范围与步长" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "min, max, and step default to 0, 100, and 1. An uncontrolled Slider with no defaultValue starts at min, so a range that does not begin at zero still opens on a real value.",
            zh: "min、max 与 step 的默认值分别是 0、100 和 1。未设置 defaultValue 的非受控滑块从 min 开始，因此起点不为零的范围也能以一个真实数值打开。",
          })}
        </Text>
        <div css={styles.column}>
          <Specimen caption={t({ en: "term and rate", zh: "期限与利率" })}>
            <BoundedSliders />
          </Specimen>
        </div>
      </SpecimenSection>

      <SpecimenSection
        label="onChange / onCommit"
        labelLook="code"
        leadsWithText
      >
        <Text look="bodySmall" weight="semibold">
          {t({
            en: "Drive expensive recomputation from onCommit, not from onChange.",
            zh: "把开销大的重算交给 onCommit，而不是 onChange。",
          })}
        </Text>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "onChange fires on every step of a drag, so use it for the value you show. onCommit fires once, when the interaction ends: when the pointer or a key is released, or when focus leaves mid-gesture. It never fires if nothing moved. Drag the panel across the groove and watch the two tallies diverge.",
            zh: "onChange 会在拖动的每一步触发，可见数值应当跟随它。onCommit 只在交互结束时触发一次：松开指针、松开按键，或在手势中途失去焦点。如果数值没有变化，它不会触发。把面板拖过整条凹槽，看看两边的计数如何拉开。",
          })}
        </Text>
        <div css={styles.column}>
          <Specimen caption={t({ en: "live vs settled", zh: "实时与落定" })}>
            <ChangeVersusCommit />
          </Specimen>
        </div>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Label, description, error", zh: "标签、说明与错误" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "Slider follows the same field contract as TextField and Checkbox. label is required and goes on the input itself. labelHidden hides the label visually but keeps it in the accessibility tree, for when a nearby cue already names the control. description is linked through aria-describedby. error turns the groove's edge and the handle destructive, sets aria-invalid and is announced to screen readers. Drag the deposit to 5% or above to clear its error.",
            zh: "滑块与文本框、复选框共用同一套字段契约。label 必填，直接落在 input 上；当附近已有提示为控件命名时，labelHidden 会把它保留在无障碍树中；description 通过 aria-describedby 关联；error 会把凹槽边缘和把手变为 destructive 色、设置 aria-invalid 并主动播报。把首付比例拖到 5% 或以上即可清除错误。",
          })}
        </Text>
        <div css={styles.column}>
          <Specimen
            caption={t({
              en: "overpayment, risk, deposit",
              zh: "额外还款、风险、首付",
            })}
          >
            <FieldContractSliders />
          </Specimen>
        </div>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Disabled", zh: "禁用" })}>
        <div css={styles.column}>
          <Specimen caption={t({ en: "overpayment", zh: "额外还款" })}>
            <DisabledSlider />
          </Specimen>
        </div>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Keyboard", zh: "键盘操作" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "The browser handles stepping, not this component. A native range input sits under the panel and receives every key, and the Slider never calls preventDefault on a key. So the full set of shortcuts, plus focus and value announcement, comes for free.",
            zh: "步进来自平台，而不是这个组件：面板下面是一个原生 range 输入，接收每一次按键，滑块从不对按键调用 preventDefault。因此整套快捷键，连同焦点与数值播报，都是白得的。",
          })}
        </Text>
        <dl css={styles.keyList}>
          {hints.map((hint) => (
            <KeyHint
              key={hint.keys.join("")}
              keys={hint.keys}
              effect={hint.effect}
            />
          ))}
        </dl>
        <div css={styles.column}>
          <Specimen caption={t({ en: "defaults", zh: "默认值" })}>
            <KeyboardSlider />
          </Specimen>
        </div>
      </SpecimenSection>

      <PropsTable component="slider" />
    </>
  );
}

const styles = stylex.create({
  // A slider needs enough travel for a fine step, but is capped so the groove
  // never runs the full width of the doc column.
  column: {
    display: "flex",
    flexDirection: "column",
    maxInlineSize: "32rem",
  },
  keyList: {
    display: "flex",
    flexDirection: "column",
    gap: { default: rhythm.item, [breakpoints.md]: rhythm.tight },
    margin: 0,
  },
  keyRow: {
    display: "grid",
    gridTemplateColumns: {
      default: "1fr",
      [breakpoints.md]: "minmax(9rem, auto) 1fr",
    },
    gap: { default: rhythm.tight, [breakpoints.md]: rhythm.item },
    alignItems: "baseline",
  },
  key: {
    color: color.foreground,
    fontFamily: font.familyMono,
    fontWeight: font.weight_6,
    paddingInline: space._1,
    paddingBlock: space._00,
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
    backgroundColor: color.card,
  },
});
