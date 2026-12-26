import { serwist } from "@serwist/next/config";

export default await serwist({
  swSrc: "src/pwa/sw.ts",
  swDest: "public/sw.js",
  // A precache downloads the code of every page of the site on the first visit
  // to any page. The runtime caching in sw.ts keeps what a visit uses instead.
  globPatterns: [],
  precachePrerendered: false,
});
