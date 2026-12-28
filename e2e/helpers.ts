import type { Page } from "@playwright/test";

export async function dismissOnboardingIfPresent(page: Page) {
  const gotIt = page.getByRole("button", { name: "Got it" });
  try {
    await gotIt.waitFor({ state: "visible", timeout: 5000 });
    await gotIt.click();
    await gotIt.waitFor({ state: "hidden", timeout: 5000 });
  } catch {
    // Onboarding already completed for this browser session.
  }
}

export const listButton = (page: Page) => page.getByRole("button", { name: /List \(/ });

export async function listCount(page: Page): Promise<number> {
  const text = await listButton(page).innerText();
  return Number(text.replace(/\D/g, ""));
}

export async function openMap(page: Page, path = "/") {
  // Map tiles come from an outside service; the tests don't need them.
  await page.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  await page.goto(path);
  await dismissOnboardingIfPresent(page);
}
