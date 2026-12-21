import { expect } from "@playwright/test";
import {
  chooseFile,
  chooseLedger,
  fillTrade,
  importLedger,
  ledgerRows,
  metric,
  openView,
  savedKeys,
  test,
  trade,
} from "./helpers.ts";
import { createUser, emailLink, expectSignedIn, password, signIn } from "./local-supabase.ts";

const transactionsApi = "**/rest/v1/transactions*";

test("a new user starts empty and old browser data is removed", async ({ page }) => {
  const { email } = await createUser();
  await page.goto("/");
  await page.evaluate(
    `localStorage.setItem("returns-cockpit.transactions.v1", ${JSON.stringify(
      JSON.stringify([trade(1, "buy", "2026-01-01", 2, 100)]),
    )})`,
  );
  await page.reload();
  await signIn(page, email);
  await expect(page.getByText("0 transactions")).toBeVisible();
  expect(await savedKeys(page)).toEqual([]);
});

test("sign-up requires confirming age and country", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("img", { name: "Foliorecap" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/cockpit/i);
  const confirmation = page.getByRole("checkbox", { name: /18 or older and live in the United/ });
  await expect(confirmation).toHaveCount(0);
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByLabel("Email").fill(`signup-${Date.now()}@example.com`);
  await page.getByLabel("Password").fill(password);

  const requests: string[] = [];
  page.on("request", (sent) => {
    if (sent.url().includes("/auth/v1/signup")) requests.push(sent.postData() ?? "");
  });
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(confirmation).toBeFocused();
  expect(requests).toEqual([]);

  await confirmation.check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expectSignedIn(page);
  expect(requests).toHaveLength(1);
  expect(JSON.parse(requests[0]).data.eligibility_confirmed_at).toMatch(/^\d{4}-\d\d-\d\dT/);
});

test("a failed save stays in the dialog and a retry saves once", async ({ page }) => {
  const { email } = await createUser();
  await page.goto("/");
  await signIn(page, email);
  await page.getByRole("button", { name: "Add transaction" }).click();
  await page.route(transactionsApi, (route) => route.abort());
  await fillTrade(page, { type: "buy", symbol: "AAPL", shares: 3, price: 100 });
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Could not save transaction",
  );
  await page.unroute(transactionsApi);
  await page.getByRole("button", { name: "Save transaction" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("1 transactions")).toBeVisible();
});

test("imports replace the ledger only when they succeed", async ({ page }) => {
  const { email } = await createUser();
  await page.goto("/");
  await signIn(page, email);
  await openView(page, "Activity");
  await chooseFile(page, "{nope");
  await expect(page.getByText("Import rejected")).toBeVisible();

  const good = [
    trade(1, "buy", "2026-01-01", 2, 100),
    trade(2, "buy", "2026-01-02", 2, 100, "NVDA"),
  ];
  await importLedger(page, good);
  const replacement = [trade(1, "buy", "2026-01-01", 2, 100, "AMZN")];
  await chooseLedger(page, replacement);
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await chooseLedger(page, replacement);
  await page.route(transactionsApi, (route) => route.abort());
  await page.getByRole("button", { name: "Replace ledger" }).click();
  await expect(dialog.getByRole("alert")).toContainText("existing ledger is unchanged");
  await page.unroute(transactionsApi);
  await page.reload();
  await openView(page, "Activity");
  await expect(ledgerRows(page)).toHaveText([/NVDA/, /MSFT/]);

  await importLedger(page, replacement);
  await page.reload();
  await openView(page, "Activity");
  await expect(ledgerRows(page)).toHaveText([/AMZN/]);
});

