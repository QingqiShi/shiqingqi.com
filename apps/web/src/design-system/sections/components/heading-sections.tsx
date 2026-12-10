import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Heading } from "@tuja/ui/components/heading";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SectionIntro } from "#src/design-system/section-intro.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen } from "#src/design-system/specimen.tsx";

export function HeadingSections() {
  return (
    <>
      <SpecimenSection label={t({ en: "Looks", zh: "Look" })} leadsWithText>
        <SectionIntro>
          {t({
            en: "Five looks, each a type role, from the hero display down to a body-size section label.",
            zh: "五种 look，每种都是一个字体角色，从主视觉 display 一直到正文大小的分区标签。",
          })}
        </SectionIntro>
        <div css={stack.item}>
          <Specimen caption="display · 3rem">
            <Heading level={1} look="display">
              {t({
                en: "Stories worth the night in",
                zh: "值得留家一晚的故事",
              })}
            </Heading>
          </Specimen>
          <Specimen caption="h1 · 1.5rem">
            <Heading level={1} look="h1">
              {t({ en: "Trending this week", zh: "本周趋势" })}
            </Heading>
          </Specimen>
          <Specimen caption="h2 · 1.25rem">
            <Heading level={2} look="h2">
              {t({ en: "Because you watched noir", zh: "因为你看过黑色电影" })}
            </Heading>
          </Specimen>
          <Specimen caption="h3 · 1.1rem">
            <Heading level={3} look="h3">
              {t({ en: "New this Friday", zh: "本周五上新" })}
            </Heading>
          </Specimen>
          <Specimen caption="h4 · 1rem">
            <Heading level={4} look="h4">
              {t({ en: "Continue watching", zh: "继续观看" })}
            </Heading>
          </Specimen>
        </div>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Level vs look", zh: "层级与字号" })}
        leadsWithText
      >
        <SectionIntro>
          {t({
            en: "level sets the heading's rank in the document outline, and look sets how it looks. Separating them lets an <h2> look like a display heading without breaking the outline.",
            zh: "level 决定文档大纲中的语义层级，look 决定外观。二者解耦，让 <h2> 能以 display 大小呈现而不破坏大纲。",
          })}
        </SectionIntro>
        <div css={stack.item}>
          <Specimen caption="<h2> · display">
            <Heading level={2} look="display">
              {t({ en: "Featured this week", zh: "本周精选" })}
            </Heading>
          </Specimen>
          <Specimen caption="<h3> · h1">
            <Heading level={3} look="h1">
              {t({ en: "Featured this week", zh: "本周精选" })}
            </Heading>
          </Specimen>
          <Specimen
            caption={t({
              en: "<h2> · h2 (default)",
              zh: "<h2> · h2（默认）",
            })}
          >
            <Heading level={2}>
              {t({ en: "Featured this week", zh: "本周精选" })}
            </Heading>
          </Specimen>
        </div>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Weight", zh: "字重" })} leadsWithText>
        <SectionIntro>
          {t({
            en: "weight overrides the weight the look sets, so a display heading can read light without touching its size. Haffer has a 400 and a 600 face, so a weight of 500 or less shows at 400 and a heavier one at 600.",
            zh: "weight 会覆盖 look 设定的字重，因此 display 标题可以变轻，而无需改动字号。Haffer 只有 400 与 600 两个字重，因此 500 及以下的字重显示为 400，更粗的字重显示为 600。",
          })}
        </SectionIntro>
        <div css={stack.item}>
          <Specimen caption='look="display" · regular'>
            <Heading level={2} look="display" weight="regular">
              {t({ en: "Featured this week", zh: "本周精选" })}
            </Heading>
          </Specimen>
          <Specimen
            caption={t({
              en: 'look="display" · semibold (default)',
              zh: 'look="display" · semibold（默认）',
            })}
          >
            <Heading level={2} look="display">
              {t({ en: "Featured this week", zh: "本周精选" })}
            </Heading>
          </Specimen>
        </div>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Alignment", zh: "对齐" })}>
        <div css={stack.item}>
          <Specimen caption='align="start"'>
            <Heading level={3} align="start">
              {t({ en: "Aligned to start", zh: "起始对齐" })}
            </Heading>
          </Specimen>
          <Specimen caption='align="center"'>
            <Heading level={3} align="center">
              {t({ en: "Aligned to center", zh: "居中对齐" })}
            </Heading>
          </Specimen>
          <Specimen caption='align="end"'>
            <Heading level={3} align="end">
              {t({ en: "Aligned to end", zh: "末尾对齐" })}
            </Heading>
          </Specimen>
        </div>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Wrapping", zh: "换行" })} leadsWithText>
        <SectionIntro>
          {t({
            en: 'A heading balances its lines by default, so a two-line title does not leave one word alone on the second line. The browser\'s line limit for balancing does not matter at heading length. Pass wrap="pretty" or wrap="nowrap" only where a heading must break differently. In Safari, pretty can add a line in a narrow column.',
            zh: '标题默认使用 balance：各行长度均衡，使两行的标题不会在第二行只剩一个词。在标题长度下浏览器的行数上限不构成限制。只有在标题必须以其他方式换行时，才传入 wrap="pretty" 或 wrap="nowrap"；在 Safari 中，pretty 可能让窄栏中的标题多出一行。',
          })}
        </SectionIntro>
        <div css={stack.item}>
          <Specimen caption="(default)">
            <div css={styles.wrapStage}>
              <Heading level={3} look="h2">
                {t({
                  en: "The quiet triumph of a very patient thriller",
                  zh: "一部极有耐心的惊悚片的静默胜利",
                })}
              </Heading>
            </div>
          </Specimen>
          <Specimen caption='wrap="pretty"'>
            <div css={styles.wrapStage}>
              <Heading level={3} look="h2" wrap="pretty">
                {t({
                  en: "The quiet triumph of a very patient thriller",
                  zh: "一部极有耐心的惊悚片的静默胜利",
                })}
              </Heading>
            </div>
          </Specimen>
        </div>
      </SpecimenSection>

      <PropsTable component="heading" />
    </>
  );
}

const styles = stylex.create({
  // Narrow enough that the sample wraps to two lines, where balancing shows.
  wrapStage: {
    inlineSize: "100%",
    maxInlineSize: "22rem",
  },
});
