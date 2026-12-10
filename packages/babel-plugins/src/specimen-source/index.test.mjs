import { createRequire } from "node:module";
import { transformSync, traverse } from "@babel/core";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const pluginPath = require.resolve("./index");
const i18nPluginPath = require.resolve("../i18n/index");
const { generateKey } = require("../i18n/generate-key");

/**
 * @typedef {import("@babel/types").Expression} Expression
 * @typedef {"en" | "zh"} Locale
 */

/**
 * Run the plugins and collect, for every `source` prop the specimen-source
 * plugin injected, the expression that gives each token its text.
 *
 * The capture plugin runs last, so it sees the props the other plugins wrote
 * in `pre()`.
 * @param {string} code
 * @param {import("@babel/core").PluginItem[]} plugins
 * @returns {{ element: string, texts: Expression[] }[]}
 */
function collect(code, plugins) {
  /** @type {{ element: string, texts: Expression[] }[]} */
  const found = [];

  /** @param {{ types: typeof import("@babel/types") }} babel */
  const capture = ({ types: t }) => ({
    name: "capture-source",
    visitor: {
      /**
       * @param {import("@babel/traverse").NodePath<
       *   import("@babel/types").JSXOpeningElement
       * >} path
       */
      JSXOpeningElement(path) {
        const element = path.node.name;
        if (!t.isJSXIdentifier(element)) return;
        const attribute = path.node.attributes.find(
          (one) =>
            t.isJSXAttribute(one) &&
            t.isJSXIdentifier(one.name, { name: "source" }),
        );
        if (!t.isJSXAttribute(attribute)) return;
        if (!t.isJSXExpressionContainer(attribute.value)) return;
        const array = attribute.value.expression;
        if (!t.isArrayExpression(array)) return;
        /** @type {Expression[]} */
        const texts = [];
        for (const pair of array.elements) {
          if (!t.isArrayExpression(pair)) continue;
          const text = pair.elements[1];
          if (t.isExpression(text)) texts.push(text);
        }
        found.push({ element: element.name, texts });
      },
    },
  });

  const result = transformSync(code, {
    filename: "specimen-section.tsx",
    parserOpts: { plugins: ["typescript", "jsx"] },
    plugins: [...plugins, capture],
    configFile: false,
    babelrc: false,
  });
  if (!result) throw new Error("Transform returned no result");
  return found;
}

/**
 * The text of one token in one locale.
 * @param {Expression} node
 * @param {(call: import("@babel/types").CallExpression) => string} call What
 *   a call in the token gives.
 * @returns {string}
 */
function readText(node, call) {
  if (node.type === "StringLiteral") return node.value;
  if (node.type === "BinaryExpression" && node.left.type !== "PrivateName") {
    return readText(node.left, call) + readText(node.right, call);
  }
  if (node.type === "CallExpression") return call(node);
  throw new Error(`Unexpected ${node.type} in a source token`);
}

/**
 * The `{ en, zh }` texts of a `t()` call.
 * @param {import("@babel/types").CallExpression} node
 * @returns {Record<Locale, string>}
 */
function translationsOf(node) {
  const [argument] = node.arguments;
  /** @type {Record<string, string>} */
  const texts = {};
  if (argument?.type === "ObjectExpression") {
    for (const property of argument.properties) {
      if (
        property.type === "ObjectProperty" &&
        property.key.type === "Identifier" &&
        property.value.type === "StringLiteral"
      ) {
        texts[property.key.name] = property.value.value;
      }
    }
  }
  if (texts.en === undefined || texts.zh === undefined) {
    throw new Error("A t() call without en and zh texts");
  }
  return { en: texts.en, zh: texts.zh };
}

/**
 * The first injected source on an element, read back in one locale.
 * @param {string} code
 * @param {string} [element]
 * @param {Locale} [locale]
 * @returns {string}
 */
function sourceOf(code, element = "Specimen", locale = "en") {
  const match = collect(code, [pluginPath]).find(
    (one) => one.element === element,
  );
  if (!match) throw new Error(`No source prop on <${element}>`);
  return match.texts
    .map((text) => readText(text, (call) => translationsOf(call)[locale]))
    .join("");
}

/**
 * The same, after the i18n transform has compiled each `t()` to a lookup.
 * @param {string} code
 * @param {string} element
 * @param {Locale} locale
 * @returns {string}
 */
function compiledSourceOf(code, element, locale) {
  /** @type {Map<string, string>} */
  const bundle = new Map();
  for (const { texts } of collect(code, [pluginPath])) {
    for (const text of texts) {
      readText(text, (call) => {
        const { en, zh } = translationsOf(call);
        bundle.set(generateKey(en, zh), locale === "en" ? en : zh);
        return "";
      });
    }
  }

  const match = collect(code, [pluginPath, i18nPluginPath]).find(
    (one) => one.element === element,
  );
  if (!match) throw new Error(`No source prop on <${element}>`);
  return match.texts
    .map((text) =>
      readText(text, (call) => {
        const key = call.arguments.at(-1);
        const value =
          key?.type === "StringLiteral" ? bundle.get(key.value) : undefined;
        if (value === undefined) throw new Error("A lookup with no key");
        return value;
      }),
    )
    .join("");
}

