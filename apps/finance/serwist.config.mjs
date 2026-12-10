import { serwist } from "@serwist/next/config";

export default await serwist({
  swSrc: "src/pwa/sw.ts",
  swDest: "public/sw.js",
  // HTML pages are runtime-cached as users browse them. Precaching HTML has
  // little value, because client-side navigation fetches RSC payloads, not HTML.
  precachePrerendered: false,
  globIgnores: ["**/pwa-*.png", "**/vercel.svg", "**/next.svg"],
});
