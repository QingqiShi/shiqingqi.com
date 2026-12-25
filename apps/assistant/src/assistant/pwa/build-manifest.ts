import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import type { MetadataRoute } from "next";
import { CANVAS_COLORS } from "#src/theme/canvas-colors.ts";
import icon192 from "./assistant-icon-192.png";
import icon512 from "./assistant-icon-512.png";
import maskable512 from "./assistant-icon-maskable-512.png";

const COPY = {
  en: {
    name: "Qi Assistant",
    shortName: "Assistant",
    description:
      "Your inbox filed into folders, and a morning report of what needs you.",
  },
  zh: {
    name: "Qi Assistant",
    shortName: "Qi Assistant",
    description: "替你把收件箱归入文件夹，每天早上一份晨报，告诉你要处理什么。",
  },
} satisfies Record<SupportedLocale, Record<string, string>>;

export function buildManifest(locale: SupportedLocale): MetadataRoute.Manifest {
  return {
    id: "/",
    name: COPY[locale].name,
    short_name: COPY[locale].shortName,
    description: COPY[locale].description,
    lang: locale,
    start_url: getLocalePath("/", locale),
    // The Language preference moves between `/` and `/zh`.
    // With a narrower scope, the other language would open outside the app.
    scope: "/",
    display: "standalone",
    share_target: {
      action: getLocalePath("/todos", locale),
      method: "GET",
      enctype: "application/x-www-form-urlencoded",
      params: { title: "title", text: "text", url: "url" },
    },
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
