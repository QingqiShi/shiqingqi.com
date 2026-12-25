import { buffer } from "node:stream/consumers";
import type { Page } from "@playwright/test";
import sharp from "sharp";
import { lastCompleteWeekEnd } from "../src/finance/reports/last-complete-week-end.ts";
import { expect, test } from "./finance-test.ts";
import { makeReport } from "./make-report.ts";
import { DESKTOP, SYNC_TIMEOUT } from "./transactions-page.ts";

async function saveImage(page: Page, label: string) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: label, exact: true }).click(),
  ]);
  // CI connects to a browser in a container, whose files this process cannot
  // open by path.
  return buffer(await download.createReadStream());
}

test.describe("Report share image in WebKit", () => {
  test.use({ viewport: DESKTOP });

  test("saves a PNG that is not blank", async ({
    page,
    household,
    cookieSession: _cookieSession,
  }) => {
    await page.goto("/reports");
    const id = await makeReport(page, lastCompleteWeekEnd(household.today));

    await page.goto(`/reports/${id}`);
    const save = page.getByRole("button", { name: "Save image", exact: true });
    await expect(save).toBeVisible({ timeout: SYNC_TIMEOUT });

    const png = await saveImage(page, "Save image");
    const { channels } = await sharp(png).stats();
    expect(
      channels.some((channel) => channel.stdev > 10),
      "the image is not blank",
    ).toBe(true);
  });
});
