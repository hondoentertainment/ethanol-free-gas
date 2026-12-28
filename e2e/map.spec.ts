import { test, expect } from "@playwright/test";
import { listButton, listCount, openMap } from "./helpers";

// Requests made by the service worker skip page.route(), so the mocks below
// need it off. offline.spec.ts covers the worker itself.
test.use({
  serviceWorkers: "block",
  viewport: { width: 390, height: 844 },
});

test("home map loads the full station list, not samples", async ({ page }) => {
  await openMap(page);
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);
});

test("a planned route can be cleared", async ({ page }) => {
  await page.route("**/api/geocode**", (route) =>
    route.fulfill({
      json: { suggestions: [{ id: "1", label: "Somewhere", lat: 36, lng: -86 }] },
    })
  );
  await page.route("**/api/route/stations**", (route) =>
    route.fulfill({
      json: {
        stations: [],
        source: "pure-gas",
        route: [
          { lat: 36, lng: -86 },
          { lat: 35, lng: -85 },
        ],
      },
    })
  );
  await openMap(page);
  await page.getByRole("button", { name: /Plan route/ }).click();
  await page.getByLabel("Origin").fill("A town");
  await page.getByLabel("Destination").fill("B town");
  await page.getByRole("button", { name: "Search route" }).click();
  await expect(page).toHaveURL(/olat=36/);
  await page.getByRole("button", { name: "Clear route" }).click();
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);
  await expect(page).not.toHaveURL(/olat/);
});

test("picking a place lists the stations near it", async ({ page }) => {
  await page.route("**/api/geocode**", (route) =>
    route.fulfill({
      json: {
        suggestions: [
          {
            id: "1",
            label: "Nashville, Davidson County, Tennessee, United States",
            lat: 36.1627,
            lng: -86.7816,
            city: "Nashville",
            state: "Tennessee",
          },
        ],
      },
    })
  );
  await openMap(page);
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);

  await page.getByRole("combobox").first().fill("Nashville");
  await page.getByRole("option").first().click();
  await expect.poll(() => listCount(page)).toBeLessThan(1000);
  expect(await listCount(page)).toBeGreaterThan(0);

  await listButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Station list" });
  await expect(dialog).toContainText("Within 50 miles of Nashville");
  // The distance used to be pushed past the right edge on phones.
  await expect(dialog.getByText(/\d mi$/).first()).toBeInViewport({ ratio: 1 });
});

test("switching from a picked place to nearby shows stations around the user", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 30.2672, longitude: -97.7431 });
  await page.route("**/api/geocode**", (route) =>
    route.fulfill({
      json: {
        suggestions: [
          { id: "1", label: "Nashville, Davidson County", lat: 36.16, lng: -86.78 },
        ],
      },
    })
  );
  await openMap(page);
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);
  await page.getByRole("combobox").first().fill("Nashville");
  await page.getByRole("option").first().click();
  await expect.poll(() => listCount(page)).toBeLessThan(1000);

  await page.getByRole("button", { name: "Filter nearby" }).click();
  await expect(page.getByRole("button", { name: "Nearby only" })).toBeVisible();
  expect(await listCount(page)).toBeGreaterThan(0);
  await expect(page.getByRole("combobox").first()).toHaveValue("");
});

test("searching a ZIP code finds stations around it", async ({ page }) => {
  await page.route("**/api/geocode**", (route) =>
    route.fulfill({
      json: {
        suggestions: [
          { id: "1", label: "37201, Nashville", lat: 36.1665, lng: -86.778 },
        ],
      },
    })
  );
  await openMap(page);
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);
  const search = page.getByRole("combobox").first();
  await search.fill("37201");
  await search.press("Enter");
  await expect.poll(() => listCount(page)).toBeGreaterThan(0);
  expect(await listCount(page)).toBeLessThan(1000);
});

test("a slow place lookup does not replace a newer search", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/geocode**", async (route) => {
    const isOld = route.request().url().includes("37201");
    if (isOld) await held;
    await route.fulfill({
      json: {
        suggestions: isOld
          ? [{ id: "1", label: "37201, Nashville", lat: 36.1665, lng: -86.778 }]
          : [],
      },
    });
  });
  await openMap(page);
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);
  const search = page.getByRole("combobox").first();
  await search.fill("37201");
  await search.press("Enter");
  await search.fill("Austin");
  const late = page.waitForResponse(/geocode\?q=37201/);
  release();
  await late;
  await page.waitForTimeout(500);
  await expect(search).toHaveValue("Austin");
});

test("the list shows a page at a time", async ({ page }) => {
  await openMap(page);
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);
  await listButton(page).click();
  const cards = page.getByRole("dialog").getByRole("link", { name: /View details/ });
  await expect(cards).toHaveCount(50);
  await page.getByRole("button", { name: /Show more/ }).click();
  await expect(cards).toHaveCount(100);
});

test("a shared route that fails still shows the map's stations", async ({ page }) => {
  await page.route("**/api/route/stations**", (route) =>
    route.fulfill({ status: 502, json: { error: "down" } })
  );
  await openMap(page, "/?olat=30&olng=-97&dlat=32&dlng=-96");
  await expect(page.getByText(/shared route couldn't be loaded/)).toBeVisible();
  expect(await listCount(page)).toBeGreaterThan(10000);
});

test("an error message leaves the zoom buttons usable on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/stations?**", (route) => route.abort());
  await openMap(page);
  await expect(page.getByText(/No stations are saved/)).toBeVisible();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom out" }).click();
});

test("bundled stations have working detail pages", async ({ page, request }) => {
  const response = await request.get(
    "/api/stations?lat=36.16&lng=-86.78&limit=1"
  );
  const [station] = (await response.json()).stations;
  await page.goto(`/station/${station.id}`);
  await expect(page.getByRole("heading", { name: station.name })).toBeVisible();
});

test("API rejects bad input instead of failing", async ({ request }) => {
  expect((await request.get("/api/route/stations")).status()).toBe(400);
  expect((await request.get("/api/stations?lat=abc&lng=1")).status()).toBe(400);
  const malformed = await request.post("/api/verifications", {
    headers: { "Content-Type": "application/json" },
    data: Buffer.from("{"),
  });
  expect(malformed.status()).toBe(400);
});
