const transactionTypes = [
  "buy",
  "sell",
  "split",
  "dividend",
  "fee",
  "deposit",
  "withdrawal",
] as const;
export type TransactionType = (typeof transactionTypes)[number];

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

import { dateLabel, money } from "./format.ts";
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

// Share counts are entered and shown to six decimals, so they can be off by this much.
const shareTolerance = 0.000001;
// Keeps very large splits from hiding a real number of shares.
const largestTolerance = 0.001;
// The extra part covers differences between numbers stored inexactly.
const isWithin = (difference: number, tolerance: number) => difference <= tolerance * 1.001;

// A holding of one ticker. The tolerance grows with each split, because a split also multiplies
// the rounding in the share counts entered before it.
type Position = { shares: number; tolerance: number };
const noPosition: Position = { shares: 0, tolerance: shareTolerance };

// The position after a transaction in its ticker. Cash events leave it unchanged.
function positionAfter(
  { shares, tolerance }: Position,
  transaction: Pick<Transaction, "type" | "shares" | "amount">,
): Position {
  if (transaction.type === "buy") return { shares: shares + transaction.shares, tolerance };
  if (transaction.type === "sell") {
    const left = shares - transaction.shares;
    return isWithin(Math.abs(left), tolerance) ? noPosition : { shares: left, tolerance };
  }
  if (transaction.type !== "split") return { shares, tolerance };
  const ratio = transaction.shares / transaction.amount;
  return {
    shares: (shares * transaction.shares) / transaction.amount,
    tolerance: Math.min(Math.max(tolerance * ratio, shareTolerance), largestTolerance),
  };
}

// The exact number of shares that can be sold on a date, which can have endless decimals, and how
// far over it a sale can go because of rounding.
function exactSellable(transactions: Transaction[], symbol: string, date: string): Position {
  let position = noPosition;
  let lowest = Infinity;
  // What one share on the date has become since, so later holdings are compared in the same units.
  let growth = 1;
  let { tolerance } = noPosition;
  for (const transaction of sortByDate(transactions)) {
    if (transaction.symbol !== symbol) continue;
    if (transaction.date > date) {
      lowest = Math.min(lowest, position.shares / growth);
      if (transaction.type === "split") growth *= transaction.shares / transaction.amount;
    }
    position = positionAfter(position, transaction);
    if (transaction.date <= date) ({ tolerance } = position);
  }
  return { shares: Math.min(lowest, position.shares / growth), tolerance };
}

// The most that can be sold on a date: the lowest holding from the end of that day onward, so a
// backdated sale cannot use shares bought later or shares that a later sale already used.
// Rounded down, so the limit shown is never more than the shares held.
export function sellableShares(transactions: Transaction[], symbol: string, date: string): number {
  const { shares: exact } = exactSellable(transactions, symbol, date);
  // The small addition keeps 6.9999999999, which is 7 stored inexactly, from becoming 6.999999.
  return exact > shareTolerance ? Math.floor(exact * 1e6 + 0.001) / 1e6 : 0;
}

// How many shares short each sale is. Each is judged on its own, so one bad sale does not make
// every later sale look wrong.
function findShortSales(transactions: Transaction[]): Map<Transaction, number> {
  const positions = new Map<string, Position>();
  const short = new Map<Transaction, number>();
  for (const transaction of sortByDate(transactions)) {
    const after = positionAfter(positions.get(transaction.symbol) ?? noPosition, transaction);
    if (after.shares < 0) short.set(transaction, -after.shares);
    positions.set(transaction.symbol, { ...after, shares: Math.max(after.shares, 0) });
  }
  return short;
}

// Sales of more shares than were held at the time.
export function findOversoldSales(transactions: Transaction[]): Transaction[] {
  return [...findShortSales(transactions).keys()];
}

// The first sale that a change to the ledger leaves short, or shorter than it already was.
function findSaleLeftShorter(before: Transaction[], after: Transaction[]): Transaction | null {
  const alreadyShort = findShortSales(before);
  for (const [sale, short] of findShortSales(after))
    if (short > (alreadyShort.get(sale) ?? 0) + shareTolerance) return sale;
  return null;
}

// The first later sale that would no longer have enough shares if this buy or split were deleted.
export function findSaleNeeding(transactions: Transaction[], id: number): Transaction | null {
  const removed = transactions.find((transaction) => transaction.id === id);
  if (removed?.type !== "buy" && removed?.type !== "split") return null;
  return findSaleLeftShorter(
    transactions,
    transactions.filter((transaction) => transaction !== removed),
  );
}

// The user's own calendar date, as YYYY-MM-DD.
export const today = (now = new Date()) =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

