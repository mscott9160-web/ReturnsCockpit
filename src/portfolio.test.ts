import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateHoldings,
  calculateReturns,
  findOversoldSales,
  findSaleNeeding,
  parseTransactions,
  serializeTransactions,
  sortByDate,
  transactionSummary,
  validateTransaction,
} from "./portfolio.ts";
import type { Transaction } from "./portfolio.ts";
import { getDemoPriceSnapshots, mergePriceSnapshots } from "./marketData.ts";
import { buildInsights, calculateAllocation, findConcentrationObservations } from "./insights.ts";

const transaction = (overrides: Partial<Transaction>): Transaction => ({
  id: 1,
  type: "buy",
  symbol: "AAPL",
  date: "2026-01-01",
  shares: 0,
  amount: 0,
  price: 0,
  fees: 0,
  ...overrides,
});

test("calculates average cost and unrealized return for multiple buys", () => {
  const result = calculateHoldings([
    transaction({ shares: 10, price: 100, amount: 1000 }),
    transaction({ id: 2, shares: 10, price: 120, amount: 2400 }),
  ]);

  assert.equal(result[0].shares, 20);
  assert.equal(result[0].averageCost, 110);
  assert.ok(Math.abs(result[0].marketValue! - 3912.8) < 0.000001);
  assert.ok(Math.abs(result[0].unrealized! - 1712.8) < 0.000001);
});

test("demo snapshots are explicitly labeled with source and timestamp", () => {
  const snapshots = getDemoPriceSnapshots("2026-09-11T12:00:00.000Z");
  assert.equal(snapshots.AAPL.status, "demo");
  assert.equal(snapshots.AAPL.source, "Foliorecap demo data");
  assert.equal(snapshots.AAPL.asOf, "2026-09-11T12:00:00.000Z");
});

test("live snapshots replace demo prices while unavailable quotes keep demo values", () => {
  const merged = mergePriceSnapshots(getDemoPriceSnapshots("2026-09-11T12:00:00.000Z"), [
    {
      symbol: "AAPL",
      price: 201,
      status: "fresh",
      source: "Finnhub",
      asOf: "2026-09-11T12:01:00.000Z",
    },
    { symbol: "MSFT", price: null, status: "unavailable", source: "Finnhub", asOf: null },
  ]);
  assert.equal(merged.AAPL.price, 201);
  assert.equal(merged.AAPL.status, "fresh");
  assert.equal(merged.MSFT.price, 441.12);
  assert.equal(merged.MSFT.status, "demo");
});

test("a holding without a price is left out of totals, not counted as a loss", () => {
  const result = calculateReturns(
    [
      transaction({ symbol: "NOPE", shares: 2, price: 100, amount: 200 }),
      transaction({ id: 2, symbol: "AAPL", shares: 1, price: 100, amount: 100 }),
    ],
    { AAPL: 150 },
  );
  assert.equal(result.holdings[0].marketValue, null);
  assert.equal(result.holdings[0].unrealized, null);
  assert.deepEqual(result.unpriced, ["NOPE"]);
  assert.equal(result.marketValue, 150);
  assert.equal(result.unrealized, 50);
  assert.equal(result.totalReturn, 50);
  assert.deepEqual(
    calculateAllocation(result.holdings).map((item) => item.symbol),
    ["AAPL"],
  );
});

test("calculates realized and unrealized return after a partial sale", () => {
  const result = calculateReturns([
    transaction({ shares: 10, price: 100, amount: 1000 }),
    transaction({ id: 2, shares: 10, price: 120, amount: 1200 }),
    transaction({ id: 3, type: "sell", shares: 5, price: 140, amount: 700 }),
  ]);

  assert.equal(result.holdings[0].shares, 15);
  assert.equal(result.realized, 150);
  assert.ok(Math.abs(result.unrealized - 1284.6) < 0.000001);
  assert.equal(result.totalReturn, 1434.6);
});

