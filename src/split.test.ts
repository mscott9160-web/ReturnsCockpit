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
  today,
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
  assert.match(errors({ shares: 0 }), /Enter both numbers/);
  assert.match(errors({ amount: -1 }), /Enter both numbers/);
  assert.match(errors({ shares: NaN }), /Enter both numbers/);
  assert.match(errors({ shares: 1 }), /are the same/);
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
    /sale of 8 shares on Jul 1, 2024/,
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

test("a rounded sale before an uneven split does not make a later sale look oversold", () => {
  for (const ratios of [[7], [3], [5, 3], [7, 4]]) {
    const splits = ratios.map((to, index) => split(10 + index, `2024-06-1${index}`, to, 1));
    const total = 10 * ratios.reduce((product, to) => product * to, 1);
    for (let later = 1; later < total; later++) {
      const ledger = [
        trade(1, "buy", "2024-01-02", 10, 500),
        ...splits,
        trade(2, "sell", "2024-07-01", later, 60),
      ];
      const exact = 10 - later / (total / 10);
      for (const shares of [
        sellableShares(ledger, "NVDA", "2024-02-01"),
        Number(exact.toFixed(6)),
      ]) {
        const sale = trade(3, "sell", "2024-02-01", shares, 500);
        assert.deepEqual(validateTransaction(sale, ledger), []);
        const all = sortByDate([...ledger, sale]);
        assert.deepEqual(findOversoldSales(all), []);
        assert.deepEqual(calculateHoldings(all), []);
        assert.deepEqual(parseTransactions(serializeTransactions(all)), all);
      }
    }
  }
});

test("a wrong split is still refused after a sale at the rounded limit", () => {
  const ledger = [
    trade(1, "buy", "2014-01-02", 10, 500),
    trade(2, "sell", "2014-02-03", 0.571429, 500),
    split(3, "2014-06-09", 7, 1),
    trade(4, "sell", "2014-07-01", 66, 90),
  ];
  assert.match(validateTransaction(split(5, "2014-06-20", 1, 10), ledger)[0], /sale of 66 shares/);
});

test("selling everything leaves nothing for a later split to multiply", () => {
  for (const from of [3, 7]) {
    const before = [trade(1, "buy", "2024-01-02", 10, 100), split(2, "2024-03-01", 1, from)];
    const all = sellableShares(before, "NVDA", "2024-03-02");
    const closed = [
      ...before,
      trade(3, "sell", "2024-03-02", all, 100),
      split(4, "2024-04-01", 50, 1),
    ];
    assert.deepEqual(calculateHoldings(closed), []);
    assert.equal(calculateReturns(closed).unrealized, 0);
    const reopened = [
      ...before,
      closed[2],
      trade(5, "buy", "2024-03-10", 10, 100),
      split(4, "2024-04-01", 10, 1),
    ];
    const sale = trade(6, "sell", "2024-05-01", 100, 10);
    assert.deepEqual(validateTransaction(sale, reopened), []);
    assert.equal(calculateHoldings(reopened)[0].averageCost, 10);
  }
});

test("several splits compound, in both directions", () => {
  const ledger = [
    trade(1, "buy", "2024-01-02", 10, 500),
    split(2, "2024-03-01", 2, 1),
    split(3, "2024-06-01", 5, 1),
    trade(4, "sell", "2024-07-01", 50, 60),
  ];
  assert.equal(sellableShares(ledger, "NVDA", "2024-02-01"), 5);
  assert.equal(sellableShares(ledger, "NVDA", "2024-04-01"), 10);
  const reverse = [
    trade(1, "buy", "2024-01-02", 100, 5),
    split(2, "2024-03-01", 1, 10),
    trade(3, "buy", "2024-07-01", 5, 50),
  ];
  assert.equal(sellableShares(reverse, "NVDA", "2024-02-01"), 100);
});

test("a ledger that was already oversold does not block a correct split or deletion", () => {
  const ledger = [
    trade(1, "sell", "2023-12-01", 5, 500),
    trade(2, "buy", "2024-01-02", 10, 500),
    trade(3, "sell", "2024-07-01", 4, 60),
    trade(4, "buy", "2024-01-02", 3, 100, "AAPL"),
  ];
  assert.deepEqual(validateTransaction(split(5, "2024-06-10", 10, 1), ledger), []);
  assert.equal(findSaleNeeding(ledger, 4), null);
  assert.equal(findSaleNeeding(ledger, 2)?.id, 3);
  // A split that makes an existing shortage worse is still refused.
  const short = [trade(1, "buy", "2024-01-02", 10, 500), trade(2, "sell", "2024-07-01", 11, 60)];
  assert.match(validateTransaction(split(3, "2024-06-10", 1, 10), short)[0], /sale of 11 shares/);
});

