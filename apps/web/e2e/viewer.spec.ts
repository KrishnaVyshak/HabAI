import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

const SAMPLE_IDS = ["1bhk", "2bhk", "3bhk-l"] as const;
const VIEWS = ["Iso", "Top", "Front"] as const;
/** Review screenshots (not baselines) land here; the folder is git-ignored. */
const SHOT_DIR = path.join(import.meta.dirname, "..", "screenshots", "phase1");

test.use({ viewport: { width: 1280, height: 800 } });

/** Number of distinct (coarsely quantised) colours on the WebGL canvas. */
async function canvasColourCount(page: Page): Promise<number> {
  return page.getByTestId("viewport").evaluate((el) => {
    const src = el as HTMLCanvasElement;
    const c = document.createElement("canvas");
    c.width = 160;
    c.height = 100;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    const seen = new Set<number>();
    for (let i = 0; i < data.length; i += 4) {
      seen.add(((data[i]! >> 4) << 8) | ((data[i + 1]! >> 4) << 4) | (data[i + 2]! >> 4));
    }
    return seen.size;
  });
}

for (const id of SAMPLE_IDS) {
  test(`sample ${id} builds and renders with no errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });

    await page.goto(`/samples/${id}`);
    await expect(page.getByTestId("viewport")).toHaveAttribute("data-ready", "true", {
      timeout: 20_000,
    });
    await expect(page.getByRole("heading", { name: "Rooms" })).toBeVisible();
    await expect(page.getByText("Net floor area")).toBeVisible();

    for (const view of VIEWS) {
      await page.getByRole("button", { name: view, exact: true }).click();
      // Let damping settle and the on-demand renderer draw.
      await page.waitForTimeout(600);
      expect(await canvasColourCount(page), `${id} ${view} looks blank`).toBeGreaterThan(20);
      await page.screenshot({ path: path.join(SHOT_DIR, `${id}-${view.toLowerCase()}.png`) });
    }
    expect(errors).toEqual([]);
  });
}

test("unknown sample shows the not-found page", async ({ page }) => {
  // The sample route streams (partial prerendering), so the HTTP status is sent
  // before notFound() runs; assert on what the user sees instead.
  await page.goto("/samples/nope");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByTestId("viewport")).toHaveCount(0);
});
