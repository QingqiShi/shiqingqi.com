import { t } from "@tuja/i18n";
import { Breadcrumb } from "@tuja/ui/components/breadcrumb";
import { specimenLayout } from "./specimen.stylex.ts";

/**
 * Three short crumbs with chevrons between them and the last one emphasised.
 * This shape tells a breadcrumb from any other row of small text.
 *
 * The crumbs have no `href`: the plate is inert, so an anchor would only
 * advertise a destination that the tile cannot open. Items without one render
 * as plain text, and the last crumb keeps the current-page emphasis either
 * way.
 */
export function BreadcrumbSpecimen() {
  return (
    <div css={specimenLayout.row}>
      <Breadcrumb
        label={t({ en: "Breadcrumb", zh: "面包屑导航" })}
        items={[
          { label: t({ en: "Home", zh: "首页" }) },
          { label: t({ en: "Movies", zh: "电影" }) },
          { label: t({ en: "Dune", zh: "沙丘" }) },
        ]}
      />
    </div>
  );
}
