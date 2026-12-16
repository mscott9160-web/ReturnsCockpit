import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "./supabase.ts";

export type LivePriceStatus = "fresh" | "stale" | "unavailable";
export type LivePriceSnapshot = {
  symbol: string;
  price: number | null;
  status: LivePriceStatus;
  source: string;
  asOf: string | null;
  reason?: string;
};
export type LiveMarketDataResponse = { data: LivePriceSnapshot[]; error: string | null };

// Matches MAX_SYMBOLS in supabase/functions/market-data/index.ts.
const maxSymbolsPerRequest = 25;
const symbolPattern = /^[A-Z][A-Z0-9.-]{0,9}$/;

export function normalizeLiveSymbols(symbols: unknown): string[] {
  if (!Array.isArray(symbols)) throw new Error("Symbols must be an array.");
  const normalized = symbols.map((symbol) =>
    typeof symbol === "string" ? symbol.trim().toUpperCase() : "",
  );
  if (normalized.length === 0 || normalized.some((symbol) => !symbolPattern.test(symbol)))
    throw new Error("Each symbol must be a valid uppercase US-style ticker.");
  return [...new Set(normalized)];
}

export function normalizeLiveResponse(value: unknown): LiveMarketDataResponse {
  if (!value || typeof value !== "object")
    return { data: [], error: "Live market-data response was invalid." };
  const response = value as { data?: unknown; error?: unknown };
  const data = Array.isArray(response.data)
    ? response.data.filter((item): item is LivePriceSnapshot =>
        Boolean(
          item &&
          typeof item === "object" &&
          typeof (item as LivePriceSnapshot).symbol === "string",
        ),
      )
    : [];
  return { data, error: typeof response.error === "string" ? response.error : null };
}

const result = (data: LiveMarketDataResponse["data"], message: string): LiveMarketDataResponse => ({
  data,
  error: message,
});

async function requestQuotes(
  client: SupabaseClient,
  symbols: string[],
): Promise<LiveMarketDataResponse> {
  const response = await client.functions.invoke("market-data", { body: { symbols } });
  if (!response.error) return normalizeLiveResponse(response.data);
  // Partial results arrive as HTTP 502, so the usable quotes are in the error's response body.
  const context: unknown = response.error.context;
  if (context instanceof Response) {
    const body = normalizeLiveResponse(await context.json().catch(() => null));
    if (body.data.length > 0) return body;
  }
  return result([], response.error.message);
}

export function describeQuoteProblem(response: LiveMarketDataResponse): string {
  const missing = response.data
    .filter((snapshot) => snapshot.status === "unavailable" || snapshot.price === null)
    .map((snapshot) => snapshot.symbol);
  const kept = "Previous or demo prices are kept where available and labeled.";
  if (missing.length > 0) return `No live quote for ${missing.join(", ")}. ${kept}`;
  return response.error
    ? `Live prices could not be updated (${response.error.replace(/\.$/, "")}). ${kept}`
    : "";
}

export async function fetchLiveMarketData(
  symbols: string[],
  client: SupabaseClient | null = supabase,
): Promise<LiveMarketDataResponse> {
  const normalized = [...new Set(symbols.map((symbol) => symbol.trim().toUpperCase()))];
  const valid = normalized.filter((symbol) => symbolPattern.test(symbol));
  const malformed = normalized
    .filter((symbol) => !symbolPattern.test(symbol))
    .map((symbol): LivePriceSnapshot => ({
      symbol,
      price: null,
      status: "unavailable",
      source: "Returns Cockpit",
      asOf: null,
      reason: "Not a valid US-style ticker.",
    }));
  if (valid.length === 0) return result(malformed, "There are no valid tickers to request.");
  if (!client)
    return result(
      [],
      "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.",
    );
  const user = await client.auth.getUser();
  if (user.error) return result([], user.error.message);
  if (!user.data.user) return result([], "You must be authenticated to access live market data.");
  const batches: string[][] = [];
  for (let start = 0; start < valid.length; start += maxSymbolsPerRequest)
    batches.push(valid.slice(start, start + maxSymbolsPerRequest));
  const responses = await Promise.all(batches.map((batch) => requestQuotes(client, batch)));
  return {
    data: [...malformed, ...responses.flatMap((response) => response.data)],
    error: responses.find((response) => response.error)?.error ?? null,
  };
}
