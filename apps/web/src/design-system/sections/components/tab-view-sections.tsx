import { t } from "@tuja/i18n";
import { Suspense } from "react";
import { DocNote } from "#src/design-system/doc-note.tsx";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { RuleSection } from "#src/design-system/rule-section.tsx";
import { FrameBreakout } from "./device-frame.tsx";
import { ShellChoice } from "./shell-choice.tsx";
import { TabViewDemo, TabViewDemoPlaceholder } from "./tab-view-specimens.tsx";

export function TabViewSections() {
  return (
    <>
      <ShellChoice />

      <RuleSection
        title={t({
          en: "Keep an app's destinations in reach at every width.",
          zh: "在任何宽度下都让应用的目标页触手可及。",
        })}
        lead={t({
          en: "On a wide view the destinations stand in a sidebar with labels, on a narrow one in a rail of icons, and on a phone they float in a tab bar. A screen with a list puts it in the same sidebar, under the destinations.",
          zh: "视图较宽时，目标页排在带标签的侧边栏中；较窄时排在图标侧轨中；在手机上则浮在标签栏中。带列表的画面把列表放进同一个侧边栏，排在目标页下方。",
        })}
      >
        <FrameBreakout>
          <Suspense fallback={<TabViewDemoPlaceholder />}>
            <TabViewDemo />
          </Suspense>
        </FrameBreakout>
        <DocNote>
          {t({
            en: "The tab bar comes only with Tab view.",
            zh: "标签栏只能通过标签视图使用。",
          })}
        </DocNote>
        <DocNote>
          {t({
            en: "The user can collapse the sidebar to the rail. Pass defaultCollapsed from the cookie, so that the first paint matches.",
            zh: "访客可以把侧边栏收成图标侧轨；把 cookie 的值传给 defaultCollapsed，首次绘制就与之一致。",
          })}
        </DocNote>
        <DocNote>
          {t({
            en: "Content goes under the bar: keep each layout clear of tabViewTokens.barClearance.",
            zh: "内容延伸到标签栏之下：每种布局都要避开 tabViewTokens.barClearance。",
          })}
        </DocNote>
      </RuleSection>

      <PropsTable component="tab-view" />
    </>
  );
}
