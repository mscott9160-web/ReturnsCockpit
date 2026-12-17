import assert from "node:assert/strict";
import test from "node:test";
import { checkTicker, symbolsToRequest } from "./liveMarketData.ts";
import type { LiveMarketDataResponse } from "./liveMarketData.ts";

const quote = (price: number | null, reason?: string): LiveMarketDataResponse => ({
  data: [
    {
      symbol: "KO",
      price,
      status: price === null ? "unavailable" : "fresh",
      source: "Finnhub",
      asOf: price === null ? null : "2026-12-17T15:00:00.000Z",
      reason,
    },
  ],
  error: price === null ? "Provider returned a partial response." : null,
});

test("a priced ticker passes and returns its quote for reuse", async () => {
  const result = await checkTicker("KO", async () => quote(60));
  assert.equal(result.error, null);
  assert.equal(result.snapshot?.price, 60);
});

test("an unknown ticker and an outage get different messages", async () => {
  for (const reason of ["Finnhub returned no usable quote.", "Provider returned HTTP 403."]) {
    const unknown = await checkTicker("KO", async () => quote(null, reason));
    assert.match(unknown.error ?? "", /No price is available for KO/);
  }
  const failures = [
    async () => quote(null, "Provider returned HTTP 429."),
    async () => ({ data: [], error: "Failed to fetch" }),
    async () => Promise.reject(new Error("offline")),
  ];
  for (const failure of failures)
    assert.match((await checkTicker("KO", failure)).error ?? "", /Could not check KO right now/);
});

test("only symbols without a fresh quote are requested unless refreshing", () => {
  const now = Date.parse("2026-12-17T15:00:00Z");
  const snapshot = (symbol: string, status: "fresh" | "demo", asOf: string) => ({
    symbol,
    price: 1,
    status,
    source: "Test",
    asOf,
  });
  const snapshots = {
    AAPL: snapshot("AAPL", "fresh", "2026-12-17T14:00:00Z"),
    MSFT: snapshot("MSFT", "fresh", "2026-12-10T14:00:00Z"),
    NVDA: snapshot("NVDA", "demo", "2026-12-17T14:00:00Z"),
  };
  const symbols = ["AAPL", "MSFT", "NVDA", "KO"];
  assert.deepEqual(symbolsToRequest(symbols, snapshots, false, now), ["NVDA", "KO", "MSFT"]);
  assert.deepEqual(symbolsToRequest(symbols, snapshots, true, now), ["NVDA", "KO", "MSFT", "AAPL"]);
});
