import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateHoldings,
  calculateReturns,
  findOversoldSales,
  findSaleNeeding,
  parseTransactions,
  previewSplit,
  sellableShares,
  serializeTransactions,
  sortByDate,
  validateTransaction,
} from "./portfolio.ts";
import type { Transaction } from "./portfolio.ts";

const trade = (
  id: number,
  type: "buy" | "sell",
  date: string,
  shares: number,
  price: number,
  symbol = "NVDA",
): Transaction => ({ id, type, symbol, date, shares, price, amount: shares * price, fees: 0 });

const split = (id: number, date: string, to: number, from: number, symbol = "NVDA") =>
  ({ id, type: "split", symbol, date, shares: to, amount: from, price: 0, fees: 0 }) as Transaction;

test("a split changes shares and average cost, but not cost or return", () => {
  const ledger = [trade(1, "buy", "2024-01-02", 10, 500), split(2, "2024-06-10", 10, 1)];
  const [holding] = calculateHoldings(ledger, { NVDA: 50 });
  assert.equal(holding.shares, 100);
  assert.equal(holding.averageCost, 50);
  assert.equal(holding.marketValue, 5000);
  const result = calculateReturns(ledger, { NVDA: 50 });
  assert.equal(result.unrealized, 0);
  assert.equal(result.realized, 0);
  assert.equal(result.totalReturn, 0);
});

test("trades before and after a split use the share counts of their own time", () => {
  const ledger = [
    trade(1, "buy", "2024-01-02", 10, 500),
    trade(2, "sell", "2024-02-01", 2, 600),
    split(3, "2024-06-10", 10, 1),
    trade(4, "buy", "2024-07-01", 20, 60),
    trade(5, "sell", "2024-08-01", 50, 70),
  ];
  const result = calculateReturns(ledger, { NVDA: 70 });
  // After the split: 80 shares costing 4,000. With the later buy: 100 shares costing 5,200.
  assert.equal(result.holdings[0].shares, 50);
  assert.equal(result.holdings[0].averageCost, 52);
  assert.equal(result.realized, 200 + 900);
  assert.equal(result.unrealized, 900);
});

test("a reverse split leaves a fraction that can be sold for cash", () => {
  const ledger = [trade(1, "buy", "2024-01-02", 25, 2), split(2, "2024-03-01", 1, 10)];
  assert.equal(calculateHoldings(ledger, { NVDA: 20 })[0].shares, 2.5);
  const cash = trade(3, "sell", "2024-03-01", 0.5, 20);
  assert.deepEqual(validateTransaction(cash, ledger), []);
  const result = calculateReturns([...ledger, cash], { NVDA: 20 });
  assert.equal(result.holdings[0].shares, 2);
  assert.equal(result.totalReturn, 0);
});

test("uneven splits can still be sold in full", () => {
  for (const [to, from] of [
    [3, 2],
    [1, 3],
    [1, 7],
  ]) {
    const ledger = [trade(1, "buy", "2024-01-02", 10, 100), split(2, "2024-03-01", to, from)];
    const all = sellableShares(ledger, "NVDA", "2024-03-02");
    const sale = trade(3, "sell", "2024-03-02", all, 100);
    assert.deepEqual(validateTransaction(sale, ledger), []);
    assert.deepEqual(calculateHoldings([...ledger, sale]), []);
  }
});

test("a split touches only its own ticker", () => {
  const ledger = [
    trade(1, "buy", "2024-01-02", 10, 100),
    trade(2, "buy", "2024-01-02", 10, 100, "AAPL"),
    split(3, "2024-06-10", 4, 1, "AAPL"),
  ];
  assert.deepEqual(
    calculateHoldings(ledger).map((holding) => [holding.symbol, holding.shares]),
    [
      ["NVDA", 10],
      ["AAPL", 40],
    ],
  );
});

test("a split applies before trades on the same day, whatever the order entered", () => {
  const ledger = sortByDate([
    trade(1, "buy", "2024-01-02", 1, 500),
    trade(2, "buy", "2024-06-10", 5, 50),
    split(3, "2024-06-10", 10, 1),
  ]);
  assert.deepEqual(
    ledger.map((item) => item.id),
    [1, 3, 2],
  );
  assert.equal(calculateHoldings(ledger)[0].shares, 15);
  const file = JSON.stringify([trade(1, "buy", "2024-01-02", 1, 500), ledger[2], ledger[1]]);
  assert.deepEqual(
    parseTransactions(file).map((item) => item.id),
    [1, 3, 2],
  );
});

