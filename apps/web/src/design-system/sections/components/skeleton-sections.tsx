import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Skeleton } from "@tuja/ui/components/skeleton";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { border, rhythm, space } from "@tuja/ui/tokens.stylex";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen, SpecimenGrid } from "#src/design-system/specimen.tsx";

export function SkeletonSections() {
  return (
    <>
      <SpecimenSection label={t({ en: "Sizes", zh: "尺寸" })}>
        <SpecimenGrid>
          <Specimen caption="line">
            <Skeleton width={160} height={12} />
          </Specimen>
          <Specimen caption="pill">
            <Skeleton width={200} height={32} />
          </Specimen>
          <Specimen caption="block">
            <Skeleton width={96} height={96} />
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Fill", zh: "填充" })} leadsWithText>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "With `fill`, the skeleton stretches to fill its container, so give the container the shape of the content that the skeleton stands in for.",
            zh: "使用 `fill` 时，骨架会填满其容器——让它呈现所替代内容的形状。",
          })}
        </Text>
        <Specimen caption={t({ en: "box", zh: "容器" })}>
          <div css={[corner.radius_2, styles.fillBox]}>
            <Skeleton fill />
          </div>
        </Specimen>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Staggered", zh: "错峰" })} leadsWithText>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "A rising `delay` offsets each pulse, so a group shimmers in sequence rather than in unison.",
            zh: "递增的 `delay` 会让每次脉动错开，使一组骨架依次闪烁，而非同步。",
          })}
        </Text>
        <Specimen caption="delay">
          <div css={styles.staggerRow}>
            {[0, 120, 240, 360, 480].map((delay) => (
              <Skeleton key={delay} height={56} delay={delay} />
            ))}
          </div>
        </Specimen>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Composition", zh: "组合" })}>
        <Specimen caption={t({ en: "card", zh: "卡片" })}>
          <div css={styles.cardRow}>
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                css={[stack.tight, corner.radius_3, styles.card]}
              >
                <Skeleton height={160} delay={index * 120} />
                <div css={stack.tight}>
                  <Skeleton width={132} height={14} delay={index * 120} />
                  <Skeleton width={84} height={12} delay={index * 120} />
                </div>
              </div>
            ))}
          </div>
        </Specimen>
      </SpecimenSection>

      <PropsTable component="skeleton" />
    </>
  );
}

const styles = stylex.create({
  fillBox: {
    inlineSize: "100%",
    blockSize: space._13,
    overflow: "hidden",
  },
  staggerRow: {
    display: "grid",
    gridTemplateColumns: "repeat(5, 1fr)",
    gap: rhythm.item,
  },
  cardRow: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
    gap: rhythm.item,
  },
  card: {
    padding: space._3,
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
  },
});
