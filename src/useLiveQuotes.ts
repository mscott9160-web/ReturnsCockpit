import { useEffect, useState } from "react";
import { describeQuoteProblem, fetchLiveMarketData, symbolsToRequest } from "./liveMarketData";
import type { LivePriceSnapshot } from "./liveMarketData";
import { getDemoPriceSnapshots, mergePriceSnapshots } from "./marketData";
import type { Transaction } from "./portfolio";

const refreshCooldownMs = 60_000;

// Starts from labeled demo prices and requests live quotes only for a loaded, signed-in workspace.
export function useLiveQuotes(
  userId: string | undefined,
  workspaceId: string | null,
  transactions: Transaction[],
  watchlist: string[],
) {
  const [priceSnapshots, setPriceSnapshots] = useState(() => getDemoPriceSnapshots());
  const [settledQuoteRequest, setSettledQuoteRequest] = useState("");
  const [refreshCoolingDown, setRefreshCoolingDown] = useState(false);
  const [quotesError, setQuotesError] = useState("");
  const [quotesRetry, setQuotesRetry] = useState(0);
  const [settledRetry, setSettledRetry] = useState(0);
  const quoteSymbols = [
    ...new Set([
      ...transactions
        .filter((transaction) => ["buy", "sell"].includes(transaction.type))
        .map((transaction) => transaction.symbol),
      ...watchlist,
    ]),
  ];
  const quoteSymbolKey = quoteSymbols.join(",");
  // Keyed by user id, not session, so token refreshes do not trigger another quote request.
  const quoteRequest =
    userId && workspaceId && quoteSymbolKey
      ? `${userId}|${workspaceId}|${quoteSymbolKey}|${quotesRetry}`
      : "";
  const quotesLoading = quoteRequest !== "" && settledQuoteRequest !== quoteRequest;
  useEffect(() => {
    if (!quoteRequest) return;
    let active = true;
    const symbols = symbolsToRequest(
      quoteSymbolKey.split(","),
      priceSnapshots,
      quotesRetry !== settledRetry,
    );
    const request = symbols.length
      ? fetchLiveMarketData(symbols)
      : Promise.resolve({ data: [], error: null });
    request
      .catch((error) => ({
        data: [],
        error: error instanceof Error ? error.message : "Unknown error.",
      }))
      .then((response) => {
        if (!active) return;
        setPriceSnapshots((current) => mergePriceSnapshots(current, response.data));
        setQuotesError(describeQuoteProblem(response));
        setSettledQuoteRequest(quoteRequest);
        setSettledRetry(quotesRetry);
      });
    return () => {
      active = false;
    };
    // Prices are read when a request starts. A price change alone must not start another one.
  }, [quoteRequest, quoteSymbolKey]);
  useEffect(() => {
    if (!refreshCoolingDown) return;
    const timer = setTimeout(() => setRefreshCoolingDown(false), refreshCooldownMs);
    return () => clearTimeout(timer);
  }, [refreshCoolingDown]);

  const refreshQuotes = () => {
    setRefreshCoolingDown(true);
    setQuotesRetry((value) => value + 1);
  };
  const addQuote = (snapshot: LivePriceSnapshot) =>
    setPriceSnapshots((current) => mergePriceSnapshots(current, [snapshot]));
  return {
    priceSnapshots,
    addQuote,
    quotesError,
    quotesLoading,
    refreshCoolingDown,
    refreshQuotes,
  };
}
