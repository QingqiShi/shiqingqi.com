import comments from "@eslint-community/eslint-plugin-eslint-comments";
import eslintReact from "@eslint-react/eslint-plugin";
import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import turboConfig from "eslint-config-turbo/flat";
import importPlugin from "eslint-plugin-import-x";
import reactHooks from "eslint-plugin-react-hooks";
import eslintPluginUnicorn from "eslint-plugin-unicorn";
import { defineConfig } from "eslint/config";
import { builtinRules } from "eslint/use-at-your-own-risk";
import { createRequire } from "node:module";
import tsEslint from "typescript-eslint";

const require = createRequire(import.meta.url);
const tujaPlugin = require("@tuja/eslint-plugin");

const anchorNameLimit = {
  limit: "string",
  reason: "An anchor name is a dashed ident, e.g. `--name`.",
};

// A ban with a narrower scope than the base config is a copy of
// `no-restricted-syntax` or `no-restricted-imports` under its own name. Flat
// config does not merge the options of one rule from two config objects, so
// one shared rule needs an object for each mix of scopes.
const noRestrictedSyntax = builtinRules.get("no-restricted-syntax");
const restrictedPlugin = {
  rules: {
    "stylex-babel-plugin": noRestrictedSyntax,
    "tmdb-query-fn": noRestrictedSyntax,
    "reduced-motion": noRestrictedSyntax,
    "type-assertion": noRestrictedSyntax,
    "class-component": noRestrictedSyntax,
    "browser-typegpu": builtinRules.get("no-restricted-imports"),
    "trip-tables": builtinRules.get("no-restricted-imports"),
    "buddy-tables": builtinRules.get("no-restricted-imports"),
    "buddy-raw-sql": noRestrictedSyntax,
    "assistant-owner-db": builtinRules.get("no-restricted-imports"),
    "assistant-user-scope": builtinRules.get("no-restricted-imports"),
    "assistant-verified-session": builtinRules.get("no-restricted-imports"),
    "assistant-owner-tables": builtinRules.get("no-restricted-imports"),
    "assistant-owner-sql": noRestrictedSyntax,
    "assistant-dynamic-import": noRestrictedSyntax,
    "pool-transaction": noRestrictedSyntax,
    "vercel-observability": builtinRules.get("no-restricted-imports"),
    "fund-research": builtinRules.get("no-restricted-imports"),
    "fund-team": builtinRules.get("no-restricted-imports"),
    "fund-server": builtinRules.get("no-restricted-imports"),
  },
};

// The modules of the effect layer that run TypeGPU. Only
// `packages/ui/codegen/generate-wgsl.ts` loads them, and it resolves them to
// the WGSL and the plain layouts of `src/_generated/wgsl`.
const effectLayerTypegpuModules = [
  "*-layout",
  "*-simulation",
  "black-hole-shader",
  "debug-shader",
  "dust-shader",
  "liquid-shader",
  "pond-shader",
  "ring-light-shader",
  "ripple-shader",
  "slider-liquid-shader",
  "spectrum-shader",
  "content-at",
  "dust-page-position",
  "edge-point",
  "effect-clip",
  "effect-element-distance",
  "element-quad",
  "liquid-lens",
  "liquid-surface",
  "lit-edge",
  "pcg",
  "refraction-offset",
  "to-track-frame",
  "track-at",
];
const browserTypegpuRule = (directory) => [
  "error",
  {
    patterns: [
      {
        regex: "^typegpu(/|$)",
        allowTypeImports: true,
        message:
          "The browser loads no TypeGPU. Import only its types, with `import type`. A new module that runs TypeGPU goes in `effectLayerTypegpuModules`.",
      },
      {
        regex: `${directory}(${effectLayerTypegpuModules
          .map((name) => name.replaceAll("*", "[a-z-]+"))
          .join("|")})\\.ts$`,
        allowTypeImports: true,
        message:
          "This module runs TypeGPU, which the browser does not load. Import only its types, or import the resolved layout from `_generated/wgsl/layouts.ts`. A new module that runs TypeGPU goes in `effectLayerTypegpuModules`.",
      },
    ],
  },
];

const noUnusedVarsOptions = {
  args: "all",
  argsIgnorePattern: "^_",
  caughtErrors: "all",
  caughtErrorsIgnorePattern: "^_",
  destructuredArrayIgnorePattern: "^_",
  varsIgnorePattern: "^_",
  ignoreRestSiblings: true,
};

const stylexPluginsMessage =
  "Take the StyleX Babel plugins from `stylexPlugins()` in `@tuja/babel-plugins/stylex-plugins`, so every build runs the breakpoints plugin first and the shared options.";

