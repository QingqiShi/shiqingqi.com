import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { Spinner } from "@tuja/ui/components/spinner";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { font, rhythm, space } from "@tuja/ui/tokens.stylex";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SectionIntro } from "#src/design-system/section-intro.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen, SpecimenGrid } from "#src/design-system/specimen.tsx";

export function SpinnerSections() {
  const loadingLabel = t({ en: "Loading", zh: "加载中" });
  const savingLabel = t({ en: "Saving…", zh: "保存中…" });

  return (
    <>
      <SpecimenSection label={t({ en: "Sizes", zh: "尺寸" })}>
        <SpecimenGrid>
          <Specimen caption="inline">
            <Spinner size="inline" label={loadingLabel} />
          </Specimen>
          <Specimen caption="sm">
            <Spinner size="sm" label={loadingLabel} />
          </Specimen>
          <Specimen caption="md">
            <Spinner size="md" label={loadingLabel} />
          </Specimen>
          <Specimen caption="lg">
            <Spinner size="lg" label={loadingLabel} />
          </Specimen>
        </SpecimenGrid>
        <SectionIntro>
          {t({
            en: "sm, md and lg are fixed rem diameters. inline is 1em, so it takes the size of the text around it — that is what Button's loading state uses, so the spinner occupies exactly the box the icon it replaces did.",
            zh: "sm、md、lg 为固定的 rem 直径。inline 为 1em，会取周围文字的字号——按钮的加载态正是使用它，因此加载指示器所占空间与被替换的图标完全一致。",
          })}
        </SectionIntro>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Tone", zh: "色调" })} leadsWithText>
        <SectionIntro>
          {t({
            en: 'tone="current" inherits the surrounding text colour; tone="primary" pins the primary colour regardless of context.',
            zh: 'tone="current" 继承周围文本颜色；tone="primary" 无论上下文如何都固定使用主色。',
          })}
        </SectionIntro>
        <div css={[cluster.item, styles.toneRow]}>
          <Specimen caption="primary">
            <Spinner tone="primary" label={loadingLabel} />
          </Specimen>
          <Specimen caption="current">
            <Spinner tone="current" label={loadingLabel} />
          </Specimen>
          <Specimen
            caption={t({
              en: "current · on primary",
              zh: "current · 主色上",
            })}
          >
            <span
              css={[typeRole.label, corner.radius_round, styles.accentPill]}
            >
              <Spinner tone="current" aria-hidden />
              <span>{t({ en: "Loading", zh: "加载中" })}</span>
            </span>
          </Specimen>
        </div>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "In a busy control", zh: "用于繁忙控件" })}
        leadsWithText
      >
        <SectionIntro>
          {t({
            en: "Inside a control that already announces its busy state (aria-busy), mark the spinner aria-hidden so it isn't announced twice.",
            zh: "在已通过 aria-busy 宣告繁忙状态的控件中，将 spinner 标记为 aria-hidden，避免被重复播报。",
          })}
        </SectionIntro>
        <Specimen caption="aria-hidden">
          <Button aria-busy icon={<Spinner size="sm" aria-hidden />} disabled>
            {savingLabel}
          </Button>
        </Specimen>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Reduced motion", zh: "减弱动态" })}
        leadsWithText
      >
        <SectionIntro>
          {t({
            en: "Under prefers-reduced-motion the rotation is replaced by a gentle opacity pulse — never an infinite spin — so the busy affordance stays visible without vestibular motion.",
            zh: "在 prefers-reduced-motion 下，旋转会被柔和的透明度脉动取代——绝不无限旋转——使繁忙提示在不引发前庭不适的情况下保持可见。",
          })}
        </SectionIntro>
      </SpecimenSection>

      <PropsTable component="spinner" />
    </>
  );
}

const styles = stylex.create({
  toneRow: {
    alignItems: "flex-start",
  },
  accentPill: {
    display: "inline-flex",
    alignItems: "center",
    gap: rhythm.tight,
    paddingBlock: space._1,
    paddingInline: space._3,
    backgroundColor: color.primary,
    color: color.primaryForeground,
    fontWeight: font.weight_6,
  },
});
