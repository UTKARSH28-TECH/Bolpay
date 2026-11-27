# BolPay — Phase 9: Suppliers and purchasing

Related: [PURCHASING_TEST.md](PURCHASING_TEST.md), [API.md](API.md), [DATABASE.md](DATABASE.md), [PHASE8_REPORT.md](PHASE8_REPORT.md)

**No real supplier payment, printer, camera or microphone has been tested.**

## Delivered
- **Suppliers** (`/suppliers`): add, edit, search by name or phone, what is payable, deactivate. Phone, email, address, GSTIN and notes are optional. No deletion.
- **Supplier page:** payable balance, ledger, purchases, payments.
- **Purchases** (`/purchases`): record goods with several products, quantities, units, prices, discount, payment on receipt and invoice number; search and filter by supplier, date and status; details and printable summary.
- **Supplier payments** by cash, UPI or bank transfer, with printable confirmation.
- **Full purchase reversal** when the goods are still in stock.

**Owner only.** Purchase prices are cost information, which staff already cannot see, so the server refuses staff on all supplier and purchase routes.

## Purchase flow and stock receiving
Recording a purchase means the goods have arrived; there are no purchase orders. One MongoDB transaction (`server/services/purchasing.js`):

1. Check the supplier (this shop, active), the products (this shop, not deleted) and the invoice number.
2. Calculate lines, discount, total and what is left, in paise. Browser totals are ignored.
3. Add stock, with a `purchase` movement per product linked to the purchase.
4. Post the purchase, then each payment made on receipt, to the supplier ledger.
5. Save the purchase (`PUR-000001`).

Any failure leaves nothing behind. A request id stops a retry from adding stock twice. One invoice number per supplier can be recorded once (until reversed).

A line may be written in a compatible unit (kg/g, L/ml, piece/dozen); the price is per that unit and stock is converted to the product's unit.

## Supplier ledger and payable
`supplierentries` is append-only.

| Entry | Effect on what the shop owes |
|---|---|
| `purchase` | + total |
| `payment` | − amount |
| `purchase_reversal` | − total |
| `refund_received` | + amount the supplier handed back |

The supplier's `balancePaise` changes only with its entry, in the same transaction, so it equals the sum of the entries. Above 0 the shop owes the supplier; below 0 the supplier owes the shop.

**Payments** never exceed what is payable (no advance payments), also when submitted at once. Each is numbered (`SP-000001`) and recorded as stated; nothing is verified or sent.

A purchase shows what was paid **when received**. Later payments are against the supplier's account, not a particular purchase, so a purchase has no "paid since" status.

## Reversal
Owner, reason required. Allowed only if **every** product still has at least the quantity received, in the same unit; otherwise the page names what is missing and nothing changes. Stock comes out with `purchase_reversal` movements, the total comes off the account, and the purchase and payments are kept. If more was paid than is now owed, the supplier owes the shop; **no refund is assumed**. Record it with "Money received back" when it happens.

**Limitation:** stock is not tracked by batch. If those goods were sold and others of the same product arrived later, the quantity test passes. The confirmation asks whether these goods are really going back.

## Also changed
A flaky screen test (seen in Phases 6, 8 and 9) was a real interface bug: the top-bar menu's "close on page change" effect also ran when it first appeared and could close a menu just opened. Fixed in `components/ui/Dropdown.tsx`. Under the same CPU load it failed on the second run before, and passed 12 runs after.

A second, unrelated flake was only a time limit: under heavy load the dashboard took just over the screen tests' 1-second wait. The wait is now 5 seconds (`src/test/setup.ts`); 10 runs under load then passed.

## Test results (27 Nov 2026)

| Check | Result |
|---|---|
| Server tests, real MongoDB replica set | 211 passed |
| Client logic tests | 93 passed |
| Client screen tests | 194 passed |
| Type check, production build | passed |
| `npm audit`, client and server | no known vulnerabilities |
| The 13 historical sales, compared with the backup | unchanged |

The suites include checkout, transactions, reversal, Khata, inventory, Voice POS and Scan & Sell.

**In a browser, on a throwaway database:** a two-product purchase with dozen units, discount and part payment (pressed twice, one purchase); stock increase; supplier ledger and a payment pressed twice; a reversal at phone width that restored stock and left the supplier owing. This found a cramped payment column and a clipped unit box on phones; both fixed. Not tried in a browser: printing, a staff account.

## Limitations
- No purchase orders, partial deliveries or partial returns.
- A purchase cannot be edited. Reverse it and record it again, if the goods are still there.
- Product **cost prices are not updated** from purchases, so stock valuation uses the cost on the product.
- No opening balance for money already owed to suppliers, and no manual adjustment. A wrongly recorded payment cannot be undone.
- No supplier statement for a date range; the ledger shows the running balance.
- GSTIN is stored and shape-checked only. No tax is calculated.
- At most 100 lines per purchase.
