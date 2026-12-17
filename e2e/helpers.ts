import { expect, test as base } from "@playwright/test";
import type { Page } from "@playwright/test";

// Fails any test whose page throws an uncaught error.
export const test = base.extend({
  page: async ({ page }, runTest) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await runTest(page);
    expect(errors).toEqual([]);
  },
});

export const trade = (
  id: number,
  type: "buy" | "sell",
  date: string,
  shares: number,
  price: number,
  symbol = "MSFT",
) => ({ id, type, symbol, date, shares, price, amount: shares * price, fees: 0 });

export const openView = (page: Page, name: string) =>
  page.getByRole("navigation").getByRole("button", { name }).click();

export const chooseFile = (page: Page, contents: string) =>
  page.locator("input[type=file]").setInputFiles({
    name: "ledger.json",
    mimeType: "application/json",
    buffer: Buffer.from(contents),
  });

export const chooseLedger = (page: Page, transactions: ReturnType<typeof trade>[]) =>
  chooseFile(page, JSON.stringify({ version: 1, transactions }));

export async function importLedger(page: Page, transactions: ReturnType<typeof trade>[]) {
  await openView(page, "Activity");
  await chooseLedger(page, transactions);
  await page.getByRole("button", { name: "Replace ledger" }).click();
  await expect(page.getByText(`Imported ${transactions.length} transactions`)).toBeVisible();
}

export async function fillTrade(
  page: Page,
  values: { type: string; symbol: string; date?: string; shares: number; price: number },
) {
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByLabel("Type").selectOption(values.type);
  await dialog.getByLabel("Ticker").fill(values.symbol);
  if (values.date) await dialog.getByLabel("Date").fill(values.date);
  await dialog.getByLabel("Shares").fill(String(values.shares));
  await dialog.getByLabel("Price per share").fill(String(values.price));
  await dialog.getByRole("button", { name: "Save transaction" }).click();
}

export const ledgerRows = (page: Page) => page.locator(".activity-row");

export const metric = (page: Page, name: string) =>
  page.locator(".metric-card").filter({ hasText: name }).locator("strong");

export const savedKeys = (page: Page) =>
  page.evaluate<string[]>(
    "Object.keys(localStorage).filter((key) => key.startsWith('returns-cockpit'))",
  );