test("sorts by date and keeps same-day transactions in the order they were added", () => {
  const ledger = [
    transaction({ id: 1, date: "2026-01-02", shares: 10, price: 100 }),
    transaction({ id: 2, date: "2026-01-02", type: "sell", shares: 10, price: 120 }),
    transaction({ id: 3, date: "2026-01-01", symbol: "MSFT", shares: 1, price: 400 }),
  ];
  const sorted = sortByDate(ledger);
  assert.deepEqual(
    sorted.map((item) => item.id),
    [3, 1, 2],
  );
  assert.equal(calculateReturns(sorted).realized, 200);
  assert.equal(ledger[0].id, 1);
});

test("includes dividends and fees exactly once", () => {
  const result = calculateReturns([
    transaction({ shares: 10, price: 100, amount: 1000, fees: 5 }),
    transaction({ id: 2, type: "dividend", amount: 25 }),
    transaction({ id: 3, type: "fee", amount: 3, fees: 3 }),
  ]);

  assert.equal(result.fees, 8);
  assert.equal(result.dividends, 25);
  assert.ok(Math.abs(result.unrealized - 951.4) < 0.000001);
  assert.ok(Math.abs(result.totalReturn - 973.4) < 0.000001);
});

test("rejects unsupported tickers and overselling", () => {
  const transactions = [transaction({ shares: 4, price: 100, amount: 400 })];
  const errors = validateTransaction(
    {
      type: "sell",
      symbol: "AAPL",
      date: "2026-01-02",
      shares: 5,
      amount: 500,
      price: 100,
      fees: 0,
    },
    transactions,
  );

  assert.match(errors.join(" "), /sell up to 4 shares/);
  assert.deepEqual(
    validateTransaction({
      type: "buy",
      symbol: "NOPE",
      date: "2026-01-02",
      shares: 1,
      amount: 100,
      price: 100,
      fees: 0,
    }),
    ["Use a supported ticker for a buy or sell: NVDA, AAPL, MSFT, AMZN, TSLA, GOOGL, V."],
  );
});

test("any well-formed ticker is accepted only when live prices can cover it", () => {
  const buy = transaction({ symbol: "KO", shares: 1, price: 60, amount: 60 });
  assert.match(validateTransaction(buy)[0], /supported ticker/);
  assert.deepEqual(validateTransaction(buy, [], true), []);
  for (const symbol of ["", "ko", "TOO-LONG-TICKER", "A B"])
    assert.match(validateTransaction({ ...buy, symbol }, [], true)[0], /valid US-style ticker/);

  const file = serializeTransactions([buy]);
  assert.throws(() => parseTransactions(file), /supported ticker/);
  assert.deepEqual(parseTransactions(file, true), [buy]);
});

test("limits a sale to shares held on its date and not needed by later sales", () => {
  const sale = (date: string, shares: number) =>
    validateTransaction(
      transaction({ type: "sell", date, shares, price: 100 }),
      // Deliberately out of date order.
      [
        transaction({ id: 3, type: "sell", date: "2026-01-20", shares: 6, price: 100 }),
        transaction({ id: 1, date: "2026-01-10", shares: 10, price: 100 }),
        transaction({ id: 2, date: "2026-01-30", shares: 5, price: 100 }),
        transaction({ id: 4, date: "2026-01-01", symbol: "MSFT", shares: 50, price: 100 }),
      ],
    ).join(" ");

  assert.match(sale("2026-01-09", 1), /sell up to 0 shares of AAPL on 2026-01-09/);
  assert.equal(sale("2026-01-10", 4), "");
  assert.match(sale("2026-01-10", 5), /sell up to 4 shares/);
  assert.match(sale("2026-01-25", 5), /sell up to 4 shares/);
  assert.equal(sale("2026-01-30", 9), "");
  assert.match(sale("2026-01-30", 10), /sell up to 9 shares/);
});

