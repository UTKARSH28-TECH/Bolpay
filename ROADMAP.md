# BolPay 2.0 — Roadmap

Based on [PROJECT_AUDIT.md](PROJECT_AUDIT.md). Requirements are in [SPEC.md](SPEC.md).
Each phase starts only after approval, and ends with passing tests, updated docs and the report format in the spec.

## Status

| Phase | Name | Status |
|---|---|---|
| 0 | Audit and roadmap | Done |
| 1 | Premium UI foundation | Done |
| 2 | Authentication, shop profile, database foundation | Done |
| 3 | Product catalogue and inventory | Done |
| 4 | Voice POS and real products | Done; real speech not yet tested |
| 5 | Barcode scanner | Done (26 Nov 2026); automated and simulated checks only, real camera not yet tested |
| 6 | Checkout and stock integrity | Done (26 Nov 2026); no real payment or printer tested |
| 7 | Transactions and BolPay Recall | Done (27 Nov 2026); partial returns deferred; not tested by hand |
| 8 | Customers and Khata | Done (27 Nov 2026); not tested by hand |
| 9 | Suppliers and purchasing | Done (27 Nov 2026); not tested by hand |
| Final | Expenses, analytics, restock, reports, rule-based assistant, installable app, account corrections, backups | Done (27 Nov 2026); see [FINAL_COMPLETION_REPORT.md](FINAL_COMPLETION_REPORT.md) |

The numbered sections below are the original plan and are kept as history.

## Not built

Offline billing, a language-model assistant, tax, partial returns, password reset, staff management, PDF generation, public deployment, and all hardware testing. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Decisions to make early

These shape data that is expensive to change later.

| Decision | Recommendation | Needed by |
|---|---|---|
| TypeScript | New frontend code in TypeScript; keep the working NLP JavaScript as it is (`allowJs`) | Phase 1 |
| Money | Integer paise everywhere | Phase 2 |
| Quantities | Integers in base units (piece, gram, millilitre) | Phase 2 |
| Database mode | Single-node replica set locally, Atlas when deployed | Phase 2 |
| Financial records | Never hard-delete; status plus reversal records, and an audit log | Phase 2 |
| Stock | Every change is a stock-movement record; current stock is derived from or reconciled with it | Phase 3 |
| Duplicate sales | Client-generated idempotency key with a unique index | Phase 4 |
| Multi-shop | Put `shopId` on every record from the start, even with one shop | Phase 2 |

## Phases

