# Using Foliorecap

Foliorecap explains the value and returns of a portfolio from the transactions you record. It does not place trades, connect to a brokerage, predict prices, or give advice.

## Getting started

1. Create an account with your email and a password of at least 10 characters. You must be 18 or older and live in the United States.
2. If you receive a confirmation email, open its link.
3. Choose **Add transaction** and record your first buy.

Without an account, the site is a demo. Its prices are made up and labeled **Demo price**, and what you enter stays in that browser.

## Recording transactions

| Type | What to enter |
| --- | --- |
| Buy, sell | Ticker, date, shares, price per share, and any fees |
| Stock split | Ticker, date the split took effect, and both numbers from the ratio |
| Dividend | Amount received |
| Fee | Amount paid, for a fee that is not part of a trade |
| Deposit, withdrawal | Amount. These do not change your returns |

- You can add any US-listed ticker that the price provider covers.
- You cannot sell more shares than you held on that date.
- To correct a transaction, delete it on the **Activity** page and add it again.
- A buy or split cannot be deleted while a later sale needs its shares. Note the sale's details, delete it, correct the buy or split, then add the sale again.
- To close a form without saving, choose **Close** or **Cancel**, or press Escape. Clicking outside a form does not close it, so a stray click does not lose what you typed. Escape does discard it.

### Stock splits

The app does not find splits for you. Until you record one, the holding shows a loss that did not happen. After a 10-for-1 split, for example, it looks like a 90% loss.

- Use the first day the stock traded at its new price, often called the effective date or ex-date.
- Enter the ratio, not the number of shares you own or received. For a 10-for-1 split, enter 10 and 1. For a 1-for-10 reverse split, enter 1 and 10.
- Before you save, compare the share count shown with your brokerage's. If your brokerage paid cash for part of a share, it shows only the whole shares. If the app says the split would change nothing, check the ticker and date.
- Your share count and average cost change. Your total cost and returns do not.
- The split applies before any trades you recorded for the same day.
- Enter your trades as they happened at the time. Some brokerages rewrite old trades with the new share counts. If yours did, do not record the split, or it will be counted twice.
- If your brokerage paid cash for part of a share, record that as a sale.
- Right after a split, the value can look wrong until a new price arrives. Check the time shown beside the price.
- In the demo, the made-up prices do not change after a split, so the value jumps.

## How returns are calculated

- **Average cost:** what you paid for your shares, including buy fees, divided by the number of shares.
- **Unrealized return:** the current value of shares you still hold, minus their average cost.
- **Realized return:** what you received from sales, minus the average cost of the shares sold and the sale fees.
- **Total return:** realized, plus unrealized, plus dividends, minus separate fees.

These figures are not tax figures. Your brokerage may use another method, such as first in, first out.

## What the price labels mean

| Label | Meaning |
| --- | --- |
| Fresh | The last trade was within 24 hours |
| Stale | The last trade was more than 24 hours ago. This is normal after a weekend or holiday |
| Demo price | A made-up price, not a market price |
| Price unavailable | No price was found. The holding is left out of the totals, and a note says so |

**Refresh quotes** can be used once a minute.

## Saving a copy

**Export JSON** on the Activity page downloads your transactions. Your watchlist is not included. **Import JSON** replaces your whole ledger with the file, so export first if you want to keep a copy. If a row has an unknown type, an impossible date, or a sale of more shares than you held, the whole file is refused and the message says which row.

## Questions

**Where is this guide in the app?** Choose **Help** at the top of any page, or under the sign-in form. It opens in a new tab.

**Why does it say "Quote limit reached"?** Prices are shared between everyone using the app. Wait a minute and refresh. Tickers without a price are updated first.

**Why does it say "Returns may be misleading"?** Your records show more shares sold than owned. Add the missing buy or stock split, or delete the sale if it is wrong.

**Why does a holding show a large loss overnight?** The stock may have split. Check your brokerage, then record the split. See Stock splits above.

**I forgot my password.** Choose **Forgot your password?** on the sign-in page and open the link in the email.

**How do I delete my account?** Choose **Delete account** at the bottom of any page. This permanently removes your transactions and watchlist. Export first if you want a copy.

**Who can see my transactions?** Other users cannot. The privacy policy will explain how data is stored once it is published.

**What does "Something went wrong" mean?** The app hit an error. Nothing you saved is changed. Reload the page. In the demo, if it keeps happening, you can clear the demo data saved in that browser.

**How do I get help?** [Support email: to be decided before launch]
