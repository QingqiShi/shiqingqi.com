import { t } from "@tuja/i18n";
import type { ReactNode } from "react";
import { LabArticle } from "#src/design-system/lab/lab-page.tsx";

export default function SwitchLayout({ children }: { children: ReactNode }) {
  return (
    <LabArticle
      path="/design-system/components/switch"
      description={t({
        en: "A draggable three-state toggle: on, off and an indeterminate middle state. Click it, drag the thumb or use the keyboard. It can be controlled or uncontrolled.",
        zh: "可拖动的三态开关。支持点击、拖动滑块或键盘操作——开启、关闭以及居中的未定状态，可受控或非受控使用。",
      })}
    >
      {children}
    </LabArticle>
  );
}
