import assert from "node:assert/strict";
import test from "node:test";
import { fetchSnapshot, selectProvider } from "../supabase/functions/market-data/provider.ts";
import type { QuoteProvider } from "../supabase/functions/market-data/provider.ts";

const settings = (values: Record<string, string>) => (name: string) => values[name];

test("the provider setting chooses the source, and incomplete settings choose none", () => {
  const finnhub = { MARKET_DATA_PROVIDER: " Finnhub ", FINNHUB_API_KEY: "key" };
  const provider = selectProvider(settings(finnhub));
  assert.equal(provider?.name, "Finnhub");
  const { url } = provider!.quoteRequest("AAPL");
  assert.equal(url.href, "https://finnhub.io/api/v1/quote?symbol=AAPL&token=key");

  assert.equal(selectProvider(settings({})), null);
  assert.equal(selectProvider(settings({ MARKET_DATA_PROVIDER: "finnhub" })), null);
  assert.equal(selectProvider(settings({ ...finnhub, MARKET_DATA_PROVIDER: "other" })), null);
  assert.equal(selectProvider(settings({ ...finnhub, MARKET_DATA_PROVIDER: "toString" })), null);
});

test("any provider gets the same labels, headers, and failure handling", async () => {
  const other: QuoteProvider = {
    name: "Other",
    quoteRequest: (symbol) => ({
      url: new URL(`https://quotes.test/${symbol}`),
      headers: { "X-Key": "secret" },
    }),
    parseQuote: (body) => (body as { quote: { price: number; asOf: string } | null }).quote,
  };
  const quote = { price: 12, asOf: "2026-12-17T15:00:00.000Z" };
  const sent: RequestInit[] = [];
  const ask = (answer: () => Response | Promise<Response>) =>
    fetchSnapshot(other, "KO", async (_url, init) => {
      sent.push(init!);
      return answer();
    });

  assert.deepEqual(await ask(() => Response.json({ quote })), {
    symbol: "KO",
    ...quote,
    status: "fresh",
    source: "Other",
  });
  assert.equal((sent[0].headers as Record<string, string>)["X-Key"], "secret");

  const reasons = [
    await ask(() => Response.json({ quote: null })),
    await ask(() => new Response("", { status: 403 })),
    await ask(() => new Response("not json")),
    await ask(() => Promise.reject(new Error("failed at https://quotes.test/KO?token=secret"))),
    await ask(() => Promise.reject(new DOMException("", "TimeoutError"))),
  ].map((snapshot) => [snapshot.price, snapshot.status, snapshot.reason]);
  assert.deepEqual(reasons, [
    [null, "unavailable", "Other returned no usable quote."],
    [null, "unavailable", "Provider returned HTTP 403."],
    [null, "unavailable", "Provider request could not be completed."],
    [null, "unavailable", "Provider request could not be completed."],
    [null, "unavailable", "Provider request timed out."],
  ]);
});