const IMPORTS = `import { Button } from "@tuja/ui/components/button";
import { t } from "@tuja/i18n";
import { SpecimenSection } from "../../specimen-section.tsx";
import { Specimen } from "../../specimen.tsx";
`;

describe("specimen-source", () => {
  describe("what it injects", () => {
    it("gives a Specimen the source of its children in each locale", () => {
      const code = `${IMPORTS}
export function ButtonSections() {
  return (
    <SpecimenSection label={t({ en: "Looks", zh: "外观" })}>
      <Specimen caption="primary">
        <Button look="primary">{t({ en: "Primary", zh: "主要" })}</Button>
      </Specimen>
    </SpecimenSection>
  );
}
`;

      const header = `import { Button } from "@tuja/ui/components/button";\n\n`;
      expect(compiledSourceOf(code, "Specimen", "en")).toBe(
        `${header}<Button look="primary">Primary</Button>`,
      );
      expect(compiledSourceOf(code, "Specimen", "zh")).toBe(
        `${header}<Button look="primary">主要</Button>`,
      );
    });

    it("gives an Example the source of its children in each locale", () => {
      const code = `import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Example } from "../../example.tsx";

export function ShareExample() {
  return (
    <Example>
      <Button label={t({ en: "Share", zh: "分享" })}>
        {t({ en: "Share trip", zh: "分享行程" })}
      </Button>
    </Example>
  );
}
`;

      const header = `import { Button } from "@tuja/ui/components/button";\n\n`;
      expect(compiledSourceOf(code, "Example", "en")).toBe(
        `${header}<Button label="Share">\n  Share trip\n</Button>`,
      );
      expect(compiledSourceOf(code, "Example", "zh")).toBe(
        `${header}<Button label="分享">\n  分享行程\n</Button>`,
      );
    });
  });

  describe("unwrapping t()", () => {
    it("reads t() before React Compiler and the i18n plugin rewrite it", () => {
      const code = `"use client";
${IMPORTS}
export function ButtonSections() {
  return (
    <Specimen caption="default">
      <Button>{t({ en: "Save", zh: "保存" })}</Button>
    </Specimen>
  );
}
`;

      const result = transformSync(code, {
        filename: "specimen-section.tsx",
        parserOpts: { plugins: ["typescript", "jsx"] },
        plugins: [
          require.resolve("babel-plugin-react-compiler"),
          pluginPath,
          i18nPluginPath,
        ],
        configFile: false,
        babelrc: false,
      });

      // React Compiler moves each token into a cache slot, so count the
      // lookups in the output text: one for the button, one for its source.
      const lookup = `i18nLookup(_translations, "${generateKey("Save", "保存")}")`;
      expect(result?.code.split(lookup)).toHaveLength(3);
    });
  });

  describe("local components", () => {
    it("appends a component the module declares, with its comment", () => {
      const code = `import { Text } from "@tuja/ui/components/text";
import { t } from "@tuja/i18n";
import { Specimen } from "../../specimen.tsx";

/** A captioned cell. */
function SpecimenCell({ caption }: { caption: string }) {
  return <Text>{t({ en: "Cell", zh: "单元" })}: {caption}</Text>;
}

export function HooksSections() {
  return (
    <Specimen caption="cell">
      <SpecimenCell caption="uncontrolled" />
    </Specimen>
  );
}
`;

      expect(sourceOf(code))
        .toBe(`import { Text } from "@tuja/ui/components/text";

<SpecimenCell caption="uncontrolled" />

/** A captioned cell. */
function SpecimenCell({ caption }: { caption: string }) {
  return <Text>Cell: {caption}</Text>;
}`);
    });
  });

  describe("Lab sources", () => {
    /**
     * The source the plugin gives the first `labSource()` call, read back
     * from the generated argument, with each text in one locale.
     * @param {string} code
     * @param {Locale} [locale]
     */
    function labSourceOf(code, locale = "en") {
      const result = transformSync(code, {
        filename: "lab.tsx",
        parserOpts: { plugins: ["typescript", "jsx"] },
        plugins: [pluginPath],
        configFile: false,
        babelrc: false,
        ast: true,
        code: false,
      });
      /** @type {unknown} */
      let found;
      traverse(result?.ast ?? undefined, {
        CallExpression(path) {
          const { callee, arguments: args } = path.node;
          if (found !== undefined) return;
          if (callee.type !== "Identifier" || callee.name !== "labSource") {
            return;
          }
          const second = args[1];
          if (second === undefined) return;
          found = evaluate(second, locale);
        },
      });
      return /** @type {{ tokens: [string, string][], imports: unknown[], definitions: { name: string, tokens: [string, string][] }[] }} */ (
        found
      );
    }

    /**
     * @param {import("@babel/types").Node} node
     * @param {Locale} locale
     * @returns {unknown}
     */
    function evaluate(node, locale) {
      if (node.type === "StringLiteral" || node.type === "BooleanLiteral") {
        return node.value;
      }
      if (node.type === "BinaryExpression" || node.type === "CallExpression") {
        return readText(node, (call) => translationsOf(call)[locale]);
      }
      if (node.type === "ArrayExpression") {
        return node.elements.map((element) =>
          element === null ? null : evaluate(element, locale),
        );
      }
      if (node.type === "ObjectExpression") {
        return Object.fromEntries(
          node.properties.map((property) => {
            if (
              property.type !== "ObjectProperty" ||
              property.key.type !== "Identifier"
            ) {
              throw new Error("Unexpected property");
            }
            return [property.key.name, evaluate(property.value, locale)];
          }),
        );
      }
      throw new Error(`Unexpected ${node.type}`);
    }

    /** @param {[string, string][]} tokens */
    const text = (tokens) => tokens.map(([, one]) => one).join("");

    const LAB_IMPORTS = `import * as stylex from "@stylexjs/stylex";
import { Button } from "@tuja/ui/components/button";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import { labSetter, labSource } from "./lab-setter.ts";
`;

    it("gives the value's source, its imports and the styles it uses", () => {
      const source = labSourceOf(`${LAB_IMPORTS}
const setIsOpen = labSetter();

const panel = stylex.create({ narrow: { inlineSize: space._13 } });

export const sample = {
  value: labSource(
    <div css={[stack.item, panel.narrow]}>
      <Button onClick={() => setIsOpen(false)}>Done</Button>
    </div>,
  ),
};
`);
      expect(text(source.tokens)).toBe(
        [
          "<div css={[stack.item, panel.narrow]}>",
          "  <Button onClick={() => setIsOpen(false)}>Done</Button>",
          "</div>",
        ].join("\n"),
      );
      expect(source.imports).toEqual([
        { name: "stack", from: "@tuja/ui/primitives/stack.stylex" },
        { name: "stylex", from: "@stylexjs/stylex", isNamespace: true },
        { name: "space", from: "@tuja/ui/tokens.stylex" },
        { name: "Button", from: "@tuja/ui/components/button" },
      ]);
      expect(
        source.definitions.map((one) => [one.name, text(one.tokens)]),
      ).toEqual([
        [
          "panel",
          "const panel = stylex.create({ narrow: { inlineSize: space._13 } });",
        ],
      ]);
    });

    it("reads an object literal as an expression, not a block", () => {
      const source = labSourceOf(`${LAB_IMPORTS}
export const value = labSource({
  label: "Inbox",
  node: <Button>Add</Button>,
});
`);
      expect(text(source.tokens)).toBe(
        ["{", '  label: "Inbox",', "  node: <Button>Add</Button>,", "}"].join(
          "\n",
        ),
      );
      expect(source.tokens[0]).toEqual(["punct", "{"]);
    });

    it("shows the text of t() and of a name that holds it, in each locale", () => {
      const code = `${LAB_IMPORTS}import { t } from "@tuja/i18n";

export function SheetLab() {
  const note = t({ en: "Scroll me", zh: "滚动我" });
  const sample = labSource(
    <div>
      <Button aria-label={t({ en: "Close", zh: "关闭" })}>
        {t({ en: "Archive", zh: "归档" })}
      </Button>
      {[1, 2].map((key) => (
        <p key={key}>{note}</p>
      ))}
    </div>,
  );
  return sample;
}
`;
      const en = labSourceOf(code, "en");
      expect(text(en.tokens)).toBe(
        [
          "<div>",
          '  <Button aria-label="Close">',
          "    Archive",
          "  </Button>",
          "  {[1, 2].map((key) => (",
          "    <p key={key}>Scroll me</p>",
          "  ))}",
          "</div>",
        ].join("\n"),
      );
      expect(text(labSourceOf(code, "zh").tokens)).toBe(
        [
          "<div>",
          '  <Button aria-label="关闭">',
          "    归档",
          "  </Button>",
          "  {[1, 2].map((key) => (",
          "    <p key={key}>滚动我</p>",
          "  ))}",
          "</div>",
        ].join("\n"),
      );
      expect(en.imports).toEqual([
        { name: "Button", from: "@tuja/ui/components/button" },
      ]);
    });

    it("fails the build on a name of the component that is not a text", () => {
      expect(() =>
        labSourceOf(`${LAB_IMPORTS}
export function SheetLab() {
  const count = 3;
  return labSource(<Button>{count}</Button>);
}
`),
      ).toThrow(/"count"/);
    });

    it("fails the build on a name a reader cannot import", () => {
      expect(() =>
        labSourceOf(`${LAB_IMPORTS}
function Prompt() {
  return <Button>Archive</Button>;
}

export const value = labSource(<Prompt />);
`),
      ).toThrow(/"Prompt"/);
    });
  });
});
