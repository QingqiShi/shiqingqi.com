const path = require("node:path");
const { reactCompilerOptions } = require("@tuja/babel-plugins/react-compiler");
const { PHASE_DEVELOPMENT_SERVER } = require("next/constants");

module.exports = async (phase) => {
  const allowedDevOrigins =
    phase === PHASE_DEVELOPMENT_SERVER
      ? await (
          await import("../../scripts/get-local-dev-origins.mjs")
        ).getLocalDevOrigins()
      : [];
  const { FINANCE_ORIGIN } = await import("./src/finance-origin.mjs");
  const { BUDDY_ORIGIN } = await import("./src/buddy-origin.mjs");
  /** @type {import('next').NextConfig} */
  const nextConfig = {
    reactStrictMode: true,
    allowedDevOrigins,
    // `src/proxy.ts` reads this to trust a same-host Referer in development.
    env: { ALLOWED_DEV_ORIGINS: allowedDevOrigins.join(",") },
    reactCompiler: { ...reactCompilerOptions },
    // Type-checking runs as a dedicated CI job (build:tsc), so skip the
    // redundant in-build type-check pass to keep `next build` lean. (Linting
    // is enforced by the dedicated CI `lint` job; Next 16 no longer runs
    // ESLint during `next build`.)
    typescript: { ignoreBuildErrors: true },
    experimental: {
      // Next 16.3 defaults to the `typescript` package's CLI binary, but our
      // workspace aliases that package to `@typescript/typescript6`, which
      // ships the compiler API without a `tsc` binary. Use the API instead.
      useTypeScriptCli: false,
      // Next 16.3 caches Turbopack's dev task graph on disk. Restoring that
      // cache panics turbo-tasks when a source file is replaced under a
      // running dev server ("Restore of All for task ... failed"), which
      // aborts the whole server. Rebuild from memory until upstream fixes it.
      turbopackFileSystemCacheForDev: false,
      // The build cache cannot see the StyleX babel plugin's internal
      // resolution of cross-package `.stylex` imports. When a `defineVars`
      // file moves, its var hashes change. A consumer module that did not
      // change is then restored from the cache with the old hashes, so the
      // shipped JS references classes that the new stylesheet does not define
      // (#2761 broke all anchor colors in production this way). Build cold
      // until the cache can track those hidden inputs.
      turbopackFileSystemCacheForBuild: false,
      // Lightning CSS turns `light-dark()` into `var()` fallbacks, which
      // resolve on the root where each token is declared. A `color-scheme` on
      // a subtree, such as a ThemeFrame, then does not change the tokens in
      // it. Keep `light-dark()` native, so that each token
      // resolves on the element that uses it. `serwist build` loads this
      // file without Turbopack and warns that the option needs
      // `useLightningcss`. Turbopack does not need it, so ignore the warning.
      lightningCssFeatures: { exclude: ["light-dark"] },
    },
    transpilePackages: [
      "@tuja/analytics",
      "@tuja/i18n",
      "@tuja/next-links",
      "@tuja/pwa-runtime-caching",
      "@tuja/server-clients",
      "@tuja/ui",
    ],
    outputFileTracingRoot: path.resolve(__dirname, "../.."),
    turbopack: {
      rules: {
        "*.glsl": {
          loaders: ["raw-loader"],
          as: "*.js",
        },
      },
    },
    async redirects() {
      // https://nextjs.org/docs/app/api-reference/config/next-config-js/redirects
      // The /component-library route was renamed to /design-system. Keep
      // permanent redirects so existing bookmarks and shared links continue
      // to work for both the default (en, no prefix) and zh locales. The same
      // holds for the design-system pages that were merged, renamed or moved.
      const moved = [
        ["/component-library", "/design-system"],
        [
          "/design-system/components/anchor-button",
          "/design-system/components/button",
        ],
        ["/design-system/components/chip", "/design-system/components/button"],
        [
          "/design-system/components/tab-bar",
          "/design-system/components/tab-view",
        ],
        [
          "/design-system/components/sidebar-layout",
          "/design-system/components/navigation-split-view",
        ],
        [
          "/design-system/foundations/spacing",
          "/design-system/foundations/layout",
        ],
        [
          "/design-system/foundations/borders",
          "/design-system/foundations/surfaces",
        ],
        [
          "/design-system/foundations/effect-layer",
          "/design-system/effect-layer",
        ],
        [
          "/design-system/foundations/voice",
          "/design-system/foundations/accessibility",
        ],
        [
          "/design-system/foundations/get-started",
          "/design-system/get-started",
        ],
      ];
      // Finance moved to its own origin, where it is at the root.
      const financeMoved = [
        ["/finance/:path*", "/:path*"],
        // Finance does not add the default locale to a path with a dot, so
        // the manifest must keep its "/en" prefix.
        ["/en/finance/manifest.webmanifest", "/en/manifest.webmanifest"],
        ["/en/finance/:path*", "/:path*"],
        ["/zh/finance/:path*", "/zh/:path*"],
        ["/api/finance/:path*", "/api/:path*"],
      ];
      // Buddy replaced the pixel creature creator and the sprite editor.
      const buddyMoved = ["/pixel-creature-creator", "/sprite-editor"].flatMap(
        (source) => [
          [source, "/"],
          [`/en${source}`, "/"],
          [`/zh${source}`, "/zh"],
        ],
      );
      // The jobs and the schools had a page each. The home page now has them.
      const resumeMoved = ["/experiences", "/education"].flatMap((source) => [
        [source, "/#resume"],
        [`/zh${source}`, "/zh#resume"],
      ]);
      return [
        // `:rest*` also matches an empty rest. Thus one rule sends a moved
        // page and each page below it, such as its Lab, to the new path.
        ...moved.flatMap(([source, destination]) => [
          {
            source: `${source}/:rest*`,
            destination: `${destination}/:rest*`,
            permanent: true,
          },
          {
            source: `/zh${source}/:rest*`,
            destination: `/zh${destination}/:rest*`,
            permanent: true,
          },
        ]),
        ...financeMoved.map(([source, destination]) => ({
          source,
          destination: `${FINANCE_ORIGIN}${destination}`,
          permanent: true,
        })),
        ...buddyMoved.map(([source, destination]) => ({
          source: `${source}/:rest*`,
          destination: `${BUDDY_ORIGIN}${destination}`,
          permanent: true,
        })),
        ...resumeMoved.map(([source, destination]) => ({
          source: `${source}/:page`,
          destination,
          permanent: true,
        })),
      ];
    },
    async headers() {
      // https://nextjs.org/docs/app/api-reference/config/next-config-js/headers#options
      const securityHeaders = [
        {
          key: "X-DNS-Prefetch-Control",
          value: "on",
        },
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
        {
          key: "X-Content-Type-Options",
          value: "nosniff",
        },
        {
          key: "X-Frame-Options",
          value: "DENY",
        },
        {
          key: "Content-Security-Policy",
          value: "frame-ancestors 'none'",
        },
        // A page path can hold a token, so `Referer` holds only the origin.
        {
          key: "Referrer-Policy",
          value: "strict-origin",
        },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
        },
      ];

      return [
        {
          source: "/(.*)",
          headers: securityHeaders,
        },
        // A header, not `robots` metadata: Next streams the metadata of a title's
        // page into the body, and a crawler looks for `noindex` in the head.
        ...["/movie-database/:path*", "/zh/movie-database/:path*"].map(
          (source) => ({
            source,
            headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
          }),
        ),
        {
          // Match hashed PWA icons: pwa-192x192.a1b2c3d4.png
          source: "/pwa-:size(\\d+x\\d+).:hash([a-f0-9]{8}).png",
          headers: [
            {
              key: "Cache-Control",
              value: "public, max-age=31536000, immutable",
            },
          ],
        },
        {
          source: "/fonts/haffer-1/:file*",
          headers: [
            {
              key: "Cache-Control",
              value: "public, max-age=31536000, immutable",
            },
          ],
        },
      ];
    },
  };

  return nextConfig;
};
