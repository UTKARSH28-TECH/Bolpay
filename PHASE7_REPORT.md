# BolPay — Phase 7: Transactions and BolPay Recall

Related: [TRANSACTIONS_TEST.md](TRANSACTIONS_TEST.md), [API.md](API.md), [DATABASE.md](DATABASE.md), [PHASE6_REPORT.md](PHASE6_REPORT.md)

**No real refund, UPI app, printer, camera or microphone has been tested.**

## Delivered
- **Transactions** (`/transactions`): every sale with number, time, amount, discount, payment (or split), status; search by receipt number, amount and date; filters by method and status; 20 per page. All filtering and paging happen on the server.
- **BolPay Recall** (`/recall`): the same page and API cut down to receipt number, amount, day and the latest 10 bills, with the number box ready for typing.
- **Sale details** (`/transactions/:id`): items, prices, discount, payments, status, stock records, receipt reprint.
- **Full sale reversal** and **refund records**.

## Reversal

Owner only, reason required, one MongoDB transaction (`server/services/reversal.js`):

1. Read the sale; it must be `completed`.
2. Read the stock records written when it was sold.
3. Add each quantity back, converting if the product's unit has since changed (kg ↔ g, L ↔ ml, dozen ↔ piece).
4. Write `sale_reversal` movements linked to the sale and the reversal.
5. Mark the sale `reversed` with who, when and why.

Any failure changes nothing. The status change can match once only, so a sale cannot be reversed or restocked twice, also under simultaneous requests. Repeating the same request returns the first answer. Items, totals and payments of the original sale are never edited or deleted.

| Case | Behaviour |
|---|---|
| Sale from before checkout (no status) | Cannot be reversed: it never deducted stock |
| Product since deleted or made inactive | Stock still goes back |
| Unit changed to one that cannot be converted | Whole reversal refused, with the product named |

## Refunds

**Reversing does not refund.** Refunds are entered separately on a reversed sale: cash, UPI or card, amount, optional reference, recorded as who and when. One atomic write ensures they never exceed the amount paid, also when entered at the same time. The method need not match how the sale was paid. Nothing is sent or checked with a bank.

## Effects elsewhere
- Today's analytics and the dashboard figures **leave out reversed sales**. A sale reversed later drops out of the day it was made.
- Recent transactions and receipts show that a sale was reversed.

## Test results (27 Nov 2026)

| Check | Result |
|---|---|
| Server tests, real MongoDB replica set | 163 passed |
| Client logic tests | 93 passed |
| Client screen tests | 163 passed |
| Type check, production build | passed |
| `npm audit`, client and server | no known vulnerabilities |
| The 13 historical sales, compared with the backup | unchanged |

These include checkout, inventory, Voice POS and Scan & Sell tests from earlier phases.

**In a browser, on a throwaway database:** the list; a reversal and a part refund; stock and today's figures afterwards; Recall by number at phone width; the reprinted receipt. The last check found the receipt's buttons overflowing on a phone; fixed. Not tried in a browser: printing, and a staff account.

**Security:** sign-in and shop come from the session; another shop gets "not found"; reversal and refunds are refused to staff; existing CSRF checks apply; search values are type- and length-checked, so they cannot inject query operators.

## Limitations and deferred
- **Partial returns** are deferred. They need per-line returned quantities, a rule for sharing the discount, and more than one reversal per sale.
- A reversal returns **all** items to stock. For damaged goods, reverse and then record a stock removal.
- There is no time limit on reversing, and no approval step.
- A refund record cannot be edited or removed.
- Older sales have no receipt number, so find them by amount or date. The 13 sales with no shop remain hidden, as before.
- No daily refund total or reversal report.
- The roadmap's Phase 7 also listed undoing stock adjustments and an activity history. Neither was in this brief; adjustments are corrected with a new adjustment.
