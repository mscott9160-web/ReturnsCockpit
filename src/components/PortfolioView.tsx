import {
  colors,
  gainClass,
  money,
  moneyOrUnavailable,
  names,
  shareCount,
  signedMoneyOrUnavailable,
} from "../format";
import { calculateAllocation } from "../insights";
import { priceLabel } from "../marketData";
import type { PriceSnapshotMap } from "../marketData";
import type { calculateReturns } from "../portfolio";

export function PortfolioView({
  summary,
  priceSnapshots,
  onRecordSale,
}: {
  summary: ReturnType<typeof calculateReturns>;
  priceSnapshots: PriceSnapshotMap;
  onRecordSale: (symbol: string) => void;
}) {
  const allocation = calculateAllocation(summary.holdings);
  return (
    <section className="panel view-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">PORTFOLIO</p>
          <h2>Holdings and allocation</h2>
        </div>
        <span className="panel-note">{summary.holdings.length} positions</span>
      </div>
      <div className="allocation-list">
        {allocation.map((item) => (
          <div className="allocation-row" key={item.symbol}>
            <span>
              <i style={{ background: colors[item.symbol] || "#7fc2ae" }} />
              {item.symbol} - {names[item.symbol] || "Position"}
            </span>
            <span>
              {(item.percentage * 100).toFixed(1)}% - {money(item.marketValue)}
            </span>
          </div>
        ))}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Shares</th>
              <th>Market value</th>
              <th>Unrealized</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {summary.holdings.map((holding) => (
              <tr key={holding.symbol}>
                <td>
                  <strong>{holding.symbol}</strong>
                </td>
                <td>{shareCount(holding.shares)}</td>
                <td>
                  {moneyOrUnavailable(holding.marketValue)}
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
  );
}
