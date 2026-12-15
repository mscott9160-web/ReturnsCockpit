# Returns Cockpit

Design brief: [agent-generated design review](.github/design/maya-design-review.md).

The chosen product name is **Returns Cockpit**, with the descriptor "Understand your portfolio with clarity." The visual direction keeps the deep navy, teal, coral, gold, and soft green-gray palette, with Georgia headings and a clean sans-serif for interface text.

Returns Cockpit is a trustworthy portfolio-understanding tool. It records manual transactions and explains portfolio value and returns using prices labeled as demo or live. It does not execute trades or make guaranteed recommendations.

## Current milestone

The app runs in two modes. Without Supabase configuration it is a local demo workspace: transactions and the watchlist persist in browser local storage, and demo data is seeded when no saved ledger exists. With Supabase configured, users sign in with email and password, and their transactions and watchlist load from and save to a personal workspace.

Transaction validation is visible and prevents recording a sale larger than the current holding, and activity supports confirmed deletion. There is intentionally no trading execution or recommendation engine.

The workspace includes Overview, Portfolio, Watchlist, and Activity navigation. Overview keeps the dashboard and educational insights; Portfolio focuses on holdings and allocation; Activity is the full transaction ledger; and Watchlist is an editable list of symbols, shown without prices. Transactions can be exported as versioned JSON and imported through a file picker. Imports are parsed and validated as a whole before replacing the ledger in the browser, with visible errors for invalid files.

## Next milestones

- Resolve the known limitations below
- Optional brokerage integrations for users who choose to connect one

## Known limitations

- **Quote URL:** the Edge Function resolves `/quote` against the host root, so it requests `https://finnhub.io/quote` and drops the `/api/v1` path. Live quotes are not expected to work until this is fixed.
- **Partial quotes:** the function returns HTTP 502 when any symbol is unavailable. The Supabase client treats that as a failure, so the app discards the valid quotes in the same response.
- **Stale and source labels:** nothing currently marks a quote `stale`, and the dashboard does not display the source name or per-symbol status.
- **Import while signed in:** importing a ledger updates only the browser copy. It is not saved to the workspace and is lost on the next load.

## Supabase backend foundation

The repository now includes a credentials-free Supabase foundation in `supabase/`. Migration `0001_initial_schema.sql` defines profiles, workspaces, workspace membership, transactions, watchlists, and watchlist items with UUID keys, timestamps, indexes, conservative constraints, and workspace-scoped Row Level Security. The app uses this schema when Supabase is configured and a user is signed in; otherwise it uses local storage only.

See [`supabase/README.md`](supabase/README.md) for Supabase CLI setup, migration commands, RLS assumptions, and secret-handling rules. The typed client foundation in `src/supabase.ts` and `src/auth.ts` reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; copy [`.env.example`](.env.example) to `.env.local` and provide only those browser-safe values when connecting a project. Missing values are supported: the client stays nullable, auth helpers return a clear configuration error, and the local demo mode remains active. Do not commit that local file or any service-role key.

## Development

```sh
npm install
npm run dev
```

The sections below document the market-data and educational-insights boundaries used by the app.

## Market data boundary

`src/marketData.ts` defines the provider-facing `PriceSnapshot` contract and the demo provider. Each snapshot includes a symbol, price, status (`demo`, `fresh`, `stale`, or `unavailable`), source attribution, and an `asOf` timestamp. Portfolio calculations accept either a numeric price map or a snapshot map, so valuation does not import UI data and providers can be substituted without changing transaction or return logic.

The demo provider in this file is deliberately local and contains no API calls or credentials. Any live provider must protect API keys outside the browser, attribute the upstream source, preserve reliable timestamps, expose stale and outage states, respect rate limits, and confirm data licensing and redistribution rights before being enabled.

### Live market-data boundary

`src/liveMarketData.ts` is the typed client boundary for the live function. It validates and normalizes symbols, requires a configured Supabase client and authenticated user, and invokes only the `market-data` Edge Function. It never calls a market-data provider from the browser. The dashboard uses it only for signed-in users; the local demo workspace never calls it.

The function returns this stable contract for every request:

```ts
type LiveMarketDataResponse = {
  data: Array<{
    symbol: string
    price: number | null
    status: 'fresh' | 'stale' | 'unavailable'
    source: string
    asOf: string | null
    reason?: string
  }>
  error: string | null
}
```

The first provider adapter is Finnhub. Set `MARKET_DATA_PROVIDER=finnhub`; the Edge Function reads `FINNHUB_API_KEY` server-side and uses `FINNHUB_API_BASE_URL` when supplied, otherwise `https://finnhub.io/api/v1`. Never put the Finnhub key in Vite or Expo environment variables.

Deploy after reviewing Finnhub's licensing, attribution, quote freshness, redistribution, and rate-limit terms. Finnhub plan limits and market-data entitlements can affect availability; a successful response is not a grant of redistribution rights:

```sh
supabase functions deploy market-data
supabase secrets set MARKET_DATA_PROVIDER=finnhub FINNHUB_API_KEY=replace-me FINNHUB_API_BASE_URL=https://finnhub.io/api/v1
```

The secret command uses a placeholder; replace `replace-me` with the real secret without committing it. The function requests one Finnhub `/quote` response per symbol, applies an eight-second timeout, maps invalid or zero quotes to `unavailable`, and keeps the other symbols in the response body.

When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured and a user is signed in, the dashboard requests one snapshot for every held symbol and watchlist symbol through `fetchLiveMarketData`. When a request succeeds, live snapshots drive portfolio calculations and the dashboard shows a live or live-plus-demo label with an as-of time. When it fails, the last successful values are kept, or demo prices if there are none, and an error is shown. Quotes load with the authenticated dashboard, and again when the session or the set of held and watched symbols changes or the user presses Refresh quotes. Required server-side secrets are `MARKET_DATA_PROVIDER`, `FINNHUB_API_KEY`, and optionally `FINNHUB_API_BASE_URL`; the browser must never receive `FINNHUB_API_KEY`.

## Educational insights boundary

`src/insights.ts` calculates deterministic observations from portfolio holdings and the current price snapshots, demo or live. Allocation is each holding's non-negative market value divided by total non-negative market value. A concentration observation is shown when one holding exceeds 35%. Return contribution observations report realized return, unrealized return, and dividends separately using the values already calculated by `src/portfolio.ts`. Empty portfolios and zero market value produce zero allocation percentages without throwing.

These observations explain recorded portfolio behavior; they are not buy or sell recommendations, personalized investment advice, or promises of profit. Returns Cockpit does not guarantee profit or predict future performance.

