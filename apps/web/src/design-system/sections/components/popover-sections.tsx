import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { breakpoints } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { Text } from "@tuja/ui/components/text";
import type { PopoverPlacement } from "@tuja/ui/hooks/use-popover";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { border, measure, rhythm, space } from "@tuja/ui/tokens.stylex";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SectionIntro } from "#src/design-system/section-intro.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen } from "#src/design-system/specimen.tsx";
import {
  AnchoredPanelDemo,
  DismissalDemo,
  FlipDemo,
  PlacementDemo,
  PortalTargetDemo,
  RailPopover,
} from "./popover-specimens.tsx";

// Grouped by side, three to a row, so the grid reads as four sides × three
// alignments rather than twelve unrelated values.
const PLACEMENTS = [
  "top-start",
  "top",
  "top-end",
  "right-start",
  "right",
  "right-end",
  "bottom-start",
  "bottom",
  "bottom-end",
  "left-start",
  "left",
  "left-end",
] satisfies PopoverPlacement[];

export function PopoverSections() {
  return (
    <>
      <SpecimenSection
        label={t({ en: "Trigger and panel", zh: "触发元素与面板" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "A surface attached to a trigger. Click to open it. Escape, a pointer outside it, or focus leaving all close it. It has no focus trap and no scroll lock, so the page behind stays readable and usable the whole time.",
            zh: "挂在触发元素上的浮层。点击即可打开；按 Escape、在外部点击或让焦点离开都会关闭它。它不捕获焦点、不锁定滚动，因此后面的页面始终可读可用。",
          })}
        </Text>
        <Specimen caption={t({ en: "arbitrary content", zh: "任意内容" })}>
          <AnchoredPanelDemo />
        </Specimen>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Placement", zh: "位置" })} leadsWithText>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "Four sides, each on its own or aligned to one of the anchor's edges, which makes twelve values. The default is bottom-start. In right-to-left text, alignment mirrors, so start follows the reading direction, not the left edge.",
            zh: "四条边，每条可单独使用或对齐到锚点的某一侧边缘——共十二个取值，默认 bottom-start。在 RTL 下对齐会镜像，因此 start 跟随阅读方向，而不是固定在左边。",
          })}
        </Text>
        <Specimen caption={t({ en: "twelve values", zh: "十二个取值" })}>
          <div css={styles.placementGrid}>
            {PLACEMENTS.map((placement) => (
              <PlacementDemo key={placement} placement={placement} />
            ))}
          </div>
        </Specimen>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Viewport collisions", zh: "视口碰撞" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "Placement is computed against the window, not the trigger's corner. Scroll this rail until a trigger sits near a window edge, then open it. The panel shifts back inside the 8px gutter it keeps from every edge. Leave it open and keep scrolling: it re-reads the anchor on every scroll and resize.",
            zh: "位置是相对窗口计算的，而不是相对触发元素的角落。把这条轨道滚动到某个触发元素靠近窗口边缘，然后打开它——面板会平移回它与每条边缘保持的 8px 间距之内。保持打开继续滚动：每次滚动和尺寸变化它都会重新读取锚点。",
          })}
        </Text>
        <Specimen caption={t({ en: "shifting", zh: "平移" })}>
          <div css={[corner.radius_2, styles.rail]}>
            <div css={styles.railTrack}>
              <RailPopover label={t({ en: "Start", zh: "起点" })} />
              <RailPopover label={t({ en: "Middle", zh: "中间" })} />
              <RailPopover label={t({ en: "End", zh: "终点" })} />
            </div>
          </div>
        </Specimen>
        <Text look="bodySmall" tone="muted">
          {t({
            en: 'Flipping is the other half. This trigger asks for placement="top". Scroll the page until it sits near the top of the window, then open it. With no room above, the panel flips to the bottom.',
            zh: '翻转是另一半。这个触发元素请求 placement="top"。把页面滚动到它靠近窗口顶部时再打开——上方没有空间，那条边就会翻转到下方。',
          })}
        </Text>
        <Specimen caption={t({ en: "flipping", zh: "翻转" })}>
          <FlipDemo />
        </Specimen>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Dismissal and focus", zh: "关闭与焦点" })}
      >
        <ul css={[typeRole.bodySmall, styles.rules]}>
          <Text as="li" look="bodySmall" tone="muted">
            {t({
              en: "Opening moves focus to the first focusable element inside, or to the panel itself when it holds none.",
              zh: "打开时焦点移到内部第一个可聚焦元素；若内部没有，则移到面板本身。",
            })}
          </Text>
          <Text as="li" look="bodySmall" tone="muted">
            {t({
              en: "Escape closes it and hands focus back to the trigger. The keystroke stops there, so an enclosing dialog does not close along with it.",
              zh: "Escape 关闭它并把焦点交还给触发元素。按键在此停止传播，外层对话框不会随之一起关闭。",
            })}
          </Text>
          <Text as="li" look="bodySmall" tone="muted">
            {t({
              en: "A pointer landing anywhere outside the panel and its trigger closes it. So does focus moving out, whether by Tab, a skip link or a script.",
              zh: "指针落在面板与触发元素之外的任何位置都会关闭它；焦点移出时同样如此——无论是 Tab、跳转链接还是脚本。",
            })}
          </Text>
          <Text as="li" look="bodySmall" tone="muted">
            {t({
              en: "Tab past the last control leaves the panel. It never cycles back to the first: that is a focus trap, and only Sheet does it.",
              zh: "从最后一个控件继续按 Tab 会离开面板。它不会绕回第一个：那是焦点捕获，只有弹出面板才这么做。",
            })}
          </Text>
        </ul>
        <Specimen caption={t({ en: "no focus trap", zh: "不捕获焦点" })}>
          <DismissalDemo />
        </Specimen>
        <SectionIntro>
          {t({
            en: "The panel unmounts on close, so its contents mount again on every open. Lift any state that must survive a close and reopen.",
            zh: "面板关闭时会卸载，因此每次打开内容都会重新挂载——需要跨越这一来回的状态请提升到外部。",
          })}
        </SectionIntro>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Portal target", zh: "渲染目标" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "The panel renders in a portal, so an ancestor that clips or has a transform cannot cut it off. The default target is document.body, which is almost always right. Pass an element to render the panel somewhere else, such as inside a native dialog, or pass null to wait until a target exists.",
            zh: "面板通过 portal 渲染，这样带裁剪或变换的祖先元素就无法把它切掉；默认是 document.body，因为绝大多数情况下这就是正确答案。传入一个元素可以渲染到别处——例如原生 dialog 内部——或传入 null 以等待目标出现再渲染。",
          })}
        </Text>
        <Specimen caption={t({ en: "a chosen host", zh: "指定的宿主" })}>
          <PortalTargetDemo />
        </Specimen>
      </SpecimenSection>

      <PropsTable component="popover" />
      <SectionIntro>
        {t({
          en: "Every prop above passes straight through to usePopover, the headless hook underneath. The Hooks page documents it. Use the hook when the popup has to be something other than this surface, such as a listbox, a tooltip or a panel of your own.",
          zh: "这里的每个 prop 都只是薄薄地转交给底层的无界面 Hook usePopover——Hook 页面有它的文档。当弹出内容需要是别的东西时（列表框、提示气泡、你自己的面板），直接用这个 Hook。",
        })}
      </SectionIntro>
    </>
  );
}

const styles = stylex.create({
  placementGrid: {
    display: "grid",
    inlineSize: "100%",
    gridTemplateColumns: {
      default: "repeat(2, 1fr)",
      [breakpoints.md]: "repeat(3, 1fr)",
    },
    gap: rhythm.item,
  },
  // Wider than the doc column on purpose: the rail has to scroll before a
  // trigger can be pushed out to a window edge.
  rail: {
    inlineSize: "100%",
    overflowX: "auto",
    overscrollBehaviorX: "contain",
    padding: space._3,
    borderWidth: border.size_1,
    borderStyle: "solid",
    borderColor: color.border,
    backgroundColor: color.muted,
  },
  railTrack: {
    display: "flex",
    justifyContent: "space-between",
    gap: rhythm.item,
    inlineSize: "180%",
  },
  rules: {
    display: "flex",
    flexDirection: "column",
    gap: rhythm.item,
    margin: 0,
    maxInlineSize: measure.prose,
    paddingInlineStart: space._4,
  },
});
