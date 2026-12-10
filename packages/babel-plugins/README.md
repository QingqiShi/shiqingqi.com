# @tuja/babel-plugins

`@tuja/babel-plugins` collects the Babel plugins that build qingqi.dev:

- `@tuja/babel-plugins/specimen-source` reads the original source of every
  `<Specimen>`, `<Example>` and `<UsageSnippet>` and injects it back as a
  syntax-highlighted token array.
- `@tuja/babel-plugins/stylex-breakpoints` inlines StyleX breakpoint constants
  into media-query keys.
- `@tuja/babel-plugins/i18n` compiles the site's `t()` calls.
- `@tuja/babel-plugins/stylex-options` is not a plugin. It is the one option
  set that every StyleX build in the repo hands to `@stylexjs/babel-plugin`.
- `@tuja/babel-plugins/stylex-plugins` puts the two together: the breakpoints
  plugin, then `@stylexjs/babel-plugin` with those options.
- `@tuja/babel-plugins/react-compiler` is the one option set that every React
  Compiler build in the repo uses, and the Vite plugins that run the compiler
  outside Next.

## @tuja/babel-plugins/specimen-source

A Babel plugin that lets a design-system page reveal the code behind a
specimen. It reads the original text of every `<Specimen>`, `<Example>` and
`<UsageSnippet>`, turns it into a syntax-highlighting token array, and injects
that back as a `source` prop:

```jsx
<Specimen caption="primary">
  <Button look="primary">{t({ en: "Primary", zh: "主要" })}</Button>
</Specimen>
```

compiles to a specimen carrying its own source:

```jsx
<Specimen
  caption="primary"
  source={[
    ["keyword", "import"],
    ["plain", " "],
    ["punct", "{"],
    // …
  ]}
>
  <Button look="primary">{t({ en: "Primary", zh: "主要" })}</Button>
</Specimen>
```

which reads back as:

```tsx
import { Button } from "@tuja/ui/components/button";

<Button look="primary">Primary</Button>;
```

The tokeniser runs at build time, so no highlighting library reaches the
browser. An element that already writes a `source` prop is left alone, so
`source={undefined}` is how a test asks for a specimen with no source.

### Install

```sh
npm install --save-dev @tuja/babel-plugins/specimen-source
```

`@babel/core` (v8) is a peer dependency — your build already provides it.

### Babel setup

**Ordering matters.** The plugin quotes the file as the author wrote it, so it
must run **before** any plugin that rewrites the source. Babel runs plugins in
array order, so list this one first:

```js
// babel.config.js
module.exports = {
  plugins: [
    "@tuja/babel-plugins/specimen-source",
    // …everything that rewrites source, such as @tuja/babel-plugins/i18n
  ],
};
```

### What it builds

For a `<Specimen>` or an `<Example>`, from its children:

1. The children, printed from the original text.
2. Documentation chrome dropped: `ApiGrid`, `Example`, `DocNote`,
   `PropsTable`, `SectionIntro`, `UsageSnippet`.
3. `t({ en: "Primary", zh: "主要" })` unwrapped to the English it stands for —
   `Primary` as a JSX child, `"Primary"` anywhere else. In an `<Example>`, the
   text is in the reader's locale instead: the token that holds it gets a
   copy of the `t()` call, which `@tuja/babel-plugins/i18n` then compiles.
4. A common left edge stripped, and the blank lines at either end.
5. An import header: one declaration for every imported name the code
   references, grouped by source and ordered the way `import-x/order` orders
   them.
6. The source of every component the module declares and the snippet reaches,
   including the ones it reaches only through another component, each once and
   in declaration order.
7. Tokenised.

For a `<UsageSnippet code={…}>`, the code string is tokenised as it stands. The
`code` prop can be a string literal, a template literal with no holes, or a
name that resolves to a module-level constant holding either.

### How it tokenises

The tokeniser parses the source with `@babel/core`, the peer dependency the
plugin already needs. It then walks Babel's own token stream and fills every
gap between two tokens with a plain run, which is what makes the runs
reproduce the input. The AST supplies the kinds a token stream cannot: a
lowercase element name is a `tag` and any other one is a `component`, an
attribute name is an `attr`, and an object key or a name after a dot is a
`property`.

Four cases need care:

- **Element text is prose, not code.** A word such as `type` or `in` inside
  `<Text>…</Text>` keeps the colour of the sentence around it.
- **Sibling elements.** A specimen can show one element beside another with no
  `;` between them, which Babel reads as one malformed element. The tokeniser
  replaces one whitespace character between them with a `;`, and repeats that
  for up to 40 separators. Each replacement keeps the length of the source, so
  every run still quotes the original text. Only that one parse error is
  repaired; every other one fails at once, with the parse error as the `cause`.
