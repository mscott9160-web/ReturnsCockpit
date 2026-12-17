import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describeQuoteProblem, fetchLiveMarketData } from "./liveMarketData.ts";
import type { LivePriceSnapshot } from "./liveMarketData.ts";
import { effectiveStatus, priceLabel, summarizePrices } from "./marketData.ts";
import type { PriceSnapshot } from "./marketData.ts";
import { buildQuoteUrl } from "../supabase/functions/market-data/finnhub.ts";

const now = Date.parse("2026-09-11T12:00:00.000Z");
const live = (symbol: string, asOf: string | null = "2026-09-11T11:00:00.000Z") => ({
  symbol,
  price: 200,
  status: "fresh" as const,
  source: "Finnhub",
  asOf,
});
const missing = (symbol: string): LivePriceSnapshot => ({
  symbol,
  price: null,
  status: "unavailable",
  source: "Finnhub",
  asOf: null,
});
const demo = (symbol: string): PriceSnapshot => ({ ...live(symbol), status: "demo" });

type InvokeResult = { data: unknown; error: unknown };
const fakeClient = (invoke: (symbols: string[]) => InvokeResult) => {
  const calls: string[][] = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
    functions: {
      invoke: async (_name: string, options: { body: { symbols: string[] } }) => {
        calls.push(options.body.symbols);
        return invoke(options.body.symbols);
      },
    },
  } as unknown as SupabaseClient;
  return { client, calls };
};
const httpError = (body: string, status: number) => ({
  data: null,
  error: Object.assign(new Error("Edge Function returned a non-2xx status code"), {
    context: new Response(body, { status }),
  }),
});

test("quote URL keeps the provider API path with or without a trailing slash", () => {
  for (const base of ["https://finnhub.io/api/v1", "https://finnhub.io/api/v1/"]) {
    const url = buildQuoteUrl(base, "BRK.B", "test-key");
    assert.equal(url.origin + url.pathname, "https://finnhub.io/api/v1/quote");
    assert.equal(url.searchParams.get("symbol"), "BRK.B");
    assert.equal(url.searchParams.get("token"), "test-key");
  }
});

test("keeps valid quotes from a partial 502 response", async () => {
  const body = {
    data: [live("AAPL"), missing("ZZZZ")],
    error: "Provider returned a partial response.",
  };
  const { client } = fakeClient(() => httpError(JSON.stringify(body), 502));
  assert.deepEqual(await fetchLiveMarketData(["AAPL", "ZZZZ"], client), body);
});

test("reports the failure when an error response has no usable body", async () => {
  for (const body of ["<html>bad gateway</html>", '{"message":"nope"}']) {
    const { client } = fakeClient(() => httpError(body, 502));
    const response = await fetchLiveMarketData(["AAPL"], client);
    assert.deepEqual(response.data, []);
    assert.match(response.error ?? "", /non-2xx/);
  }
});

test("a malformed ticker does not block the other quotes", async () => {
  const { client, calls } = fakeClient((symbols) => ({
    data: { data: symbols.map((symbol) => live(symbol)), error: null },
    error: null,
  }));
  const response = await fetchLiveMarketData(["AAPL", "not a ticker"], client);
  assert.deepEqual(calls, [["AAPL"]]);
  assert.deepEqual(
    response.data.map((item) => [item.symbol, item.status]),
    [
      ["NOT A TICKER", "unavailable"],
      ["AAPL", "fresh"],
    ],
  );
});

test("splits requests at the function limit and keeps batches that succeed", async () => {
  const symbols = Array.from({ length: 30 }, (_, index) => `A${index}`);
  const { client, calls } = fakeClient((batch) =>
    batch.length === 25
      ? { data: { data: batch.map((symbol) => live(symbol)), error: null }, error: null }
      : { data: null, error: new Error("offline") },
  );
  const response = await fetchLiveMarketData(symbols, client);
  assert.deepEqual(
    calls.map((batch) => batch.length),
    [25, 5],
  );
  assert.equal(response.data.length, 25);
  assert.equal(response.error, "offline");
});

test("describes quote problems without claiming which price is in use", () => {
  assert.equal(describeQuoteProblem({ data: [live("AAPL")], error: null }), "");
  assert.match(
    describeQuoteProblem({ data: [live("AAPL"), missing("ZZZZ")], error: "partial" }),
    /^No live quote for ZZZZ\./,
  );
  assert.match(describeQuoteProblem({ data: [], error: "offline" }), /offline/);
  const limited = { ...missing("KO"), reason: "Quote limit reached. Try again in a minute." };
  assert.match(describeQuoteProblem({ data: [limited], error: null }), /Try again in a minute\./);
});

test("marks live quotes stale after 24 hours or without a usable timestamp", () => {
  assert.equal(effectiveStatus(live("AAPL", "2026-09-10T12:00:00.000Z"), now), "fresh");
  assert.equal(effectiveStatus(live("AAPL", "2026-09-10T11:59:59.000Z"), now), "stale");
  assert.equal(effectiveStatus(live("AAPL", null), now), "stale");
  assert.equal(effectiveStatus(live("AAPL", "bad"), now), "stale");
  assert.equal(effectiveStatus({ ...live("AAPL"), status: "stale" }, now), "stale");
  assert.equal(effectiveStatus(demo("AAPL"), now), "demo");
  assert.equal(effectiveStatus(undefined, now), "unavailable");
});

test("labels each price with its status and live source", () => {
  assert.equal(priceLabel(demo("AAPL"), now), "Demo price");
  assert.equal(priceLabel(undefined, now), "Price unavailable");
  assert.match(priceLabel(live("AAPL"), now), /^Finnhub, fresh, /);
  assert.match(priceLabel(live("AAPL", "2026-09-01T00:00:00Z"), now), /^Finnhub, stale, /);
});

test("summarizes only the symbols that drive portfolio value", () => {
  const prices = {
    AAPL: live("AAPL"),
    MSFT: live("MSFT", "2026-09-01T00:00:00.000Z"),
    NVDA: demo("NVDA"),
  };
  assert.equal(summarizePrices(["AAPL"], prices, now).label, "Live prices");
  assert.equal(summarizePrices(["NVDA"], prices, now).label, "Demo prices");
  assert.equal(summarizePrices([], prices, now).label, "No holdings to price");
  const mixed = summarizePrices(["AAPL", "MSFT", "NVDA", "NOPE"], prices, now);
  assert.equal(mixed.label, "Mixed prices: 1 fresh, 1 stale, 1 demo, 1 unavailable");
  assert.match(mixed.detail, /Finnhub/);
  assert.match(mixed.detail, /Demo prices are used for NVDA\./);
  assert.match(mixed.detail, /No price for NOPE/);
});
