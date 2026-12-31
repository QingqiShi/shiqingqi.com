import type { CDPSession, Locator, Page } from "@playwright/test";

interface Point {
  x: number;
  y: number;
}

const DOT = "__recording-hand";

/** Runs in the page: a dot that shows where the finger is. */
export function installHand(id: string) {
  const style = document.createElement("style");
  // The badge of `next dev` is not part of the app.
  style.textContent = `nextjs-portal { display: none !important }
    #${id} { position: fixed; left: -21px; top: -21px; width: 42px; height: 42px;
      border-radius: 50%; background: rgb(128 128 128 / 0.45);
      border: 1.5px solid rgb(255 255 255 / 0.8);
      box-shadow: 0 2px 10px rgb(0 0 0 / 0.28);
      z-index: 2147483647; pointer-events: none; opacity: 0; scale: 1.35;
      transition: opacity 160ms, scale 160ms }
    #${id}[data-down] { opacity: 1; scale: 1 }`;
  const dot = document.createElement("div");
  dot.id = id;
  // React removes from the page what it did not draw when it takes the page
  // over, so put the dot back.
  const keep = () => {
    if (document.readyState === "loading" || dot.isConnected) return;
    document.head.append(style);
    document.body.append(dot);
  };
  document.addEventListener("DOMContentLoaded", keep);
  setInterval(keep, 100);
}

/** A finger that a viewer can follow: it touches, waits and moves like a person's. */
export class Hand {
  readonly page: Page;
  /** Stretches of waiting to cut from the recording, in seconds. */
  readonly cuts: { from: number; to: number }[] = [];
  private readonly client: CDPSession;

  constructor(page: Page, client: CDPSession) {
    this.page = page;
    this.client = client;
  }

  static async on(page: Page) {
    // tsx wraps each named function in a helper that the page does not have.
    await page.addInitScript("globalThis.__name = (value) => value");
    await page.addInitScript(installHand, DOT);
    return new Hand(page, await page.context().newCDPSession(page));
  }

  pause(ms: number) {
    return this.page.waitForTimeout(ms);
  }

  /** Waits for what a slow machine still loads, without showing the wait. */
  async waitFor(target: Locator) {
    const from = Date.now() / 1000 + 0.4;
    await target.waitFor();
    const to = Date.now() / 1000;
    if (to > from) this.cuts.push({ from, to });
  }

  async tap(target: Locator) {
    await this.waitFor(target);
    const at = await centre(target);
    await this.show(at, true);
    await this.pause(200);
    await this.touch("touchStart", at);
    await this.pause(110);
    await this.touch("touchEnd");
    await this.show(at, false);
  }

  async swipe(from: Point, to: Point, ms = 520) {
    await this.show(from, true);
    await this.pause(110);
    await this.touch("touchStart", from);
    // By the clock, so that a slow machine takes fewer steps and not more time.
    const started = performance.now();
    for (let t = 0; t < 1;) {
      await this.pause(8);
      t = Math.min((performance.now() - started) / ms, 1);
      const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
      const at = {
        x: from.x + (to.x - from.x) * eased,
        y: from.y + (to.y - from.y) * eased,
      };
      await Promise.all([this.touch("touchMove", at), this.show(at, true)]);
    }
    await this.touch("touchEnd");
    await this.show(to, false);
  }

  async type(text: string) {
    for (const character of text) {
      await this.page.keyboard.insertText(character);
      await this.pause(70);
    }
  }

  private touch(type: "touchStart" | "touchMove" | "touchEnd", at?: Point) {
    return this.client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: at ? [at] : [],
    });
  }

  private async show(at: Point, isDown: boolean) {
    const move = () =>
      this.page.evaluate(
        ([id, x, y, down]) => {
          const dot = document.getElementById(id);
          if (!dot) return;
          dot.style.translate = `${String(x)}px ${String(y)}px`;
          dot.toggleAttribute("data-down", down);
        },
        [DOT, at.x, at.y, isDown] as const,
      );
    // A tap can load the next page, which gets a dot of its own.
    await move().catch(async () => {
      await this.page.waitForLoadState("domcontentloaded");
    });
  }
}

export async function centre(target: Locator): Promise<Point> {
  const box = await target.boundingBox();
  if (!box) throw new Error(`Nothing to touch: ${target.toString()}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
