# Operations guide

How to release, undo a release, back up data, and respond to problems. Commands that name a project change the live service.

## What runs where

| Part | Where | Updated by |
| --- | --- | --- |
| Website | Vercel project `returns-cockpit` | Automatically, on every merge to `master` |
| Accounts and database | Supabase | `supabase db push`, by hand |
| `market-data`, `delete-account` functions | Supabase | `supabase functions deploy`, by hand |
| Prices | Finnhub | Nothing to update |

The public website is still the local demo. [Hosting](../README.md#hosting) lists the steps that turn on sign-in.

## Releasing

1. Merge the pull request once CI passes. The website updates by itself.
2. If `supabase/migrations/` changed, preview and then apply it. Check that the output names the right project:

   ```sh
   npx supabase db push --remote=PROJECT_REF --dry-run
   npx supabase db push --remote=PROJECT_REF
   ```

3. If `supabase/functions/` changed, deploy that function:

   ```sh
   npx supabase functions deploy market-data --project-ref PROJECT_REF --use-api
   ```

4. Sign in, press **Refresh quotes**, and check that prices load.

A merge updates the website before the database and functions. If the new website needs a database change, apply that change first, and keep it compatible with the website that is still live.

## Undoing a release

- **Website:** in Vercel, open Deployments, choose the last good one, and roll back to it. Then revert the pull request, so the next merge does not bring the problem back.
- **Function:** check out the last good commit and deploy the function from there.
- **Database:** do not edit or remove an applied migration. Write a new one that corrects it. Restore a backup only if data was lost, because everything saved since the backup is lost too.

## Backups

On Supabase's Free plan there are no automatic backups, and a project with little activity for a week is paused. Pro keeps daily backups for 7 days. Use a paid plan before real users sign up.

To make a copy by hand, for example before a risky migration:

```sh
npx supabase db dump --remote=PROJECT_REF --file schema.sql
npx supabase db dump --remote=PROJECT_REF --data-only --file data.sql
```

These files hold users' financial records and account details. Keep them encrypted, outside this repository, and delete them when they are no longer needed.

**Not yet tested:** restoring a backup. Practice it on a spare project before launch, and record here how long it took.

## When something goes wrong

| Problem | Check | Action |
| --- | --- | --- |
| Website does not load | Vercel deployments and status page | Roll back |
| Nobody can sign in or load data | Supabase project status. It may be paused | Resume the project |
| Confirmation or reset emails do not arrive | Supabase Auth logs and the email service | Supabase's built-in email is for testing only. Use your own email service |
| Links in emails open the wrong page | Supabase, Authentication, URL Configuration | Correct the Site URL and redirect list |
| No live prices for anyone | `market-data` logs in Supabase, then the provider's status | Old prices stay visible and labeled. Check the provider key and plan |
| "Could not save transaction" for a stock split only | That migration `0005` is applied | Apply it |
| "The quote limit could not be checked" | That migration `0004` is applied | Apply it |
| "Quote limit reached" often | Number of active users | Get a larger provider plan, then raise the limits |
| A key was exposed | Where it was used | Replace it at the provider, then run `supabase secrets set` |
| Someone saw another user's data | Supabase logs | Take sign-in offline, keep the logs, and contact the lawyer about notifying users |

If the app fails while drawing a page, users see "Something went wrong" with a reload button instead of a blank page. The error is also sent to Sentry, once `VITE_SENTRY_DSN` is set (see [Hosting](../README.md#hosting)).

`src/errorReporting.ts` decides what a report contains. Before sending, it removes email addresses, numbers, ticker-like words, identifiers, and anything after `?` or `#` in addresses. Click trails, sessions, tracing, and screen recording are off. Errors that do not stop the app, such as a failed save, are not reported. Keep these settings when upgrading the SDK, and check what is sent with the test in `src/errorReporting.test.ts`.

In the Sentry project settings, under Security & Privacy, turn on the data scrubber and **Prevent Storing of IP Addresses**.

## Capacity

**Prices are the first limit.** The function allows 30 tickers a minute for each user and 55 for everyone together, because Finnhub's free plan allows 60 requests a minute and each ticker uses one. Both numbers are in migration `0004`. After moving to a larger plan, change them with a new migration and leave some room below the provider's limit.

Measured on a development computer on 2026-12-17. The hosted project was not measured and will differ.

| Test | Result |
| --- | --- |
| 50 users each importing 1,000 transactions at once | No failures, 95% within 1.3 seconds |
| 50 users each loading 1,000 transactions at once | No failures, 95% within 0.4 seconds |
| 50 users asking for 10 prices each at once | Exactly 55 of 500 allowed |
| Opening the Activity page with 1,000 transactions | 0.3 seconds |
| Opening the Activity page with 10,000 transactions | 1.9 seconds |

Run the first three again with `npm run test:volume`, which needs Docker.
