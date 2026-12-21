/// <reference lib="dom" />
import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import {
  chooseLedger,
  fillTrade,
  importLedger,
  ledgerRows,
  metric,
  openView,
  test,
  trade,
} from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  // Hidden on phones, but always present.
  await expect(page.locator(".workspace-status")).toHaveText("Local demo workspace");
});

test("the greeting names nobody", async ({ page }) => {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^Good (morning|afternoon|evening)\.$/,
  );
});

test("the header has no buttons that do nothing", async ({ page }) => {
  await expect(page.getByRole("banner").getByRole("button")).toHaveCount(0);
  await expect(page.locator(".avatar")).toHaveText("D");
});

test("the demo works under the hosted security headers", async ({ page }) => {
  const hosting = JSON.parse(readFileSync("vercel.json", "utf8")) as {
    headers: { headers: { key: string; value: string }[] }[];
  };
  const hosted = Object.fromEntries(hosting.headers[0].headers.map((h) => [h.key, h.value]));
  await page.route("/", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...hosted } });
  });
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));

  const response = await page.reload();
  expect(response?.headers()["content-security-policy"]).toContain("default-src 'self'");
  // Proves the policy is enforced, so an empty problem list below means something.
  const outside = await page.evaluate(() =>
    fetch("https://example.com").then(
      () => "allowed",
      () => "blocked",
    ),
  );
  expect(outside).toBe("blocked");
  // Chrome writes "Content Security Policy", Firefox "Content-Security-Policy".
  // The message can arrive after the request fails.
  await expect.poll(() => problems.join()).toMatch(/Content.Security.Policy/);

  await expect(page.locator("tbody tr").first()).toBeVisible();
  for (const view of ["Portfolio", "Watchlist", "Activity"]) await openView(page, view);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  expect((await download).suggestedFilename()).toBe("foliorecap-transactions.json");
  expect(problems.filter((text) => !text.includes("https://example.com"))).toEqual([]);
});

test("gain and loss text is readable on light and dark cards", async ({ page }) => {
  const lowestContrast = () =>
    page.locator(".positive-text, .negative-text").evaluateAll((elements) => {
      const channels = (color: string) => color.match(/[\d.]+/g)!.map(Number);
      const luminance = (color: string) =>
        channels(color)
          .slice(0, 3)
          .map((value) => value / 255)
          .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
          .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
      const background = (element: Element): string => {
        const color = getComputedStyle(element).backgroundColor;
        if (channels(color)[3] !== 0 || !element.parentElement) return color;
        return background(element.parentElement);
      };
      return Math.min(
        ...elements.map((element) => {
          const shades = [
            luminance(getComputedStyle(element).color),
            luminance(background(element)),
          ];
          return (Math.max(...shades) + 0.05) / (Math.min(...shades) + 0.05);
        }),
      );
    });

  await expect(page.locator(".featured .positive-text").first()).toBeVisible();
  expect(await lowestContrast()).toBeGreaterThanOrEqual(4.5);
  await importLedger(page, [trade(1, "buy", "2026-01-01", 1, 100_000)]);
  await openView(page, "Overview");
  await expect(page.locator(".featured .negative-text").first()).toBeVisible();
  expect(await lowestContrast()).toBeGreaterThanOrEqual(4.5);
});

test("every view fits from phone to desktop, with readable menu labels", async ({ page }) => {
  const tooWide = () =>
    page
      .locator(".metric-card, .panel, .page-heading, .topbar, .nav-item, .table-wrap")
      .evaluateAll((elements) =>
        elements
          .filter((element) => {
            const { left, right } = element.getBoundingClientRect();
            // Wider than the window, or text wider than its own box. Tables scroll on purpose.
            const spills =
              !element.matches(".table-wrap, .panel") &&
              element.scrollWidth > element.clientWidth + 1;
            return left < -1 || right > window.innerWidth + 1 || spills;
          })
          .map((element) => element.className),
      );
  for (const view of ["Overview", "Portfolio", "Watchlist", "Activity"]) {
    await openView(page, view);
    for (const width of [320, 390, 600, 640, 760, 860, 900, 960, 1040, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await tooWide(), `${view} at ${width}px`).toEqual([]);
      const item = page.getByRole("navigation").getByRole("button", { name: view });
      const size = await item.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
      expect(size, `${view} menu label at ${width}px`).toBeGreaterThanOrEqual(10);
    }
  }
});

