import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import type { Metadata } from "next";
import { BASE_URL } from "#src/constants.ts";
import { getDesignSystemRouteDescriptions } from "#src/design-system/route-copy/get-design-system-route-descriptions.ts";
import { getDesignSystemRouteLabel } from "#src/design-system/route-copy/get-design-system-route-label.ts";
import type {
  DesignSystemPath,
  DesignSystemView,
} from "#src/design-system/routes/types.ts";

/**
 * Metadata for a design-system sub-route: a canonical URL pointing at itself,
 * plus en/zh hreflang derived from the route's locale-agnostic path. Without
 * per-page `alternates`, sub-pages inherit the layout's `/design-system`
 * canonical (a shallow merge) and would point crawlers at the overview instead
 * of themselves. The title is the route's registered name, inserted into the
 * layout's `%s | Design System | Qingqi Shi` template.
 *
 * The documentation view also takes the route's registered description, with
 * matching Open Graph and Twitter cards, so the overview tile and the meta
 * description cannot drift apart.
 */
export function designSystemMetadata(options: {
  locale: SupportedLocale;
  /** Same registered path the page hands `DocPage`, so the two cannot drift apart. */
  path: DesignSystemPath;
  /** Which of the route's views this page is. Defaults to the documentation. */
  view?: DesignSystemView;
  /** Overrides the route's registered name, which the Lab appends its own word to. */
  title?: string;
}): Metadata {
  const { locale, path, view = "docs" } = options;
  const description =
    view === "docs" ? getDesignSystemRouteDescriptions()[path] : undefined;
  const title = options.title ?? getDesignSystemRouteLabel(path);
  const viewPath = view === "lab" ? `${path}/lab` : path;
  const url = (forLocale: SupportedLocale) =>
    new URL(getLocalePath(viewPath, forLocale), BASE_URL).toString();
  // Assigning through a typed `Metadata` local gives `openGraph.type` and
  // `twitter.card` their literal contextual types (a conditional spread would
  // widen them to `string` and break assignability).
  const metadata: Metadata = {
    title,
    description,
    alternates: {
      canonical: url(locale),
      languages: { en: url("en"), zh: url("zh") },
    },
  };
  if (description) {
    metadata.openGraph = { title, description, type: "website" };
    metadata.twitter = { card: "summary" };
  }
  return metadata;
}
