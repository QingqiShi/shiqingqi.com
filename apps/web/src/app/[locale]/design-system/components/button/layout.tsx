import { t } from "@tuja/i18n";
import type { ReactNode } from "react";
import { LabArticle } from "#src/design-system/lab/lab-page.tsx";

export default function ButtonLayout({ children }: { children: ReactNode }) {
  return (
    <LabArticle
      path="/design-system/components/button"
      description={t({
        en: "The control for an action, with a tactile press animation. Its looks step down from the default raised surface through outline to ghost. Primary marks the action that carries the most weight, and a destructive Intent marks one that destroys. It takes optional leading or icon-only content and has a busy state. For a set of mutually exclusive choices, use SegmentedControl instead.",
        zh: "主要的操作控件，带有富有触感的按压动画。外观从默认的凸起表面依次弱化为描边与无框，另有用于重要操作的主要外观，以及标记破坏性操作的 intent；支持前置图标或纯图标内容，并可显示加载状态。若需要一组互斥的相关选项，请改用 SegmentedControl。",
      })}
    >
      {children}
    </LabArticle>
  );
}
