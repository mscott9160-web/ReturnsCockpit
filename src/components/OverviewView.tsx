import {
  colors,
  gainClass,
  money,
  moneyOrUnavailable,
  names,
  signedMoney,
  signedMoneyOrUnavailable,
  shareCount,
  signSymbol,
  totalReturnLabel,
} from "../format";
import { buildInsights, calculateAllocation } from "../insights";
import { priceLabel } from "../marketData";
import type { PriceSnapshotMap } from "../marketData";
import type { calculateReturns, Transaction } from "../portfolio";
import { ActivityList } from "./ActivityList";

export function OverviewView({
  summary,
  priceSnapshots,
  onRecordSale,
  transactions,
  onDelete,
}: {
  summary: ReturnType<typeof calculateReturns>;
  priceSnapshots: PriceSnapshotMap;
  onRecordSale: (symbol: string) => void;
  transactions: Transaction[];
  onDelete: (transaction: Transaction, button: HTMLButtonElement) => void;
}) {
  const allocation = calculateAllocation(summary.holdings);
  const insights = buildInsights(summary.holdings, {
    realized: summary.realized,
    unrealized: summary.unrealized,
    dividends: summary.dividends,
  });
  const nonePriced = summary.unpriced.length > 0 && allocation.length === 0;
  return (
    <>
      {summary.unpriced.length > 0 && (
        <p className="unpriced-note">
          <strong>Totals are incomplete.</strong> No price is available for{" "}
          {summary.unpriced.join(", ")}, so market value, unrealized return, and total return leave{" "}
          {summary.unpriced.length === 1 ? "it" : "them"} out.
        </p>
      )}
      <section className="metric-grid" aria-label="Portfolio summary">
        <article className="metric-card featured">
          <p>
            Portfolio value{" "}
            <span className={`trend ${gainClass(summary.totalReturn) ?? ""}`}>
              {signSymbol(summary.totalReturn)}
            </span>
          </p>
          <strong>{moneyOrUnavailable(nonePriced ? null : summary.marketValue)}</strong>
          <span className={`metric-foot ${gainClass(summary.totalReturn) ?? ""}`}>
            {signedMoney(summary.totalReturn)}{" "}
            <small>{totalReturnLabel(summary.totalReturn)}</small>
          </span>
        </article>
        <article className="metric-card">
          <p>Total return</p>
          <strong className={gainClass(summary.totalReturn)}>
            {signedMoney(summary.totalReturn)}
          </strong>
          <span className="metric-foot">Realized + unrealized + dividends - separate fees</span>
        </article>
        <article className="metric-card">
          <p>Unrealized P/L</p>
          <strong>{signedMoneyOrUnavailable(nonePriced ? null : summary.unrealized)}</strong>
          <span className="metric-foot">Across open positions</span>
        </article>
        <article className="metric-card">
          <p>Realized P/L</p>
          <strong>{signedMoney(summary.realized)}</strong>
          <span className="metric-foot">Closed positions</span>
        </article>
      </section>
      <section className="panel insight-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">EDUCATIONAL VIEW</p>
            <h2>Portfolio insights</h2>
          </div>
          <span className="panel-note">Observations, not recommendations</span>
        </div>
        <div className="insight-grid">
          {insights.map((insight) => (
            <article
              className={`insight-card ${insight.severity}`}
              key={`${insight.category}-${insight.title}`}
            >
              <span className="insight-label">{insight.category}</span>
              <strong>{insight.title}</strong>
              <p>{insight.explanation}</p>
              <small>
                {insight.input}:{" "}
                {insight.category === "concentration"
                  ? `${(insight.value * 100).toFixed(1)}%`
                  : money(insight.value)}
              </small>
            </article>
          ))}
        </div>
        <div className="allocation-list">
          <strong>Allocation by current market value</strong>
          {allocation.map((item) => (
            <div className="allocation-row" key={item.symbol}>
              <span>
                <i style={{ background: colors[item.symbol] || "#7fc2ae" }} />
                {item.symbol}
              </span>
              <span>
                {(item.percentage * 100).toFixed(1)}% - {money(item.marketValue)}
              </span>
            </div>
          ))}
        </div>
      </section>
      <section className="panel holdings-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">YOUR POSITIONS</p>
            <h2>Current holdings</h2>
          </div>
          <span className="panel-note">{summary.holdings.length} positions</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th>Shares</th>
                <th>Avg. cost</th>
                <th>Market value</th>
                <th>Unrealized</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {summary.holdings.map((holding) => (
                <tr key={holding.symbol}>
                  <td>
                    <span
                      className="stock-dot"
                      aria-hidden="true"
                      style={{ background: colors[holding.symbol] || "#7fc2ae" }}
                    >
                      {holding.symbol.slice(0, 1)}
                    </span>
                    <strong>{holding.symbol}</strong>
                    <small>{names[holding.symbol] || `${holding.symbol} position`}</small>
                  </td>
                  <td>{shareCount(holding.shares)} shares</td>
                  <td>{money(holding.averageCost)}</td>
                  <td>
                    <strong>{moneyOrUnavailable(holding.marketValue)}</strong>
                    <small>{priceLabel(priceSnapshots[holding.symbol])}</small>
                  </td>
                  <td className={gainClass(holding.unrealized)}>
                    {signedMoneyOrUnavailable(holding.unrealized)}
                  </td>
                  <td>
                    <button
                      className="secondary-button row-action"
                      type="button"
                      onClick={() => onRecordSale(holding.symbol)}
                      aria-label={`Record sale of ${holding.symbol}`}
                    >
                      Record sale
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel activity-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">LEDGER</p>
            <h2>Recent activity</h2>
          </div>
          <span className="panel-note">{transactions.length} transactions</span>
        </div>
        <ActivityList transactions={transactions} limit={5} onDelete={onDelete} />
      </section>
    </>
  );
}
