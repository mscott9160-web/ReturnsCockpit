export type TransactionType =
  "buy" | "sell" | "split" | "dividend" | "fee" | "deposit" | "withdrawal";

// A split gives `shares` new shares for every `amount` old ones, so 10-for-1 is shares 10, amount 1.
export type Transaction = {
  id: number;
  type: TransactionType;
  symbol: string;
  date: string;
  shares: number;
  amount: number;
  price: number;
  fees: number;
};

import { demoPrices, tickerPattern } from "./marketData.ts";
import type { PriceSnapshotMap } from "./marketData.ts";

export type Holding = {
  symbol: string;
  shares: number;
  averageCost: number;
  // Null when no price is available, so a missing price never looks like a loss.
  marketValue: number | null;
  unrealized: number | null;
};

export const prices = demoPrices;
export const supportedTickers = Object.keys(prices);
export type PriceMap = Record<string, number> | PriceSnapshotMap;

function priceFor(symbol: string, priceMap: PriceMap): number | null {
  const value = priceMap[symbol];
  return typeof value === "number" ? value : (value?.price ?? null);
}

export type TransactionDraft = Omit<Transaction, "id">;

export function serializeTransactions(transactions: Transaction[]): string {
  return JSON.stringify({ version: 1, transactions }, null, 2);
}

export function parseTransactions(input: string, anyTicker = false): Transaction[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    throw new Error("The selected file is not valid JSON.");
  }

  const records = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && "transactions" in parsed
      ? parsed.transactions
      : null;
  if (!Array.isArray(records) || records.length === 0)
    throw new Error("The file must contain a non-empty transactions array.");

  const rows: {
    transaction: Transaction;
    position: number;
    date: string;
    type: TransactionType;
  }[] = [];
  for (const [index, record] of records.entries()) {
    if (!record || typeof record !== "object")
      throw new Error(`Transaction ${index + 1} must be an object.`);
    const candidate = record as Record<string, unknown>;
    const transaction = {
      id: candidate.id,
      type: candidate.type,
      symbol: candidate.symbol,
      date: candidate.date,
      shares: candidate.shares,
      amount: candidate.amount,
      price: candidate.price,
      fees: candidate.fees,
    };
    if (
      typeof transaction.id !== "number" ||
      !Number.isInteger(transaction.id) ||
      typeof transaction.type !== "string" ||
      typeof transaction.symbol !== "string" ||
      typeof transaction.date !== "string" ||
      ![transaction.shares, transaction.amount, transaction.price, transaction.fees].every(
        (value) => typeof value === "number" && Number.isFinite(value),
      )
    ) {
      throw new Error(`Transaction ${index + 1} has an invalid schema.`);
    }
    const normalized = transaction as Transaction;
    if (rows.some((row) => row.transaction.id === normalized.id))
      throw new Error(`Transaction ${index + 1} uses a duplicate id.`);
    rows.push({
      transaction: normalized,
      position: index + 1,
      date: normalized.date,
      type: normalized.type,
    });
  }

  // Files can list transactions in any order, so check them in date order. Errors still refer
  // to the position in the file.
  const transactions: Transaction[] = [];
  for (const { transaction, position } of sortByDate(rows)) {
    const validationErrors = validateTransaction(transaction, transactions, anyTicker);
    if (validationErrors.length)
      throw new Error(`Transaction ${position}: ${validationErrors.join(" ")}`);
    transactions.push(transaction);
  }
  return transactions;
}

// Matches the order used when a workspace is reloaded. The sort is stable, so transactions on
// the same day keep the order in which they were added. Splits go first, because they take effect
// before the market opens.
export function sortByDate<T extends { date: string; type: TransactionType }>(items: T[]): T[] {
  return [...items].sort((left, right) =>
    left.date === right.date
      ? Number(right.type === "split") - Number(left.type === "split")
      : left.date < right.date
        ? -1
        : 1,
  );
}

const shareTolerance = 0.000001;

// The shares held after a transaction. Cash events leave them unchanged.
function sharesAfter(held: number, { type, shares, amount }: Transaction): number {
  if (type === "buy") return held + shares;
  if (type === "sell") return held - shares;
  return type === "split" ? (held * shares) / amount : held;
}

