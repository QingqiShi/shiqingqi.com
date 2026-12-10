import { t } from "@tuja/i18n";
import { CodeBlock } from "@tuja/ui/components/code-block";
import { DocNote } from "#src/design-system/doc-note.tsx";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { RuleList } from "#src/design-system/rule-list.tsx";
import { RuleSection } from "#src/design-system/rule-section.tsx";
import { sectionBleed } from "#src/design-system/section-bleed.stylex.ts";
import { SectionIntro } from "#src/design-system/section-intro.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen } from "#src/design-system/specimen.tsx";
import { CODE_RUNS, CodeBlockPartsControl } from "./code-block-specimens.tsx";

export function CodeBlockSections() {
  return (
    <>
      <SpecimenSection label={t({ en: "Runs", zh: "片段" })} leadsWithText>
        <SectionIntro>
          {t({
            en: "Ten kinds, three hues. Kinds that do the same job share a colour: a string and a number are both literals, an attribute name and a property name both name a value. The greys repeat the page's own text roles, so a snippet reads as part of the page.",
            zh: "十种类型，三种色相。担任相同角色的类型共用一种颜色：字符串与数字同属字面量，属性名与属性访问同样是在为一个值命名。灰色沿用页面自身的文本角色，因此代码片段读起来像页面的一部分。",
          })}
        </SectionIntro>
        <Specimen caption={t({ en: "every kind", zh: "全部类型" })}>
          <CodeBlock
            source={CODE_RUNS}
            label={t({ en: "Code", zh: "代码" })}
            css={sectionBleed.region}
            contentCss={sectionBleed.content}
          />
        </Specimen>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Parts", zh: "Parts" })} leadsWithText>
        <SectionIntro>
          {t({
            en: "A part whose id stays keeps its box across a change: what stays slides to its new place, what arrives rises in, and what leaves fades where it stood. With reduced motion the slide and the rise go; the fade stays.",
            zh: "id 保持不变的 part 会在改动前后保留同一个盒子：保留的部分滑动到新位置，新增的部分升起淡入，离开的部分原地淡出。开启减弱动效后，滑动与升起会消失，淡出则保留。",
          })}
        </SectionIntro>
        <Specimen caption={t({ en: "operable", zh: "可操作" })}>
          <CodeBlockPartsControl />
        </Specimen>
      </SpecimenSection>

      <RuleSection
        title={t({ en: "Building parts", zh: "构建 parts" })}
        lead={t({
          en: "A part is the unit CodeBlock animates. A few conventions keep a change reading as one continuous slide rather than a redraw.",
          zh: "part 是 CodeBlock 动画的单位。遵循几条约定，能让改动始终读作一段连续的幻灯片，而不是整段重绘。",
        })}
      >
        <RuleList
          items={[
            {
              term: t({
                en: "An id that survives the change",
                zh: "在改动中存续的 id",
              }),
              note: t({
                en: "Give a part an id that stays the same across states, so CodeBlock slides its box to the new place instead of fading it out and back in.",
                zh: "让 part 的 id 在各状态间保持不变，CodeBlock 就会把它的盒子滑动到新位置，而不是先淡出、再淡入。",
              }),
            },
            {
              term: t({
                en: "A value keyed by its text",
                zh: "按文本取 key 的值",
              }),
              note: t({
                en: "Key a value's id by its own text, so a changed value plays as the old value leaving while the new one arrives.",
                zh: "按值本身的文本生成 id，改动的值就会播放为旧值离开、新值到达。",
              }),
            },
            {
              term: t({ en: "Line breaks in lead", zh: "换行留在 lead 中" }),
              note: t({
                en: "Keep every line break in a part's lead, never inside its tokens, because a box that contains a line break has no single position to measure.",
                zh: "把每个换行都留在 part 的 lead 里，绝不放进它的 tokens——容纳换行的盒子没有单一可测量的位置。",
              }),
            },
            {
              term: t({ en: "A wide line", zh: "过宽的一行" }),
              note: t({
                en: "Let a wide line scroll inside the block instead of widening the page for it.",
                zh: "让过宽的一行在代码块内部滚动，而不是为它撑宽页面。",
              }),
            },
          ]}
        />
        <DocNote>
          {t({
            en: "source is for a snippet that never changes: the block draws it as plain runs and skips the animation.",
            zh: "source 用于永不改动的代码片段：代码块把它绘制为普通片段，不带动画。",
          })}
        </DocNote>
      </RuleSection>

      <PropsTable component="code-block" />
    </>
  );
}
