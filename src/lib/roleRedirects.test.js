import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

// Pins the role-redirect and guard contract in the app entry points so a
// refactor cannot silently let phone-only customers into the owner workspace
// or let store roles into the customer storefront.
test("App redirects phone-only customers to the storefront", async () => {
  const app = await readFile(new URL("../App.jsx", import.meta.url), "utf8");
  assert.match(app, /signInProvider === 'phone'/);
  assert.match(app, /window\.location\.replace\('\/shop'\)/);
  assert.match(
    app,
    /store_role == null \|\| tokenResult\.claims\.store_role === 'customer'/,
  );
});

test("App requires email/password plus verified email for store and admin roles", async () => {
  const app = await readFile(new URL("../App.jsx", import.meta.url), "utf8");
  assert.match(app, /signInProvider !== 'password'/);
  assert.match(app, /!user\.emailVerified/);
  assert.match(
    app,
    /Store and administrator access requires email and password sign-in/,
  );
  assert.match(app, /Verify your email address using the link we sent/);
});

test("App maps platform_admin and staff claims to server-checked roles", async () => {
  const app = await readFile(new URL("../App.jsx", import.meta.url), "utf8");
  assert.match(app, /tokenResult\.claims\.platform_admin === true/);
  assert.match(app, /tokenResult\.claims\.store_role === 'staff'/);
  assert.match(app, /getRequiredMfaStatus\(role, tokenResult\.claims/);
  assert.match(app, /setAuthRole\(isPlatformAdmin \? 'platform_admin'/);
});

test("Customer storefront and auth routes are gated and sign-out lands on the customer account page", async () => {
  const routes = await readFile(
    new URL("../ApplicationRoutes.jsx", import.meta.url),
    "utf8",
  );
  assert.match(
    routes,
    /protectedPaths = \['\/orders', '\/health-hub', '\/cabinet', '\/command-center', '\/admin', '\/dev-lab'\]/,
  );
  assert.match(routes, /isAuthenticatedUser\(user\)/);
  assert.match(
    routes,
    /window\.location\.replace\('\/account#customer-account'\)/,
  );
});

test("Staff section permissions gate navigation in the owner workspace", async () => {
  const app = await readFile(new URL("../App.jsx", import.meta.url), "utf8");
  assert.match(
    app,
    /const staffNavigation = new Set\(\['Overview', 'Inventory', 'Out of stock', 'Sales'\]\)/,
  );
  assert.match(app, /Overview: 'inventory'/);
  assert.match(app, /Sales: 'sales'/);
  assert.match(
    app,
    /if \(!staffCanAccessPage\(active, staffPermissions\)\) setActive\(firstStaffPage\(staffPermissions\)\)/,
  );
});

test("Local demo and dev-auth bypasses are explicitly gated and labelled", async () => {
  const app = await readFile(new URL("../App.jsx", import.meta.url), "utf8");
  assert.match(
    app,
    /import \{ clearDevAuthSession, devAuthEnabled, getDevAuthUser, isDevAuthUser, startDevAuthSession \} from '\.\/lib\/devAuth'/,
  );
  assert.match(app, /devUser\.devRole === 'customer'/);
  assert.match(app, /devUser\.devRole === 'platform_admin'/);
});
