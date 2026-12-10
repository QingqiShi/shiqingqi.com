import { expect, test, type Page } from "@playwright/test";
import { SAMPLE_TRIP_ID } from "../src/trips/sample-trip-id.ts";
import { signUp } from "./sign-up.ts";

const tripPath = `/${SAMPLE_TRIP_ID}`;

const tripTitle = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Lisbon and Porto" });
const notFound = (page: Page) =>
  page.getByRole("heading", { name: "This page doesn’t exist" });

test("a companion opens an invite link, signs up and joins the trip, until the owner takes them out", async ({
  page,
  browser,
}) => {
  await page.goto(tripPath);
  await signUp(page);
  await expect(tripTitle(page)).toBeVisible();
  await page.getByRole("button", { name: "Share" }).click();
  // Each owner of the sample trip in this database can already have made a link.
  await page
    .getByRole("button", { name: /^Make (an invite|another) link$/ })
    .click();
  const link = await page.getByRole("textbox", { name: "Link" }).inputValue();

  const companionContext = await browser.newContext();
  const companion = await companionContext.newPage();
  await companion.goto(link);
  await expect(
    companion.getByRole("heading", { name: "Join a trip" }),
  ).toBeVisible();
  await expect(companion.getByText("Lisbon")).toHaveCount(0);
  await companion.getByRole("link", { name: "Sign in or sign up" }).click();
  // A guest of this database is not an owner of any trip.
  const email = await signUp(companion, "guest");

  // The sign-up comes back to the invite, and the trip is still closed.
  const join = companion.getByRole("button", { name: "Join the trip" });
  await expect(join).toBeVisible();
  await companion.goto(tripPath);
  await expect(notFound(companion)).toBeVisible();

  await companion.goto(link);
  await join.click();
  await expect(tripTitle(companion)).toBeVisible();
  await expect(companion).toHaveURL(new RegExp(`${tripPath}$`));
  await expect(companion.getByRole("button", { name: "Share" })).toHaveCount(0);

  // The link works for one person only.
  await companion.goto(link);
  await expect(
    companion.getByRole("heading", { name: "This invite has ended" }),
  ).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Share" }).click();
  await page
    .getByRole("listitem")
    .filter({ hasText: email })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(page.getByText(email)).toHaveCount(0);

  await companion.goto(tripPath);
  await expect(notFound(companion)).toBeVisible();
  await companionContext.close();
});
