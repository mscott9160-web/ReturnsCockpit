import { Fragment, useEffect, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { dateLabel, money, shareCount } from "../format";
import {
  calculateHoldings,
  largestSplit,
  previewSplit,
  sellableShares,
  supportedTickers,
  today,
} from "../portfolio";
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
  const [chosenDate, setChosenDate] = useState<string | null>(null);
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
  // Splits are often recorded days later, so today would be a wrong guess that is easy to miss.
  const date = chosenDate ?? (isSplit ? "" : today());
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
  let splitResult = "";
  let splitChangesHolding = false;
  if (isSplit && Number(newShares) > 0 && Number(oldShares) > 0) {
    const shares = Number(newShares);
    const amount = Number(oldShares);
    const draft = { type, symbol: ticker, date, shares, amount, price: 0, fees: 0 };
    // While a year is being typed, the browser reports dates such as 0202-06-10.
    const hasDate = date >= "1900";
    const preview = hasDate ? previewSplit(transactions, draft) : null;
    const isUsable = Math.max(shares / amount, amount / shares) <= largestSplit;
    if (shares === amount) splitResult = "These numbers are the same, so nothing would change.";
    else if (preview && isUsable) {
      splitChangesHolding = true;
      const after = shareCount(preview.after.shares);
      const whole = Math.floor(Number(preview.after.shares.toFixed(6)));
      const hasPartShare = whole !== Number(preview.after.shares.toFixed(6));
      splitResult =
        `On that date, ${shareCount(preview.before.shares)} shares at an average cost of ` +
        `${money(preview.before.averageCost)} become ${after} shares at ` +
        `${money(preview.after.averageCost)}. Your total cost stays the same. ` +
        (hasPartShare
          ? `Your brokerage may show ${whole ? `only ${shareCount(whole)}` : "no"} ` +
            `${whole === 1 ? "share" : "shares"} if it paid cash for the part share. If so, save ` +
            "this split, then record the part share as a sale. If the whole shares do not match, " +
            "do not save."
          : `Check that ${after} matches the share count your brokerage showed right after the ` +
            "split. If it does not, do not save.");
    } else if (ticker && hasDate && isUsable)
      splitResult =
        `You have no ${ticker} shares recorded before ${dateLabel(date)}, so this split would ` +
        "change nothing. Check the ticker and date, or record your earlier buy first.";
  }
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
              ? "A split changes how many shares you hold, not what you paid. Some brokerages update your old trades for you. If the trades you entered already use the new share counts, do not record the split."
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
            {isSplit ? "Date the split took effect" : "Date"}
            <input
              name="date"
              type="date"
              value={date}
              onChange={(event) => setChosenDate(event.target.value)}
              aria-describedby={isSplit ? "split-date-hint" : undefined}
            />
          </label>
          {/* The keys stop React from carrying a typed value over to a different field. */}
          {isSplit ? (
            <Fragment key="split">
              <p className="muted" id="split-date-hint">
                Use the first day the stock traded at its new price, often called the effective date
                or ex-date. Do not use the announcement or record date.
              </p>
              <label>
                New shares (the 10 in 10-for-1)
                <input
                  name="shares"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="10"
                  value={newShares}
                  onChange={(event) => setNewShares(event.target.value)}
                  aria-describedby="split-ratio-hint"
                />
              </label>
              <label>
                Old shares (the 1 in 10-for-1)
                <input
                  name="amount"
                  type="number"
                  min="0"
                  step="any"
                  value={oldShares}
                  onChange={(event) => setOldShares(event.target.value)}
                  aria-describedby="split-ratio-hint"
                />
              </label>
              <p className="muted" id="split-ratio-hint">
                Enter the ratio from the notice, not the number of shares you own or received. For a
                1-for-10 reverse split, enter 1 and 10.
              </p>
              <p className="split-result" aria-live="polite">
                {splitResult}
              </p>
              {!anyTicker && splitChangesHolding && (
                <p className="muted">
                  Demo prices are made up and do not change after a split, so this holding&apos;s
                  value and gain will look wrong after you save.
                </p>
              )}
            </Fragment>
          ) : (
            <Fragment key="other">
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
            </Fragment>
          )}
          <button className="primary-button modal-submit" type="submit" disabled={busy}>
            {busy ? "Saving..." : "Save transaction"}
          </button>
        </form>
      </section>
    </div>
  );
}
