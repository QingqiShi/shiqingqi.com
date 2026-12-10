import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Button } from "@tuja/ui/components/button";
import { popoverSurface } from "@tuja/ui/components/popover-surface.stylex";
import { ProgressiveBlur } from "@tuja/ui/components/progressive-blur";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { border, rhythm, space } from "@tuja/ui/tokens.stylex";
import { blurClip } from "#src/design-system/blur-clip.stylex.ts";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen } from "#src/design-system/specimen.tsx";
import { BlurredDialogMock, MeltDemo } from "./progressive-blur-specimens.tsx";

export function ProgressiveBlurSections() {
  return (
    <>
      <SpecimenSection
        label={t({ en: "Progressive blur", zh: "渐进虚化" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "A stack of blurred layers radiates from the floating element on every side. The blur is strongest against the element and eases to sharp further out. You pass the floating element in, so the ramp starts at its rectangle, either measured or taken inward from the box's edges with reach, and you never state a direction. Each layer is masked by a rounded rectangle around the element, so the blurred area stays round all the way out. Each layer also carries a share of a faint Wash of the page colour, so bright content behind the element is washed out instead of staying at full contrast. The Wash fades out along with the blur. The layers are aria-hidden and ignore pointer events, so a click outside the element that dismisses it passes straight through to whatever is behind.",
            zh: "一组虚化图层从悬浮元素向四周辐射，紧贴元素处最强，越向外越清晰。悬浮元素作为子元素传入，坡度自它的矩形向外展开——或由测量得出，或由 reach 从虚化框边缘内推——因此调用处无需指定方向。每一层都由环绕该元素的圆角矩形遮罩，因此虚化范围由内到外始终是圆的。每一层还各自带有一份淡淡的页面底色淡彩，元素背后过于刺眼的内容会被冲淡，而不是保持原有的强对比，淡彩也随虚化一同向外淡出。这些图层对无障碍隐藏且不响应指针事件，元素之外的关闭点击会直接穿透到后方内容。",
          })}
        </Text>
        <Specimen caption={t({ en: "around a dialog", zh: "对话框周围" })}>
          <BlurredDialogMock />
        </Specimen>
        <Specimen caption={t({ en: "melt in and out", zh: "平滑显隐" })}>
          <MeltDemo />
        </Specimen>
        <Specimen caption={t({ en: "around a popup", zh: "弹层周围" })}>
          <BlurredPopupMock />
        </Specimen>
      </SpecimenSection>

      <PropsTable component="progressive-blur" />
    </>
  );
}

/**
 * A popup attached to a trigger at the end of a bar: the static box that
 * `reach` is for. The blur's box is the popup plus 96px on every side, a fixed
 * box that follows the popup. The clip box stands in for the viewport: it holds
 * that box and cuts it at its edges.
 */
function BlurredPopupMock() {
  return (
    <div css={blurClip.base}>
      <div css={[corner.radius_3, styles.mockPage]}>
        <div css={[flex.between, styles.mockBar]}>
          <Text look="bodySmall" weight="semibold">
            {t({ en: "Watchlist", zh: "待看清单" })}
          </Text>
          <div css={styles.mockAnchor}>
            <Button size="sm">{t({ en: "Sort", zh: "排序" })}</Button>
            <div css={styles.mockPopupHang}>
              <ProgressiveBlur reach={96} radius={12}>
                <div css={[popoverSurface.base, styles.mockPopup]}>
                  <Button size="sm" look="primary">
                    {t({ en: "Newest first", zh: "最新在前" })}
                  </Button>
                  <Button size="sm">
                    {t({ en: "Highest rated", zh: "评分最高" })}
                  </Button>
                  <Button size="sm">
                    {t({ en: "Title A to Z", zh: "按标题排序" })}
                  </Button>
                </div>
              </ProgressiveBlur>
            </div>
          </div>
        </div>
        <div css={[flex.col, styles.mockPopupContent]}>
          <Text look="bodySmall">
            {t({
              en: "Forty-one titles are saved, and the six added this month sit at the top of the list until the sort changes.",
              zh: "共保存了四十一部作品，本月新增的六部会排在最前，直到排序方式改变为止。",
            })}
          </Text>
          <Text look="bodySmall">
            {t({
              en: "Two of them leave the service you watch them on at the end of next week.",
              zh: "其中两部将在下周末从你观看它们的服务上下架。",
            })}
          </Text>
          <Text look="bodySmall" tone="muted">
            {t({
              en: "Sorting changes this view only. The shared list keeps its own order.",
              zh: "排序只影响当前视图——共享清单保留自己的顺序。",
            })}
          </Text>
        </div>
      </div>
    </div>
  );
}

const styles = stylex.create({
  mockPage: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    gap: rhythm.tight,
    // Tall enough for the ramp to read as a ramp, and no taller. The blur runs
    // from the dialog out to the box's edge, so a short box spends the whole
    // reach at full strength and the demo looks like one flat blur. Page that
    // the ramp never reaches has nothing to show.
    minBlockSize: "24rem",
    padding: space._4,
    // No clip: the blur fills this box and takes its corners. A
    // squircle-cornered clip above the layers makes Chrome drop their masks.
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
    backgroundColor: color.card,
  },
  mockBar: {
    gap: rhythm.item,
  },
  // The popup is positioned from this cell, so it anchors to the trigger, not
  // to the mock page.
  mockAnchor: {
    position: "relative",
  },
  // Over the trigger, not below it, which is where a real MenuButton opens.
  mockPopupHang: {
    position: "absolute",
    insetBlockStart: 0,
    insetInlineEnd: 0,
  },
  mockPopup: {
    display: "flex",
    flexDirection: "column",
    gap: rhythm.inline,
    minInlineSize: "9rem",
    padding: space._1,
  },
  // Full width, unlike the dialog mock's column: the popup sits at the inline
  // end, and a blur over bare background has nothing to show.
  mockPopupContent: {
    flexGrow: 1,
    justifyContent: "space-between",
    gap: rhythm.item,
  },
});
