import { expect, test } from "./helpers/test.ts";

test.describe("Homepage", () => {
  test("a visitor finds a project, and then the details of a job", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page
      .getByRole("button", { name: "Calculator", exact: true })
      .press("Enter");
    await expect(
      page.getByRole("link", { name: "Open Calculator" }),
    ).toHaveAttribute("href", "/calculator");

    await page.getByRole("button", { name: /Citadel/ }).click();
    await expect(
      page.locator("#resume").getByRole("listitem").first(),
    ).toBeVisible();
  });

  test("the old page of a job leads to the résumé", async ({ page }) => {
    await page.goto("/experiences/citadel");
    await expect(page).toHaveURL(/\/#resume$/);
    await expect(
      page.getByRole("button", { name: /Citadel/ }),
    ).toBeInViewport();
  });
});