test("a later sale covered by a later buy does not limit an earlier sale", () => {
  const ledger = [
    transaction({ id: 1, date: "2026-01-01", shares: 10, price: 100 }),
    transaction({ id: 2, date: "2026-01-10", shares: 5, price: 100 }),
    transaction({ id: 3, type: "sell", date: "2026-01-20", shares: 5, price: 100 }),
  ];
  const draft = transaction({ type: "sell", date: "2026-01-05", shares: 10, price: 100 });
  assert.deepEqual(validateTransaction(draft, ledger), []);
});

test("finds the first sale that depends on a buy", () => {
  const ledger = [
    transaction({ id: 1, date: "2026-01-01", shares: 10, price: 100 }),
    transaction({ id: 2, date: "2026-01-05", shares: 5, price: 100 }),
    transaction({ id: 3, type: "sell", date: "2026-01-10", shares: 5, price: 100 }),
    transaction({ id: 5, date: "2026-01-25", shares: 8, price: 100 }),
    transaction({ id: 6, date: "2026-01-01", symbol: "MSFT", shares: 1, price: 100 }),
  ];
  const later = transaction({ id: 4, type: "sell", date: "2026-01-20", shares: 10, price: 100 });

  assert.equal(findSaleNeeding(ledger, 1), null);
  assert.equal(findSaleNeeding([later, ...ledger], 1)?.id, 4);
  assert.equal(findSaleNeeding([later, ...ledger], 2)?.id, 4);
  assert.equal(findSaleNeeding([later, ...ledger], 5), null);
  assert.equal(findSaleNeeding([later, ...ledger], 6), null);
  assert.equal(findSaleNeeding([later, ...ledger], 3), null);
  assert.equal(findSaleNeeding([later, ...ledger], 99), null);
});

test("fractional shares can be sold in full", () => {
  const ledger = [
    transaction({ id: 1, shares: 0.7, price: 100 }),
    transaction({ id: 2, shares: 0.1, price: 100 }),
  ];
  const draft = transaction({ type: "sell", shares: 0.8, price: 100 });
  assert.deepEqual(validateTransaction(draft, ledger), []);
});

test("imports are checked and returned in date order, whatever the file order", () => {
  const buy = transaction({ id: 1, date: "2026-01-10", shares: 10, price: 100 });
  const sell = transaction({ id: 2, type: "sell", date: "2026-01-20", shares: 10, price: 120 });
  const parse = (...transactions: Transaction[]) =>
    parseTransactions(JSON.stringify({ version: 1, transactions }));

  assert.deepEqual(parse(sell, buy), [buy, sell]);
  assert.throws(
    () => parse(buy, { ...sell, date: "2026-01-05" }),
    /^Error: Transaction 2: You can only sell up to 0 shares of AAPL on 2026-01-05/,
  );
  assert.throws(() => parse({ ...buy, date: "1/10/2026" }), /Transaction 1: .*YYYY-MM-DD/);
});

test("calculates deterministic allocation and flags concentration above 35%", () => {
  const holdings = [
    { symbol: "AAPL", shares: 1, averageCost: 100, marketValue: 700, unrealized: 0 },
    { symbol: "MSFT", shares: 1, averageCost: 100, marketValue: 300, unrealized: 0 },
  ];
  assert.deepEqual(calculateAllocation(holdings), [
    { symbol: "AAPL", marketValue: 700, percentage: 0.7 },
    { symbol: "MSFT", marketValue: 300, percentage: 0.3 },
  ]);
  assert.equal(findConcentrationObservations(calculateAllocation(holdings)).length, 1);
});

test("handles empty and zero-value portfolios safely", () => {
  assert.deepEqual(calculateAllocation([]), []);
  assert.deepEqual(
    calculateAllocation([
      { symbol: "NOPE", shares: 1, averageCost: 100, marketValue: 0, unrealized: -100 },
    ]),
    [{ symbol: "NOPE", marketValue: 0, percentage: 0 }],
  );
  assert.match(
    buildInsights([], { realized: 0, unrealized: 0, dividends: 0 })[0].title,
    /No holdings/,
  );
});

