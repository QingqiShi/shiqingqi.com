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
  /** @type {import('next').NextConfig} */
  const nextConfig = {
    reactStrictMode: true,
    allowedDevOrigins,
    // `isAllowedOrigin` of `@tuja/server-auth` reads this to allow a passkey ceremony on a LAN dev host.
    env: { ALLOWED_DEV_ORIGINS: allowedDevOrigins.join(",") },
    reactCompiler: { ...reactCompilerOptions },
    // The CI `tsc` job does the type check, so `next build` does not.
    typescript: { ignoreBuildErrors: true },
    experimental: {
      // Keep a page that the client fetched for 5 minutes, so that a switch
      // back to a tab shows at once.
      staleTimes: { dynamic: 300 },
      // The workspace aliases `typescript` to `@typescript/typescript6`,
      // which has the compiler API but no `tsc` binary.
      useTypeScriptCli: false,
      // Turbopack panics when it restores its dev cache after a source file
      // is replaced under a running dev server.
      turbopackFileSystemCacheForDev: false,
      // The build cache cannot see how the StyleX Babel plugin resolves
      // `.stylex` imports across packages. It can restore a module with old
      // var hashes, which breaks the styles in production (#2761).
      turbopackFileSystemCacheForBuild: false,
      // Keep `light-dark()` native, so that a `color-scheme` on a subtree
      // changes the colour tokens in it (see apps/web/next.config.js).
      lightningCssFeatures: { exclude: ["light-dark"] },
    },
    transpilePackages: [
      "@tuja/agent-harness",
      "@tuja/auth-ui",
      "@tuja/concurrency",
      "@tuja/i18n",
      "@tuja/next-links",
      "@tuja/server-auth",
      "@tuja/server-clients",
      "@tuja/server-db",
      "@tuja/server-email",
      "@tuja/ui",
    ],
    outputFileTracingRoot: path.resolve(__dirname, "../.."),
    async redirects() {
      return (await import("./src/moved-paths.mjs")).movedPaths;
    },
    async headers() {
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
