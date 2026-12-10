import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import type { Metadata } from "next";
import { DocPage } from "#src/design-system/doc-page.tsx";
import { ColorIntentsSections } from "#src/design-system/sections/foundations/color-intents-sections.tsx";
import { ColorNamesSections } from "#src/design-system/sections/foundations/color-names-sections.tsx";
import { ColorStartSections } from "#src/design-system/sections/foundations/color-start-sections.tsx";
import { PaletteSections } from "#src/design-system/sections/foundations/palette-sections.tsx";
import { designSystemMetadata } from "../../design-system-metadata.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { locale } = await props.params;
  return designSystemMetadata({
    locale: validateLocale(locale),
    path: "/design-system/foundations/color",
  });
}

export default function ColorPage() {
  return (
    <DocPage
      path="/design-system/foundations/color"
      description={t({
        en: "How @tuja/ui gives colour a meaning, and how to pick the right colour for your own element.",
        zh: "@tuja/ui 如何让颜色有含义，以及如何为你自己的元素选对颜色。",
      })}
    >
      <ColorStartSections />
      <ColorNamesSections />
      <ColorIntentsSections />
      <PaletteSections />
    </DocPage>
  );
}