test("splits work together with dividends, fees and trades on the same day", () => {
  const cash = (id: number, type: "dividend" | "fee", date: string, amount: number) =>
    ({ id, type, symbol: "", date, shares: 0, price: 0, fees: 0, amount }) as Transaction;
  const ledger = sortByDate([
    { ...trade(1, "buy", "2024-01-02", 10, 99), fees: 10 },
    trade(2, "sell", "2024-06-10", 5, 80),
    split(3, "2024-06-10", 3, 2),
    cash(4, "dividend", "2024-06-10", 7),
    cash(5, "fee", "2024-06-11", 2),
  ]);
  // 15 shares cost 1,000. Selling 5 at 80 realizes 400 - 333.33.
  const result = calculateReturns(ledger, { NVDA: 70 });
  assert.equal(result.holdings[0].shares, 10);
  assert.ok(Math.abs(result.realized - (400 - 1000 / 3)) < 1e-9);
  assert.ok(Math.abs(result.totalReturn - (400 + 700 - 1000 + 7 - 2)) < 1e-9);
});

test("a split can be dated today but not tomorrow, by the user's own clock", () => {
  assert.equal(today(new Date(2026, 11, 19, 0, 1)), "2026-12-19");
  assert.equal(today(new Date(2026, 11, 19, 23, 59)), "2026-12-19");
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  assert.deepEqual(validateTransaction(split(1, today(), 10, 1)), []);
  assert.match(validateTransaction(split(1, today(tomorrow), 10, 1))[0], /has not happened yet/);
});

test("imports refuse unknown types, impossible dates, and unusable splits", () => {
  const buy = trade(1, "buy", "2024-01-02", 10, 500);
  const load = (changes: object) => () =>
    parseTransactions(JSON.stringify([buy, { ...split(2, "2024-06-10", 10, 1), ...changes }]));
  assert.equal(load({})().length, 2);
  for (const type of ["Split", " split", "", "constructor", "__proto__"])
    assert.throws(load({ type }), /Transaction 2: .*transaction type/);
  for (const date of ["2024-99-99", "2023-02-29", "2024-02-31", "0000-00-00"])
    assert.throws(load({ date }), /Transaction 2: .*not a real date/);
  assert.throws(load({ shares: 1e308 }), /10,000-for-1/);
  assert.throws(load({ shares: 1, amount: 20000 }), /10,000-for-1/);
  assert.throws(load({ price: 99 }), /no price or fees/);
  assert.throws(load({ fees: 25 }), /no price or fees/);
});

test("the preview ignores other tickers", () => {
  const ledger = [
    trade(1, "buy", "2024-01-02", 3, 100, "AAPL"),
    trade(2, "buy", "2024-01-03", 10, 500),
  ];
  assert.equal(previewSplit(ledger, split(0, "2024-06-10", 10, 1))?.before.shares, 10);
  assert.equal(previewSplit(ledger, split(0, "2024-06-10", 10, 1, "MSFT")), null);
});

test("the rounding allowance stays small and resets when a position is closed", () => {
  const ten = [trade(1, "buy", "2024-01-02", 10, 500)];
  assert.equal(validateTransaction(trade(2, "sell", "2024-02-01", 10.0005, 500), ten).length, 1);
  assert.deepEqual(validateTransaction(split(2, "2024-02-01", 10000, 1), ten), []);

  const huge = [
    trade(1, "buy", "2024-01-02", 1, 500),
    split(2, "2024-02-01", 10000, 1),
    split(3, "2024-03-01", 10000, 1),
  ];
  const close = trade(4, "sell", "2024-04-01", 1e8, 1);
  const over = trade(5, "sell", "2024-04-01", 1e8 + 0.01, 1);
  assert.deepEqual(validateTransaction(close, huge), []);
  assert.equal(validateTransaction(over, huge).length, 1);

  const reopened = [...huge, close, trade(5, "buy", "2024-05-01", 50, 10)];
  const sell = (shares: number) => trade(6, "sell", "2024-06-01", shares, 10);
  assert.equal(validateTransaction(sell(50.0005), reopened).length, 1);
  assert.ok(calculateHoldings([...reopened, sell(49.9995)])[0].shares > 0);
});

test("an accepted sale is never flagged as oversold", () => {
  for (const held of [1, 10, 25, 37, 100]) {
    const ledger = [trade(1, "buy", "2024-01-02", held, 500)];
    const sale = trade(2, "sell", "2024-02-01", held + 0.000001, 500);
    const accepted = validateTransaction(sale, ledger).length === 0;
    assert.equal(accepted, findOversoldSales([...ledger, sale]).length === 0);
  }
});

test("today is the local date, not the UTC date", () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = "America/Los_Angeles";
    assert.equal(today(new Date("2026-12-20T02:00:00Z")), "2026-12-19");
    process.env.TZ = "Asia/Tokyo";
    assert.equal(today(new Date("2026-12-19T22:00:00Z")), "2026-12-20");
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