test("same-day transactions keep their order after a reload", async ({ page }) => {
  const { email } = await createUser();
  const day = "2026-01-05";
  await page.goto("/");
  await signIn(page, email);
  await importLedger(page, [
    trade(1, "buy", day, 10, 100),
    trade(2, "sell", day, 10, 120),
    trade(3, "buy", day, 5, 130),
  ]);
  await page.getByRole("button", { name: "Add transaction" }).click();
  await fillTrade(page, { type: "sell", symbol: "MSFT", date: day, shares: 5, price: 150 });
  const rows = [/Sell.*5 shares/, /Buy.*5 shares/, /Sell.*10 shares/, /Buy.*10 shares/];
  await expect(ledgerRows(page)).toHaveText(rows);
  await page.reload();
  await expect(metric(page, "Realized P/L").last()).toHaveText("+$300.00");
  await openView(page, "Activity");
  await expect(ledgerRows(page)).toHaveText(rows);
});

test("a stock split is saved and imported", async ({ page }) => {
  const { email } = await createUser();
  await page.goto("/");
  await signIn(page, email);
  await importLedger(page, [trade(1, "buy", "2026-01-10", 10, 500, "NVDA")]);
  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Type").selectOption("split");
  await dialog.getByLabel("Ticker").fill("NVDA");
  await dialog.getByLabel("Date").fill("2026-01-12");
  await dialog.getByLabel("New shares").fill("10");
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await expect(dialog).toHaveCount(0);
  const rows = [/Stock split.*NVDA.*10-for-1/, /Buy.*10 shares/];
  await page.reload();
  await openView(page, "Portfolio");
  await expect(page.getByRole("cell", { name: "100", exact: true })).toBeVisible();
  await openView(page, "Activity");
  await expect(ledgerRows(page)).toHaveText(rows);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await (await download).path();
  await page.locator("input[type=file]").setInputFiles(file);
  await page.getByRole("button", { name: "Replace ledger" }).click();
  await expect(page.getByText("Imported 2 transactions")).toBeVisible();
  await page.reload();
  await openView(page, "Activity");
  await expect(ledgerRows(page)).toHaveText(rows);
});

test("a workspace that fails to load hides the dashboard and can be retried", async ({ page }) => {
  const { email } = await createUser();
  await page.goto("/");
  await signIn(page, email);
  await openView(page, "Watchlist");
  for (const symbol of ["TSLA", "V"]) {
    await page.getByLabel("Ticker").fill(symbol);
    await page.getByRole("button", { name: "Add to watchlist" }).click();
    await expect(page.getByRole("button", { name: `Remove ${symbol} from` })).toBeVisible();
  }
  await page.getByRole("button", { name: "Remove TSLA from watchlist" }).click();
  await expect(page.getByText("1 symbols")).toBeVisible();

  await page.route("**/rest/v1/workspaces*", (route) => route.abort());
  await page.reload();
  // The Supabase client retries failed reads for several seconds before reporting an error.
  await expect(page.getByText("We could not load your workspace.")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole("button", { name: "Add transaction" })).toHaveCount(0);
  await page.unroute("**/rest/v1/workspaces*");
  await page.getByRole("button", { name: "Try again" }).click();
  await openView(page, "Watchlist");
  await expect(ledgerRows(page)).toHaveText([/^V/]);
});

test("a quote problem is shown and refreshing starts a cooldown", async ({ page }) => {
  const { email } = await createUser();
  // Never let a test reach the quote provider.
  await page.route("**/functions/v1/market-data", (route) => route.abort());
  await page.goto("/");
  await signIn(page, email);
  await importLedger(page, [trade(1, "buy", "2026-01-01", 2, 100)]);
  await page.getByRole("button", { name: "Refresh quotes" }).click();
  await expect(
    page.getByRole("button", { name: "Refresh available within a minute" }),
  ).toBeDisabled();
  await expect(page.locator(".auth-inline-error")).toBeVisible();
});

