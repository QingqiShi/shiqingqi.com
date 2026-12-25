import type { MetadataRoute } from "next";
import icon192 from "#src/pwa/trips-icon-192.png";
import icon512 from "#src/pwa/trips-icon-512.png";
import maskable512 from "#src/pwa/trips-icon-maskable-512.png";

// Installable PWA manifest so the planner can be added to a home screen and
// opened on the road without a connection (the service worker serves cached
// pages and assets).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "旅行计划",
    short_name: "旅行计划",
    description: "自驾行程：每日安排、景点、餐厅与住宿。",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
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
