export type PriceStatus = "demo" | "fresh" | "stale" | "unavailable";

export type PriceSnapshot = {
  symbol: string;
  price: number | null;
  status: PriceStatus;
  source: string;
  asOf: string | null;
};

export type PriceSnapshotMap = Record<string, PriceSnapshot>;

export const tickerPattern = /^[A-Z][A-Z0-9.-]{0,9}$/;

export const demoPrices: Record<string, number> = {
  NVDA: 118.2,
  AAPL: 195.64,
  MSFT: 441.12,
  AMZN: 202.18,
  TSLA: 248.98,
  GOOGL: 176.21,
  V: 346.15,
};

export function getDemoPriceSnapshots(asOf = new Date().toISOString()): PriceSnapshotMap {
  return Object.fromEntries(
    Object.entries(demoPrices).map(([symbol, price]) => [
      symbol,
      {
        symbol,
        price,
        status: "demo" as const,
        source: "Returns Cockpit demo data",
        asOf,
      },
    ]),
  );
}

export function mergePriceSnapshots(
  demoSnapshots: PriceSnapshotMap,
  liveSnapshots: PriceSnapshot[],
): PriceSnapshotMap {
  const merged = { ...demoSnapshots };
  liveSnapshots.forEach((snapshot) => {
    if (
      (snapshot.status === "fresh" || snapshot.status === "stale") &&
      typeof snapshot.price === "number" &&
      Number.isFinite(snapshot.price)
    ) {
      merged[snapshot.symbol] = snapshot;
    }
  });
  return merged;
}

// Quote time is the last trade, so weekend and holiday quotes also become stale.
export const staleAfterMs = 24 * 60 * 60 * 1000;

const timeLabel = (asOf: string | null): string => {
  const time = Date.parse(asOf ?? "");
  return Number.isNaN(time)
    ? "time unknown"
    : new Date(time).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
};

export function effectiveStatus(
  snapshot: PriceSnapshot | undefined,
  now = Date.now(),
): PriceStatus {
  if (!snapshot || snapshot.price === null) return "unavailable";
  if (snapshot.status !== "fresh") return snapshot.status;
  const age = now - Date.parse(snapshot.asOf ?? "");
  return age <= staleAfterMs ? "fresh" : "stale";
}

export function priceLabel(snapshot: PriceSnapshot | undefined, now = Date.now()): string {
  const status = effectiveStatus(snapshot, now);
  if (!snapshot || status === "unavailable") return "Price unavailable";
  if (status === "demo") return "Demo price";
  return `${snapshot.source}, ${status}, ${timeLabel(snapshot.asOf)}`;
}

export function summarizePrices(
  symbols: string[],
  snapshots: PriceSnapshotMap,
  now = Date.now(),
): { label: string; detail: string } {
  if (symbols.length === 0)
    return { label: "No holdings to price", detail: "Add a buy transaction to see prices." };
  const withStatus = (status: PriceStatus) =>
    symbols.filter((symbol) => effectiveStatus(snapshots[symbol], now) === status);
  const groups = (["fresh", "stale", "demo", "unavailable"] as const)
    .map((status) => ({ status, symbols: withStatus(status) }))
    .filter((group) => group.symbols.length > 0);
  const names = {
    fresh: "Live prices",
    stale: "Stale live prices",
    demo: "Demo prices",
    unavailable: "Prices unavailable",
  };
  const label =
    groups.length === 1
      ? names[groups[0].status]
      : `Mixed prices: ${groups.map((group) => `${group.symbols.length} ${group.status}`).join(", ")}`;

  const liveSnapshots = [...withStatus("fresh"), ...withStatus("stale")].map(
    (symbol) => snapshots[symbol],
  );
  const demoSymbols = withStatus("demo");
  const unavailableSymbols = withStatus("unavailable");
  const details: string[] = [];
  if (liveSnapshots.length > 0) {
    const sources = [...new Set(liveSnapshots.map((snapshot) => snapshot.source))].join(", ");
    const oldest = liveSnapshots.reduce((left, right) =>
      (Date.parse(right.asOf ?? "") || 0) < (Date.parse(left.asOf ?? "") || 0) ? right : left,
    );
    details.push(`Source: ${sources}. Oldest live quote: ${timeLabel(oldest.asOf)}.`);
  }
  if (demoSymbols.length === symbols.length)
    details.push("Sample prices for demonstration, not market data.");
  else if (demoSymbols.length > 0)
    details.push(`Demo prices are used for ${demoSymbols.join(", ")}.`);
  if (unavailableSymbols.length > 0)
    details.push(
      `No price for ${unavailableSymbols.join(", ")}, so totals leave out ${unavailableSymbols.length === 1 ? "it" : "them"}.`,
    );
  return { label, detail: details.join(" ") };
}
