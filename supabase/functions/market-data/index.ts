type MarketDataResponse = { data: PriceSnapshot[]; error: string | null };

import { signedInUserId, takeQuoteAllowance } from "./access.ts";
import { fetchSnapshot, selectProvider, unavailable } from "./provider.ts";
import type { PriceSnapshot } from "./provider.ts";

const MAX_SYMBOLS = 25;
const symbolPattern = /^[A-Z][A-Z0-9.-]{0,9}$/;
const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/json",
};

const jsonResponse = (body: MarketDataResponse, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

export function normalizeSymbols(value: unknown): { symbols: string[]; error: string | null } {
  if (!Array.isArray(value) || value.length === 0)
    return { symbols: [], error: "symbols must be a non-empty array." };
  if (value.length > MAX_SYMBOLS)
    return { symbols: [], error: `symbols must contain no more than ${MAX_SYMBOLS} tickers.` };
  const symbols = value.map((symbol) =>
    typeof symbol === "string" ? symbol.trim().toUpperCase() : "",
  );
  if (symbols.some((symbol) => !symbolPattern.test(symbol)))
    return { symbols: [], error: "Each symbol must be a valid uppercase US-style ticker." };
  return { symbols: [...new Set(symbols)], error: null };
}

const handler = async (request: Request): Promise<Response> => {
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST")
    return jsonResponse({ data: [], error: "Only POST is supported." }, 405);

  const userId = await signedInUserId(
    request.headers.get("Authorization"),
    Deno.env.get("SUPABASE_URL"),
    Deno.env.get("SUPABASE_ANON_KEY"),
  );
  if (!userId) return jsonResponse({ data: [], error: "Sign in to load live quotes." }, 401);

  const provider = selectProvider((name) => Deno.env.get(name));
  if (!provider)
    return jsonResponse({ data: [], error: "The market-data provider is not configured." }, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ data: [], error: "Request body must be valid JSON." }, 400);
  }
  const input = normalizeSymbols(
    body && typeof body === "object" ? (body as { symbols?: unknown }).symbols : undefined,
  );
  if (input.error) return jsonResponse({ data: [], error: input.error }, 400);

  const granted = await takeQuoteAllowance(
    userId,
    input.symbols.length,
    Deno.env.get("SUPABASE_URL"),
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  );
  if (granted === null)
    return jsonResponse({ data: [], error: "The quote limit could not be checked." }, 503);

  const snapshots = await Promise.all(
    input.symbols.map((symbol, index) =>
      index < granted
        ? fetchSnapshot(provider, symbol)
        : unavailable(symbol, provider.name, "Quote limit reached. Try again in a minute."),
    ),
  );
  const missing = snapshots.some((snapshot) => snapshot.status === "unavailable");
  return jsonResponse(
    { data: snapshots, error: missing ? "Provider returned a partial response." : null },
    missing ? 502 : 200,
  );
};

Deno.serve(handler);
