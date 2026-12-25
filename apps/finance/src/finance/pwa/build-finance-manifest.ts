import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import type { MetadataRoute } from "next";
import { CANVAS_COLORS } from "#src/theme/canvas-colors.ts";
import icon192 from "./finance-icon-192.png";
import icon512 from "./finance-icon-512.png";
import maskable512 from "./finance-icon-maskable-512.png";

const COPY = {
  en: {
    name: "Finance",
    description: "The household's accounts, transactions, and reports.",
  },
  zh: {
    name: "家庭账本",
    description: "家庭的账户、交易和报告。",
  },
} satisfies Record<SupportedLocale, Record<string, string>>;

export function buildFinanceManifest(
  locale: SupportedLocale,
): MetadataRoute.Manifest {
  return {
    id: "/",
    name: COPY[locale].name,
    short_name: COPY[locale].name,
    description: COPY[locale].description,
    lang: locale,
    start_url: getLocalePath("/", locale),
    // The Language preference switches between `/` and `/zh`. With a narrower
    // scope, switching would open the other language outside the app.
    scope: "/",
    display: "standalone",
    background_color: CANVAS_COLORS.light,
    theme_color: CANVAS_COLORS.light,
    icons: [
      { src: icon192.src, sizes: "192x192", type: "image/png" },
      { src: icon512.src, sizes: "512x512", type: "image/png" },
      {
        src: maskable512.src,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
