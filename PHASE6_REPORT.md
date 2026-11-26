# BolPay — Phase 6: Checkout and stock integrity

Related: [CHECKOUT_TEST.md](CHECKOUT_TEST.md), [MONGODB_REPLICA_SET_SETUP.md](MONGODB_REPLICA_SET_SETUP.md), [API.md](API.md), [DATABASE.md](DATABASE.md)

**No real payment, UPI app, printer, second monitor, camera or microphone has been tested.**

## Delivered
- Checkout from the shared bill (voice, scan, search): discount by amount or percent; cash, UPI, card or split.
- Stock is deducted only when a sale is finalized, with a `sale` movement per product. Short stock blocks the sale and names the products. No override, no negative stock.
- UPI QR for the exact UPI amount, from the UPI ID in Settings. No ID: no QR.
- Customer screen (`/display`) and printable receipt (`/receipts/:id`).
- Sale numbers per shop (`S-000001`).

## How checkout works

One MongoDB transaction (`server/services/checkout.js`):

1. Look for a sale with this idempotency key.
2. Read the shop's products; apply product, unit and price rules.
3. Check stock for every product (lines of one product added together).
4. Apply the discount; payments must equal the amount payable, to the paisa.
5. Take the next sale number.
6. Deduct each product with the condition "stock is enough" in the write itself.
7. Write the movements and the sale.

Any failure aborts all of it, including the sale number. On a write conflict MongoDB's driver repeats the whole transaction with fresh data.

**Duplicates:** the unique index (`shopId`, `idempotencyKey`) is unchanged. The request fingerprint now covers products, quantities, units, discount, and each payment's method, amount and reference. Same key and fingerprint returns the first sale; a different fingerprint is refused.

**Money** is whole paise. A percent discount is rounded half up. `total` / `totalPaise` is the amount payable.

## Prepared for Phase 7
Each sale stores `status: "completed"`, its number, items with their `stockMovementId`, discount, payments, shop details as they were, who sold it, timestamps and the idempotency data. Movements store `saleId`. No cancellation or undo exists.

## Payments are not verified
UPI is saved as `marked_received` only after the shopkeeper ticks "I have received"; a changed amount clears the tick. Cash and card are `recorded`. There is no gateway.

## Changes in behaviour
- `POST /transactions` now requires `payments` and needs a MongoDB replica set.
- Selling more than recorded stock used to warn; it is now blocked.
- Record stock for your products, or they cannot be sold.

## Test results (26 Nov 2026)

| Check | Result |
|---|---|
| Server tests, real MongoDB replica set | 144 passed |
| Client logic tests | 93 passed |
| Client screen tests | 150 passed |
| Type check, production build | passed |
| `npm audit`, client and server | no known vulnerabilities |
| The 13 historical sales, compared with the backup | unchanged |

One existing sign-out screen test failed once and passed in the three runs after.

**In a browser, on a throwaway database:** a split cash and UPI sale with a 10% discount, pressed twice (one sale); stock and history updated; the customer screen in a second tab followed the bill; the receipt; a short-stock block at phone width. Not tried in a browser: printing, and a card payment.

**Security:** sign-in and shop come from the session; other shops' products and receipts are refused; browser prices, totals, numbers and shop ids are ignored; the existing CSRF checks cover checkout.

## Limitations
- Top-product revenue in analytics is before the discount; the totals are after it.
- Any signed-in staff member can give a discount and record payments. There is no limit or approval.
- No cash-tendered or change calculation.
- No GST or tax; the receipt says it is not a tax invoice.
- A receipt can be reopened from the Dashboard's recent sales only. There is no Transactions page.
- The customer screen works in the same browser on the same computer, not on a customer's own phone.
- Offline checkout is not possible. A reload loses the unsaved bill.
- A wrong sale could not be undone in this phase; Phase 7 added reversal ([PHASE7_REPORT.md](PHASE7_REPORT.md)).
- The single-node replica set gives transactions, not redundancy. Keep backups.
- UPI IDs are checked for shape only. A mistyped ID would send money elsewhere: verify it with a small payment.