// The most that can be sold on a date: the lowest holding from the end of that day onward, so a
// backdated sale cannot use shares bought later or shares that a later sale already used.
export function sellableShares(transactions: Transaction[], symbol: string, date: string): number {
  let held = 0;
  let lowest = Infinity;
  // What one share on the date has become since, so later holdings are compared in the same units.
  let growth = 1;
  for (const transaction of sortByDate(transactions)) {
    if (transaction.symbol !== symbol) continue;
    if (transaction.date > date) {
      lowest = Math.min(lowest, held / growth);
      if (transaction.type === "split") growth = sharesAfter(growth, transaction);
    }
    held = sharesAfter(held, transaction);
  }
  const sellable = Math.min(lowest, held / growth);
  return sellable > shareTolerance ? Number(sellable.toFixed(6)) : 0;
}

// The first later sale that would no longer have enough shares if this buy or split were deleted.
export function findSaleNeeding(transactions: Transaction[], id: number): Transaction | null {
  const ledger = sortByDate(transactions);
  const removed = ledger.find((transaction) => transaction.id === id);
  if (removed?.type !== "buy" && removed?.type !== "split") return null;
  let held = 0;
  let afterRemoved = false;
  for (const transaction of ledger) {
    if (transaction === removed) {
      afterRemoved = true;
      continue;
    }
    if (transaction.symbol !== removed.symbol) continue;
    held = sharesAfter(held, transaction);
    if (transaction.type === "sell" && afterRemoved && held < -shareTolerance) return transaction;
  }
  return null;
}

// Sales of more shares than were held at the time. Each is judged on its own, so one bad sale does
// not make every later sale look wrong.
export function findOversoldSales(transactions: Transaction[]): Transaction[] {
  const held = new Map<string, number>();
  return sortByDate(transactions).filter((transaction) => {
    const after = sharesAfter(held.get(transaction.symbol) ?? 0, transaction);
    held.set(transaction.symbol, Math.max(after, 0));
    return after < -shareTolerance;
  });
}

function validateSplit(draft: TransactionDraft, existingTransactions: Transaction[]): string[] {
  if (![draft.shares, draft.amount].every((value) => Number.isFinite(value) && value > 0))
    return ["New and old shares must both be greater than zero for a split."];
  if (draft.shares === draft.amount)
    return ["New and old shares must be different, or the split changes nothing."];
  // The dialog's default date is also in UTC.
  if (draft.date > new Date().toISOString().slice(0, 10))
    return ["This split has not happened yet. Record it on or after its date."];
  const sameDay = ({ type, symbol, date }: Transaction) =>
    type === "split" && symbol === draft.symbol && date === draft.date;
  if (existingTransactions.some(sameDay))
    return [`A split for ${draft.symbol} on ${draft.date} is already recorded.`];
  const alreadyOversold = new Set(findOversoldSales(existingTransactions));
  const short = findOversoldSales([...existingTransactions, { ...draft, id: -1 }]).find(
    (sale) => !alreadyOversold.has(sale),
  );
  return short
    ? [
        `This split would leave too few shares for your sale of ${short.shares} shares on ` +
          `${short.date}. Check the split's date and numbers.`,
      ]
    : [];
}

export const splitLabel = ({ shares, amount }: TransactionDraft) => `${shares}-for-${amount}`;

// The holding just before and after a split, or null if there is nothing to show.
export function previewSplit(
  transactions: Transaction[],
  draft: TransactionDraft,
): { before: Holding; after: Holding } | null {
  if (!(draft.shares > 0 && draft.amount > 0)) return null;
  const earlier = sortByDate(transactions).filter(
    ({ symbol, date }) => symbol === draft.symbol && date < draft.date,
  );
  const [before] = calculateHoldings(earlier);
  const [after] = calculateHoldings([...earlier, { ...draft, id: -1 }]);
  return before && after ? { before, after } : null;
}

