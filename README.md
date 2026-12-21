# Foliorecap

Design brief: [agent-generated design review](.github/design/maya-design-review.md).

The chosen product name is **Foliorecap** (formerly Returns Cockpit), with the descriptor "Understand your portfolio with clarity." The visual direction keeps the deep navy, teal, coral, gold, and soft green-gray palette, with Georgia headings and a clean sans-serif for interface text.

Foliorecap is a trustworthy portfolio-understanding tool. It records manual transactions and explains portfolio value and returns using prices labeled as demo, fresh, stale, or unavailable. It does not execute trades or make guaranteed recommendations.

## Documentation

- [User guide](docs/user-guide.md): how to use the app, and common questions
- [Operations guide](docs/operations.md): releases, undoing them, backups, problems, and capacity
- [Testing](docs/testing.md): what the tests cover, and what they do not
- [Backend](supabase/README.md): database, functions, and access rules
- [Policy drafts](docs/legal/README.md): privacy policy and terms, awaiting a lawyer
- [Security](SECURITY.md): reporting a problem

## Current milestone

The app runs in two modes. Without Supabase configuration it is a local demo workspace: transactions and the watchlist persist in browser local storage, and demo data is seeded when no saved ledger exists. With Supabase configured, users sign in with email and password, and their transactions and watchlist load from and save to a personal workspace. Signed-in data is not kept in local storage, and the dashboard stays closed until the workspace loads.

Transaction validation is visible and prevents recording a sale larger than the current holding, and activity supports confirmed deletion. There is intentionally no trading execution or recommendation engine.

The workspace includes Overview, Portfolio, Watchlist, and Activity navigation. Overview keeps the dashboard and educational insights; Portfolio focuses on holdings and allocation; Activity is the full transaction ledger; and Watchlist is an editable list of symbols, shown without prices. Transactions can be exported as versioned JSON and imported through a file picker. Imports are parsed and validated as a whole and the user confirms, before replacing the ledger. Invalid files are rejected with a visible error. When signed in, an import is saved to the workspace, and a failed import leaves the existing ledger in place.

## Next milestones

- Optional brokerage integrations for users who choose to connect one

## Known limitations

- **Quote provider:** the Finnhub plans listed on its pricing page are for personal use. Do not open the app to other people until a commercial license is in place.
- **Policies:** drafts of the privacy policy and terms of use are in `docs/legal/`. They need a lawyer's review and are not shown in the app yet.
- **Tickers:** the local demo accepts NVDA, AAPL, MSFT, AMZN, TSLA, GOOGL, and V. Signed-in users can add any US-listed ticker that Finnhub can price. Tickers are checked when a buy is added, but not when a file is imported.
- **Stock splits:** users must record splits themselves. Until they do, a holding shows a false loss or gain. Finding splits automatically needs a provider plan that includes them.
- **Large ledgers:** the Activity page takes about two seconds to open with 10,000 transactions.
- **Monitoring:** crash reports go to Sentry once it is configured; see Hosting. Errors that do not stop the app, such as a failed save, are shown to the user but not reported. Stack traces point to minified code until source maps are uploaded.
- **Missing prices:** a holding without a price is shown as unavailable and left out of totals.
- **Accessibility:** text is checked for contrast and a 12px minimum in the demo views and the add form. The sign-in screen and the signed-in pages are not checked automatically, and neither are hover and focus colors. Two transactions with the same type, ticker, size, and date get the same delete button name. Help links to the user guide on GitHub, so the repository must stay public. Pressing Escape in the add form discards what was typed. Nobody has used the app with a screen reader yet.
- **Older sales without enough shares:** sales are checked against the shares held on the sale date, and a buy that a later sale needs cannot be deleted. Ledgers saved before these checks existed show a warning that lists the sales to fix. Until then their returns can mislead, and an export of one is rejected on import.

## Account emails

Sign-up confirmation and password reset links return to the address the app was opened from. In the Supabase dashboard, under Authentication, URL Configuration, set the Site URL and add every address that serves the app to the redirect list, including `http://localhost:5173` for development. Otherwise the links open the wrong page.

## Passwords

New passwords need at least 10 characters. The app checks this in `src/auth.ts`. Set the same minimum in the Supabase dashboard, because only the server's setting is enforced for everyone.

## Account deletion

Signed-in users can delete their account from the bottom of any page after entering their password again. The `delete-account` Edge Function checks the password, then removes the sign-in; the database removes the profile, workspaces, transactions, and watchlists with it. The function uses the service-role key that Supabase provides to Edge Functions. Deploy it with the app, or the button reports an error.

## Supabase backend foundation

The repository now includes a credentials-free Supabase foundation in `supabase/`. Migration `0001_initial_schema.sql` defines profiles, workspaces, workspace membership, transactions, watchlists, and watchlist items with UUID keys, timestamps, indexes, conservative constraints, and workspace-scoped Row Level Security. Migration `0002_fix_workspace_policy_recursion.sql` removes a circular policy check that stops signed-in workspaces from loading, `0003_add_transaction_ledger_order.sql` keeps same-day transactions in order, `0004_add_quote_limits.sql` limits quote requests, and `0005_add_stock_splits.sql` allows stock splits. The app requires all five. The app uses this schema when Supabase is configured and a user is signed in; otherwise it uses local storage only.