test("the app uses its current name everywhere", async ({ page }) => {
  await expect(page).toHaveTitle("Foliorecap");
  await expect(page.getByRole("img", { name: "Foliorecap" })).toBeVisible();
  for (const view of ["Overview", "Portfolio", "Watchlist", "Activity"]) {
    await openView(page, view);
    await expect(page.locator("body")).not.toContainText(/cockpit/i);
  }
});

test("an older ledger with an impossible sale is flagged until it is fixed", async ({ page }) => {
  const warning = page.getByText("Returns may be misleading.");
  await expect(warning).toHaveCount(0);
  const old = [trade(1, "buy", "2026-01-05", 4, 100), trade(2, "sell", "2026-01-10", 10, 120)];
  await page.evaluate(
    `localStorage.setItem("returns-cockpit.transactions.v1", ${JSON.stringify(JSON.stringify(old))})`,
  );
  await page.reload();
  await expect(warning).toBeVisible();
  await expect(page.locator(".unpriced-note")).toContainText("10 shares on 2026-01-10");

  await page.getByRole("button", { name: "Add transaction" }).click();
  await fillTrade(page, { type: "buy", symbol: "MSFT", date: "2026-01-02", shares: 6, price: 90 });
  await expect(warning).toHaveCount(0);
});

test("a crash shows a way out instead of a blank page", async ({ page }) => {
  await page.evaluate(`localStorage.setItem("returns-cockpit.transactions.v1", "{damaged")`);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Something went wrong." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reload page" })).toBeFocused();
  await page.getByRole("button", { name: "Reload page" }).click();
  await expect(page.getByRole("heading", { name: "Something went wrong." })).toBeVisible();

  await page.getByRole("button", { name: "Clear demo data and reload" }).click();
  await expect(page.locator(".workspace-status")).toHaveText("Local demo workspace");
  await expect(page.locator("tbody tr").first()).toBeVisible();
});

test("demo prices are labeled", async ({ page }) => {
  await expect(page.locator(".market-status")).toContainText("Demo prices");
  for (const row of await page.locator("tbody tr").all()) await expect(row).toContainText(/demo/i);
});

test("a sale is limited to shares held on its date", async ({ page }) => {
  await openView(page, "Activity");
  await chooseLedger(page, [
    trade(1, "buy", "2026-01-10", 10, 100),
    trade(2, "sell", "2026-01-05", 10, 120),
  ]);
  await expect(page.getByRole("alert")).toContainText(
    "Transaction 2: You can only sell up to 0 shares of MSFT on 2026-01-05",
  );

  // Newest first in the file.
  await importLedger(page, [
    trade(2, "sell", "2026-01-20", 4, 120),
    trade(1, "buy", "2026-01-10", 10, 100),
  ]);
  await page.getByRole("button", { name: "Add transaction" }).click();
  const sale = { type: "sell", symbol: "MSFT", price: 150 };
  const error = page.getByRole("dialog").getByRole("alert");
  await fillTrade(page, { ...sale, date: "2026-01-05", shares: 1 });
  await expect(error).toContainText("sell up to 0 shares");
  await fillTrade(page, { ...sale, date: "2026-01-12", shares: 7 });
  await expect(error).toContainText("sell up to 6 shares");
  await fillTrade(page, { ...sale, date: "2026-01-12", shares: 6 });
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const rows = [
    /Sell.*Jan 20, 2026.*4 shares/,
    /Sell.*Jan 12, 2026.*6 shares/,
    /Buy.*Jan 10, 2026.*10 shares/,
  ];
  await expect(ledgerRows(page)).toHaveText(rows);
  await page.reload();
  await expect(metric(page, "Realized P/L").last()).toHaveText("+$380.00");
  await openView(page, "Activity");
  await expect(ledgerRows(page)).toHaveText(rows);
});

test("a loss looks like a loss on Overview", async ({ page }) => {
  const featured = page.locator(".metric-card.featured");
  const total = metric(page, "Realized + unrealized").first();
  await expect(featured).toContainText("total gain");
  await expect(total).toHaveClass("positive-text");

  await importLedger(page, [
    trade(1, "buy", "2026-01-10", 10, 100, "V"),
    trade(2, "sell", "2026-01-12", 10, 50, "V"),
  ]);
  await openView(page, "Overview");
  await expect(featured).toContainText("-$500.00 total loss");
  await expect(featured.locator(".trend")).toHaveText("-");
  await expect(featured.locator(".metric-foot")).toHaveClass(/negative-text/);
  await expect(total).toHaveText("-$500.00");
  await expect(total).toHaveClass("negative-text");
});

