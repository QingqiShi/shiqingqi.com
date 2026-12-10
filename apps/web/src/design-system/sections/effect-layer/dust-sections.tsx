import { t } from "@tuja/i18n";
import { Text } from "@tuja/ui/components/text";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { UsageSnippet } from "#src/design-system/usage-snippet.tsx";

const USAGE = `"use client";

import { useDust } from "@tuja/ui/hooks/use-dust";
import { useDustAttractor } from "@tuja/ui/hooks/use-dust-attractor";
import { mergeRefs } from "@tuja/ui/utils/merge-refs";

function DustyCard({ children }) {
  const ref = useDust({ density: 3 });
  return <Card ref={ref}>{children}</Card>;
}

function ClearButton() {
  const ref = useDustAttractor({ reach: 400 });
  return <Button ref={ref}>Clear</Button>;
}

// Shake dust off on each click, and keep it on the screen while the page
// scrolls to the link's target.
function SectionLink({ href, children }) {
  const ref = useDust({ density: 0, burst: 10, attachment: "viewport" });
  return (
    <a ref={ref} href={href}>
      {children}
    </a>
  );
}

// One element can shed dust and pull it in: merge the two refs.
function Vent() {
  const dust = useDust();
  const attractor = useDustAttractor();
  return <div ref={mergeRefs(dust, attractor)} />;
}`;

export function DustSections() {
  return (
    <>
      <SpecimenSection
        label={t({ en: "Dust and dust attractor", zh: "灰尘与吸引器" })}
        leadsWithText
      >
        <Text look="bodySmall" tone="muted">
          {t({
            en: "Attach the ref from useDust to an element and it sheds particles in its own fill colour. They float off its edge like dust in still air. After a moment, any element with the ref from useDustAttractor within reach pulls them in: they speed up as they near it and vanish at its edge. With no attractor in reach, they drift and fade.",
            zh: "把 useDust 返回的 ref 挂到一个元素上，它就会散出与自身填充色相同的粒子。粒子像静止空气中的灰尘一样从边缘飘开。片刻之后，范围内任何挂着 useDustAttractor 返回的 ref 的元素都会把它们吸过去：越靠近越快，到了边缘就消失。范围内没有吸引器时，它们会四处飘散，然后淡去。",
          })}
        </Text>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "The dust flows around every other registered element, and a moving pointer stirs it. A pointer near an element that sheds dust stirs up more.",
            zh: "灰尘会绕开其他所有已登记的元素，移动的指针会搅动它。指针靠近散出灰尘的元素时，会扬起更多灰尘。",
          })}
        </Text>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "Give useDust a burst, and each click on the element shakes off that much dust at once: particles along every 100 px of its edge. The attractors in reach pull them in at once. To shake off a burst without a click, raise shakes by one, as a NavList does with the icon of its old row when the current page changes. With the attachment set to viewport, the dust keeps its place on the screen while the page scrolls, so a click on a link carries its dust to wherever the page goes.",
            zh: "给 useDust 设置 burst，每次点击元素都会一次性抖落这么多灰尘：沿边缘每 100 px 的粒子数。范围内的吸引器会立即把它们吸走。若要不经点击抖落一次灰尘，把 shakes 加一，就像 NavList 在当前页面变化时对旧行的图标所做的那样。把 attachment 设为 viewport 后，灰尘在页面滚动时停留在屏幕上的原位，因此点击链接抖落的灰尘会被带到页面去往的地方。",
          })}
        </Text>
        <Text look="bodySmall" tone="muted">
          {t({
            en: "On a light page the dust is a darker shade of the fill, and on a dark page a lighter one, so it reads on both. Under reduced motion nothing moves: still motes sit around each element that sheds dust.",
            zh: "在浅色页面上，灰尘是填充色的较深色调；在深色页面上则是较浅色调，因此两种页面上都看得清。在减少动态效果的设置下，一切保持静止：每个散出灰尘的元素周围都停着一些静止的尘粒。",
          })}
        </Text>
      </SpecimenSection>

      <UsageSnippet code={USAGE} />

      <PropsTable component="use-dust" />

      <PropsTable component="use-dust-attractor" />
    </>
  );
}
