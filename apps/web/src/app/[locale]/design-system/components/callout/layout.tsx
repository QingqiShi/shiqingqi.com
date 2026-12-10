import { t } from "@tuja/i18n";
import type { ReactNode } from "react";
import { LabArticle } from "#src/design-system/lab/lab-page.tsx";

export default function CalloutLayout({ children }: { children: ReactNode }) {
  return (
    <LabArticle
      path="/design-system/components/callout"
      description={t({
        en: "An inline message or alert box. A subtle background, a matching border and a tinted icon show the Intent, and the box is a live region, so a screen reader announces its text. Add a title for a heading, replace or drop the icon, and pass onDismiss together with a label to get a close button.",
        zh: "行内消息或提醒框。令牌主题化的浅色背景、匹配的边框与着色图标共同传达意图色，框体本身即为 live region，会播报其文本。可添加标题、覆盖或移除图标，并将 onDismiss 与 label 搭配以提供关闭按钮。",
      })}
    >
      {children}
    </LabArticle>
  );
}
