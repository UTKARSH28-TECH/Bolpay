# BolPay — Phase 8: Customers and Khata

Related: [KHATA_TEST.md](KHATA_TEST.md), [API.md](API.md), [DATABASE.md](DATABASE.md), [PHASE7_REPORT.md](PHASE7_REPORT.md)

**No real money, UPI app, printer, camera or microphone has been tested.**

## Delivered
- **Customers** (`/customers`): add, edit, search by name, phone or number, who owes what, deactivate. Name is required; phone, address and notes are optional. No deletion.
- **Customer page:** balance, khata ledger, purchases, payments received.
- **Checkout:** optional customer (searched or added while billing), **Khata** as a payment method, alone or in a split with cash, UPI and card.
- **Repayments** by cash, UPI or card, with a printable confirmation.
- **Statements** for a period, with previous and running balance; print or CSV (PDF through the browser's print dialog).

## Ledger and balance

`ledgerentries` is append-only: no API or model operation edits or deletes an entry.

| Entry | Effect on what the customer owes | Written by |
|---|---|---|
| `credit_sale` | + the Khata part of the sale | checkout |
| `repayment` | − amount | repayment |
| `sale_reversal` | − the Khata part of the sale | reversal |
| `balance_refund` | + amount handed back | owner, when the shop owes the customer |

Each entry stores the customer, shop, signed effect, the balance after it, links to the sale, reversal or payment number, who recorded it and when. The customer's `balancePaise` is a stored total changed only together with its entry, in one MongoDB transaction, so it equals the sum of the entries. The browser never sends a balance. The fourth type was added so that money owed back to a customer can be settled.

Above 0 the customer owes the shop; below 0 the shop owes the customer ("advance").

## Credit sales
Checkout stays one transaction: sale, stock, sale number, khata entry and balance succeed or fail together. Khata needs an active customer of the same shop. All payments including Khata must equal the amount payable. The customer is part of the duplicate-protection fingerprint, so a retried sale charges the khata once. Cash, UPI and card behave as before; a sale without a customer is unchanged.

Today's revenue **includes** credit sales: it is sales, not money received.

## Repayments
Never more than is outstanding, also under simultaneous submissions. Each has a request id (repeats return the first) and a number (`P-000001`). Recorded, never verified.

## Reversal
Reversing a credit sale adds a `sale_reversal` entry in the same transaction as the stock return; a sale has at most one. The sale, earlier entries and repayments stay.

Example: ₹1,000 sale, ₹300 cash and ₹700 Khata; the customer repays ₹500; the sale is reversed.
- Balance: 700 − 500 − 700 = **−500**, the shop owes ₹500 (money they repaid).
- The ₹300 paid at the sale is refunded on the sale (Phase 7). **A sale's refunds are now limited to what was paid then, not the Khata part.**
- The ₹500 is returned with **Return money** on the customer, or used up by their next credit purchase.

## Who can do what
Staff: add and edit customers, sell on Khata, record payments, view statements. Owner only: deactivate or reactivate, return money, reverse sales. Everything is limited to the signed-in shop.

## Test results (27 Nov 2026)

| Check | Result |
|---|---|
| Server tests, real MongoDB replica set | 191 passed |
| Client logic tests | 93 passed |
| Client screen tests | 179 passed |
| Type check, production build | passed |
| `npm audit`, client and server | no known vulnerabilities |
| The 13 historical sales, compared with the backup | unchanged |

The suites include checkout, transactions, reversal, inventory, Voice POS and Scan & Sell. One screen test found that a double press could send a payment twice (the server would record it once); the payment, refund and reversal dialogs now send once.

**In a browser, on a throwaway database:** a split cash, UPI and Khata sale; a repayment pressed twice (one recorded); the ledger and statement; a reversal leaving an advance; customers, statement and Khata checkout at phone width. Not tried in a browser: printing, the CSV download, a staff account.

## Limitations
- No credit limit, due dates, interest or reminders. Staff can give any credit.
- No opening balance: existing paper khata cannot be entered. Starting it needs a new, audited entry type.
- No manual adjustment or write-off, and a wrongly recorded repayment cannot be undone. This is the most important gap.
- A repayment is against the account, not a particular bill.
- One phone number per customer within a shop.
- A customer cannot be added to a sale after it is saved.
- Statements are limited to 2,000 entries per period.
- Customer details are stored as typed, without field encryption. Collect only what you need.
- The customer screen does not show the customer's name or balance.

## Not in this phase
Suppliers, purchases and expenses (the old roadmap grouped them with Phase 8).