### Phase 1 — Premium UI foundation
- First: `git init`, check `.gitignore` covers `.env`, commit the current project as the baseline.
- Design tokens (colour, type, spacing), reusable components: button, card, input, table, dialog, toast, skeleton, empty and error states.
- App shell with sidebar, routing, mobile navigation, route-level code splitting.
- Move the existing voice and analytics screens into the shell with the same behaviour.
- Unbuilt modules show honest "not built yet" states. No invented figures.
- README with setup instructions.
- Added by the Phase 1 brief: dashboard with recent transactions (new read-only `GET /api/transactions`), [UI_ARCHITECTURE.md](UI_ARCHITECTURE.md), [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
- The full Transactions page stays planned for Phase 7.

**Done when:** existing tests and the build pass, the sale flow works as before, and screens are usable at phone and desktop widths by keyboard.

### Phase 2 — Authentication, shop profile, database foundation
Delivered: accounts, cookie sessions (instead of JWT, see [AUTH_ARCHITECTURE.md](AUTH_ARCHITECTURE.md)), roles, onboarding, shop profile, shop isolation, rate limiting, localhost binding, and an opt-in `shopId` migration.

Moved later:
- UPI ID settings → Phase 6.
- Replica set → before Phase 4 (first multi-record transaction).
- Integer paise, base-unit quantities and audit log → start of Phase 3. Sale `status` → Phase 7.
- Password reset and staff accounts → not yet scheduled.

**Depends on:** Phase 1.

### Phase 3 — Product catalogue and inventory
Delivered: products, categories, aliases, barcode, SKU, prices in paise, units, threshold, stock adjustments with history, low stock, valuation, soft delete and restore.

Moved to Phase 4, because they change Voice POS: loading its price list from products and pricing sales on the server (H3). Demo products were not seeded.

**Depends on:** Phase 2.

### Phase 4 — Voice POS and NLP
Delivered: see [VOICE_POS.md](VOICE_POS.md). Still open: collecting real shop phrases and tuning thresholds; automatic stock reduction (moved to Phase 6).

Original plan:
- Load the catalogue from the database into the existing parser; move Devanagari terms into product aliases.
- Numbers above 10, dozen, fractions and weights, Devanagari-script English numbers, simple corrections.
- Editable cart: remove, change quantity, manual search (fixes H2).
- Animated mic, waveform, listening and processing states.
- Guard the parser against an empty product list (it currently throws).
- Price sales on the server from the shop's products (fixes H3).
- Saving a sale gets an idempotency key (fixes H5).
- Automatic stock reduction: decide here or in Phase 6, after setting up a replica set.
- Collect real shop phrases and measure accuracy before changing thresholds.

**Depends on:** Phase 3.

### Phase 5 — Barcode scanner
- EAN/UPC and Code 128, manual entry, duplicate-scan guard, torch and camera switch where supported.
- Unknown-product registration, inventory and audit scanning.

Delivered: see [BARCODE_SCANNER.md](BARCODE_SCANNER.md). **Not built:** inventory and audit scanning (not in the Phase 5 brief; unscheduled) and UPC-E (library defect).

**Depends on:** Phases 3 and 4 (shared cart). **Note:** phone cameras need HTTPS; `localhost` is the only plain-HTTP exception.

### Phase 6 — Billing, checkout and BolPay Pay
- Discounts, configurable tax, cash, UPI, split payments, receipts.
- Amount-specific UPI QR and a separate customer-facing screen.
- Payment states that keep "QR shown", "marked received by shopkeeper" and "verified by gateway" distinct.

Delivered: see [PHASE6_REPORT.md](PHASE6_REPORT.md), including stock deduction. **Deferred:** GST and tax (not scheduled).

**Depends on:** Phase 4. **Note:** a plain UPI QR cannot confirm payment. Real verification needs a payment gateway account and a public webhook URL; without one, build the interface and label payments as manually confirmed. Credit (khata) as a payment method is added in Phase 8.

### Phase 7 — BolPay Recall
- Undo, correct and reverse eligible sales and stock adjustments; restore products; activity history; confirmations.
- Analytics excludes reversed sales.

Delivered: see [PHASE7_REPORT.md](PHASE7_REPORT.md): history, recall, full sale reversal, refund records. **Deferred:** partial returns, undoing stock adjustments, activity history.

**Depends on:** Phases 3 and 6.

### Phase 8 — Customers, Khata, suppliers, expenses
Delivered as Phase 8: customers and Khata only, see [PHASE8_REPORT.md](PHASE8_REPORT.md). Suppliers and purchasing are now Phase 9; expenses are unscheduled. The numbers of the sections below predate this change.

- Customer ledger, credit sales, repayments, statements, dues.
- Suppliers, purchases that add stock, supplier dues, expense categories.
- Ledger entries are reversible in the same way as sales.

**Depends on:** Phases 6 and 7.

### Phase 9 — Analytics and Restock Intelligence
- Trends, top and slow movers, categories, payment methods, expenses, estimated profit (using cost recorded at sale time), valuation.
- Sales velocity, days to stockout, safety stock, explained reorder suggestions; say when data is too thin.

**Depends on:** Phases 3, 6 and 8.

### Phase 10 — Ask BolPay AI
- Backend-only LLM calls that can use a fixed set of read-only, shop-scoped query tools.
- Figures come from the tools, not the model.

**Depends on:** Phase 9. **Note:** needs an API key and has a running cost.

### Phase 11 — Reports, offline, security, deployment
- CSV and PDF exports, printable receipts, PWA and offline sale queue, security review, performance, backups, deployment.

**Depends on:** all earlier phases. **Note:** the browser's speech recognition needs the internet, so offline mode falls back to typing and scanning.

## If time before the presentation is short

Phases 1–4 and 6 make a complete demonstrable loop: log in → add products → sell by voice → collect payment → stock updates → see the dashboard. Add 9 and 10 next for impact. Keep tests and honest payment status in whatever subset is chosen.
