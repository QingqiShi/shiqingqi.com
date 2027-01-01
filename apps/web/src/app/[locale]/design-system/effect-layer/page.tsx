import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import type { Metadata } from "next";
import { DocPage } from "#src/design-system/doc-page.tsx";
import { BlackHoleSections } from "#src/design-system/sections/effect-layer/black-hole-sections.tsx";
import { CausticSections } from "#src/design-system/sections/effect-layer/caustic-sections.tsx";
import { DustSections } from "#src/design-system/sections/effect-layer/dust-sections.tsx";
import { EffectContainerSections } from "#src/design-system/sections/effect-layer/effect-container-sections.tsx";
import { EffectLayerRipple } from "#src/design-system/sections/effect-layer/effect-layer-ripple.tsx";
import { EffectLayerSections } from "#src/design-system/sections/effect-layer/effect-layer-sections.tsx";
import { EffectLayerTestBenches } from "#src/design-system/sections/effect-layer/effect-layer-test-benches.tsx";
import { RingLightSections } from "#src/design-system/sections/effect-layer/ring-light-sections.tsx";
import { designSystemMetadata } from "../design-system-metadata.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { locale } = await props.params;
  return designSystemMetadata({
    locale: validateLocale(locale),
    path: "/design-system/effect-layer",
  });
}

export default function EffectLayerPage() {
  return (
    <DocPage
      path="/design-system/effect-layer"
      description={t({
        en: "Effects that CSS cannot draw well, such as particles and light, drawn with WebGPU on <canvas> elements over the page and around the elements that register for them. This is experimental: Ripple, Dust and Black hole are the first effects, and the names on this page may change.",
        zh: "用 WebGPU 在页面之上的 <canvas> 元素上、围绕为效果登记的元素，绘制 CSS 难以画好的效果，例如粒子与光线。它仍在实验中：涟漪、灰尘和黑洞是最先的几个效果，本页的名称也可能改变。",
      })}
    >
      <EffectLayerSections />
      <EffectLayerRipple />
      <DustSections />
      <BlackHoleSections />
      <RingLightSections />
      <CausticSections />
      <EffectContainerSections />
      <EffectLayerTestBenches />
    </DocPage>
  );
}