// Pass anyTicker when live prices are available. The local demo only has prices for a few tickers.
export function validateTransaction(
  draft: TransactionDraft,
  existingTransactions: Transaction[] = [],
  anyTicker = false,
): string[] {
  const errors: string[] = [];
  if (!draft.type) errors.push("Choose a transaction type.");
  if (!draft.date) errors.push("Choose a transaction date.");
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date))
    errors.push("Use the YYYY-MM-DD format for the transaction date.");
  if (["buy", "sell", "split"].includes(draft.type)) {
    const use = draft.type === "split" ? "split" : "buy or sell";
    if (anyTicker && !tickerPattern.test(draft.symbol))
      errors.push(`Enter a valid US-style ticker for a ${use}, such as AAPL.`);
    if (!anyTicker && !supportedTickers.includes(draft.symbol))
      errors.push(`Use a supported ticker for a ${use}: ${supportedTickers.join(", ")}.`);
  }
  if (draft.type === "split") errors.push(...validateSplit(draft, existingTransactions));
  if (["buy", "sell"].includes(draft.type) && (!Number.isFinite(draft.shares) || draft.shares <= 0))
    errors.push("Shares must be greater than zero for a buy or sell.");
  if (["buy", "sell"].includes(draft.type) && (!Number.isFinite(draft.price) || draft.price <= 0))
    errors.push("Price per share must be greater than zero for a buy or sell.");
  if (!Number.isFinite(draft.fees) || draft.fees < 0) errors.push("Fees must be zero or greater.");
  if (
    ["dividend", "fee", "deposit", "withdrawal"].includes(draft.type) &&
    (!Number.isFinite(draft.amount) || draft.amount <= 0)
  )
    errors.push("Amount must be greater than zero for this transaction type.");
  if (draft.type === "sell" && draft.date) {
    const sellable = sellableShares(existingTransactions, draft.symbol, draft.date);
    if (draft.shares > sellable + shareTolerance)
      errors.push(
        `You can only sell up to ${sellable} shares of ${draft.symbol} on ${draft.date}. ` +
          "Shares bought after that date, or needed for later sales, are not counted. " +
          "If the stock has split, record the split first.",
      );
  }
  return errors;
}

export function calculateHoldings(
  transactions: Transaction[],
  priceMap: PriceMap = prices,
): Holding[] {
  const values = new Map<string, { shares: number; cost: number }>();

  transactions.forEach((transaction) => {
    if (!["buy", "sell", "split"].includes(transaction.type)) return;

    const value = values.get(transaction.symbol) ?? { shares: 0, cost: 0 };
    if (transaction.type === "buy") {
      value.shares += transaction.shares;
      value.cost += transaction.shares * transaction.price + transaction.fees;
    } else if (transaction.type === "split") {
      value.shares = sharesAfter(value.shares, transaction);
    } else {
      const average = value.shares ? value.cost / value.shares : 0;
      value.shares -= transaction.shares;
      value.cost -= average * transaction.shares;
    }
    values.set(transaction.symbol, value);
  });

  return [...values.entries()]
    .filter(([, value]) => value.shares > 0.000001)
    .map(([symbol, value]) => {
      const price = priceFor(symbol, priceMap);
      const marketValue = price === null ? null : value.shares * price;
      return {
        symbol,
        shares: value.shares,
        averageCost: value.cost / value.shares,
        marketValue,
        unrealized: marketValue === null ? null : marketValue - value.cost,
      };
    });
}

export function calculateReturns(transactions: Transaction[], priceMap: PriceMap = prices) {
  const holdings = calculateHoldings(transactions, priceMap);
  let realized = 0;
  let dividends = 0;
  let fees = 0;
  let explicitFees = 0;
  const lots = new Map<string, { shares: number; cost: number }>();

  transactions.forEach((transaction) => {
    fees += transaction.fees;
    if (transaction.type === "dividend") dividends += transaction.amount;
    if (transaction.type === "fee") explicitFees += transaction.amount;
    if (transaction.type === "buy") {
      const lot = lots.get(transaction.symbol) ?? { shares: 0, cost: 0 };
      lot.shares += transaction.shares;
      lot.cost += transaction.shares * transaction.price + transaction.fees;
      lots.set(transaction.symbol, lot);
    }
    if (transaction.type === "split") {
      const lot = lots.get(transaction.symbol);
      if (lot) lot.shares = sharesAfter(lot.shares, transaction);
    }
    if (transaction.type === "sell") {
      const lot = lots.get(transaction.symbol) ?? { shares: 0, cost: 0 };
      const average = lot.shares ? lot.cost / lot.shares : 0;
      realized +=
        transaction.shares * transaction.price - transaction.shares * average - transaction.fees;
      lot.shares -= transaction.shares;
      lot.cost -= transaction.shares * average;
      lots.set(transaction.symbol, lot);
    }
  });

  const unrealized = holdings.reduce((sum, holding) => sum + (holding.unrealized ?? 0), 0);
  return {
    holdings,
    // Holdings without a price. The totals below leave them out.
    unpriced: holdings
      .filter((holding) => holding.marketValue === null)
      .map((holding) => holding.symbol),
    marketValue: holdings.reduce((sum, holding) => sum + (holding.marketValue ?? 0), 0),
    realized,
    unrealized,
    dividends,
    fees,
    totalReturn: realized + unrealized + dividends - explicitFees,
  };
}