test("returns contribution observations preserve each input value", () => {
  const insights = buildInsights([], { realized: 12, unrealized: -4, dividends: 3 });
  assert.deepEqual(
    insights.slice(-3).map((insight) => [insight.input, insight.value]),
    [
      ["realized", 12],
      ["unrealized", -4],
      ["dividends", 3],
    ],
  );
});

test("contribution wording follows the sign, and zero is neither", () => {
  const titles = buildInsights([], { realized: 12, unrealized: -4, dividends: -0.001 })
    .slice(-3)
    .map((insight) => insight.title);
  assert.deepEqual(titles, [
    "Realized return: positive contribution",
    "Unrealized return: negative contribution",
    "Dividends: no contribution",
  ]);
});

test("the holdings count reads correctly for one holding", () => {
  const holding = { symbol: "V", shares: 1, averageCost: 100, marketValue: 110, unrealized: 10 };
  const none = { realized: 0, unrealized: 0, dividends: 0 };
  assert.equal(buildInsights([holding], none)[0].title, "1 holding is currently valued");
  assert.equal(
    buildInsights([holding, { ...holding, symbol: "AAPL" }], none)[0].title,
    "2 holdings are currently valued",
  );
});

test("sales of more shares than were held are found, each on its own", () => {
  const buy = (id: number, date: string, shares: number, symbol = "V") =>
    transaction({ id, type: "buy", symbol, date, shares });
  const sell = (id: number, date: string, shares: number, symbol = "V") =>
    transaction({ id, type: "sell", symbol, date, shares });
  const ids = (ledger: Transaction[]) => findOversoldSales(ledger).map((sale) => sale.id);

  assert.deepEqual(ids([buy(1, "2026-01-01", 10), sell(2, "2026-01-02", 10)]), []);
  assert.deepEqual(ids([buy(1, "2026-01-01", 0.3), sell(2, "2026-01-02", 0.1 + 0.2)]), []);
  // Listed out of order, sold before the buy, and another symbol's shares do not count.
  assert.deepEqual(
    ids([sell(2, "2026-01-02", 5), buy(1, "2026-01-03", 5), buy(3, "2026-01-01", 9, "AAPL")]),
    [2],
  );
  // The later sale of 4 is covered by the later buy, so only the first is listed.
  const ledger = [sell(1, "2026-01-01", 8), buy(2, "2026-01-02", 4), sell(3, "2026-01-03", 4)];
  assert.deepEqual(ids(ledger), [1]);
});

test("serializes and parses a versioned transaction ledger", () => {
  const transactions = [transaction({ shares: 2, price: 100, amount: 200 })];
  assert.deepEqual(parseTransactions(serializeTransactions(transactions)), transactions);
});

test("rejects an invalid ledger without partially accepting it", () => {
  assert.throws(
    () =>
      parseTransactions(
        JSON.stringify({
          version: 1,
          transactions: [
            transaction({ shares: 2, price: 100, amount: 200 }),
            { id: 2, type: "buy" },
          ],
        }),
      ),
    /invalid schema/,
  );
  assert.throws(
    () => parseTransactions(JSON.stringify({ version: 1, transactions: [] })),
    /non-empty transactions array/,
  );
});

test("each transaction has a summary that tells it apart from the others", () => {
  assert.equal(
    transactionSummary(transaction({ date: "2025-03-04", shares: 10 })),
    "Buy AAPL, 10 shares, Mar 4, 2025",
  );
  assert.equal(
    transactionSummary(
      transaction({ type: "deposit", symbol: "", date: "2025-01-02", amount: 1000 }),
    ),
    "Deposit, $1,000.00, Jan 2, 2025",
  );
  assert.equal(
    transactionSummary(
      transaction({ type: "split", date: "2024-06-10", shares: 4, amount: 1, price: 0 }),
    ),
    "Stock split AAPL, 4-for-1, Jun 10, 2024",
  );
});