See [`supabase/README.md`](supabase/README.md) for Supabase CLI setup, migration commands, RLS assumptions, and secret-handling rules. The typed client foundation in `src/supabase.ts` and `src/auth.ts` reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; copy [`.env.example`](.env.example) to `.env.local` and provide only those browser-safe values when connecting a project. Missing values are supported: the client stays nullable, auth helpers return a clear configuration error, and the local demo mode remains active. Do not commit that local file or any service-role key.

## Development

```sh
npm install
npm run dev
npm test
```

Browser tests need `npx playwright install chromium` once. `npm run test:e2e` covers the local demo. `npm run test:e2e:supabase` covers signed-in use and access between users; it needs Docker and starts a temporary local Supabase.

The sections below document the market-data and educational-insights boundaries used by the app.

## Hosting

`vercel.json` builds the app for Vercel and sets its security headers. With no `VITE_SUPABASE_*` variables, the hosted site is the local demo: demo prices, no sign-in, and data kept in the visitor's browser.

The content security policy blocks every outside connection, so adding the Supabase variables alone does not turn on sign-in. Before launch, once the quote license and policies are settled:

1. Add the Supabase project URL to `connect-src` in `vercel.json`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel for Production only. Preview sites would otherwise use real accounts.
3. Add the site address in Supabase, as described under Account emails.
4. Remove the `X-Robots-Tag` header so search engines can list the site.

Crash reports are off until `VITE_SENTRY_DSN` is set. To turn them on, set it in Vercel and add `https://*.ingest.us.sentry.io` to `connect-src`. Without the second step, the browser blocks the reports.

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

Each provider is one file beside `supabase/functions/market-data/provider.ts`, which holds the shared timeout, labels, and error handling. To add one, write a file like `finnhub.ts`, list it in `providers`, and set its name in `MARKET_DATA_PROVIDER`. A delayed feed also needs its own label in the app, because prices under 24 hours old show as fresh.

The first provider adapter is Finnhub. Set `MARKET_DATA_PROVIDER=finnhub`; the Edge Function reads `FINNHUB_API_KEY` server-side and uses `FINNHUB_API_BASE_URL` when supplied, otherwise `https://finnhub.io/api/v1`. Never put the Finnhub key in Vite or Expo environment variables.

Deploy after reviewing Finnhub's licensing, attribution, quote freshness, redistribution, and rate-limit terms. Finnhub plan limits and market-data entitlements can affect availability; a successful response is not a grant of redistribution rights:

```sh
supabase functions deploy market-data
supabase secrets set MARKET_DATA_PROVIDER=finnhub FINNHUB_API_KEY=replace-me FINNHUB_API_BASE_URL=https://finnhub.io/api/v1
```

The secret command uses a placeholder; replace `replace-me` with the real secret without committing it. The function requests one Finnhub `/quote` response per symbol, applies an eight-second timeout, maps invalid or zero quotes to `unavailable`, and keeps the other symbols in the response body.

When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured and a user is signed in, the dashboard requests one snapshot for every held symbol and watchlist symbol through `fetchLiveMarketData`. Live snapshots drive portfolio calculations, and each holding shows its price status, with source and quote time for live prices. A live quote is labeled stale once its timestamp is more than 24 hours old, which includes weekends and market holidays. When a symbol or a whole request fails, the last live value is kept, or the demo price if there is none, and an error is shown. Quotes load once the workspace has loaded. When the held and watched symbols change, only symbols without a fresh quote are requested. Refresh quotes requests all of them and is limited to once a minute. The function checks that the caller is a signed-in user, so the public key alone cannot request quotes. Each user can request up to 30 tickers a minute, and all users together up to 55, which stays under Finnhub's limit of 60. Tickers over the limit are reported as not updated and go first on the next refresh. The limits are set in migration `0004`; change them with a new migration if the provider plan changes. Required server-side secrets are `MARKET_DATA_PROVIDER`, `FINNHUB_API_KEY`, and optionally `FINNHUB_API_BASE_URL`; the browser must never receive `FINNHUB_API_KEY`.

## Educational insights boundary

`src/insights.ts` calculates deterministic observations from portfolio holdings and the current price snapshots, demo or live. Allocation is each holding's non-negative market value divided by total non-negative market value. A concentration observation is shown when one holding exceeds 35%. Return contribution observations report realized return, unrealized return, and dividends separately using the values already calculated by `src/portfolio.ts`. Empty portfolios and zero market value produce zero allocation percentages without throwing.

These observations explain recorded portfolio behavior; they are not buy or sell recommendations, personalized investment advice, or promises of profit. Foliorecap does not guarantee profit or predict future performance.

