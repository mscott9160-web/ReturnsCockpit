import { findOversoldSales } from "../portfolio";
import type { Transaction } from "../portfolio";

// Ledgers saved before sales were checked can hold sales that the recorded buys do not cover.
export function LedgerWarning({ transactions }: { transactions: Transaction[] }) {
  const sales = findOversoldSales(transactions);
  if (sales.length === 0) return null;
  const listed = sales
    .slice(0, 3)
    .map(
      (sale) =>
        `${sale.symbol}, ${sale.shares} ${sale.shares === 1 ? "share" : "shares"} on ${sale.date}`,
    )
    .join("; ");
  return (
    <p className="unpriced-note">
      <strong>Returns may be misleading.</strong> Your records show more shares sold than owned:{" "}
      {listed}
      {sales.length > 3 && `; and ${sales.length - 3} more`}. Add the missing earlier buy or stock
      split, or delete the sale on the Activity page if it is wrong.
    </p>
  );
}
