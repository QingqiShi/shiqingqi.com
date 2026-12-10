import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import type { Metadata } from "next";
import { DocPage } from "#src/design-system/doc-page.tsx";
import { HooksSections } from "#src/design-system/sections/hooks/hooks-sections.tsx";
import { designSystemMetadata } from "../design-system-metadata.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { locale } = await props.params;
  return designSystemMetadata({
    locale: validateLocale(locale),
    path: "/design-system/hooks",
  });
}

export default function HooksPage() {
  return (
    <DocPage
      path="/design-system/hooks"
      description={t({
        en: "Behaviour without a look, for controls you build yourself. These headless hooks handle the hard parts: controlled and uncontrolled state, focus trapping, placement that respects the viewport, press physics and accessible keyboard models. A custom control gets those guarantees and keeps full control of its look.",
        zh: "不带外观的行为，用于你自己构建的控件。这些无头 Hook 承担了棘手的部分——受控/非受控状态、焦点困陷、视口感知的定位、按压物理与可访问的键盘模型——让自定义控件无需继承任何外观定见即可借用这些保证。",
      })}
    >
      <HooksSections />
    </DocPage>
  );
}
