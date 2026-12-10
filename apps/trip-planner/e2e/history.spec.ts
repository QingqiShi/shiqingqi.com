import { expect, test } from "@playwright/test";
import { SAMPLE_TRIP_ID } from "../src/trips/sample-trip-id.ts";
import { signUp } from "./sign-up.ts";

const tripPath = `/${SAMPLE_TRIP_ID}`;

// The sample trip was seeded with no author, so a new owner's first change
// makes a revision of its own. Other specs can change the trip at the same
// time, so the steps look only at the newest revisions.
test("an owner changes a time, finds the revision before it in the history, and restores it", async ({
  page,
}) => {
  await page.goto(tripPath);
  await signUp(page);
  await expect(
    page.getByRole("heading", { level: 1, name: "Lisbon and Porto" }),
  ).toBeVisible();
  // A run before this one can have left the trip at another time, so the
  // old time is read from the page. If the new time were one that an older
  // revision has, the history would call the change a restore. A time that
  // is not a multiple of 5 differs from the time of every other event of
  // the day. The innermost section that holds the text is the event.
  const event = page
    .locator("section", {
      has: page.getByText("Metro to the hotel", { exact: true }),
    })
    .last();
  const before =
    (await event.getByRole("heading", { level: 3 }).first().textContent()) ??
    "";
  let after = before;
  while (after === before) {
    const minutes = 10 * 60 + Math.floor(Math.random() * 10 * 60);
    if (minutes % 5 === 0) continue;
    after = `${String(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, "0")}`;
  }
  await event
    .getByRole("button", { name: /^Change the time/ })
    .first()
    .click();
  await page.getByLabel("Time", { exact: true }).fill(after);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByText(`Time changed to ${after}`)).toBeVisible();

  // The trip page names each time of the day in a heading.
  const time = (text: string) =>
    page.getByRole("heading", { level: 3, name: text, exact: true });
  await expect(time(after)).toBeVisible();

  await page.getByRole("button", { name: "Trip details" }).click();
  await page.getByRole("link", { name: "History" }).click();
  await expect(page).toHaveURL(new RegExp(`${tripPath}/history$`));
  const revisions = page
    .getByRole("list", { name: "Revisions" })
    .getByRole("listitem");
  await expect(revisions.first()).toContainText("Current");
  await expect(revisions.first()).toContainText("You");
  await expect(revisions.first()).toContainText("Day 1: 1 changed");

  await revisions.nth(1).getByRole("link").click();
  await page.getByRole("button", { name: "Restore this revision" }).click();
  await expect(
    page.getByText(/The revisions after it stay in the history\./),
  ).toBeVisible();
  await page.getByRole("button", { name: "Restore", exact: true }).click();

  await expect(page).toHaveURL(new RegExp(`${tripPath}$`));
  await expect(time(before)).toBeVisible();
  await expect(time(after)).toHaveCount(0);
});
