import type { MetadataRoute } from "next";
import { BASE_URL } from "#src/base-url.ts";

// A crawler must read a page to see its `noindex`, so no page is disallowed
// here: a disallowed page that other pages link to can still stay in the
// index.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
