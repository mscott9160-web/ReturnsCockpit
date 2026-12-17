import { finnhubProvider } from "./finnhub.ts";

export type Quote = { price: number; asOf: string };
export type ReadSetting = (name: string) => string | undefined;

// One price source. To add another, write a file like finnhub.ts and list it in `providers`.
export type QuoteProvider = {
  // Shown to users beside each price.
  name: string;
  // Builds the request for one ticker.
  quoteRequest: (symbol: string) => { url: URL; headers?: Record<string, string> };
  // Returns null when the response holds no usable price.
  parseQuote: (body: unknown) => Quote | null;
};

export type PriceSnapshot = {
  symbol: string;
  price: number | null;
  status: "fresh" | "stale" | "unavailable";
  source: string;
  asOf: string | null;
  reason?: string;
};

// Keyed by the MARKET_DATA_PROVIDER setting. Each returns null when its own settings are missing.
const providers: Record<string, (setting: ReadSetting) => QuoteProvider | null> = {
  finnhub: finnhubProvider,
};

export function selectProvider(setting: ReadSetting): QuoteProvider | null {
  const name = setting("MARKET_DATA_PROVIDER")?.trim().toLowerCase() ?? "";
  return Object.hasOwn(providers, name) ? providers[name](setting) : null;
}

export const unavailable = (symbol: string, source: string, reason: string): PriceSnapshot => ({
  symbol,
  price: null,
  status: "unavailable",
  source,
  asOf: null,
  reason,
});

// Never throws. src/liveMarketData.ts reads the "no usable quote" and "HTTP 403" reasons.
export async function fetchSnapshot(
  provider: QuoteProvider,
  symbol: string,
  request: typeof fetch = fetch,
): Promise<PriceSnapshot> {
  const failed = (reason: string) => unavailable(symbol, provider.name, reason);
  try {
    const { url, headers } = provider.quoteRequest(symbol);
    const response = await request(url, {
      headers: { Accept: "application/json", ...headers },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return failed(`Provider returned HTTP ${response.status}.`);
    const quote = provider.parseQuote(await response.json());
    return quote
      ? { symbol, price: quote.price, status: "fresh", source: provider.name, asOf: quote.asOf }
      : failed(`${provider.name} returned no usable quote.`);
  } catch (error) {
    return failed(
      error instanceof DOMException && error.name === "TimeoutError"
        ? "Provider request timed out."
        : "Provider request could not be completed.",
    );
  }
}