- **An elided fragment does not parse.** A snippet cannot drop the
  `stylex.create({ … })` from around two object properties, the way a prose
  example often does. Babel reads the whole snippet, so write the enclosing form
  and let the reader see it.
- **A contextual keyword is matched by spelling.** A variable named `from`,
  `type`, `of` or `as` is coloured as a keyword, because the token stream calls
  each one a plain name. Deriving the role of each from the AST would cost about
  as much code as the walk above.

A snippet that Babel cannot parse fails the build. The error quotes the first
lines of the snippet, and Babel's code frame points at the `<Specimen>` or
`<UsageSnippet>` that holds it. The parse error itself is the `cause`. Write
TypeScript or TSX in a `<Specimen>` and in `<UsageSnippet code={…}>` — prose
belongs in a `//` comment.

### The token format

One highlighted run is a `[kind, text]` pair, and a source is a flat array of
them. Concatenating every run's text reproduces the input exactly, so a
renderer only has to wrap each run in a coloured span.

```ts
type CodeTokenKind =
  | "plain" // whitespace and anything with no other role
  | "keyword" // import, from, const, type, return, function
  | "string" // "…", '…', `…`
  | "comment" // // … and /* … */
  | "number"
  | "tag" // JSX element name starting lowercase — div, span
  | "component" // JSX element name starting uppercase — Button, Card
  | "attr" // JSX attribute name
  | "property" // object key, and the name after a dot
  | "punct"; // < > / { } = ( ) , ; : …

type CodeToken = readonly [CodeTokenKind, string];
```

The list is also exported at runtime, so the consumer can assert that its own
copy of the union still agrees:

```js
const {
  TOKEN_KINDS,
} = require("@tuja/babel-plugins/specimen-source/token-kinds");
```

### TypeScript

The transform is invisible to the type checker, so declare the prop yourself:

```ts
interface SpecimenProps {
  /** Injected by the Babel plugin. Never write this by hand. */
  source?: readonly CodeToken[];
}
```

## @tuja/babel-plugins/stylex-breakpoints

A Babel plugin that lets you define responsive breakpoints once as StyleX
constants and use them as media-query keys anywhere, with correct mobile-first
ordering.

Define breakpoints with `stylex.defineConsts`:

```ts
// src/breakpoints.stylex.ts
import * as stylex from "@stylexjs/stylex";

export const breakpoints = stylex.defineConsts({
  sm: "@media (min-width: 320px)",
  md: "@media (min-width: 768px)",
  lg: "@media (min-width: 1080px)",
  xl: "@media (min-width: 2000px)",
});
```

then reference them as computed keys in `stylex.create` / `stylex.defineVars`:

```ts
export const font = stylex.defineVars({
  vpDisplay: {
    default: "2.4rem",
    [breakpoints.sm]: "2.8rem",
    [breakpoints.md]: "3.75rem",
    [breakpoints.lg]: "5.25rem",
  },
});
```

The plugin rewrites each `breakpoints.md` key into its media-query string
**before** `@stylexjs/babel-plugin` runs, so StyleX emits the responsive rules
in a stable, mobile-first order. It does the same for every other
`stylex.defineConsts` const in that file, such as `@tuja/ui`'s
`pointer.canHover`, so that StyleX ranks each one as a media query.

### Why it's required

`@stylexjs/babel-plugin` does not resolve `defineConsts` members imported from
another module when they are used as object **keys**. Without this plugin those
conditional values are silently dropped and **no media-query CSS is generated**
for responsive tokens. If you consume `@tuja/ui`, this plugin is mandatory — the
design system's `font` and `controlSize` tokens are responsive.

### Install

```sh
npm install --save-dev @tuja/babel-plugins/stylex-breakpoints @stylexjs/babel-plugin
```

`@babel/core` (v8) is a peer dependency; `@babel/parser` and `@babel/traverse`
are bundled as dependencies.

### Babel setup

**Ordering matters.** This plugin must run **before** `@stylexjs/babel-plugin`.
It reads breakpoints from `<rootDir>/src/breakpoints.stylex.ts`, so point
`rootDir` at whichever package owns that file.

When consuming `@tuja/ui`, the breakpoints file ships inside the package, so
`rootDir` must resolve to the installed package directory:

```js
// babel.config.js
const path = require("node:path");

const uiRoot = path.dirname(require.resolve("@tuja/ui/package.json"));

module.exports = {
  plugins: [
    ["@tuja/babel-plugins/stylex-breakpoints", { rootDir: uiRoot }],
    [
      "@stylexjs/babel-plugin",
      {
        sxPropName: "css",
        runtimeInjection: false,
        treeshakeCompensation: true,
        styleResolution: "property-specificity",
        enableMediaQueryOrder: true,
        unstable_moduleResolution: { type: "commonJS", rootDir: __dirname },
      },
    ],
  ],
};
```

