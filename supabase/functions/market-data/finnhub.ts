import type { QuoteProvider, ReadSetting } from "./provider.ts";

export type FinnhubQuote = { c?: unknown; t?: unknown; dp?: unknown };

export type ParsedFinnhubQuote = {
  price: number;
  asOf: string;
  changePercent: number | null;
};

export function buildQuoteUrl(baseUrl: string, symbol: string, apiKey: string): URL {
  // A leading slash here would drop the base path (/api/v1).
  const url = new URL("quote", `${baseUrl.replace(/\/+$/, "")}/`);
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("token", apiKey);
  return url;
}

export function parseFinnhubQuote(value: unknown): ParsedFinnhubQuote | null {
  if (!value || typeof value !== "object") return null;
  const quote = value as FinnhubQuote;
  const price = typeof quote.c === "number" ? quote.c : Number(quote.c);
  const timestamp = typeof quote.t === "number" ? quote.t : Number(quote.t);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(timestamp) || timestamp <= 0)
    return null;
  const asOf = new Date(timestamp * 1000).toISOString();
  const changePercent = typeof quote.dp === "number" ? quote.dp : Number(quote.dp);
  return { price, asOf, changePercent: Number.isFinite(changePercent) ? changePercent : null };
}

export function finnhubProvider(setting: ReadSetting): QuoteProvider | null {
  const apiKey = setting("FINNHUB_API_KEY")?.trim();
  if (!apiKey) return null;
  const baseUrl = setting("FINNHUB_API_BASE_URL")?.trim() || "https://finnhub.io/api/v1";
  return {
    name: "Finnhub",
    quoteRequest: (symbol) => ({ url: buildQuoteUrl(baseUrl, symbol, apiKey) }),
    parseQuote: parseFinnhubQuote,
  };
}
