# Privacy policy

> **Draft for legal review. Not in force.**

Effective date: [date]

Foliorecap is operated by [legal name] ("we"), [address]. Contact: [email].

The app is offered only in the United States.

## What we collect

**You give us:**

- your email address and password. Our sign-in provider stores the password in hashed form, and we cannot read it
- your confirmation that you are 18 or older and live in the United States, with the time you gave it. The time comes from your own device's clock. We do not check your age or country
- the transactions you enter or import: type, ticker, date, shares, price, amount, fees, and stock split ratio
- the tickers on your watchlist

**Created by the app:** a workspace that holds your transactions and watchlist, with its name and your role in it; for each transaction, which account added it, when, and in what order; the time each watchlist ticker was added; and, for about a minute after each price request, a record of your account and how many tickers you asked for, used to keep requests within the provider's limits.

**Collected automatically:** our service providers may log technical details such as your IP address, browser type, and request times, to run and protect the service.

We do not ask for brokerage logins, bank details, or government identification. The app does not connect to your brokerage.

## How we use it

We use this information to sign you in, save your ledger and watchlist, show your portfolio value and returns, send account emails, and keep the service secure. We do not use it for advertising, and we do not sell it.

## Who processes it

- **Supabase** provides sign-in, the database, and server functions. Region: [region].
- **[Quote provider, currently Finnhub]** receives the tickers we need prices for. Our server makes these requests, and they do not include your name, email, share counts, or transactions.
- **[Host]** serves the website.
- **[Email service]** sends confirmation and password reset emails.
- **Sentry** receives a report when the app stops with an error. Reports are switched off today and start only when we turn them on. [Lawyer: confirm this line can stay while reports are off.] A report holds the kind of error, where in the code it happened, the page address without anything after `?` or `#`, the time, and details Sentry adds about the browser, operating system, and device. Before sending, the app removes email addresses, numbers, all-capital ticker-like words, and identifiers from the error message. It does not clean the other details: the page path, code locations, browser, device, and time. Reports do not include your name, email, transactions, or what you clicked. [Lawyer: Sentry may still see the IP address the report comes from. Confirm the wording once its IP setting is chosen.]

**Help** opens the user guide on GitHub, a separate site with its own privacy policy. The app sends it nothing about you; GitHub sees your visit as it would any other.

We may also disclose information when the law requires it. [Lawyer: add business transfers and international transfers if they apply.]

## Browser storage

The app uses your browser's local storage to keep you signed in. What it keeps there includes your email address and sign-in tokens, and is removed when you sign out successfully. It stays if you only close the browser. Without an account, the demo keeps its transactions and watchlist only in your browser. The app does not use advertising or analytics cookies.

## Keeping and deleting your information

We keep your account information until you delete it. You can delete individual transactions and watchlist tickers at any time.

**Delete account**, at the bottom of each page when you are signed in, permanently removes your sign-in, transactions, and watchlist from the live database. To confirm it is you, the app sends the password you type, with your account's email, to our sign-in provider before deleting anything. Copies may remain in backups and logs for up to [period].

## Your choices

You can download your transactions from the Activity page with **Export JSON**. The download holds your transactions only, not your email address or watchlist. To ask for those, or to ask for access, correction, or deletion, or to raise a concern, contact [email]. Depending on where you live, you may have further rights. [Lawyer: add state privacy rights, such as California's.]

## Security

Data is encrypted in transit. Access rules in the database limit each workspace to its members. No service can promise perfect security.

## Children

The app is not intended for anyone under 18.

## Changes

We will post changes here and update the effective date. [Lawyer: say how users are told about important changes.]
