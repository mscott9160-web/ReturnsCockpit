import { expect } from "@playwright/test";
import { importLedger, openView, test, trade } from "./helpers.ts";
import { createUser, request, signIn } from "./local-supabase.ts";

// More than the 1,000 rows that Supabase returns for one request.
const size = 2_500;
const day = (index: number) =>
  new Date(Date.UTC(2015, 0, 1 + Math.floor(index / 2))).toISOString().slice(0, 10);

test("a ledger of more than 1,000 transactions is kept whole", async ({ page }) => {
  const { email, token } = await createUser();
  const ledger = Array.from({ length: size }, (_, index) =>
    trade(index + 1, index % 2 ? "sell" : "buy", day(index), index % 2 ? 1 : 2, 100),
  );
  await page.goto("/");
  await signIn(page, email);
  await importLedger(page, ledger);
  await expect(page.getByText("2500 transactions", { exact: true })).toBeVisible();

  await page.reload();
  await openView(page, "Activity");
  await expect(page.getByText("2500 transactions", { exact: true })).toBeVisible();
  // Every pair leaves one share.
  await openView(page, "Portfolio");
  await expect(page.getByRole("cell", { name: "1,250", exact: true })).toBeVisible();

  // The newest transaction was beyond the first 1,000, where it could be neither seen nor deleted.
  const newest = `/rest/v1/transactions?select=id&transaction_date=eq.${day(size - 1)}`;
  expect((await request(token, "GET", newest)).data).toHaveLength(2);
  await openView(page, "Activity");
  await page
    .getByRole("button", { name: /^Delete Sell / })
    .first()
    .click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("2499 transactions", { exact: true })).toBeVisible();
  expect((await request(token, "GET", newest)).data).toHaveLength(1);
});
