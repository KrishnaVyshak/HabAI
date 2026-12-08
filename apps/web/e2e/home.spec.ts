import { expect, test } from "@playwright/test";

test("home page renders the HabAI placeholder", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("HabAI");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("3D home");
  await expect(page.getByRole("link", { name: /L-shaped 3BHK/ })).toBeVisible();
});
