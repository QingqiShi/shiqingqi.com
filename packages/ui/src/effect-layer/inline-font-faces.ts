import { imageOfMarkup } from "./image-of-markup.ts";

/** The font file at each URL as a `data:` URL, or `null` when it cannot be fetched. */
const fontFiles = new Map<string, Promise<string | null>>();

function fontFileOf(url: string) {
  let file = fontFiles.get(url);
  if (file === undefined) {
    file = fetch(url)
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => (blob === null ? null : dataUrlOf(blob)))
      .catch(() => null);
    fontFiles.set(url, file);
  }
  return file;
}

function dataUrlOf(blob: Blob) {
  return new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === "string" ? reader.result : null);
    };
    reader.onerror = () => {
      resolve(null);
    };
    reader.readAsDataURL(blob);
  });
}

/** A family name as `font-family` lists it, without quotes, in lower case. */
function familyKey(family: string) {
  return family
    .trim()
    .replace(/^["']|["']$/g, "")
    .toLowerCase();
}

/**
 * Each family that a computed `font-family` lists.
 *
 * @internal
 */
export function familiesOf(fontFamily: string) {
  return fontFamily.split(",").map(familyKey);
}

const faceKey = (family: string, weight: string, style: string) =>
  `${family}|${weight}|${style}`;

function* fontFaceRules(rules: CSSRuleList): Generator<CSSFontFaceRule> {
  for (const rule of rules) {
    if (rule instanceof CSSFontFaceRule) {
      yield rule;
    } else if (rule instanceof CSSGroupingRule) {
      yield* fontFaceRules(rule.cssRules);
    }
  }
}

function* documentFontFaceRules() {
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    yield* fontFaceRules(rules);
  }
}

const URL_IN_SRC = /url\(\s*(["']?)([^"')]+)\1\s*\)/g;

/** How long a font gets to load inside an image, in ms. */
const FONT_LOAD_LIMIT = 1000;
/** How often to look whether it has loaded, in ms. */
const FONT_LOAD_CHECK = 8;
/** The size of the image that loads a font, in px. */
const SAMPLE_SIZE = 16;

/** A visible character that the face covers, from its `unicode-range`. */
function characterOf(style: CSSStyleDeclaration) {
  const ranges = style
    .getPropertyValue("unicode-range")
    .matchAll(/U\+(?:[\da-f]+-)?([\da-f]+)/gi);
  for (const [, last] of ranges) {
    const code = Number.parseInt(last, 16);
    if (code > 0x20 && code < 0x10ffff) return String.fromCodePoint(code);
  }
  return "A";
}

/**
 * Loads the font of `rule` in an image that never shows. `face` is the rule
 * with the font inlined. An SVG image loads a font only when it first draws a
 * character of it, and draws no text until then. `decode()` does not wait for
 * that, and no event reports it, so this draws one character until it shows.
 */
async function loadInImage({ style }: CSSFontFaceRule, face: string) {
  const markup = document.createElement("div");
  const sheet = document.createElement("style");
  // With `block`, no fallback font can show in place of this one.
  sheet.textContent = face.replace(
    /font-display:[^;}]*/,
    "font-display: block",
  );
  // A variable face lists the two ends of its range of weights.
  const [weight] = style.getPropertyValue("font-weight").split(" ");
  const [slant] = style.getPropertyValue("font-style").split(" ");
  markup.style.fontFamily = style.getPropertyValue("font-family");
  markup.style.fontWeight = weight;
  markup.style.fontStyle = slant;
  markup.style.lineHeight = "1";
  markup.append(sheet, characterOf(style));
  const image = await imageOfMarkup(markup, SAMPLE_SIZE, SAMPLE_SIZE);
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_SIZE;
  canvas.height = SAMPLE_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const deadline = performance.now() + FONT_LOAD_LIMIT;
  while (context !== null && performance.now() < deadline) {
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    if (data.some((value) => value > 0)) break;
    await new Promise((resolve) => setTimeout(resolve, FONT_LOAD_CHECK));
  }
  return image;
}

/**
 * The image that loaded each inlined rule. The browser shares a loaded font
 * with later images while an image that uses it is alive.
 */
const loadedFaces = new Map<string, Promise<HTMLImageElement | null>>();

function loadFace(rule: CSSFontFaceRule, face: string) {
  let image = loadedFaces.get(face);
  if (image === undefined) {
    image = loadInImage(rule, face).catch(() => null);
    loadedFaces.set(face, image);
  }
  return image;
}

async function facesOf(families: ReadonlySet<string>) {
  const loaded = new Set<string>();
  for (const face of document.fonts) {
    if (face.status === "loaded") {
      loaded.add(faceKey(familyKey(face.family), face.weight, face.style));
    }
  }
  const rules = [...documentFontFaceRules()].filter(({ style }) => {
    const family = familyKey(style.getPropertyValue("font-family"));
    const key = faceKey(
      family,
      style.getPropertyValue("font-weight") || "normal",
      style.getPropertyValue("font-style") || "normal",
    );
    return families.has(family) && loaded.has(key);
  });
  const inlined = await Promise.all(
    rules.map(async (rule) => {
      const base = rule.parentStyleSheet?.href ?? document.baseURI;
      const urls = [...rule.cssText.matchAll(URL_IN_SRC)].map(
        ([, , url]) => new URL(url, base).href,
      );
      const files = await Promise.all(urls.map(fontFileOf));
      if (!files.every((file): file is string => file !== null)) {
        return "";
      }
      let index = 0;
      const face = rule.cssText.replace(
        URL_IN_SRC,
        () => `url("${files[index++]}")`,
      );
      await loadFace(rule, face);
      return face;
    }),
  );
  return inlined.join("\n");
}

/** The rules for each set of families, until `forgetInlinedFontFaces`. */
const inlinedFaces = new Map<string, Promise<string>>();

/**
 * Makes `inlineFontFaces` read the rules again. Call it when the page loads
 * a font.
 *
 * @internal
 */
export function forgetInlinedFontFaces() {
  inlinedFaces.clear();
}

/**
 * The `@font-face` rules of the page for `families`, with each font file in
 * the rule as a `data:` URL, so that an SVG image can use them. An SVG image
 * ignores the page's `@font-face` rules and cannot load files. Only the
 * faces that the page has loaded are in the rules. A face that the page
 * could not load is left out, so the image falls back to the next family, as
 * the page does. The fonts are ready to draw in an image when this resolves.
 *
 * @internal
 */
export function inlineFontFaces(families: ReadonlySet<string>) {
  const key = [...families].sort().join(",");
  let faces = inlinedFaces.get(key);
  if (faces === undefined) {
    faces = facesOf(families);
    inlinedFaces.set(key, faces);
  }
  return faces;
}
