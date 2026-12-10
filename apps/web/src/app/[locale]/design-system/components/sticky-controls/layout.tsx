import { t } from "@tuja/i18n";
import type { ReactNode } from "react";
import { LabArticle } from "#src/design-system/lab/lab-page.tsx";

export default function StickyControlsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <LabArticle
      path="/design-system/components/sticky-controls"
      description={t({
        en: "A row of page controls that stays under the header strip while the page scrolls past it. While it stays there, it blurs the page around its controls, and the blur melts away once the row is back in the flow of the page. It sticks below the clearance that the header's own control groups occupy, and draws its blur on one plane, under all its controls.",
        zh: "一行页面控件，在页面从其下方滚过时停在页头下方；停住期间页面在其控件周围渐进虚化，一旦回到页面的文档流中，虚化随即消退。它停放的位置正是页头自身控件组所占的那段间距，虚化则绘制在同一个平面上，位于它的全部控件之下。",
      })}
    >
      {children}
    </LabArticle>
  );
}
