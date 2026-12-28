import { test, expect } from "@playwright/test";
import { listCount, openMap } from "./helpers";

test("the map and its stations work offline", async ({ page, context }) => {
  await openMap(page);
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);
  // Wait until the page's scripts have been saved for offline use.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const name = (await caches.keys()).find((key) => key.includes("assets"));
          return name ? (await (await caches.open(name)).keys()).length : 0;
        }),
      { timeout: 15000 }
    )
    .toBeGreaterThan(5);

  await context.setOffline(true);
  await page.reload();
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);
  await expect(page.getByText(/Showing stations saved/)).toBeVisible();

  // Cities come from the saved list; "nashville tn" matches no listing's text.
  const search = page.getByRole("combobox").first();
  await search.fill("nashville tn");
  await search.press("Enter");
  await expect(search).toHaveValue("Nashville, TN");
  await expect.poll(() => listCount(page)).toBeGreaterThan(0);

  await search.fill("37201");
  await search.press("Enter");
  await expect(page.getByText(/ZIP codes and addresses need/)).toBeVisible();
});
