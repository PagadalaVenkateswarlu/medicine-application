import { test, expect } from "@playwright/test";

// Smoke checks for the public demo build. These do not require a backend and do
// not assert clinical behavior: they only confirm the key shells render without
// crashing so a broken build cannot ship silently.
const routes = ["/", "/shop", "/awareness", "/account"];

for (const route of routes) {
  test(`responds and renders app shell for ${route}`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const response = await page.goto(route, { waitUntil: "domcontentloaded" });
    expect(response?.status(), `HTTP status for ${route}`).toBeLessThan(500);
    await expect(page.locator("body")).toBeVisible();
    expect(errors, `uncaught page errors on ${route}`).toEqual([]);
  });
}