If you define your own `src/breakpoints.stylex.ts`, set `rootDir` to your own
package root instead. The plugin throws at build time if the file is missing or
does not contain a `stylex.defineConsts({ ... })` call.

## @tuja/babel-plugins/stylex-options

The options `@stylexjs/babel-plugin` runs with, in one place. A different
option set yields different class names and a different rule order, so every
build that has to produce the app's CSS reads them from here.

```js
// babel.config.js
const path = require("node:path");
const { DEV } = require("esm-env");
const { stylexPluginOptions } = require("@tuja/babel-plugins/stylex-options");

module.exports = {
  plugins: [
    [
      "@stylexjs/babel-plugin",
      stylexPluginOptions({
        rootDir: path.resolve(__dirname, "../.."),
        dev: DEV,
      }),
    ],
  ],
};
```

`rootDir` is the directory `unstable_moduleResolution` resolves a `.stylex.ts`
import against. `dev` and `test` set the plugin's modes of the same names: a
development build passes `dev`, and a test run passes `test: true`.

## @tuja/babel-plugins/stylex-plugins

The StyleX part of a Babel plugin chain, as one call: `stylex-breakpoints`,
then `@stylexjs/babel-plugin` with the options from `stylex-options`. Every
build in the repo that compiles StyleX spreads it into its plugin list, so none
can drop the breakpoints plugin, run the two in the wrong order, or pass other
options. ESLint reports `@stylexjs/babel-plugin` named anywhere else.

```js
// babel.config.js
const path = require("node:path");
const { DEV } = require("esm-env");
const { stylexPlugins } = require("@tuja/babel-plugins/stylex-plugins");

module.exports = {
  plugins: [
    ...stylexPlugins({
      rootDir: path.resolve(__dirname, "../.."),
      breakpointsRootDir: path.resolve(__dirname, "../../packages/ui"),
      dev: DEV,
    }),
  ],
};
```

`breakpointsRootDir` is the package that owns `src/breakpoints.stylex.ts`. Each
plugin comes back as a resolved path, so the chain works from any working
directory.

## @tuja/babel-plugins/inline-esm-env

Replaces each use of `DEV` from [`esm-env`](https://github.com/benmccann/esm-env)
with a boolean literal and removes the import. `esm-env` already gives `DEV`
the correct value from the package export conditions. But Turbopack does not
inline a constant from another module's default export, so the production
bundle keeps every branch that `DEV` guards. With a literal, the bundler
removes the branch and the modules only that branch imports.

```js
// babel.config.js
const { DEV } = require("esm-env");

module.exports = {
  plugins: [["@tuja/babel-plugins/inline-esm-env", { dev: DEV }]],
};
```

Leave it out of a test run, where `esm-env` resolves `DEV` at run time.

## @tuja/babel-plugins/react-compiler

The options React Compiler runs with, in one place. `panicThreshold:
"all_errors"` makes a component or hook that the compiler cannot compile fail
the build. Without it, the compiler skips that code and it ships without
memoization.

```js
// next.config.js
const { reactCompilerOptions } = require("@tuja/babel-plugins/react-compiler");

module.exports = { reactCompiler: { ...reactCompilerOptions } };
```

A Vite build or Vitest config takes `reactCompilerVitePlugins()`. It returns
the compiler pass and, when `babel` is given, a `@rolldown/plugin-babel` pass
with those options. Both take the files that `include` matches. The compiler
pass comes before every other transform. It skips a file that has no `use` and
no JSX, because such a file cannot have a component or hook. Compiler 1.0.0
cannot compile a destructured default (`{ size = 3 }`) under Babel 8, so the
compiler pass runs on Babel 7 and only parses TypeScript and JSX; the `babel`
transforms stay on Babel 8. `sourcePlugins` run in the compiler pass, for a
plugin that must also read the original source:

```js
// vitest.config.mts
import { reactCompilerVitePlugins } from "@tuja/babel-plugins/react-compiler";

export default defineConfig({
  plugins: [
    ...reactCompilerVitePlugins({
      include: /packages\/ui\/src\/.*\.tsx?$/,
      babel: { presets: [/* … */], plugins: [/* … */] },
    }),
    react(),
  ],
});
```

## @tuja/babel-plugins/i18n

The site's private `t()` transform. At build time it compiles the inline `t()`
calls that `apps/web` imports from `@tuja/i18n` into lookups in locale bundles.
`.claude/skills/i18n-patterns/SKILL.md` documents it. It is not meant for use
outside `apps/web`.

`@tuja/babel-plugins/i18n/generate-key` and
`@tuja/babel-plugins/i18n/is-i18n-module-source` export the transform's
translation key and its test for the `t` import, so the i18n codegen and lint
rules recognize the same calls and produce the same keys.

## License

MIT