export default defineConfig([
  {
    ignores: [
      "eslint.config.mjs",
      "apps/*/src/_generated/**/*",
      "packages/*/src/_generated/**/*",
      "packages/system-palette-codegen/src/vendor/**/*",
      "apps/*/.next/**/*",
      "apps/*/next-env.d.ts",
      "apps/*/public/sw.js",
      "apps/*/playwright-report/**/*",
      ".claude/**/*",
      "**/node_modules/**/*",
    ],
  },
  reactHooks.configs.flat["recommended-latest"],
  js.configs.recommended,
  ...tsEslint.configs.strictTypeChecked,
  eslintReact.configs["recommended-typescript"],
  ...turboConfig,
  {
    plugins: {
      "import-x": importPlugin,
      unicorn: eslintPluginUnicorn,
      "@tuja": tujaPlugin,
      restricted: restrictedPlugin,
      "@eslint-community/eslint-comments": comments,
    },
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: {
      noInlineConfig: true,
    },
    rules: {
      // A long file hides its structure. This limit makes the author divide
      // the module. Do not add an exception for a file that a person edits.
      "max-lines": [
        "error",
        { max: 600, skipBlankLines: false, skipComments: false },
      ],
      // This rule replaces @stylexjs/valid-styles. Its doc header gives the
      // reason.
      "@tuja/valid-styles": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/consistent-type-exports": "error",
      // typescript-eslint 8.73.0 added this rule to strictTypeChecked. When it
      // runs, no-unsafe-argument finds a false `any` in a destructuring
      // default, such as `{ now, deadline = new Date(now.getTime() + ms) }`.
      "@typescript-eslint/no-unsafe-class-instance-assignment": "off",
      "import-x/no-relative-packages": "error",
      "import-x/order": [
        "error",
        {
          pathGroups: [
            {
              pattern: "#src/**/*",
              group: "parent",
              position: "before",
            },
          ],
          alphabetize: {
            order: "asc",
            orderImportKind: "asc",
            caseInsensitive: true,
          },
        },
      ],
      "one-var": ["error", "never"],
      "no-restricted-syntax": [
        "error",
        {
          // Only catches the `opacity: { ":disabled": … }` shape. A bare
          // `opacity: 0.3` can't be restricted without flagging the shimmer and
          // spinner fades, which are not this token.
          selector:
            'Property[key.name="opacity"] > ObjectExpression > Property[key.value=":disabled"] > Literal[value=type(number)]',
          message:
            "Use `opacity.disabled` from tokens.stylex. Hand-picked disabled fades drifted to five different values before it existed.",
        },
        {
          selector:
            'CallExpression[callee.object.name="vi"][callee.property.name=/^(mock|doMock)$/][arguments.0.value="server-only"]',
          message:
            "Vitest aliases `server-only` to a stub, so a mock of it does nothing.",
        },
        {
          selector:
            'MemberExpression[object.property.name="env"]:matches([property.name="NODE_ENV"], [property.value="NODE_ENV"]), VariableDeclarator[init.property.name="env"] > ObjectPattern > Property:matches([key.name="NODE_ENV"], [key.value="NODE_ENV"])',
          message:
            "Import `DEV` from `esm-env`. For a test run, use a `test` export condition, as `@tuja/i18n` does with `#is-test`.",
        },
        {
          selector: 'CallExpression[callee.property.name="prefetch"]',
          message:
            "Nothing prefetches a route: a screen loads when the visitor opens it.",
        },
        {
          selector:
            'ImportDeclaration[source.value="react"] > ImportSpecifier[imported.name=/^(useMemo|useCallback|memo)$/], MemberExpression[object.name="React"][property.name=/^(useMemo|useCallback|memo)$/]',
          message:
            "React Compiler memoizes components and hooks. Remove the manual `useMemo`, `useCallback`, or `memo`.",
        },
      ],
      "restricted/class-component": [
        "error",
        {
          // `render` with JSX catches a class that does not extend a React
          // class, and a base class that the name match misses.
          selector:
            ':matches(ClassDeclaration, ClassExpression):matches([superClass.name=/^(Pure)?Component$/], [superClass.property.name=/^(Pure)?Component$/], :has(MethodDefinition[key.name="render"] :matches(JSXElement, JSXFragment)))',
          message:
            "Write a function component and use hooks. A class component is not allowed. A React error boundary needs a class, so scope it in this config with a reason.",
        },
      ],
      "restricted/type-assertion": [
        "error",
        {
          // Carve-outs: `as const`, and assertions directly on JSON parsing
          // (`JSON.parse(x) as T`, `res.json() as T`, `(await res.json()) as
          // T`) — the untyped-data trust boundary where the type system has
          // nothing to offer without runtime validation.
          selector:
            'TSAsExpression:not([typeAnnotation.typeName.name="const"]):not([expression.callee.object.name="JSON"][expression.callee.property.name="parse"]):not([expression.callee.property.name="json"]):not([expression.argument.callee.property.name="json"])',
          message:
            "Type assertions hide real type errors. Prefer `satisfies`, a type guard, or schema validation. (`as const` and JSON-parse results are allowed.)",
        },
        {
          selector: "TSTypeAssertion",
          message:
            "Angle-bracket type assertions are banned for the same reason as `as`.",
        },
      ],
      "restricted/stylex-babel-plugin": [
        "error",
        {
          selector:
            ':not(ImportDeclaration) > Literal[value="@stylexjs/babel-plugin"]',
          message: stylexPluginsMessage,
        },
        {
          selector:
            'ImportDeclaration[source.value="@stylexjs/babel-plugin"]:not([importKind="type"])',
          message: stylexPluginsMessage,
        },
      ],
      // `noInlineConfig` makes a directive comment do nothing. This rule
      // reports the comment, so it does not stay in the code. If a rule is
      // wrong for a file, change the rule or its scope in this config.
      "@eslint-community/eslint-comments/no-use": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-expect-error": true, "ts-ignore": true, "ts-nocheck": true },
      ],
      "@typescript-eslint/no-inferrable-types": "error",
      // The build runs React Compiler with `panicThreshold: "all_errors"`, so
      // code it cannot compile fails the build. These rules report most of
      // that code in the editor. This plugin has a newer copy of the
      // compiler, so the build can fail on code that these rules accept.
      "react-hooks/todo": "error",
      "react-hooks/unsupported-syntax": "error",
      "react-hooks/syntax": "error",
      "react-hooks/invariant": "error",
      "@eslint-react/set-state-in-effect": "off",
      // Positional lists (frames, cells, code lines) are common here and the
      // index IS the identity — the rule flagged only correct uses.
      "@eslint-react/no-array-index-key": "off",
      "unicorn/no-unused-properties": "error",
      "@tuja/no-t-outside-render": "error",
      "@tuja/no-banned-copy-words": "error",
      "@tuja/no-single-use-literal-alias": "error",
      // @tuja/no-unnecessary-use-prefix replaces this rule. Its doc header
      // gives the reason.
      "@eslint-react/no-unnecessary-use-prefix": "off",
      "@tuja/no-unnecessary-use-prefix": "error",
      "@typescript-eslint/no-unused-vars": ["error", noUnusedVarsOptions],
    },
  },
  {
    // Only `getSnapshotBeforeUpdate` reads the DOM before React changes it.
    files: ["packages/ui/src/shells/leaving-copy-taker.tsx"],
    rules: {
      "restricted/class-component": "off",
    },
  },
  {
    // A Lab sample is the code that the reader copies, so it cannot read the
    // Lab state. Thus the Lab finds the followed link in the sample and
    // changes its `current`.
    files: ["apps/web/src/design-system/lab/mark-current.ts"],
    rules: {
      "@eslint-react/no-children-map": "off",
      "@eslint-react/no-children-to-array": "off",
      "@eslint-react/no-clone-element": "off",
    },
  },
  // A `declare module "react"` augmentation must use the same type parameter
  // names as the React declaration (TS2428). Thus `T` stays unused.
  {
    files: ["apps/web/src/babel.d.ts", "packages/ui/src/css-prop.d.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { ...noUnusedVarsOptions, varsIgnorePattern: "^(_|T$)" },
      ],
    },
  },
  // A Lab lets the visitor pair props that the component's types forbid.
  // Thus the Specimen's props do not have the component's prop type.
  {
    files: ["apps/web/src/design-system/lab/render-specimen.tsx"],
    rules: {
      "restricted/type-assertion": "off",
    },
  },
  // `document.execCommand("copy")` is deprecated, but it is the only copy
  // method in a non-secure context (HTTP on a LAN address, some webviews).
  {
    files: ["packages/ui/src/browser/copy-text-to-clipboard.ts"],
    rules: {
      "@typescript-eslint/no-deprecated": [
        "error",
        { allow: [{ from: "lib", name: "execCommand" }] },
      ],
    },
  },
  // The `MediaQueryList` interface makes the deprecated `addListener` and
  // `removeListener` members necessary, so the jsdom stub must include them.
  // For a property in an object literal, this rule matches `allow` against the
  // type of the object, not against the name of the property.
  {
    files: ["packages/ui/src/test-support/install-jsdom-shims.ts"],
    rules: {
      "@typescript-eslint/no-deprecated": [
        "error",
        { allow: [{ from: "lib", name: "MediaQueryList" }] },
      ],
    },
  },
  // `UseSuspenseInfiniteQueryResult` makes the deprecated `isInitialLoading`
  // member necessary, so the query-result stub in this test must include it.
  // The `allow` option cannot permit only that member: for a property in an
  // object literal, this rule matches `allow` against the type of the object,
  // and this type has no name.
  {
    files: ["apps/web/src/movie-database/media-grid.test.tsx"],
    rules: {
      "@typescript-eslint/no-deprecated": "off",
    },
  },
  {
    files: ["packages/babel-plugins/**"],
    rules: {
      "restricted/stylex-babel-plugin": "off",
    },
  },
  {
    files: ["apps/web/src/**"],
    ignores: ["apps/web/src/movie-database/tmdb/queries/**"],
    rules: {
      "restricted/tmdb-query-fn": [
        "error",
        {
          selector:
            'ObjectExpression > Property:matches([key.name="queryFn"], [key.value="queryFn"])',
          message:
            "Define a TMDB query's `queryFn` in `#src/movie-database/tmdb/queries/`, so each query has one params-to-call mapping for client and server.",
        },
      ],
    },
  },
  {
    files: [
      "apps/web/src/**",
      "apps/finance/src/**",
      "apps/assistant/src/**",
      "apps/buddy/src/**",
      "apps/trip-planner/src/**",
      "apps/fund/src/**",
      "apps/agents/src/**",
      "packages/auth-ui/src/**",
      "packages/ui/src/**",
    ],
    ignores: [
      "**/*.{test,spec}.{ts,tsx}",
      "apps/web/src/testing/**",
      "apps/finance/src/testing/**",
      "apps/assistant/src/testing/**",
      "apps/buddy/src/testing/**",
      "apps/trip-planner/src/testing/**",
      "apps/fund/src/testing/**",
      "apps/agents/src/testing/**",
      "packages/ui/src/test-setup.ts",
      "packages/ui/src/test-support/**",
    ],
    rules: {
      "restricted/reduced-motion": [
        "error",
        {
          selector:
            'CallExpression:matches([callee.name="matchMedia"], [callee.property.name="matchMedia"]) :matches(Literal[value=/prefers-reduced-motion/], TemplateElement[value.raw=/prefers-reduced-motion/])',
          message:
            "Read reduced motion through `useReducedMotion()` from `@tuja/ui/motion/use-reduced-motion`, or through `prefersReducedMotion()` from `@tuja/ui/motion/prefers-reduced-motion` inside an effect.",
        },
        {
          selector:
            ":not(CallExpression) > Literal[value=/^\\(prefers-reduced-motion\\s*[:)]/]",
          message:
            "Use `REDUCED_MOTION_QUERY` from `@tuja/ui/motion/prefers-reduced-motion`. It comes from the StyleX const, so the script side and the style side cannot drift.",
        },
        {
          selector:
            'UnaryExpression[operator="typeof"]:matches([argument.name="matchMedia"], [argument.property.name="matchMedia"])',
          message:
            "Every supported browser has `matchMedia`, and the jsdom test setup installs one. Do not guard it.",
        },
      ],
    },
  },
  // Design-system conventions that only the @tuja/ui source has to keep.
  // The app consumes the same radius tokens, which carry the no-corner-shape
  // fallback, so an unpaired radius there drifts by browser too.
  {
    files: [
      "packages/ui/src/**/*.{ts,tsx}",
      "packages/auth-ui/src/**/*.{ts,tsx}",
      "apps/web/src/**/*.{ts,tsx}",
      "apps/finance/src/**/*.{ts,tsx}",
      "apps/assistant/src/**/*.{ts,tsx}",
      "apps/buddy/src/**/*.{ts,tsx}",
      "apps/trip-planner/src/**/*.{ts,tsx}",
      "apps/fund/src/**/*.{ts,tsx}",
      "apps/agents/src/**/*.{ts,tsx}",
    ],
    ignores: ["**/*.test.{ts,tsx}", "**/test-setup.ts"],
    rules: {
      "@tuja/require-corner-shape": "error",
    },
  },
  // A line of prose takes its length from the Measure. The tokens define it.
  {
    files: [
      "apps/*/src/**/*.{ts,tsx}",
      "packages/auth-ui/src/**/*.{ts,tsx}",
      "packages/ui/src/**/*.{ts,tsx}",
    ],
    ignores: ["**/*.test.{ts,tsx}", "packages/ui/src/tokens.stylex.ts"],
    rules: {
      "@tuja/require-measure": "error",
    },
  },
  // Content sits in the page column, with the page gutter. Only @tuja/ui
  // builds them from the cap and the safe area.
  {
    files: ["apps/*/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      "@tuja/require-page-column": "error",
    },
  },
  // An icon takes its size and colour from its parent, and names its weight.
  {
    files: [
      "apps/*/src/**/*.tsx",
      "packages/auth-ui/src/**/*.tsx",
      "packages/ui/src/**/*.tsx",
    ],
    ignores: ["**/*.test.tsx"],
    rules: {
      "@tuja/require-icon-sizing": "error",
    },
  },
  {
    files: ["packages/ui/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/test-setup.ts"],
    rules: {
      "@tuja/require-package-export": "error",
    },
  },
  // A tap on a touch screen leaves `:hover` matching until the next tap
  // elsewhere, so a hover style applies only where a pointer can hover.
  {
    files: [
      "apps/*/src/**/*.{ts,tsx}",
      "packages/auth-ui/src/**/*.{ts,tsx}",
      "packages/ui/src/**/*.{ts,tsx}",
    ],
    ignores: ["**/*.test.{ts,tsx}", "**/test-setup.ts"],
    rules: {
      "@tuja/require-hover-media": "error",
      "@tuja/no-partial-hover-underline": "error",
    },
  },
  // An animated block size lays out the page on each frame. What lies below
  // moves with `translate` through `FlowBlock` instead.
  {
    files: [
      "apps/*/src/**/*.{ts,tsx}",
      "packages/auth-ui/src/**/*.{ts,tsx}",
      "packages/ui/src/**/*.{ts,tsx}",
    ],
    ignores: [
      "**/*.test.{ts,tsx}",
      "**/test-setup.ts",
      // These files change the height of a box that is out of the flow, so no
      // other box moves. A scale changes the corner radius of the box or the
      // line width of its drawing, so these motions stay until a new design.
      "packages/ui/src/actions/use-surface-morph.ts",
      "packages/ui/src/motion/create-fill.ts",
      "packages/ui/src/motion/fly-shared.ts",
    ],
    rules: {
      "@tuja/no-layout-animation": "error",
    },
  },
  // A link or button that fills only on hover takes the one primitive, which
  // also carries its press, selected state, focus ring and touch feel.
  {
    files: ["apps/*/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      "@tuja/require-quiet-surface": "error",
    },
  },
  // A gap between siblings names its relationship. The primitives and the
  // tokens define the steps, so they are not in scope.
  {
    files: [
      "apps/*/src/**/*.{ts,tsx}",
      "packages/auth-ui/src/**/*.{ts,tsx}",
      "packages/ui/src/**/*.{ts,tsx}",
    ],
    ignores: [
      "**/*.test.{ts,tsx}",
      "packages/ui/src/primitives/**",
      "packages/ui/src/tokens.stylex.ts",
      // These specimens draw a page at thumbnail scale. Their gaps are drawn
      // sizes, not relationships.
      "apps/web/src/design-system/specimens/{header-footer-layout,progressive-blur,sticky-controls,movie-detail,scroll-mask}-specimen.tsx",
      // The effect test benches set physics distances: the reach of a fan, or
      // the strip of page that a test reads for dust.
      "apps/web/src/design-system/sections/effect-layer/*-test-bench.tsx",
    ],
    rules: {
      "@tuja/require-rhythm-spacing": [
        "error",
        { gapTokenGroups: ["gridlineTokens"] },
      ],
    },
  },
  // Lines of text in one item take no gap, because their line height spaces
  // them.
  {
    files: [
      "apps/*/src/**/*.tsx",
      "packages/auth-ui/src/**/*.tsx",
      "packages/ui/src/**/*.tsx",
    ],
    ignores: ["**/*.test.tsx"],
    rules: {
      "@tuja/require-text-stack": "error",
    },
  },
  // Text takes its size from a type role. The primitives and the tokens define
  // the roles, so they are not in scope.
  {
    files: [
      "apps/*/src/**/*.{ts,tsx}",
      "packages/auth-ui/src/**/*.{ts,tsx}",
      "packages/ui/src/**/*.{ts,tsx}",
    ],
    ignores: [
      "**/*.test.{ts,tsx}",
      "packages/ui/src/primitives/**",
      "packages/ui/src/tokens.stylex.ts",
      // These drawings and specimens set type at a drawn size: a page at
      // thumbnail scale, a poster title as artwork, one glyph of a family,
      // each step of a fluid scale side by side, or a token name that must
      // fit on one line.
      "apps/web/src/design-system/sections/examples/typeset-poster.tsx",
      "apps/web/src/design-system/sections/foundations/{families-sections,viewport-scale-specimen,container-scale-specimen,color-names-sections}.tsx",
      // The calculator sizes its keys and its readout to its container.
      "apps/web/src/calculator/calculator-{button,display}.tsx",
      // The "don't" specimen of `Text` shows a raw pixel size on purpose.
      "apps/web/src/design-system/sections/components/hard-coded-type.stylex.ts",
    ],
    rules: {
      "@tuja/require-type-role": "error",
    },
  },
  // These files size type through a token group that changes the size and
  // the line height together, from one type role to the next: the density
  // of a List through `listRowTokens`, the figure of a Stat in a wide or a
  // narrow StatGroup through `statTokens`, and the glyph of an icon-only
  // Button through `buttonTokens`, which each size sets from `controlSize`.
  {
    files: [
      "packages/ui/src/data-display/list-row.tsx",
      "packages/ui/src/data-display/stat.tsx",
      "packages/ui/src/actions/button-shared.stylex.ts",
    ],
    rules: {
      "@tuja/require-type-role": [
        "error",
        { sizeTokenGroups: ["listRowTokens", "statTokens", "buttonTokens"] },
      ],
    },
  },
  // StyleX 0.19 types these properties but its eslint allowlist does not
  // carry them yet. `propLimits` puts them back for the one package that uses
  // them, so a stray one elsewhere still errors.
  {
    files: ["packages/ui/src/**/*.{ts,tsx}"],
    rules: {
      "@tuja/valid-styles": [
        "error",
        {
          propLimits: {
            anchorName: anchorNameLimit,
            positionAnchor: anchorNameLimit,
            WebkitMaskComposite: {
              limit: "string",
              reason:
                "Safari reads only the vendor-prefixed mask-composite, and its keyword set (e.g. `xor`) differs from the standard property's.",
            },
            WebkitMaskClip: {
              limit: "string",
              reason:
                "Safari reads only the vendor-prefixed mask longhands, so the clip ships prefixed beside its mask-image.",
            },
          },
        },
      ],
    },
  },
  {
    files: [
      "packages/ui/src/**/*.stylex.ts",
      "apps/web/src/**/*.stylex.ts",
      "apps/finance/src/**/*.stylex.ts",
      "apps/assistant/src/**/*.stylex.ts",
      "apps/buddy/src/**/*.stylex.ts",
      "apps/trip-planner/src/**/*.stylex.ts",
      "apps/fund/src/**/*.stylex.ts",
      "apps/agents/src/**/*.stylex.ts",
    ],
    rules: {
      "@tuja/only-stylex-exports": "error",
    },
  },
  // A custom property takes its name from `stylex.defineVars`, so that the
  // places that set it and read it cannot drift apart.
  {
    files: [
      "apps/*/src/**/*.{ts,tsx}",
      "packages/auth-ui/src/**/*.{ts,tsx}",
      "packages/ui/src/**/*.{ts,tsx}",
    ],
    ignores: ["**/*.test.{ts,tsx}", "**/test-setup.ts"],
    rules: {
      "@tuja/no-custom-properties": [
        "error",
        {
          allow: [
            {
              pattern: "^--ln-",
              reason:
                "LyteNyte Grid reads its theme from these names, so StyleX cannot hash them.",
            },
            {
              pattern: "^--split-view-stacked$",
              reason:
                "A container style query gives the name of the property as text, and a hashed name has no text to give.",
            },
            {
              pattern: "^--removed-body-scroll-bar-size$",
              reason:
                "react-remove-scroll sets this name on the body while it locks the page scroll.",
            },
          ],
        },
      ],
    },
  },
  // A Playwright fixture names the fixtures it needs in the pattern of its
  // first parameter. A fixture that needs no fixture has an empty pattern.
  {
    files: ["apps/*/e2e/**/*.ts"],
    rules: {
      "no-empty-pattern": ["error", { allowObjectPatternsAsParameters: true }],
    },
  },
  // Next.js rules apply only to the Next.js apps.
  {
    files: ["apps/*/**/*.{js,jsx,ts,tsx}"],
    plugins: {
      "@next/next": nextPlugin,
    },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      // Raw <img> is a deliberate pattern here (TMDB CDN images, data-URI
      // specimens, tiny logos) alongside next/image for static assets — the
      // rule flagged only intentional uses.
      "@next/next/no-img-element": "off",
    },
  },
  // Every link goes through the shared `Link`, which prefetches only on intent.
  {
    files: ["apps/**", "packages/**"],
    ignores: ["packages/next-links/src/link.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "next/link",
              message:
                "Import `Link` from `@tuja/next-links/link`. It prefetches only on intent, when `prefetchOnIntent` is set.",
            },
          ],
        },
      ],
    },
  },
  // The browser loads no TypeGPU: it reads the layouts that codegen resolves.
  // Outside the effect layer, an import names the `effect-layer` directory.
  {
    files: ["packages/ui/src/**/*.{ts,tsx}"],
    ignores: [
      "packages/ui/src/effect-layer/**",
      "packages/ui/src/**/*.test.{ts,tsx}",
    ],
    rules: {
      "restricted/browser-typegpu": browserTypegpuRule("/effect-layer/"),
    },
  },
  {
    files: ["packages/ui/src/effect-layer/**/*.{ts,tsx}"],
    ignores: [
      ...effectLayerTypegpuModules.map(
        (name) => `packages/ui/src/effect-layer/${name}.ts`,
      ),
      "packages/ui/src/**/*.test.{ts,tsx}",
    ],
    rules: { "restricted/browser-typegpu": browserTypegpuRule("^\\./") },
  },
  // A trip shows only to its members. So only the reader, the one writer,
  // the sharing of a trip, its history, where its places are, the AI routes
  // and the assistant's store, server core and routes, which run under
  // row-level security as the signed-in user, and the code that fills the
  // database, reach the trip tables.
  {
    files: ["apps/trip-planner/src/**/*.{ts,tsx}"],
    ignores: [
      "apps/trip-planner/src/db/**",
      "apps/trip-planner/src/assistant/{store,agent,eval}/**",
      "apps/trip-planner/src/assistant/http/{make-assistant-routes,assistant-routes}.ts",
      "apps/trip-planner/src/trips/{get-trips,read-trips,write-trips,trip-routes,import-trip,as-viewer}.ts",
      "apps/trip-planner/src/share/{trip-sharing,sharing-routes,get-sharing}.ts",
      "apps/trip-planner/src/ai/{ai-routes,log-ai-run}.ts",
      "apps/trip-planner/src/history/{trip-history,history-routes,get-history}.ts",
      "apps/trip-planner/src/places/{ensure-trip-places,expire-locations}.ts",
      "apps/trip-planner/src/**/*.test.{ts,tsx}",
    ],
    rules: {
      "restricted/trip-tables": [
        "error",
        {
          patterns: [
            {
              regex:
                "^pg$|^drizzle-orm(/|$)|/db/|/(read-trips|write-trips|import-trip)(\\.ts)?$",
              allowTypeImports: true,
              message:
                "Read a trip with `getTrips` or `getTrip` from `#src/trips/get-trips.ts`, which gives only the trips of the signed-in user. Change one through `/api/trips` (`#src/trips/trip-api.ts`).",
            },
          ],
        },
      ],
    },
  },
  // Sign-in reaches the database, but only its own tables: the users and
  // the tables of sign-in in `auth-schema.ts`. The deletion of an account
  // calls the SQL function `trips_forget_user`, which applies the rule for
  // the trips of the user.
  {
    files: ["apps/trip-planner/src/auth/**/*.ts"],
    ignores: ["apps/trip-planner/src/**/*.test.ts"],
    rules: {
      "restricted/trip-tables": [
        "error",
        {
          patterns: [
            {
              regex:
                "/db/schema(\\.ts)?$|/(read-trips|write-trips|import-trip)(\\.ts)?$",
              allowTypeImports: true,
              message:
                "Sign-in reads only the tables in `#src/db/auth-schema.ts`. Read a trip with `getTrips` or `getTrip` from `#src/trips/get-trips.ts`.",
            },
          ],
        },
      ],
    },
  },
  // A user of Buddy sees only their own rows. So only the stores that run
  // under row-level security as the signed-in user (`asViewer`), the daily
  // archive (`asArchive`), sign-in and the dev tools reach the tables.
  {
    files: ["apps/buddy/src/**/*.{ts,tsx}"],
    ignores: [
      "apps/buddy/src/server/db/**",
      "apps/buddy/src/server/account/own-account.ts",
      "apps/buddy/src/server/macs/{mac-store,make-mac-registry}.ts",
      "apps/buddy/src/server/archive/**",
      "apps/buddy/src/server/auth/**",
      "apps/buddy/src/server/dev/**",
      "apps/buddy/src/testing/**",
      "apps/buddy/src/**/*.test.{ts,tsx}",
    ],
    rules: {
      "restricted/buddy-tables": [
        "error",
        {
          patterns: [
            {
              regex:
                "^pg$|^drizzle-orm(/|$)|/db/(schema|as-viewer|as-archive)(\\.ts)?$",
              allowTypeImports: true,
              message:
                "Read and change a user's rows in a store that runs its queries in `asViewer`, such as `#src/server/account/own-account.ts`, and add the store to this rule in `eslint.config.mjs`.",
            },
          ],
        },
      ],
      "restricted/buddy-raw-sql": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name='execute'], MemberExpression[property.name='$client']",
          message:
            "Run SQL in a store that runs its queries in `asViewer`, such as `#src/server/account/own-account.ts`.",
        },
      ],
    },
  },
  // Sign-in runs as the owner of the tables, before a user is known. It
  // reads only the accounts and the tables of sign-in.
  {
    files: ["apps/buddy/src/server/auth/**/*.ts"],
    ignores: ["apps/buddy/src/**/*.test.ts"],
    rules: {
      "restricted/buddy-tables": [
        "error",
        {
          patterns: [
            {
              regex: "/db/schema(\\.ts)?$",
              importNames: ["macs", "buddyUsageDays", "schema"],
              message:
                "Sign-in reads only the accounts and the tables of sign-in. Read a user's Macs with `macStore` from `#src/server/macs/mac-store.ts`.",
            },
          ],
        },
      ],
    },
  },
  // drizzle's `db.transaction` keeps the connection of the pool when BEGIN
  // fails. The rule finds `db` and `get…Db()` by name only, because the type
  // of the pool database and of a transaction is the same. In Assistant, a
  // `db` outside these files is a `UserScope`, which has its own client.
  // Dev tools, import scripts and the IndexedDB of Finance are not in scope.
  {
    files: [
      "apps/{trip-planner,buddy,finance,fund,agents}/src/**/*.{ts,tsx}",
      "apps/assistant/src/assistant/{auth,db}/**/*.ts",
      "apps/assistant/src/assistant/http/{assistant-proxy,make-user-cron-handler}.ts",
      "apps/assistant/src/app/api/cron/*/route.ts",
      "apps/assistant/src/assistant/report/{capture-handlers,make-capture-handlers}.ts",
    ],
    ignores: [
      "apps/*/src/**/dev/**",
      "apps/*/src/**/testing/**",
      "apps/*/src/**/*-cli.ts",
      "apps/*/src/**/*.test.{ts,tsx}",
      "apps/trip-planner/src/trips/import-trip.ts",
      "apps/finance/src/finance/replica/**",
      "apps/assistant/src/assistant/db/scope-to.ts",
    ],
    rules: {
      "restricted/pool-transaction": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name='transaction']:matches([callee.object.type='Identifier'][callee.object.name='db'], [callee.object.type='CallExpression'][callee.object.callee.name=/^get\\w*Db$/])",
          message:
            "Open a transaction on the pool with `runTransaction(db, work)` from `@tuja/server-db/run-transaction`: drizzle's `db.transaction` keeps the connection when BEGIN fails. A savepoint in an open transaction is `tx.transaction`.",
        },
      ],
    },
  },
  // Assistant holds each user's mail. Code reads a user's rows through a
  // `UserScope`, which runs every statement as `assistant_app` under
  // row-level security. Only sign-in, the session read of the proxy, the
  // crons and the capture token reach the owner of the tables, which row-level
  // security does not limit, and none of them names a table of user data.
  {
    files: ["apps/assistant/src/**/*.{ts,tsx}"],
    ignores: [
      "apps/assistant/src/assistant/db/**",
      "apps/assistant/src/assistant/dev/**",
      "apps/assistant/src/assistant/auth/**",
      "apps/assistant/src/assistant/http/assistant-proxy.ts",
      "apps/assistant/src/app/api/cron/*/route.ts",
      "apps/assistant/src/assistant/report/capture-handlers.ts",
      "apps/assistant/src/**/*.test.{ts,tsx}",
    ],
    rules: {
      "restricted/assistant-owner-db": [
        "error",
        {
          patterns: [
            {
              regex:
                "^pg$|^drizzle-orm/(node-postgres|pglite)(/|$)|/db/get-assistant-db(\\.ts)?$",
              allowTypeImports: true,
              message:
                "Read a user's rows through a `UserScope`: `getUserScope(session)` from `#src/assistant/db/get-user-scope.ts`.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "apps/assistant/src/assistant/auth/**/*.ts",
      "apps/assistant/src/assistant/http/assistant-proxy.ts",
      "apps/assistant/src/assistant/http/make-user-cron-handler.ts",
      "apps/assistant/src/app/api/cron/*/route.ts",
      "apps/assistant/src/assistant/report/capture-handlers.ts",
      "apps/assistant/src/assistant/report/make-capture-handlers.ts",
    ],
    ignores: ["apps/assistant/src/**/*.test.ts"],
    rules: {
      "restricted/assistant-owner-sql": [
        "error",
        {
          selector: [
            "MemberExpression[property.name=/^(execute|query|\\$client|_)$/]",
            "MemberExpression[computed=true][property.value=/^(execute|query|\\$client|_)$/]",
            "CallExpression[callee.property.name=/^(from|update|insert|delete|innerJoin|leftJoin|rightJoin|fullJoin)$/][arguments.0.type=/^(TaggedTemplateExpression|TSAsExpression)$/]",
          ].join(", "),
          message:
            "This module runs as the owner of the tables. Run SQL in a module under `#src/assistant/db/`, or read a user's rows through a `UserScope`.",
        },
      ],
      "restricted/assistant-owner-tables": [
        "error",
        {
          patterns: [
            {
              regex: "/db/schema(\\.ts)?$",
              importNames: [
                "schema",
                "userSettings",
                "mailAccounts",
                "morningReports",
                "morningReportPreviews",
                "todos",
                "todoChecklistItems",
                "captureTokens",
                "pushSubscriptions",
                "agentRuns",
                "agentActions",
              ],
              message:
                "This module runs as the owner of the tables. Read a user's rows through a `UserScope`.",
            },
          ],
        },
      ],
    },
  },
  // A scope is made from the session, the list of users of a cron, or a
  // capture token, never from a user id that a request sends.
  {
    files: ["apps/assistant/src/**/*.{ts,tsx}"],
    ignores: [
      "apps/assistant/src/assistant/db/{get-user-scope,list-user-ids,scope-to}.ts",
      "apps/assistant/src/assistant/http/make-user-cron-handler.ts",
      "apps/assistant/src/assistant/report/capture-token-store.ts",
      "apps/assistant/src/**/testing/**",
      "apps/assistant/src/**/test-*.ts",
      "apps/assistant/src/**/*.test.{ts,tsx}",
    ],
    rules: {
      "restricted/assistant-user-scope": [
        "error",
        {
          patterns: [
            {
              regex: "/db/scope-to(\\.ts)?$",
              importNames: ["scopeTo", "withoutUser"],
              message:
                "Take the scope from the session: `getUserScope(session)` from `#src/assistant/db/get-user-scope.ts`.",
            },
            {
              regex: "/db/list-user-ids(\\.ts)?$",
              importNames: ["listUserIds"],
              message:
                "Only a cron lists every user. Run a job for each user with `makeUserCronHandler`.",
            },
          ],
        },
      ],
    },
  },
  // Only the session read verifies a session, so `getUserScope` cannot take a
  // user id that a request sends.
  {
    files: ["apps/assistant/src/**/*.{ts,tsx}"],
    ignores: [
      "apps/assistant/src/assistant/auth/**",
      "apps/assistant/src/**/testing/**",
      "apps/assistant/src/**/test-*.ts",
      "apps/assistant/src/**/*.test.{ts,tsx}",
    ],
    rules: {
      "restricted/assistant-verified-session": [
        "error",
        {
          patterns: [
            {
              regex: "/auth/verified-session(\\.ts)?$",
              importNames: ["verifiedSession", "AssistantSession"],
              allowTypeImports: true,
              message:
                "A session comes from the session cookie: `requirePageSession` or the handler's `getSession`.",
            },
          ],
        },
      ],
    },
  },
  // A dynamic import passes by the import rules above.
  {
    files: ["apps/assistant/src/**/*.{ts,tsx}"],
    ignores: ["apps/assistant/src/**/*.test.{ts,tsx}"],
    rules: {
      "restricted/assistant-dynamic-import": [
        "error",
        {
          selector:
            "ImportExpression[source.value=/get-assistant-db|scope-to|list-user-ids|verified-session|db.schema|^pg$|^drizzle-orm.(node-postgres|pglite)/]",
          message:
            "Import the database modules with a static import, so that the import rules of Assistant apply.",
        },
        {
          selector: "ImportExpression[source.type!='Literal']",
          message:
            "Import with a string literal, so that the import rules of Assistant apply.",
        },
      ],
    },
  },
  // A token in a URL is a key, so analytics must not get it.
  {
    files: ["apps/**", "packages/**"],
    ignores: ["packages/analytics/src/vercel-observability.tsx"],
    rules: {
      "restricted/vercel-observability": [
        "error",
        {
          patterns: [
            {
              group: ["@vercel/analytics*", "@vercel/speed-insights*"],
              message:
                "Mount `VercelObservability` from `@tuja/analytics/vercel-observability`. It removes tokens from the URLs that it sends.",
            },
          ],
        },
      ],
    },
  },
  // Test files may call t() outside render scope for unit testing purposes.
  {
    files: ["**/*.test.{ts,tsx,js,mjs}", "**/*.spec.{ts,tsx,js,mjs}"],
    rules: {
      "@tuja/no-t-outside-render": "off",
    },
  },
  // A hook can only run inside a client component, so a module that exports
  // only hooks is never a server/client seam and `"use client"` there is dead.
  {
    files: ["apps/*/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}"],
    rules: {
      "@tuja/no-use-client-in-hooks": "error",
    },
  },
  // A source file is named after the thing it exports, in kebab-case.
  {
    files: [
      "apps/*/src/**/*.{ts,tsx,js,mjs}",
      "packages/*/src/**/*.{ts,tsx,js,mjs}",
      "scripts/**/*.mjs",
    ],
    ignores: [
      // Barrels re-export other files and have no name of their own.
      "**/index.{ts,tsx,js,mjs}",
      // StyleX needs the suffix; the export is the token set, not the file.
      "**/*.stylex.ts",
      // Test and eval infrastructure is named after what it covers.
      "**/*.{test,spec}.{ts,tsx,mjs}",
      "**/*.eval.ts",
      "**/test-*.ts",
      "**/test-stubs/**",
      // Declaration and config files are named by the tool that reads them.
      "**/*.d.ts",
      "**/*.config.*",
      // Next.js reserves these file names for its own routing conventions.
      "apps/*/src/app/**/{page,layout,route,loading,error,global-error,not-found,template,default}.{ts,tsx,js,jsx}",
      "apps/*/src/app/**/{sitemap,robots,manifest,opengraph-image,twitter-image,icon,apple-icon}.{ts,tsx,js,jsx}",
      "apps/*/src/{middleware,proxy,instrumentation,instrumentation-client}.ts",
      "apps/*/src/pwa/sw.ts",
      // A section file's operable specimens sit beside it, named after the
      // section file they serve: the file holds several, so none of them names it.
      "apps/web/src/design-system/sections/**/*-specimens.tsx",
      // A constant-only bag is named for its category.
      "**/constants.ts",
      // The i18n Babel plugin imports these files by path, so their names
      // cannot change to match their exports.
      "packages/i18n/src/i18n.ts",
      "packages/i18n/src/{client-runtime,server-locale}.ts",
      "apps/*/src/i18n/server-runtime.ts",
    ],
    rules: {
      "@tuja/export-matches-filename": "error",
      "unicorn/filename-case": ["error", { case: "kebabCase" }],
    },
  },
  // Tooling JS files are CJS and not covered by tsconfig, so disable
  // type-checked rules and configure for Node.js/CommonJS.
  {
    files: [
      "packages/**/*.js",
      "apps/*/babel.config.js",
      "apps/*/next.config.js",
      "apps/*/postcss.config.js",
    ],
    ignores: ["packages/tmdb-codegen/src/generator.js"],
    ...tsEslint.configs.disableTypeChecked,
    languageOptions: {
      sourceType: "commonjs",
      parserOptions: { projectService: false },
      globals: {
        __dirname: "readonly",
        __filename: "readonly",
        console: "readonly",
        module: "readonly",
        require: "readonly",
        process: "readonly",
      },
    },
    rules: {
      ...tsEslint.configs.disableTypeChecked.rules,
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    // `scripts/` at the repository root is not a package, so a config file
    // can only reach it with a relative path.
    files: ["apps/*/next.config.js"],
    rules: { "import-x/no-relative-packages": "off" },
  },
  // The research tools of Paper Fund keep their data in files, not in the
  // database, and run outside the site. So they reach no database, no Next
  // and none of the server's code but a few pure helpers.
  {
    files: ["apps/fund/src/research/**/*.ts"],
    rules: {
      "restricted/fund-research": [
        "error",
        {
          patterns: [
            {
              regex:
                "^pg$|^drizzle-orm(/|$)|^drizzle-kit(/|$)|^@electric-sql/|^next(/|$)|^server-only$|^@tuja/server-|^#src/(?!research/)|/db/|^(\\.\\./)+fund/(?!market/(with-retries|exchange-date)\\.ts$|ledger/add-days\\.ts$)",
              message:
                "The research tools reach no database, no Next and no server code. Share only a pure helper: `with-retries`, `exchange-date` or `add-days`.",
            },
          ],
        },
      ],
    },
  },
  // The runner of Paper Fund (`src/team`) talks to the server only over
  // HTTP, so it reaches no database, no Next and no server code but the
  // tool inputs and a few pure helpers. The server never imports it.
  // Its tests may call the server's code in process, to check both sides of
  // a tool's contract against each other.
  {
    files: ["apps/fund/src/team/**/*.ts"],
    ignores: ["apps/fund/src/team/**/*.test.ts"],
    rules: {
      "restricted/fund-team": [
        "error",
        {
          patterns: [
            {
              regex:
                "^pg$|^drizzle-orm(/|$)|^drizzle-kit(/|$)|^@electric-sql/|^next(/|$)|^server-only$|^@tuja/server-|^#src/(?!research/|team/|fund/runner/(runner-(tool-inputs|headers|event-item)|transcript-entry)\\.ts$|fund/ledger/add-days\\.ts$|fund/market/(exchange-date|add-trading-days|is-trading-day|new-york-instant)\\.ts$|fund/files/check-file-path\\.ts$|fund/streams/segment-name\\.ts$|fund/message-log/empty-body\\.ts$|fund/ui/((session|stock|view)-page-path|site-page)\\.ts$|db/dev/local-(runner-secret|db-dir)\\.ts$|scenario/scenario-marker\\.ts$)",
              message:
                "The runner talks to the server only over HTTP: it reaches no database, no Next and no server code but the runner's tool inputs, the transcript entries, a scenario's marker and a few pure helpers.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["apps/fund/src/**/*.{ts,tsx}"],
    // Only the codegen of the Agents app runs `harnesses.ts`, on both sides.
    ignores: ["apps/fund/src/team/**", "apps/fund/src/harnesses.ts"],
    rules: {
      "restricted/fund-server": [
        "error",
        {
          patterns: [
            {
              regex: "^#src/team/|(^|/)team/",
              message:
                "The server does not import the runner (`src/team`), which runs on the owner's computer.",
            },
          ],
        },
      ],
    },
  },
  // Tooling ESM files — disable type-checked rules and add Node globals.
  {
    files: [
      "packages/**/*.mjs",
      "scripts/**/*.mjs",
      "apps/*/e2e/**/*.mjs",
      "apps/*/babel-plugins.mjs",
      "apps/agents/public/new-key.mjs",
      "packages/tmdb-codegen/src/generator.js",
    ],
    ...tsEslint.configs.disableTypeChecked,
    languageOptions: {
      parserOptions: { projectService: false },
      globals: {
        AbortSignal: "readonly",
        URL: "readonly",
        console: "readonly",
        fetch: "readonly",
        process: "readonly",
      },
    },
  },
]);
