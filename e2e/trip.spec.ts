import { expect, test, type Page } from "@playwright/test";
import { listButton, listCount, openMap } from "./helpers";

// Requests made by the service worker skip page.route().
test.use({ serviceWorkers: "block" });

const stop = (mile: number, octane: number) => ({
  id: `pg-test-${mile}`,
  name: `Stop ${mile}`,
  address: "1 Main St",
  city: "Testville",
  state: "TN",
  lat: 36 - mile / 69,
  lng: -86,
  classification: "car",
  fuel_type: `E0 Gasoline (${octane})`,
  ethanol_percent: 0,
  listing_status: "unknown",
  verification_label: "unverified",
  route_mile: mile,
  distance_from_route_miles: 1,
});

async function openRoute(page: Page) {
  await page.route("**/api/route/stations**", (route) =>
    route.fulfill({
      json: {
        stations: [stop(60, 91), stop(150, 87), stop(250, 91)],
        source: "pure-gas",
        route: [
          { lat: 36, lng: -86 },
          { lat: 31.65, lng: -86 },
        ],
      },
    })
  );
  await openMap(page, "/?olat=36&olng=-86&dlat=31.65&dlng=-86");
  await page.getByRole("button", { name: "Plan fill-ups" }).click();
  return page.getByRole("region", { name: "Fill-up plan" });
}

test("plans fill-ups for a route and warns about gaps", async ({ page }) => {
  const plan = await openRoute(page);
  // 200 miles on a tank: the 300 mile trip needs one stop.
  await expect(plan.getByText(/1 stop over 30\d miles/)).toBeVisible();
  await expect(plan.getByRole("button", { name: /Stop 150/ })).toBeVisible();

  await plan.getByRole("slider").fill("80");
  await expect(plan.getByText(/No listed station in range/).first()).toBeVisible();

  await plan.getByRole("slider").fill("200");
  await plan.getByLabel(/Show only these stops/).check();
  expect(await listCount(page)).toBe(1);
  await expect(plan.getByRole("link", { name: /Google Maps/ })).toHaveAttribute(
    "href",
    /waypoints=/
  );
});

test("the octane filter applies to a route's plan", async ({ page }) => {
  const plan = await openRoute(page);
  await page.getByLabel("Close list").click();
  await page.getByRole("button", { name: "More filters" }).click();
  await page.getByLabel("Octane").selectOption("91");
  await expect(listButton(page)).toContainText("(2)");
  await page.getByRole("button", { name: "Hide filters" }).click();
  await page.getByRole("button", { name: "Plan fill-ups" }).click();
  await expect(plan.getByRole("button", { name: /Stop 60/ })).toBeVisible();
  await expect(plan.getByRole("button", { name: /Stop 150/ })).toHaveCount(0);
});

test("a saved station can be found again without an account", async ({ page }) => {
  await openMap(page);
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);
  await listButton(page).click();
  await page.getByRole("link", { name: "View details" }).first().click();
  await page.getByRole("button", { name: "Save station" }).click();
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();

  await page.goto("/");
  await expect.poll(() => listCount(page)).toBeGreaterThan(10000);
  await page.getByRole("button", { name: "Saved (1)" }).click();
  await expect.poll(() => listCount(page)).toBe(1);
});

test("listing notes are shown", async ({ page, request }) => {
  const { stations } = await (
    await request.get("/api/stations?all=true&limit=200")
  ).json();
  for (const { id } of stations) {
    const { station } = await (await request.get(`/api/stations/${id}`)).json();
    if (!station.notes) continue;
    await page.goto(`/station/${id}`);
    await expect(page.getByText("Notes on this listing")).toBeVisible();
    return;
  }
  throw new Error("no station with notes");
});

test("visitors are told when accounts are down", async ({ page }) => {
  // The tests run without a database.
  await page.goto("/auth/login");
  await expect(page.getByText(/Sign-in is unavailable right now/)).toBeVisible();
  await page.goto("/alerts");
  await expect(page.getByText(/Fuel alerts are unavailable right now/)).toBeVisible();
});
