import type { FormEvent } from "react";
import { colors, names } from "../format";
import { supportedTickers } from "../portfolio";
import { TickerInput } from "./TickerInput";

export function WatchlistView({
  watchlist,
  input,
  onInputChange,
  onSubmit,
  onRemove,
}: {
  watchlist: string[];
  input: string;
  onInputChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onRemove: (symbol: string) => void;
}) {
  return (
    <section className="panel view-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">WATCHLIST</p>
          <h2>Symbols to watch</h2>
        </div>
        <span className="panel-note">{watchlist.length} symbols</span>
      </div>
      <form onSubmit={onSubmit}>
        <label>
          Ticker
          <TickerInput
            symbols={supportedTickers.filter((symbol) => !watchlist.includes(symbol))}
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
            placeholder="Add symbol"
          />
        </label>
        <button className="primary-button" type="submit">
          Add to watchlist
        </button>
      </form>
      <div className="activity-list">
        {watchlist.map((symbol) => (
          <div className="activity-row" key={symbol}>
            <span
              className="stock-dot"
              aria-hidden="true"
              style={{ background: colors[symbol] || "#7fc2ae" }}
            >
              {symbol.slice(0, 1)}
            </span>
            <span>
              <strong>{symbol}</strong>
              <small>{names[symbol] || "Market symbol"}</small>
            </span>
            <button
              className="delete-button"
              type="button"
              onClick={() => onRemove(symbol)}
              aria-label={`Remove ${symbol} from watchlist`}
            >
              x
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
