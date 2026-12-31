import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from "playwright-core";

export interface PageAccess {
  baseUrl: string;
  /** The `Authorization` header that opens the server's pages. */
  authorization: string;
}

/** The part of a web page that a phone shows at once, in CSS pixels. */
const SCREEN = { width: 390, height: 664 };
const SCREENS_IN_PICTURE = 4;
const GAP = 12;
/** The pictures of one page that an answer has room for. */
const MOST_PICTURES = 3;
const MOST_SCREENS = MOST_PICTURES * SCREENS_IN_PICTURE;
/**
 * Chrome takes no picture that is higher than 16,384 pixels. One screen more
 * than the pictures show, because the tab bar covers the end of the window.
 */
const HIGHEST_WINDOW = (MOST_SCREENS + 1) * SCREEN.height;
const LOAD_LIMIT_MS = 45_000;

/** A page as a phone shows it. */
export interface PagePictures {
  /** The length of the page, in phone screens. */
  screens: number;
  /** PNGs in base64. Each shows up to `SCREENS_IN_PICTURE` screens side by side, from the top of the page on. */
  pictures: string[];
  /** True when the page is longer than the pictures show. */
  cut: boolean;
  /** The links to the server's pages that show on it, the tab bar's included. */
  links: { path: string; text: string }[];
}

/** The server has no such page. */
export class PageMissingError extends Error {
  override name = "PageMissingError";
}

/** Nothing listens on this port, so what goes through this proxy goes nowhere. */
const NOWHERE = "http://127.0.0.1:9";

/**
 * A context that can reach the server and nothing else. A text of the agent
 * can hold the address of an image, and this browser runs outside the
 * agent's sandbox, so it must not fetch from the local network. A proxy
 * enforces this, because `route` sees neither redirects nor WebSockets. The
 * `Authorization` header goes only with the pages themselves.
 */
async function phoneContext(
  browser: Browser,
  { baseUrl, authorization }: PageAccess,
): Promise<BrowserContext> {
  const { hostname, port, protocol } = new URL(baseUrl);
  const serverPort = port || (protocol === "https:" ? "443" : "80");
  const context = await browser.newContext({
    viewport: SCREEN,
    isMobile: true,
    hasTouch: true,
    locale: "en-US",
    colorScheme: "light",
    reducedMotion: "reduce",
    serviceWorkers: "block",
    proxy: { server: NOWHERE, bypass: `${hostname}:${serverPort}` },
  });
  await context.route("**/*", (route) => {
    const request = route.request();
    return request.isNavigationRequest()
      ? route.continue({ headers: { ...request.headers(), authorization } })
      : route.continue();
  });
  return context;
}

function heightOf(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollHeight);
}

/** Opens a page, and with `unfold` everything on it that opens. */
async function openedPage(
  context: BrowserContext,
  url: string,
  unfold: boolean,
): Promise<Page> {
  const page = await context.newPage();
  const response = await page.goto(url, {
    waitUntil: "load",
    timeout: LOAD_LIMIT_MS,
  });
  if (response?.status() === 404) {
    throw new PageMissingError(`There is no page at ${url}.`);
  }
  if (response?.status() !== 200 || page.url() !== url) {
    throw new Error(
      `The page answered ${String(response?.status())} at ${new URL(page.url()).pathname}.`,
    );
  }
  await page.evaluate(() => document.fonts.ready);
  if (unfold) {
    const folded = await page
      .locator('main [aria-expanded="false"]:not([aria-haspopup])')
      .all();
    // From the last one, because a locator is a position among those still folded.
    for (const toggle of folded.toReversed()) await toggle.click();
  }
  return page;
}

function linksOf(page: Page): Promise<PagePictures["links"]> {
  return page.locator("a[href]:visible").evaluateAll((links) =>
    links.flatMap((link) =>
      link instanceof HTMLAnchorElement && link.origin === location.origin
        ? [
            {
              path: link.pathname,
              text: link.innerText.replaceAll(/\s+/g, " ").trim().slice(0, 120),
            },
          ]
        : [],
    ),
  );
}

/**
 * A picture of the page, as far as the pictures of an answer show it. The
 * window grows with the page, so that the tab bar covers none of that part.
 */
async function pageInOnePicture(page: Page) {
  await page.setViewportSize({
    ...SCREEN,
    height: Math.min(await heightOf(page), HIGHEST_WINDOW),
  });
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }),
  );
  const height = await heightOf(page);
  const image = await page.screenshot();
  return { image: image.toString("base64"), height };
}

/** Cuts the picture of a page into phone screens and lays them side by side. `height` is that of the whole page. */
async function sideBySide(
  browser: Browser,
  { image, height }: { image: string; height: number },
): Promise<Omit<PagePictures, "links">> {
  const count = Math.ceil(height / SCREEN.height);
  const shown = Math.min(count, MOST_SCREENS);
  const page = await browser.newPage();
  const pictures: string[] = [];
  for (let first = 0; first < shown; first += SCREENS_IN_PICTURE) {
    const columns = Math.min(SCREENS_IN_PICTURE, shown - first);
    await page.setViewportSize({
      width: columns * (SCREEN.width + GAP) - GAP,
      height: SCREEN.height,
    });
    await page.setContent(
      `<body style="margin:0;display:flex;gap:${String(GAP)}px;background:#777">${Array.from(
        { length: columns },
        (_, column) =>
          `<div style="flex:none;overflow:hidden;width:${String(SCREEN.width)}px;height:${String(SCREEN.height)}px"><img src="data:image/png;base64,${image}" style="display:block;margin-top:-${String((first + column) * SCREEN.height)}px"></div>`,
      ).join("")}</body>`,
    );
    pictures.push((await page.screenshot()).toString("base64"));
  }
  await page.close();
  return { screens: height / SCREEN.height, pictures, cut: shown < count };
}

/** Opens each of `pages` on the server as a phone does, and photographs it from the top. With `unfold`, it first opens everything on the page that opens. */
export async function photographPages(
  access: PageAccess,
  pages: readonly { path: string; unfold?: boolean }[],
): Promise<PagePictures[]> {
  const browser = await chromium.launch({
    channel: "chrome",
    chromiumSandbox: true,
    // Playwright would end the process on a signal, before the runner's
    // `ExitGuard` has closed the reports.
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
  });
  try {
    const context = await phoneContext(browser, access);
    const opened = await Promise.all(
      pages.map(({ path, unfold = false }) =>
        openedPage(context, new URL(path, access.baseUrl).href, unfold),
      ),
    );
    const photographed: PagePictures[] = [];
    // One at a time: when Chrome resizes and photographs several pages at
    // once, a picture can repeat a piece of its page in place of the rest.
    for (const page of opened) {
      photographed.push({
        ...(await sideBySide(browser, await pageInOnePicture(page))),
        links: await linksOf(page),
      });
    }
    return photographed;
  } finally {
    await browser.close();
  }
}