test("a buy needed by a later sale cannot be deleted", async ({ page }) => {
  await importLedger(page, [
    trade(1, "buy", "2026-01-10", 10, 100),
    trade(2, "sell", "2026-01-12", 6, 120),
  ]);
  const deleteBuy = page.getByRole("button", { name: /^Delete Buy / });
  await deleteBuy.click();
  const dialog = page.getByRole("alertdialog", { name: "This buy cannot be deleted yet" });
  await expect(dialog).toContainText("The sale of 6 shares of MSFT dated Jan 12, 2026");
  await expect(dialog.getByRole("button")).toHaveText(["Close"]);
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(deleteBuy).toBeFocused();

  await page.getByRole("button", { name: /^Delete Sell / }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await deleteBuy.click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(ledgerRows(page)).toHaveCount(0);
});

test("a stock split keeps the cost and changes the share count", async ({ page }) => {
  await importLedger(page, [trade(1, "buy", "2026-01-10", 10, 500, "NVDA")]);
  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByLabel("Type").selectOption("split");
  await expect(dialog.getByLabel("Price per share")).toHaveCount(0);
  await dialog.getByLabel("Ticker").fill("nvda");
  await dialog.getByLabel("Date").fill("2026-01-12");
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Enter both numbers from the split ratio");
  await dialog.getByLabel("New shares").fill("10");
  await expect(dialog).toContainText(
    "10 shares at an average cost of $500.00 become 100 shares at $50.00",
  );
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(ledgerRows(page)).toHaveText([/Stock split.*NVDA.*10-for-1/, /Buy.*10 shares/]);

  await page.reload();
  await openView(page, "Portfolio");
  const row = page.getByRole("row").filter({ hasText: "NVDA" });
  await expect(row.getByRole("cell", { name: "100", exact: true })).toBeVisible();
  // 100 shares at the demo price of $118.20, minus the unchanged cost of $5,000.
  await expect(row).toContainText("+$6,820.00");

  await page.getByRole("button", { name: "Record sale of NVDA" }).click();
  await fillTrade(page, {
    type: "sell",
    symbol: "NVDA",
    date: "2026-01-15",
    shares: 40,
    price: 60,
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await openView(page, "Activity");
  await page.getByRole("button", { name: /^Delete Stock split / }).click();
  const blocked = page.getByRole("alertdialog", { name: "This split cannot be deleted yet" });
  await expect(blocked).toContainText("The sale of 40 shares of NVDA dated Jan 15, 2026");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Delete Sell / }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: /^Delete Stock split / }).click();
  await expect(page.getByRole("alertdialog")).toContainText("10-for-1 stock split");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(ledgerRows(page)).toHaveText([/Buy.*10 shares/]);
});

test("changing the type after choosing a split leaves no values behind", async ({ page }) => {
  await importLedger(page, [trade(1, "buy", "2024-01-02", 10, 500, "NVDA")]);
  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  for (const type of ["buy", "sell"]) {
    await dialog.getByLabel("Type").selectOption("split");
    await dialog.getByLabel("New shares").fill("10");
    await dialog.getByLabel("Type").selectOption(type);
    await expect(dialog.getByLabel("Shares", { exact: true })).toHaveValue("");
    await expect(dialog.getByLabel("Price per share")).toHaveValue("");
    await expect(dialog.getByLabel("Amount")).toHaveValue("");
  }
  await dialog.getByLabel("Ticker").fill("NVDA");
  await dialog.getByLabel("Shares", { exact: true }).fill("10");
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Price per share must be greater");
});

