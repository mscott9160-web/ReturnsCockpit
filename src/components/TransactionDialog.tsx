import { useEffect, useRef } from "react";
import type { FormEvent } from "react";
import { FormErrors } from "./FormErrors";

export function TransactionDialog({
  busy,
  errors,
  onSubmit,
  onClose,
}: {
  busy: boolean;
  errors: string[];
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  const typeRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    typeRef.current?.focus();
  }, []);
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
            <select ref={typeRef} name="type" defaultValue="buy">
              <option value="buy">Buy</option>
              <option value="sell">Sell</option>
              <option value="dividend">Dividend</option>
              <option value="fee">Fee</option>
              <option value="deposit">Deposit</option>
              <option value="withdrawal">Withdrawal</option>
            </select>
          </label>
          <p className="muted">Buy and sell use shares and price. Cash events use amount.</p>
          <label>
            Ticker
            <input name="symbol" placeholder="AAPL" />
          </label>
          <label>
            Date
            <input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
          </label>
          <label>
            Shares
            <input name="shares" type="number" min="0" step="any" placeholder="10" />
          </label>
          <label>
            Price per share
            <input name="price" type="number" min="0" step="any" placeholder="195.64" />
          </label>
          <label>
            Amount
            <input name="amount" type="number" min="0" step="any" placeholder="Optional total" />
          </label>
          <label>
            Fees
            <input name="fees" type="number" min="0" step="any" defaultValue="0" />
          </label>
          <button className="primary-button modal-submit" type="submit" disabled={busy}>
            {busy ? "Saving..." : "Save transaction"}
          </button>
        </form>
      </section>
    </div>
  );
}
