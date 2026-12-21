import { dateLabel } from "../format";
import { transactionKind, transactionSize, transactionSummary } from "../portfolio";
import type { Transaction } from "../portfolio";

// Newest first. Pass a limit to show only the latest entries.
export function ActivityList({
  transactions,
  limit,
  onDelete,
}: {
  transactions: Transaction[];
  limit?: number;
  onDelete: (transaction: Transaction, button: HTMLButtonElement) => void;
}) {
  return (
    <div className="activity-list">
      {[...transactions]
        .reverse()
        .slice(0, limit)
        .map((transaction) => (
          <div className="activity-row" key={transaction.id}>
            <span className="activity-icon" aria-hidden="true">
              {{ buy: "+", sell: "-", split: ":" }[transaction.type as string] ?? "$"}
            </span>
            <span>
              <strong>
                {transactionKind(transaction.type)}{" "}
                {transaction.symbol && `- ${transaction.symbol}`}
              </strong>
              <small>{dateLabel(transaction.date)}</small>
            </span>
            <strong>{transactionSize(transaction)}</strong>
            <button
              className="delete-button"
              type="button"
              onClick={(event) => onDelete(transaction, event.currentTarget)}
              aria-label={`Delete ${transactionSummary(transaction)}`}
            >
              <span aria-hidden="true">x</span>
            </button>
          </div>
        ))}
    </div>
  );
}
