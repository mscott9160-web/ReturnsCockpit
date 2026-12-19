# Supabase backend foundation

This directory contains the initial database foundation for Foliorecap. The web app uses it when Supabase is configured and a user is signed in; otherwise the app runs as a local demo backed by localStorage. The schema is also suitable for a future Expo client.

## Data-layer contract

`src/workspaceData.ts` is the integration seam between the app and this schema. It uses the existing nullable Supabase client and authenticated user to find or create a personal workspace, load transactions, replace a validated transaction ledger, load the default watchlist, and add or remove its symbols. It returns `{ data, error }` results and gives explicit errors when Supabase is unconfigured or no user is authenticated; callers must not report a remote save when `error` is present.

Database transaction IDs are UUIDs, while the current `Transaction` type uses numeric IDs. The adapter maps UUIDs to stable numeric IDs for the current app shape and omits the local ID when inserting. Transaction replacement validates the complete input with the existing portfolio parser before deleting anything. The current migration does not expose a SQL transaction/RPC, so replacement inserts the new ledger before deleting the old one. If the delete fails, the new rows are removed again; if that also fails, both ledgers remain and the error says so. No failure removes the existing ledger without saving the new one.

Authenticated app state loads through this module, and adding or deleting a transaction or changing the watchlist saves through it. Importing a ledger calls `replaceWorkspaceTransactions`. Signed-in data is held in memory only; localStorage is used by the local demo workspace.

## Setup

1. Create a Supabase project.
2. Install the Supabase CLI and authenticate it locally.
3. Link this repository to the project:

   ```sh
   supabase link --project-ref YOUR_PROJECT_REF
   ```

4. Apply the migrations before running the app against the project. All are required: without `0002`, Postgres rejects workspace queries with an infinite-recursion policy error, without `0003`, loading transactions fails because `ledger_order` is missing, without `0004`, the quote function refuses every request, and without `0005`, stock splits cannot be saved. Apply `0004` before deploying that function:

   ```sh
   supabase db push
   ```

   For local development, start the local stack with `supabase start`, then use `supabase db reset` to apply all migrations.

5. Copy `.env.example` to `.env.local` and fill in the project URL and browser-safe anon key:

   ```sh
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```

   The Vite client foundation in `src/supabase.ts` is credential-optional. When either value is absent, `isSupabaseConfigured` is `false`, auth helpers return a clear configuration error, and the local demo mode remains active. These variables must contain only the publishable anon key, never a service-role key.

## Live market-data function

`functions/market-data/index.ts` is the server-side provider boundary. It accepts `POST { "symbols": ["AAPL", "MSFT"] }`, handles CORS and `OPTIONS`, validates non-empty US-style tickers, and caps each request at 25 symbols. Provider credentials are read only from Supabase Edge Function secrets; they are never sent to the browser or Expo client.

The first provider adapter is Finnhub. Deploy it only after reviewing Finnhub account requirements, licensing, attribution, rate limits, freshness, and redistribution terms:

```sh
supabase functions deploy market-data
supabase secrets set MARKET_DATA_PROVIDER=finnhub FINNHUB_API_KEY=replace-me FINNHUB_API_BASE_URL=https://finnhub.io/api/v1
supabase secrets list
```

`FINNHUB_API_KEY` is required and must remain in Supabase Edge Function secrets. `FINNHUB_API_BASE_URL` is optional and defaults to `https://finnhub.io/api/v1`; `MARKET_DATA_PROVIDER` must be `finnhub`. Replace the `replace-me` placeholder locally and never commit the credential or put it in browser or Expo environment variables.

The function calls Finnhub `/quote?symbol=...&token=...` once per symbol with an eight-second timeout. It maps valid `c` and `t` fields to a `fresh` snapshot sourced as `Finnhub`, and maps missing, zero, malformed, HTTP-error, or timed-out quotes to `unavailable` while preserving other symbols. Finnhub plan rate limits and market-data licensing or redistribution restrictions still apply; confirm that the intended display use is permitted.

### Stable response contract

Successful and partial responses use `{ data: PriceSnapshot[], error: string | null }`. Each `PriceSnapshot` contains `symbol`, `price` (`number` or `null`), `status` (`fresh`, `stale`, or `unavailable`), `source`, and `asOf` (`string` or `null`), with an optional `reason` for unavailable data. Configuration and input failures return `503` and `400`, and methods other than `POST` and `OPTIONS` return `405`. If any symbol is unavailable, including after an upstream error or timeout, the function returns `502` with every entry preserved in `data`. The browser client reads `data` from a `502` so valid quotes are kept. The function itself never returns `stale`; the browser derives it from `asOf`.

The browser boundary in `src/liveMarketData.ts` requires Supabase configuration and an authenticated user before invoking the function. It does not call a provider directly. The dashboard calls it for signed-in users; the local demo workspace uses demo prices only.

## Schema and RLS assumptions

- `profiles` is keyed to `auth.users`; profile rows are private to the signed-in user.
- A workspace owner should create the initial `workspace_members` row for themselves after creating a workspace. The owner is also recognized through `workspaces.owner_id` for workspace and membership rows, but transactions and watchlists require the membership row.
- Members can read and write workspace transactions and watchlists. Workspace owners alone can update or delete a workspace and manage membership rows.
- The policies assume requests use Supabase Auth and `auth.uid()` is populated. Service-role operations bypass RLS and must remain server-side.
- A `split` row gives `shares` new shares for every `amount` old ones. Its price and fees are zero.
- Amounts and prices use PostgreSQL `numeric`; transaction currency defaults to `USD` but remains explicit for future multi-currency support.

## Secrets

Never commit service-role keys, database passwords, `.env.local` files, or other credentials. The service-role key bypasses Row Level Security and must never be exposed to a browser or shipped in an Expo client.