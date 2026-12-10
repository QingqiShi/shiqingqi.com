import { FunnelIcon } from "@phosphor-icons/react/dist/ssr/Funnel";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { Button } from "@tuja/ui/components/button";
import { MenuButton } from "@tuja/ui/components/menu-button";
import { MenuLabel } from "@tuja/ui/components/menu-label";
import { align, flex } from "@tuja/ui/primitives/flex.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SectionIntro } from "#src/design-system/section-intro.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen } from "#src/design-system/specimen.tsx";
import { MenuItemSections, MenuPopupSections } from "./menu-specimens.tsx";

export function MenuSections() {
  return (
    <>
      <MenuPopupSections />

      <SpecimenSection
        label={t({ en: "Contrast: group popup", zh: "对照：分组弹层" })}
      >
        <div css={styles.demoLayout}>
          <Specimen caption={t({ en: "Tab moves focus", zh: "Tab 移动焦点" })}>
            <div css={[flex.row, align.start, styles.groupStage]}>
              <MenuButton
                buttonProps={{ icon: <FunnelIcon weight="bold" /> }}
                position="topLeft"
                popupRole="group"
                menuContent={
                  <div css={[stack.tight, styles.groupMenu]}>
                    <MenuLabel>
                      {t({ en: "Sort by", zh: "排序方式" })}
                    </MenuLabel>
                    <Button look="primary">
                      {t({ en: "Newest", zh: "最新" })}
                    </Button>
                    <Button>{t({ en: "Popular", zh: "热门" })}</Button>
                  </div>
                }
              >
                {t({ en: "Filters", zh: "筛选" })}
              </MenuButton>
            </div>
          </Specimen>
          <div css={[stack.item, styles.notes]}>
            <SectionIntro>
              {t({
                en: 'The same component with popupRole="group". This popup holds controls, not commands. A screen reader announces it as a group, focus stays on the trigger when it opens, and the browser handles the arrow keys. Tab moves between the controls, and Escape still closes the popup. A group is meant to work this way: the menu has not stopped working.',
                zh: '同一个组件改用 popupRole="group"。这个弹层装的是控件而非命令，因此会被宣读为分组，打开时焦点留在触发按钮上，方向键交还浏览器——用 Tab 在控件间移动，Escape 依然可关闭。这是分组契约，而非菜单失灵。',
              })}
            </SectionIntro>
          </div>
        </div>
      </SpecimenSection>

      <MenuItemSections />

      <PropsTable component="menu-button" />
      <PropsTable component="menu-item" />
      <SpecimenSection>
        <SectionIntro>
          {t({
            en: 'Two conventions go inside menuContent instead of on a prop. Caption a group of controls with MenuLabel. Mark one MenuItem with data-menu-autofocus="true" to choose where focus lands when the menu opens.',
            zh: 'menuContent 内部有两项约定，而非通过 prop 表达：用 MenuLabel 为一组控件添加标题；给某个 MenuItem 标上 data-menu-autofocus="true"，以决定菜单打开时焦点落在哪里。',
          })}
        </SectionIntro>
      </SpecimenSection>
    </>
  );
}

const styles = stylex.create({
  // A stage is only as wide as its popup. From `md` up, the section's copy sits
  // in the column beside the stage instead of under a band of empty card. The
  // stage column is the popup's width: `space._13`, the same token the popups
  // below use as their `inlineSize`. Below `md` the copy stacks, because the
  // popup is nearly the full page width.
  demoLayout: {
    display: "grid",
    gridTemplateColumns: {
      default: "1fr",
      [breakpoints.md]: `${space._13} 1fr`,
    },
    gap: rhythm.group,
    alignItems: "start",
  },
  // The copy gets an explicit cell. When a `Specimen`'s code panel is open, it
  // joins the grid as a second item that spans both tracks and would push the
  // copy down a row.
  notes: {
    minInlineSize: 0,
    gridColumn: { default: "auto", [breakpoints.md]: "2" },
    gridRow: { default: "auto", [breakpoints.md]: "1" },
  },
  groupStage: {
    inlineSize: "100%",
    minBlockSize: { default: "12.5rem", [breakpoints.md]: "10.75rem" },
  },
  groupMenu: {
    padding: space._2,
    inlineSize: space._13,
  },
});
