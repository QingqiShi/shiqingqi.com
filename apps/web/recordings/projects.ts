import type { Locator } from "@playwright/test";
import { centre, type Hand } from "./hand.ts";

export type Locale = "en" | "zh";

interface ProjectRecording {
  /** The name of the project on the home page's wheel. */
  id: string;
  /** The folder in `apps` that serves it, or undefined for a site that is live. */
  app?: "web" | "finance" | "trip-planner" | "agents" | "fund" | "buddy";
  /** The first number of its port, as `get-worktree-port.mjs` takes it. */
  portOffset?: number;
  /** Part of the paths of its code, when the app holds more than this project. */
  folder?: string;
  origin?: string;
  path: string;
  /** Gets the page to the first picture of the recording. */
  prepare?: (hand: Hand, locale: Locale) => Promise<void>;
  /** What the visitor sees being done, in about eight seconds. */
  play: (hand: Hand, locale: Locale) => Promise<void>;
  /** Undoes what `play` saved, so that each recording starts from the same data. */
  tidy?: (hand: Hand, locale: Locale) => Promise<void>;
}

/** Puts a target this far under the top edge of the recording. */
const scrollTo = (target: Locator, below: number) =>
  target.first().evaluate((element, gap) => {
    const { top } = element.getBoundingClientRect();
    scrollBy({ top: top - gap, behavior: "instant" });
  }, below);