function isRealDate(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00Z`);
  // Days that do not exist, such as February 31, roll over to another date.
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}

export const largestSplit = 10000;

function validateSplit(draft: TransactionDraft, existingTransactions: Transaction[]): string[] {
  const { shares, amount, symbol, date } = draft;
  if (![shares, amount].every((value) => Number.isFinite(value) && value > 0))
    return [
      "Enter both numbers from the split ratio, each above zero. For a 10-for-1 split, enter 10 and 1.",
    ];
  if (shares === amount)
    return ["The two numbers are the same, so this split changes nothing. Check the ratio."];
  if (Math.max(shares / amount, amount / shares) > largestSplit)
    return ["Check the ratio. The largest split you can record is 10,000-for-1 or 1-for-10,000."];
  if (draft.price || draft.fees)
    return ["A split has no price or fees. Record a fee as a separate transaction."];
  if (date > today()) return ["This split has not happened yet. Record it on or after its date."];
  const sameDay = (item: Transaction) =>
    item.type === "split" && item.symbol === symbol && item.date === date;
  if (existingTransactions.some(sameDay))
    return [
      `A split for ${symbol} on ${dateLabel(date)} is already recorded. ` +
        "To change it, delete it on the Activity page first.",
    ];
  const short = findSaleLeftShorter(existingTransactions, [
    ...existingTransactions,
    { ...draft, id: -1 },
  ]);
  return short
    ? [
        "With this split, you would not have enough shares for your sale of " +
          `${short.shares} shares on ${dateLabel(short.date)}. Check the ratio and date. If your ` +
          "trades already use the new share counts, do not record this split.",
      ]
    : [];
}

export const splitLabel = ({ shares, amount }: TransactionDraft) => `${shares}-for-${amount}`;

export const transactionKind = (type: TransactionType) =>
  type === "split" ? "Stock split" : type[0].toUpperCase() + type.slice(1);

export const transactionSize = (transaction: Transaction) =>
  transaction.type === "buy" || transaction.type === "sell"
    ? `${transaction.shares} shares`
    : transaction.type === "split"
      ? splitLabel(transaction)
      : money(transaction.amount);

// One line naming a transaction, such as "Buy AAPL, 10 shares, Mar 4, 2025".
export const transactionSummary = (transaction: Transaction) =>
  `${transactionKind(transaction.type)}${transaction.symbol ? ` ${transaction.symbol}` : ""}, ` +
  `${transactionSize(transaction)}, ${dateLabel(transaction.date)}`;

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
  if (!transactionTypes.includes(draft.type))
    return [`Choose a transaction type: ${transactionTypes.join(", ")}.`];
  const errors: string[] = [];
  let dateError = "";
  if (!draft.date) dateError = "Choose a transaction date.";
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date))
    dateError = "Use the YYYY-MM-DD format for the transaction date.";
  else if (!isRealDate(draft.date)) dateError = `${draft.date} is not a real date.`;
  if (dateError) errors.push(dateError);
  if (["buy", "sell", "split"].includes(draft.type)) {
    const use = draft.type === "split" ? "split" : "buy or sell";
    if (anyTicker && !tickerPattern.test(draft.symbol))
      errors.push(`Enter a valid US-style ticker for a ${use}, such as AAPL.`);
    if (!anyTicker && !supportedTickers.includes(draft.symbol))
      errors.push(`Use a supported ticker for a ${use}: ${supportedTickers.join(", ")}.`);
  }
  if (draft.type === "split" && !dateError)
    errors.push(...validateSplit(draft, existingTransactions));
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
  if (draft.type === "sell" && !dateError) {
    const { symbol, date } = draft;
    const limit = exactSellable(existingTransactions, symbol, date);
    if (!isWithin(draft.shares - limit.shares, limit.tolerance))
      errors.push(
        `You can only sell up to ${sellableShares(existingTransactions, symbol, date)} shares of ${draft.symbol} on ${draft.date}. ` +
          "Shares bought after that date, or needed for later sales, are not counted. " +
          "If the stock has split, record the split first.",
      );
  }
  return errors;
}

// A position and what it cost.
type Lot = Position & { cost: number };
const noLot: Lot = { ...noPosition, cost: 0 };

const averageCost = ({ shares, cost }: Lot) => (shares ? cost / shares : 0);

function lotAfter(lot: Lot, transaction: Transaction): Lot {
  const position = positionAfter(lot, transaction);
  let { cost } = lot;
  if (transaction.type === "buy") cost += transaction.shares * transaction.price + transaction.fees;
  if (transaction.type === "sell")
    cost = position.shares ? cost - averageCost(lot) * transaction.shares : 0;
  return { ...position, cost };
}

export function calculateHoldings(
  transactions: Transaction[],
  priceMap: PriceMap = prices,
): Holding[] {
  const lots = new Map<string, Lot>();
  for (const transaction of transactions)
    if (["buy", "sell", "split"].includes(transaction.type))
      lots.set(transaction.symbol, lotAfter(lots.get(transaction.symbol) ?? noLot, transaction));

  return [...lots.entries()]
    .filter(([, lot]) => lot.shares > shareTolerance)
    .map(([symbol, lot]) => {
      const price = priceFor(symbol, priceMap);
      const marketValue = price === null ? null : lot.shares * price;
      return {
        symbol,
        shares: lot.shares,
        averageCost: averageCost(lot),
        marketValue,
        unrealized: marketValue === null ? null : marketValue - lot.cost,
      };
    });
}

export function calculateReturns(transactions: Transaction[], priceMap: PriceMap = prices) {
  const holdings = calculateHoldings(transactions, priceMap);
  let realized = 0;
  let dividends = 0;
  let fees = 0;
  let explicitFees = 0;
  const lots = new Map<string, Lot>();

  transactions.forEach((transaction) => {
    fees += transaction.fees;
    if (transaction.type === "dividend") dividends += transaction.amount;
    if (transaction.type === "fee") explicitFees += transaction.amount;
    if (!["buy", "sell", "split"].includes(transaction.type)) return;
    const lot = lots.get(transaction.symbol) ?? noLot;
    if (transaction.type === "sell")
      realized += transaction.shares * (transaction.price - averageCost(lot)) - transaction.fees;
    lots.set(transaction.symbol, lotAfter(lot, transaction));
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
