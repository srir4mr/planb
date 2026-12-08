import { expect, test, type Page } from "@playwright/test";

/** Smoke: sign-in (faked) → profile → add bike → log service → item status OK, and rows reach sync_push. */
const SUPABASE = "http://localhost:54321";
const USER_ID = "0b8c3f9e-7d0a-4c55-9f5e-1a2b3c4d5e6f";

function sessionCookie() {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER_ID, exp: now + 3600, role: "authenticated", aud: "authenticated" })}.sig`;
  const session = {
    access_token: jwt,
    refresh_token: "e2e-refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user: { id: USER_ID, aud: "authenticated", role: "authenticated", email: "rider@example.com", app_metadata: { provider: "google" }, user_metadata: {}, created_at: new Date().toISOString() },
  };
  return `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}

async function fakeSupabase(page: Page) {
  const pushed: Record<string, unknown[]> = {};
  await page.route(`${SUPABASE}/**`, async (route) => {
    const url = route.request().url();
    if (url.includes("/rpc/sync_push")) {
      const body = route.request().postDataJSON() as { batch_id: string; changes: Record<string, unknown[]> };
      for (const [t, rows] of Object.entries(body.changes)) (pushed[t] ??= []).push(...rows);
      return route.fulfill({ json: { batch_id: body.batch_id, applied: 1, skipped_stale: 0, rejected: [], server_time: new Date().toISOString() } });
    }
    if (url.includes("/rpc/sync_pull")) {
      const empty = { profiles: [], bikes: [], odometer_readings: [], maintenance_items: [], service_logs: [], service_log_items: [], documents: [], fuel_logs: [] };
      return route.fulfill({ json: { server_time: new Date().toISOString(), changes: empty, entitlement: { tier: "free", expires_at: null }, paywall_enabled: false, catalog_version: 1, has_more: false } });
    }
    if (url.includes("/rest/v1/catalog_models")) return route.fulfill({ json: [] });
    if (url.includes("/auth/v1/user")) return route.fulfill({ json: { id: USER_ID, aud: "authenticated", email: "rider@example.com" } });
    return route.fulfill({ status: 404, json: {} });
  });
  return pushed;
}

test("add bike → log service → status OK", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "sb-localhost-auth-token", value: sessionCookie(), url: baseURL! }]);
  const pushed = await fakeSupabase(page);

  await page.goto("/garage");
  await expect(page).toHaveURL(/onboarding\?step=profile/);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/step=install/);
  await page.getByRole("button", { name: "Go to my garage" }).click();

  await expect(page).toHaveURL(/\/garage\/bikes\/new/);
  await page.getByLabel("Brand").selectOption("Ducati");
  await page.getByLabel("Model").selectOption("Panigale V4");
  await page.getByLabel("Year").selectOption("2022");
  await page.getByLabel("Current odometer (km)").fill("20000");
  await page.getByLabel("Last service at (km)").fill("5000");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page).toHaveURL(/\/garage\/bikes\/view\?id=/);
  const oilRow = page.locator("section div", { hasText: /^Engine oil/ }).first();
  await expect(oilRow).toContainText("Overdue");

  await page.getByRole("link", { name: "Service", exact: true }).click();
  await page.getByLabel("Odometer (km)").fill("20050");
  await page.getByRole("button", { name: "Engine oil" }).click();
  await page.getByLabel("Cost (₹) Engine oil").fill("4500");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page).toHaveURL(/\/garage\/bikes\/view\?id=/);
  await expect(page.locator("section div", { hasText: /^Engine oil/ }).first()).toContainText("OK");
  await expect(page.getByText("₹4,500").first()).toBeVisible();

  // Debounced sync (5 s) delivers the rows to Supabase.
  await expect.poll(() => (pushed.service_logs ?? []).length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect((pushed.bikes ?? []).length).toBe(1);
  expect((pushed.maintenance_items ?? []).length).toBeGreaterThanOrEqual(14);

  // Dashboard is reachable and lists the remaining due items with a Shop parts link.
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByRole("link", { name: /Shop parts/ }).first()).toHaveAttribute("href", /\/marketplace\/search\?brand=Ducati&model=Panigale\+V4/);
});