export const PROJECT_RECORDINGS: ProjectRecording[] = [
  {
    id: "finance",
    app: "finance",
    portOffset: 200,
    path: "/transactions",
    async play(hand, locale) {
      const { page } = hand;
      const zh = locale === "zh";
      await hand.pause(500);
      await hand.tap(
        page.getByRole("textbox", { name: zh ? "快速记账" : "Quick add" }),
      );
      await hand.pause(300);
      await hand.type("Costa 3.80");
      // A model reads the line. Without one, Enter still saves it.
      await page
        .getByText("£3.80", { exact: true })
        .first()
        .waitFor({ timeout: 6000 })
        .catch(() => undefined);
      await hand.pause(900);
      await page.keyboard.press("Enter");
      await hand.pause(1600);
      await hand.tap(
        page
          .getByRole("link", { name: zh ? /资产/ : /Net worth|Assets/ })
          .last(),
      );
      await hand.waitFor(page.getByText("6M", { exact: true }).first());
      await hand.pause(1300);
      await hand.swipe({ x: 90, y: 230 }, { x: 330, y: 215 }, 1500);
      await hand.pause(900);
    },
    async tidy(hand, locale) {
      const undo = locale === "zh" ? "撤销" : "Undo";
      await hand.page.getByRole("button", { name: undo }).tap();
      await hand.pause(1200);
    },
  },
  {
    id: "trips",
    app: "trip-planner",
    portOffset: 100,
    path: "/",
    async prepare(hand) {
      await scrollTo(hand.page.getByText("Lisbon and Porto"), 68);
      await hand.pause(500);
    },
    async play(hand, locale) {
      const { page } = hand;
      const zh = locale === "zh";
      const next = page.getByRole("button", {
        name: zh ? "后一天" : "Next day",
      });
      await hand.pause(900);
      await hand.tap(next);
      await hand.pause(1200);
      await hand.swipe({ x: 195, y: 430 }, { x: 195, y: 300 });
      await hand.pause(900);
      await hand.swipe({ x: 195, y: 300 }, { x: 195, y: 430 });
      await hand.pause(500);
      await hand.tap(next);
      await hand.pause(1300);
      await hand.tap(page.getByText(zh ? "日历" : "Calendar", { exact: true }));
      await hand.pause(1600);
    },
  },
  {
    id: "movies",
    app: "web",
    folder: "movie-database",
    portOffset: 0,
    path: "/movie-database",
    async prepare(hand) {
      await hand.page.mouse.wheel(0, 385);
      await hand.pause(1500);
    },
    async play(hand) {
      const { page } = hand;
      await hand.pause(700);
      await hand.swipe({ x: 320, y: 170 }, { x: 60, y: 170 }, 420);
      await hand.pause(1100);
      await hand.swipe({ x: 320, y: 170 }, { x: 90, y: 170 }, 420);
      await hand.pause(1200);
      const poster = page.locator('a[href*="/movie-database/"]');
      for (const link of await poster.all()) {
        const box = await link.boundingBox();
        if (box && box.x > 0 && box.x + box.width < 390 && box.y > -20) {
          await hand.tap(link);
          break;
        }
      }
      await hand.pause(2400);
      await hand.swipe({ x: 195, y: 420 }, { x: 195, y: 180 });
      await hand.pause(1300);
    },
  },
  {
    id: "buddy",
    app: "buddy",
    portOffset: 400,
    path: "/u/qingqi",
    async play(hand, locale) {
      const { page } = hand;
      const zh = locale === "zh";
      await hand.pause(1500);
      await hand.tap(
        page.getByRole("button", { name: zh ? "喂水" : "Water", exact: true }),
      );
      await hand.pause(2600);
      await hand.tap(
        page.getByRole("button", { name: zh ? "摸摸" : "Pat", exact: true }),
      );
      await hand.pause(3000);
    },
  },
  {
    id: "agents",
    app: "agents",
    portOffset: 600,
    path: "/agents/shop-support",
    async play(hand, locale) {
      const { page } = hand;
      const zh = locale === "zh";
      await hand.pause(1100);
      await hand.tap(
        page.getByRole("link", { name: zh ? /系统提示词/ : /System prompt/ }),
      );
      await hand.pause(1100);
      await hand.tap(
        page.getByRole("link", { name: zh ? "退款" : "Refunds" }).first(),
      );
      await hand.pause(1400);
      const text = page.getByRole("textbox").first();
      await hand.tap(text);
      await page.keyboard.press("ControlOrMeta+ArrowDown");
      await hand.pause(300);
      await hand.type(" Say sorry first.");
      await hand.pause(1300);
    },
  },
  {
    id: "fund",
    app: "fund",
    portOffset: 500,
    path: "/",
    async play(hand, locale) {
      const { page } = hand;
      const zh = locale === "zh";
      await hand.pause(1500);
      await hand.swipe({ x: 195, y: 440 }, { x: 195, y: 110 });
      await hand.pause(800);
      await hand.tap(page.getByRole("link", { name: /HLDG/ }).first());
      await hand.waitFor(
        page.getByText(zh ? /预期回报/ : /Expected return/).first(),
      );
      await hand.pause(2000);
      await hand.swipe({ x: 195, y: 440 }, { x: 195, y: 60 });
      await hand.pause(1100);
      await hand.swipe({ x: 195, y: 440 }, { x: 195, y: 120 });
      await hand.pause(700);
      await hand.tap(
        page.getByText(zh ? "依据的大判断" : "The view it rests on").first(),
      );
      const part = page.getByText(zh ? /①\s*排队/ : /①\s*Waiting/).first();
      await hand.waitFor(part);
      await hand.pause(1500);
      await hand.swipe({ x: 195, y: 400 }, { x: 195, y: 210 });
      await hand.pause(600);
      await hand.tap(part);
      await hand.pause(1700);
    },
  },
  {
    id: "student-loan",
    origin: "https://studentloanstudy.uk",
    path: "/",
    async prepare(hand) {
      await hand.page.mouse.wheel(0, 244);
      await hand.pause(800);
    },
    async play(hand) {
      const thumb = await centre(hand.page.getByRole("slider").first());
      const range = await hand.page
        .getByRole("slider")
        .first()
        .evaluate((element) => {
          const track = element.closest("[data-orientation]") ?? element;
          const box = track.getBoundingClientRect();
          return { left: box.left, width: box.width };
        });
      const start = {
        x: range.width > 100 ? range.left + range.width * 0.18 : thumb.x,
        y: thumb.y,
      };
      await hand.pause(700);
      await hand.swipe(start, { x: 270, y: thumb.y }, 2200);
      await hand.pause(700);
      await hand.swipe({ x: 270, y: thumb.y }, { x: 60, y: thumb.y }, 2200);
      await hand.pause(1000);
    },
  },
  {
    id: "design-system",
    app: "web",
    folder: "design-system",
    portOffset: 0,
    path: "/design-system/components/switch",
    async prepare(hand) {
      await scrollTo(hand.page.locator('[role="switch"]'), 108);
      await hand.pause(500);
    },
    async play(hand) {
      const { page } = hand;
      const switches = page.getByRole("switch");
      await hand.pause(500);
      await hand.tap(switches.nth(0));
      await hand.pause(800);
      const second = await centre(switches.nth(1));
      await hand.swipe(
        { x: second.x + 24, y: second.y },
        { x: second.x - 30, y: second.y },
        700,
      );
      await hand.pause(700);
      await hand.tap(switches.nth(0));
      await hand.pause(500);
      await hand.tap(switches.nth(1));
      await hand.pause(1100);
      await hand.swipe({ x: 195, y: 440 }, { x: 195, y: 130 });
      await hand.pause(1300);
    },
  },
  {
    id: "calculator",
    app: "web",
    folder: "calculator",
    portOffset: 0,
    path: "/calculator",
    async prepare(hand) {
      await hand.page.mouse.wheel(0, 70);
      await hand.pause(400);
    },
    async play(hand, locale) {
      const { page } = hand;
      const zh = locale === "zh";
      const times = zh ? "乘以" : /multiply/i;
      const plus = zh ? "加上" : /^(add|plus)/i;
      await hand.pause(500);
      for (const key of ["1", "9", times, "8", "6", plus, "7"]) {
        await hand.tap(page.getByRole("button", { name: key, exact: true }));
        await hand.pause(330);
      }
      await hand.tap(
        page.getByRole("button", { name: zh ? "等于" : /equal/i }),
      );
      await hand.pause(1500);
    },
  },
];
