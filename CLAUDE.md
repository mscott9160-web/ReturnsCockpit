# Foliorecap

Formerly Returns Cockpit. The repository, hosted projects, browser storage keys, and `Cockpit` component keep the old name.

Portfolio-understanding web app: users record manual transactions (buy, sell, dividend, fee, deposit, withdrawal) and the app explains portfolio value and returns.

## Product non-negotiables

- No trade execution, personalized advice, predictions, or implied guaranteed returns, in code or copy.
- Demo and live prices must never be confusable. Label status, source, and as-of time.
- Never use color as the only signal for gain, loss, stale, or demo. Pair it with text or symbols.

## Stack

React 19, TypeScript, Vite 8; Supabase (Auth, Postgres with workspace-scoped RLS, one Edge Function calling Finnhub); oxlint; Prettier (100 columns); Node 22.

## Commands

```sh
npm run lint
npm run format:check   # npm run format to fix; run it before committing
npm test
npm run build          # tsc -b && vite build
npm run test:e2e           # browser tests, local demo
npm run test:e2e:supabase  # signed-in and access tests; needs Docker
npm run test:volume        # many users at once; needs Docker
```

Unit tests use Node's built-in runner with `--experimental-strip-types`, not Vitest. In practice:

- Use `node:test` and `node:assert/strict`. Test files are `src/*.test.ts`; nested folders are not picked up.
- Modules reached by tests need explicit `.ts` extensions on runtime imports. Type-only imports are erased.
- No JSX, DOM, or Vite env in tests. Put testable logic in plain `.ts` modules, not in components.

Browser and access tests are Playwright specs in `e2e/`. Run `npx playwright install chromium` once first. The Supabase set starts a temporary local stack, removes it afterwards, and refuses any non-local URL.

## Code map

- `src/App.tsx`: session gate. Shows the sign-in screen or `Cockpit`, keyed by user id.
- `src/Cockpit.tsx`: workspace state, loading, saving, and page layout.
- `src/useLiveQuotes.ts`: quote requests, errors, and refresh cooldown.
- `src/components/`: the four views, dialogs, and sign-in screen. Views get data and callbacks as props.
- `src/format.ts`, `src/demoData.ts`: display formatting and the demo ledger.
- `src/portfolio.ts`: pure calculations, validation, and ledger parse/serialize.
- `src/insights.ts`: deterministic educational observations.
- `src/marketData.ts`: `PriceSnapshot` contract, demo provider, live-over-demo merge.
- `src/liveMarketData.ts`: client boundary to the Edge Function.
- `src/workspaceData.ts`: Supabase persistence; returns `{ data, error }`.
- `src/supabase.ts`, `src/auth.ts`: nullable client; the app works unconfigured as a local demo.
- `supabase/migrations/`: schema with RLS.
- `supabase/functions/market-data/provider.ts`: shared quote handling and the list of providers, one file each (`finnhub.ts`).
- `supabase/functions/market-data/`, `supabase/functions/delete-account/`: quote and account deletion functions. Both check the caller with the auth server.

## Documentation

Update the matching document in the same commit as the change:

- What users see or do, or how returns are calculated: `docs/user-guide.md`
- Releases, hosting, limits, backups, or new failure messages: `docs/operations.md`
- New tests or known gaps: `docs/testing.md`
- What is stored or sent, or a new outside service: `docs/legal/privacy-policy.md`
- Schema, access rules, or functions: `supabase/README.md`
- Known limitations and setup: `README.md`

## Design rules

Authority: `.github/design/maya-design-review.md` (palette, required states, definition of done) and `.github/agents/maya-product-design-lead.agent.md`. Maya is an AI agent persona, not a person; keep that labeling.

- Navy for structure, teal for positive/active/fresh, coral for primary actions and labeled negatives, gold for attention, gray for stale/unavailable.
- Georgia headings, sans-serif interface text. Tokens live in `src/index.css`.
- Dialogs need initial focus, Escape, and focus restoration. Destructive actions explain consequences.

## Guardrails

- Never print, read into context, or commit secrets: `.env*` files (except `.env.example`), `FINNHUB_API_KEY`, service-role keys, database passwords. Only the publishable anon key belongs in the browser, and never in committed files.
- Ask before `supabase db push`, `supabase db reset --linked`, `supabase functions deploy`, `supabase secrets set`, or any SQL against a hosted project. Local-only commands are fine.
- Ask before live Finnhub calls or provider-contract changes. README licensing, attribution, and redistribution rules apply.
- Work on a branch. Ask before pushing, opening PRs, or committing to master. Small conventional commits (`feat:`, `fix:`, `docs:`, `style:`).

## Current status / next steps

Auth, workspace persistence, and live quote states are connected. Known defects are listed under "Known limitations" in `README.md`; update both when one is fixed.

Candidate next slices: design-state gaps.
