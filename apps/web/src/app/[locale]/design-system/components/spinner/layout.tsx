import { t } from "@tuja/i18n";
import type { ReactNode } from "react";
import { LabArticle } from "#src/design-system/lab/lab-page.tsx";

export default function SpinnerLayout({ children }: { children: ReactNode }) {
  return (
    <LabArticle
      path="/design-system/components/spinner"
      description={t({
        en: "An indeterminate loading indicator: a ring with a gap that spins smoothly. Sizes are in rem, so it scales with the user's font size. tone either inherits the surrounding text colour or fixes the primary colour. It needs an accessible name through label. Inside an already-labelled busy region, set aria-hidden instead.",
        zh: "不确定型加载指示器——平滑旋转的缺口圆环。尺寸以 rem 表示，随用户字号缩放；色调可继承周围文本颜色或固定主色。它需要通过 label 提供无障碍名称，除非位于已带标签的繁忙区域内，此时应设为 aria-hidden。",
      })}
    >
      {children}
    </LabArticle>
  );
}