test("split entry asks for the right date and warns when nothing would change", async ({
  page,
}) => {
  await importLedger(page, [trade(1, "buy", "2024-01-02", 20, 300, "NVDA")]);
  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await expect(dialog.getByLabel("Date")).not.toHaveValue("");
  await dialog.getByLabel("Type").selectOption("split");
  const date = dialog.getByLabel("Date the split took effect");
  await expect(date).toHaveValue("");
  await expect(date).toHaveAccessibleDescription(/first day the stock traded at its new price/);
  await expect(dialog.getByLabel("New shares")).toHaveAccessibleDescription(
    /ratio from the notice/,
  );

  await dialog.getByLabel("Ticker").fill("NVDA");
  await dialog.getByLabel("New shares").fill("1");
  await expect(dialog).toContainText("These numbers are the same, so nothing would change.");
  await dialog.getByLabel("Old shares").fill("3");
  await date.fill("2023-06-10");
  await expect(dialog).toContainText("You have no NVDA shares recorded before Jun 10, 2023");
  await date.fill("2024-06-10");
  await expect(dialog).toContainText("become 6.666667 shares at $900.00");
  await expect(dialog).toContainText("Your brokerage may show only 6 shares if it paid cash");
  await expect(dialog).not.toContainText("matches the share count");
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await expect(dialog).toHaveCount(0);

  // The table shows a share count that can be sold.
  await openView(page, "Portfolio");
  await expect(page.getByRole("cell", { name: "6.666667", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Record sale of NVDA" }).click();
  await fillTrade(page, {
    type: "sell",
    symbol: "NVDA",
    date: "2024-07-01",
    shares: 6.666667,
    price: 900,
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a refused save shows its reason, even in a short window", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByLabel("Type").selectOption("split");
  await dialog.getByLabel("Ticker").fill("NVDA");
  await dialog.getByLabel("New shares").fill("10");
  for (let attempt = 0; attempt < 2; attempt++) {
    await dialog.getByRole("button", { name: "Save transaction" }).click();
    await expect(dialog.getByText("Choose a transaction date.")).toBeInViewport({ ratio: 1 });
  }
});

test("a sale can be recorded from a holding", async ({ page }) => {
  await importLedger(page, [
    trade(1, "buy", "2026-01-10", 10, 100),
    trade(2, "buy", "2026-01-10", 3, 100, "V"),
  ]);
  await openView(page, "Portfolio");
  const record = page.getByRole("button", { name: "Record sale of MSFT" });
  await record.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Type")).toHaveValue("sell");
  await expect(dialog.getByLabel("Ticker")).toHaveValue("MSFT");
  await expect(dialog.getByLabel("Shares")).toBeFocused();
  await expect(dialog).toContainText("sale of up to 10 shares of MSFT");
  await dialog.getByLabel("Date").fill("2026-01-09");
  await expect(dialog).toContainText("sale of up to 0 shares of MSFT");
  await page.keyboard.press("Escape");
  await expect(record).toBeFocused();

  await record.click();
  await fillTrade(page, { type: "sell", symbol: "MSFT", shares: 10, price: 120 });
  await expect(dialog).toHaveCount(0);
  await expect(record).toHaveCount(0);
  // The button that opened the dialog is gone, so focus moves to a sensible place.
  await expect(page.getByRole("button", { name: "Add transaction" })).toBeFocused();
});

test("tickers are suggested by symbol and company name", async ({ page }) => {
  await importLedger(page, [trade(1, "buy", "2026-01-10", 10, 100)]);
  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog");
  const options = dialog.locator("datalist option");
  await expect(options).toHaveCount(7);
  await expect(dialog.locator('option[value="AAPL"]')).toHaveText("Apple Inc.");
  await dialog.getByLabel("Type").selectOption("sell");
  await expect(options).toHaveText(["Microsoft Corporation"]);
  await expect(dialog).toContainText("You hold: MSFT.");
});

test("a half-typed watchlist symbol survives changing pages", async ({ page }) => {
  await openView(page, "Watchlist");
  await page.getByLabel("Ticker").fill("NF");
  await openView(page, "Overview");
  await openView(page, "Watchlist");
  await expect(page.getByLabel("Ticker")).toHaveValue("NF");
});

test("the add dialog manages focus and clears old errors", async ({ page }) => {
  const open = page.getByRole("button", { name: "Add transaction" });
  await open.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Type")).toBeFocused();
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await open.click();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
});

test("dialogs keep keyboard focus inside and ignore clicks outside", async ({ page }) => {
  await page.getByRole("button", { name: "Add transaction" }).click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByLabel("Ticker").fill("MSFT");
  const inside = () => dialog.evaluate((element) => element.contains(document.activeElement));
  for (let step = 0; step < 25; step++) {
    await page.keyboard.press("Tab");
    expect(await inside()).toBe(true);
  }
  await dialog.getByRole("button", { name: "Close dialog" }).focus();
  await page.keyboard.press("Shift+Tab");
  expect(await inside()).toBe(true);
  await expect(dialog.getByRole("button", { name: "Close dialog" })).not.toBeFocused();
  await page.mouse.click(4, 4);
  await expect(dialog.getByLabel("Ticker")).toHaveValue("MSFT");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add transaction" })).toBeFocused();
});

test("each delete button names its row, and focus moves on after a delete", async ({ page }) => {
  await importLedger(page, [
    trade(1, "buy", "2026-01-10", 10, 100),
    trade(2, "buy", "2026-01-11", 5, 100),
    trade(3, "buy", "2026-01-12", 2, 100),
  ]);
  await openView(page, "Activity");
  const names = await page
    .locator(".delete-button")
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")));
  expect(names).toEqual([
    "Delete Buy MSFT, 2 shares, Jan 12, 2026",
    "Delete Buy MSFT, 5 shares, Jan 11, 2026",
    "Delete Buy MSFT, 10 shares, Jan 10, 2026",
  ]);
  for (const box of await page
    .locator(".delete-button")
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect()))) {
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }

  await page.getByRole("button", { name: "Delete Buy MSFT, 5 shares, Jan 11, 2026" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(
    page.getByRole("button", { name: "Delete Buy MSFT, 5 shares, Jan 11, 2026" }),
  ).toBeFocused();

  await page.getByRole("button", { name: "Delete Buy MSFT, 5 shares, Jan 11, 2026" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Deleted Buy MSFT, 5 shares, Jan 11, 2026." }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Delete Buy MSFT, 10 shares, Jan 10, 2026" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Delete Buy MSFT, 10 shares, Jan 10, 2026" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Delete Buy MSFT, 2 shares, Jan 12, 2026" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Delete Buy MSFT, 2 shares, Jan 12, 2026" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add transaction" })).toBeFocused();
});

test("all text is readable: strong enough contrast and at least 12px", async ({ page }) => {
  const problems = () =>
    page.locator("body *").evaluateAll((elements) => {
      const channels = (color: string) => color.match(/[\d.]+/g)!.map(Number);
      const luminance = (color: string) =>
        channels(color)
          .slice(0, 3)
          .map((value) => value / 255)
          .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
          .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
      const background = (element: Element): string => {
        const color = getComputedStyle(element).backgroundColor;
        if (channels(color)[3] !== 0 || !element.parentElement) return color;
        return background(element.parentElement);
      };
      return elements
        .filter((element) => {
          const hasText = [...element.childNodes].some(
            (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim(),
          );
          const box = element.getBoundingClientRect();
          return (
            hasText &&
            box.width > 1 &&
            box.height > 1 &&
            !element.closest("[aria-hidden='true'], option") &&
            getComputedStyle(element).visibility === "visible"
          );
        })
        .map((element) => {
          const style = getComputedStyle(element);
          const shades = [luminance(style.color), luminance(background(element))];
          const ratio = (Math.max(...shades) + 0.05) / (Math.min(...shades) + 0.05);
          const size = parseFloat(style.fontSize);
          const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
          return { text: element.textContent!.trim().slice(0, 40), ratio, size, large };
        })
        .filter(({ ratio, size, large }) => size < 12 || ratio < (large ? 3 : 4.5))
        .map(({ text, ratio, size }) => `${text} (${ratio.toFixed(2)}:1, ${size}px)`);
    });

  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const view of ["Overview", "Portfolio", "Watchlist", "Activity"]) {
    await openView(page, view);
    await expect(page.getByRole("navigation").getByRole("button", { name: view })).toHaveClass(
      /active/,
    );
    expect(await problems(), view).toEqual([]);
  }
  await page.getByRole("button", { name: "Add transaction" }).click();
  expect(await problems(), "Add transaction").toEqual([]);
});

test("phones still say this is the demo, and Help opens the user guide", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await expect(page.locator(".status-short")).toBeVisible();
  await expect(page.locator(".status-short")).toHaveText("Demo");
  const help = page.getByRole("link", { name: "Help (user guide, opens in new tab)" });
  await expect(help).toBeVisible();
  await expect(help).toHaveAttribute("target", "_blank");
  await expect(help).toHaveAttribute("href", /docs\/user-guide\.md$/);
});

test("the delete confirmation keeps focus inside and returns it on Escape", async ({ page }) => {
  await importLedger(page, [trade(1, "buy", "2026-01-10", 10, 100)]);
  await openView(page, "Activity");
  const deleteBuy = page.getByRole("button", { name: /^Delete Buy / });
  await deleteBuy.click();
  const dialog = page.getByRole("alertdialog", { name: "Delete transaction?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  for (let step = 0; step < 5; step++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.mouse.click(4, 4);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(deleteBuy).toBeFocused();
});

test("animations stop when the device asks for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const duration = await page
    .getByRole("button", { name: "Add transaction" })
    .evaluate((element) => getComputedStyle(element).transitionDuration);
  expect(duration.split(", ").every((value) => value === "0s")).toBe(true);
});