test("the sale limit is counted in the shares of the sale date", () => {
  const ledger = [
    trade(1, "buy", "2024-01-02", 10, 500),
    split(2, "2024-06-10", 10, 1),
    trade(3, "sell", "2024-07-01", 40, 60),
  ];
  // The later sale of 40 new shares needs 4 of the old ones.
  assert.equal(sellableShares(ledger, "NVDA", "2024-02-01"), 6);
  assert.equal(sellableShares(ledger, "NVDA", "2024-06-10"), 60);
  assert.equal(sellableShares(ledger, "NVDA", "2024-08-01"), 60);
  assert.deepEqual(findOversoldSales(ledger), []);
  assert.deepEqual(findOversoldSales([ledger[0], ledger[2]]), [ledger[2]]);
});

test("a split or buy that a later sale needs is found", () => {
  const ledger = [
    trade(1, "buy", "2024-01-02", 10, 500),
    split(2, "2024-06-10", 10, 1),
    trade(3, "sell", "2024-07-01", 40, 60),
  ];
  assert.equal(findSaleNeeding(ledger, 2)?.id, 3);
  assert.equal(findSaleNeeding(ledger, 1)?.id, 3);
  assert.equal(findSaleNeeding(ledger.slice(0, 2), 2), null);
  const small = [ledger[0], ledger[1], trade(3, "sell", "2024-07-01", 8, 60)];
  assert.equal(findSaleNeeding(small, 2), null);
});

test("a split needs a ticker and a ratio that changes something", () => {
  const errors = (changes: Partial<Transaction>) =>
    validateTransaction({ ...split(1, "2024-06-10", 10, 1), ...changes }).join(" ");
  assert.equal(errors({}), "");
  assert.match(errors({ symbol: "" }), /ticker for a split/);
  assert.match(errors({ shares: 0 }), /greater than zero/);
  assert.match(errors({ amount: -1 }), /greater than zero/);
  assert.match(errors({ shares: NaN }), /greater than zero/);
  assert.match(errors({ shares: 1 }), /must be different/);
  assert.match(errors({ date: "2999-01-01" }), /has not happened yet/);
});

test("the same split cannot be recorded twice", () => {
  const ledger = [trade(1, "buy", "2024-01-02", 10, 500), split(2, "2024-06-10", 10, 1)];
  assert.match(validateTransaction(split(3, "2024-06-10", 10, 1), ledger)[0], /already recorded/);
  assert.deepEqual(validateTransaction(split(3, "2024-06-10", 10, 1, "AAPL"), ledger), []);
  assert.deepEqual(validateTransaction(split(3, "2025-06-10", 2, 1), ledger), []);
});

test("a backdated reverse split cannot leave a later sale short", () => {
  const ledger = [trade(1, "buy", "2024-01-02", 10, 500), trade(2, "sell", "2024-07-01", 8, 60)];
  assert.match(
    validateTransaction(split(3, "2024-06-10", 1, 10), ledger)[0],
    /sale of 8 shares on 2024-07-01/,
  );
  assert.deepEqual(validateTransaction(split(3, "2024-06-10", 2, 1), ledger), []);
});

test("splits survive an export and import", () => {
  const ledger = [trade(1, "buy", "2024-01-02", 10, 500), split(2, "2024-06-10", 10, 1)];
  assert.deepEqual(parseTransactions(serializeTransactions(ledger)), ledger);
});

test("the preview shows the holding on the split date, not today", () => {
  const ledger = [
    trade(1, "buy", "2024-01-02", 10, 500),
    trade(2, "buy", "2024-06-10", 5, 50),
    trade(3, "buy", "2024-07-01", 5, 50),
  ];
  const preview = previewSplit(ledger, split(0, "2024-06-10", 10, 1));
  assert.equal(preview?.before.shares, 10);
  assert.equal(preview?.before.averageCost, 500);
  assert.equal(preview?.after.shares, 100);
  assert.equal(preview?.after.averageCost, 50);
  assert.equal(previewSplit(ledger, split(0, "2023-06-10", 10, 1)), null);
  assert.equal(previewSplit(ledger, split(0, "2024-06-10", 0, 1)), null);
});
