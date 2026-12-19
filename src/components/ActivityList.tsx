import { dateLabel, money } from "../format";
import { splitLabel } from "../portfolio";
import type { Transaction } from "../portfolio";

// Newest first. Pass a limit to show only the latest entries.
export function ActivityList({
  transactions,
  limit,
  onDelete,
}: {
  transactions: Transaction[];
  limit?: number;
  onDelete: (transaction: Transaction) => void;
}) {
  return (
    <div className="activity-list">
      {[...transactions]
        .reverse()
        .slice(0, limit)
        .map((transaction) => (
          <div className="activity-row" key={transaction.id}>
            <span className="activity-icon">
              {{ buy: "+", sell: "-", split: ":" }[transaction.type as string] ?? "$"}
            </span>
            <span>
              <strong>
                {transaction.type === "split"
                  ? "Stock split"
                  : transaction.type[0].toUpperCase() + transaction.type.slice(1)}{" "}
                {transaction.symbol && `- ${transaction.symbol}`}
              </strong>
              <small>{dateLabel(transaction.date)}</small>
            </span>
            <strong>
              {transaction.type === "buy" || transaction.type === "sell"
                ? `${transaction.shares} shares`
                : transaction.type === "split"
                  ? splitLabel(transaction)
                  : money(transaction.amount)}
            </strong>
            <button
              className="delete-button"
              type="button"
              onClick={() => onDelete(transaction)}
              aria-label={`Delete ${transaction.type} transaction`}
            >
              x
            </button>
          </div>
        ))}
    </div>
  );
}
