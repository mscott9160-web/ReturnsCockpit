import { useEffect, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { money, shareCount } from "../format";
import { calculateHoldings, previewSplit, sellableShares, supportedTickers } from "../portfolio";
import type { Transaction, TransactionType } from "../portfolio";
import { FormErrors } from "./FormErrors";
import { TickerInput } from "./TickerInput";

export type TransactionStart = { type: TransactionType; symbol: string };

export function TransactionDialog({
  start,
  transactions,
  anyTicker,
  fallbackFocusRef,
  busy,
  errors,
  onSubmit,
  onClose,
}: {
  start: TransactionStart;
  transactions: Transaction[];
  anyTicker: boolean;
  fallbackFocusRef: RefObject<HTMLButtonElement | null>; // Used if the opening button is gone.
  busy: boolean;
  errors: string[];
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  const [type, setType] = useState(start.type);
  const [symbol, setSymbol] = useState(start.symbol);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newShares, setNewShares] = useState("");
  const [oldShares, setOldShares] = useState("1");
  const typeRef = useRef<HTMLSelectElement>(null);
  const sharesRef = useRef<HTMLInputElement>(null);
  const startsFilledIn = start.symbol !== "";
  useEffect(() => {
    const opener = document.activeElement;
    (startsFilledIn ? sharesRef : typeRef).current?.focus();
    return () => {
      if (opener instanceof HTMLButtonElement && opener.isConnected) opener.focus();
      else fallbackFocusRef.current?.focus();
    };
  }, [startsFilledIn, fallbackFocusRef]);

  const isSplit = type === "split";
  const isTrade = type === "buy" || type === "sell";
  const ticker = symbol.trim().toUpperCase();
  const heldTickers = calculateHoldings(transactions).map((holding) => holding.symbol);
  const recordedTickers = transactions.map((transaction) => transaction.symbol).filter(Boolean);
  const buyTickers = anyTicker
    ? [...new Set([...supportedTickers, ...recordedTickers])]
    : supportedTickers;
  let tickerHint = "";
  if (isTrade)
    tickerHint = anyTicker
      ? "Enter any US-listed ticker. New ones are checked for a price when you save."
      : `Supported: ${supportedTickers.join(", ")}.`;
  if (type === "sell") {
    if (heldTickers.length === 0) tickerHint = "You have no holdings to sell. Record a buy first.";
    else if (recordedTickers.includes(ticker) && date)
      tickerHint = `You can record a sale of up to ${shareCount(sellableShares(transactions, ticker, date))} shares of ${ticker} on this date.`;
    else tickerHint = `You hold: ${heldTickers.join(", ")}.`;
  }
  const preview = isSplit
    ? previewSplit(transactions, {
        type,
        symbol: ticker,
        date,
        shares: Number(newShares),
        amount: Number(oldShares),
        price: 0,
        fees: 0,
      })
    : null;
  if (isSplit) tickerHint = heldTickers.length ? `You hold: ${heldTickers.join(", ")}.` : "";
  useEffect(() => {
    if (busy) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target && !busy) onClose();
      }}
    >
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="transaction-title"
      >
        <div className="modal-heading">
          <div>
            <p className="eyebrow">PORTFOLIO LEDGER</p>
            <h2 id="transaction-title">Add transaction</h2>
          </div>
          <button
            type="button"
            className="close-button"
            aria-label="Close dialog"
            onClick={onClose}
            disabled={busy}
          >
            x
          </button>
        </div>
        <FormErrors errors={errors} />
        <form onSubmit={onSubmit}>
          <label>
            Type
            <select
              ref={typeRef}
              name="type"
              value={type}
              onChange={(event) => setType(event.target.value as TransactionType)}
            >
              <option value="buy">Buy</option>
              <option value="sell">Sell</option>
              <option value="split">Stock split</option>
              <option value="dividend">Dividend</option>
              <option value="fee">Fee</option>
              <option value="deposit">Deposit</option>
              <option value="withdrawal">Withdrawal</option>
            </select>
          </label>
          <p className="muted">
            {isSplit
              ? "A split changes how many shares you hold, not what you paid. Skip it if your earlier trades already use the new share counts."
              : "Buy and sell use shares and price. Cash events use amount."}
          </p>
          <label>
            Ticker
            <TickerInput
              name="symbol"
              placeholder="AAPL"
              symbols={type === "sell" || isSplit ? heldTickers : buyTickers}
              value={symbol}
              onChange={(event) => setSymbol(event.target.value)}
              aria-describedby="ticker-hint"
            />
          </label>
          <p className="muted" id="ticker-hint" aria-live="polite">
            {tickerHint}
          </p>
          <label>
            Date
            <input
              name="date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          {isSplit ? (
            <>
              <label>
                New shares
                <input
                  name="shares"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="10"
                  value={newShares}
                  onChange={(event) => setNewShares(event.target.value)}
                />
              </label>
              <label>
                Old shares replaced
                <input
                  name="amount"
                  type="number"
                  min="0"
                  step="any"
                  value={oldShares}
                  onChange={(event) => setOldShares(event.target.value)}
                />
              </label>
              <p className="muted" aria-live="polite">
                {preview
                  ? `On that date, ${shareCount(preview.before.shares)} shares at an average cost of ${money(preview.before.averageCost)} become ${shareCount(preview.after.shares)} shares at ${money(preview.after.averageCost)}. Your total cost stays the same.`
                  : "For a 10-for-1 split, enter 10 and 1. For a 1-for-10 reverse split, enter 1 and 10."}
                {!anyTicker && " Demo prices do not change after a split."}
              </p>
            </>
          ) : (
            <>
              <label>
                Shares
                <input
                  ref={sharesRef}
                  name="shares"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="10"
                />
              </label>
              <label>
                Price per share
                <input name="price" type="number" min="0" step="any" placeholder="195.64" />
              </label>
              <label>
                Amount
                <input
                  name="amount"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Optional total"
                />
              </label>
              <label>
                Fees
                <input name="fees" type="number" min="0" step="any" defaultValue="0" />
              </label>
            </>
          )}
          <button className="primary-button modal-submit" type="submit" disabled={busy}>
            {busy ? "Saving..." : "Save transaction"}
          </button>
        </form>
      </section>
    </div>
  );
}