test("any priced ticker can be added and a missing price is not a loss", async ({ page }) => {
  const { email } = await createUser();
  const requested: string[] = [];
  let quotes: Record<string, number> = { KO: 60 };
  await page.route("**/functions/v1/market-data", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    const { symbols } = route.request().postDataJSON() as { symbols: string[] };
    requested.push(...symbols);
    const data = symbols.map((symbol) => ({
      symbol,
      price: quotes[symbol] ?? null,
      status: quotes[symbol] ? "fresh" : "unavailable",
      source: "Finnhub",
      asOf: quotes[symbol] ? new Date().toISOString() : null,
      reason: quotes[symbol] ? undefined : "Finnhub returned no usable quote.",
    }));
    const missing = data.some((item) => item.price === null);
    await route.fulfill({
      status: missing ? 502 : 200,
      headers: { "access-control-allow-origin": "*" },
      json: { data, error: missing ? "Provider returned a partial response." : null },
    });
  });
  await page.goto("/");
  await signIn(page, email);

  await page.getByRole("button", { name: "Add transaction" }).click();
  const buy = { type: "buy", date: "2026-01-05", shares: 2, price: 50 };
  await fillTrade(page, { ...buy, symbol: "ZZZZ" });
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "No price is available for ZZZZ",
  );
  await fillTrade(page, { ...buy, symbol: "KO" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const row = page.getByRole("row").filter({ hasText: "KO" });
  await expect(row).toContainText("$120.00");
  await expect(row).toContainText("Finnhub, fresh");
  await expect(page.getByText("1 transactions")).toBeVisible();
  // One check for each new ticker. The fresh quote is reused instead of requested again.
  expect(requested).toEqual(["ZZZZ", "KO"]);

  quotes = { AAPL: 200 };
  await page.reload();
  await expect(row).toContainText("Unavailable");
  await expect(row).toContainText("Price unavailable");
  await expect(metric(page, "Portfolio value").first()).toHaveText("Unavailable");
  await expect(metric(page, "Unrealized P/L").last()).toHaveText("Unavailable");
  await page.getByRole("button", { name: "Add transaction" }).click();
  await fillTrade(page, { ...buy, symbol: "AAPL", price: 150 });
  await expect(metric(page, "Portfolio value").first()).toHaveText("$400.00");
  await expect(metric(page, "Unrealized P/L").last()).toHaveText("+$100.00");
  await expect(page.locator(".unpriced-note")).toContainText("No price is available for KO");
});

test("a forgotten password can be reset from an email link", async ({ page }) => {
  const { email } = await createUser();
  await page.goto("/");
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("If that email has an account");

  const link = await emailLink(email);
  await page.goto(link);
  await expect(page.getByText("Choose a new password.")).toBeVisible();
  await expect(page.getByText("Signed in workspace")).toHaveCount(0);
  await page.getByLabel(/^New password/).fill("a-different-password");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expectSignedIn(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, email, "a-different-password");

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto(link);
  await expect(page.getByRole("alert")).toContainText("expired or was already used");
});

test("a user can delete their account", async ({ page }) => {
  const { email } = await createUser();
  await page.goto("/");
  await signIn(page, email);
  const open = page.getByRole("button", { name: "Delete account" });
  await open.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();

  await open.click();
  await dialog.getByLabel("Your password").fill("not-the-password");
  await dialog.getByRole("button", { name: "Delete account" }).click();
  await expect(dialog.getByRole("alert")).toContainText("That password is not correct.");
  await dialog.getByLabel("Your password").fill(password);
  await dialog.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByRole("status")).toContainText("Your account and its data were deleted.");

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.locator(".auth-submit").click();
  await expect(page.getByRole("alert")).toContainText("Invalid login credentials");
});

test("signing out leaves nothing for the next user", async ({ page }) => {
  const [first, second] = [await createUser(), await createUser()];
  await page.goto("/");
  await signIn(page, first.email);
  await importLedger(page, [trade(1, "buy", "2026-01-01", 2, 100)]);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Welcome back.")).toBeVisible();
  expect(await savedKeys(page)).toEqual([]);
  await signIn(page, second.email);
  await expect(page.getByText("0 transactions")).toBeVisible();
  await expect(page.getByText("MSFT")).toHaveCount(0);
});

test("the signed-in header fits a small phone and says it is signed in", async ({ page }) => {
  const { email } = await createUser();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await signIn(page, email);
  await expect(page.locator(".status-short")).toHaveText("Signed in");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
