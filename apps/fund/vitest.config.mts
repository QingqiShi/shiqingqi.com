import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reactCompilerVitePlugins } from "@tuja/babel-plugins/react-compiler";
import react from "@vitejs/plugin-react";
import { defaultClientConditions, defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";
import { babelPlugins } from "./babel-plugins.mjs";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const domTests = ["src/**/*.test.tsx", "src/**/*.dom.test.ts"];
// `vi.mock` of a package has no effect in a worker where an earlier test file
// loaded that package.
const isolatedTests = "src/**/*.isolated.test.ts";

export default defineConfig({
  plugins: [
    ...reactCompilerVitePlugins({
      include: /(?:apps\/fund|packages\/(?:i18n|ui))\/src\/.*\.tsx?$/,
      babel: {
        presets: [
          [
            "@babel/preset-env",
            {
              targets: { node: "current" },
              modules: false,
            },
          ],
          [
            "@babel/preset-react",
            {
              runtime: "automatic",
            },
          ],
          "@babel/preset-typescript",
        ],
        plugins: babelPlugins({ test: true }),
      },
    }),
    react({
      jsxRuntime: "automatic",
    }),
  ],
  test: {
    globals: true,
    passWithNoTests: true,
    // PGlite suites copy a migrated database in `beforeAll`; a loaded CI
    // runner can need far more than the 10 s default.
    testTimeout: 30_000,
    hookTimeout: 120_000,
    globalSetup: ["./src/testing/migrate-test-db.ts"],
    exclude: [
      "src/**/*.eval.ts",
      "**/node_modules/**",
      "**/dist/**",
      "**/.next/**",
    ],
    // Most tests do not use the DOM, and jsdom is slow to start. Thus only
    // `.test.tsx` and `.dom.test.ts` files get jsdom.
    projects: [
      {
        extends: true,
        test: {
          name: "dom",
          environment: require.resolve("@tuja/test-support/jsdom-web-storage"),
          setupFiles: ["./src/testing/test-setup.ts"],
          include: domTests,
        },
      },
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          // A new worker for each file spends more time on loading the
          // packages than on the tests. Vitest still loads our own modules
          // again for each file, and the setup file gives back the globals.
          isolate: false,
          setupFiles: [require.resolve("@tuja/test-support/shared-worker")],
          include: ["src/**/*.test.ts"],
          exclude: [...domTests, isolatedTests],
        },
      },
      {
        extends: true,
        test: {
          name: "isolated",
          environment: "node",
          include: [isolatedTests],
        },
      },
    ],
    coverage: {
      reporter: ["text", "json", "html"],
      exclude: [
        "node_modules/",
        "*.config.{js,ts}",
        "**/*.d.ts",
        "**/*.types.ts",
        "**/types.ts",
      ],
    },
  },
  resolve: {
    conditions: ["test", ...defaultClientConditions],
    alias: {
      "#src": path.resolve(__dirname, "./src"),
      "server-only": require.resolve("@tuja/test-support/server-only-stub"),
    },
  },
  ssr: {
    resolve: {
      conditions: ["test", ...defaultServerConditions],
    },
  },
});
