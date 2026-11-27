# BolPay 2.0 — Master Project Specification

Saved from the project owner's brief (condensed wording, same requirements). Plan: [ROADMAP.md](ROADMAP.md).

**Tagline:** Speak. Scan. Sell. Grow.

An AI-powered, voice-first retail management, billing and business intelligence platform for small and medium retail shops in India, many of whose shopkeepers prefer speaking Hindi or Hinglish to typing. It transforms the existing BolPay minor project into a complete retail operating system. All modules must be interconnected, not separate CRUD screens.

## Vision
A shopkeeper copilot to: record sales by voice, scan barcodes, bill, collect UPI payments, manage inventory, correct mistakes by voice or UI, manage customer credit, suppliers and expenses, understand performance, ask AI about the shop, and get restocking recommendations.

## Modules
- **Dashboard:** daily revenue, total sales, transactions, average bill, revenue charts, low stock, top products, quick actions, recent transactions.
- **Voice POS:** Hindi/Hinglish/English speech-to-text, product recognition, quantity extraction, aliases, confidence scoring, uncertain-match handling, confirmation, cart editing, manual search fallback.
- **Barcode:** camera scanning, EAN/UPC where supported, Code 128, manual entry, scan-to-cart, lookup, unknown product registration, inventory and audit scanning, duplicate-scan prevention, torch and camera switching where supported.
- **Checkout:** cart review, quantity editing, removal, customer selection, discounts, configurable taxes, payment method, UPI QR, cash, split payments, payment status, receipt.
- **BolPay Pay:** merchant UPI configuration, amount-specific QR, customer-facing mode, payment status, verified-payment integration architecture, cash and split recording. Never mark a UPI payment verified just because a QR was generated or someone claims to have paid.
- **Inventory:** catalogue, categories, barcode, aliases, selling and purchase price, quantity, units, history, entry, adjustment, low-stock thresholds, valuation, audit.
- **BolPay Recall:** undo eligible recent actions, correct sales and quantities, reverse eligible transactions, restore soft-deleted products, safely reverse stock adjustments, activity history, audit trail, confirmation for consequential actions. Use reversals and soft deletion; never permanently delete financial history.
- **Customers & Khata:** profiles, history, credit sales, repayments, outstanding balance, ledger, statements, due tracking.
- **Suppliers:** profiles, purchase records, stock purchases, history, dues.
- **Expenses:** categories, daily and monthly, history, purchase expenses, reports.
- **Analytics:** daily/weekly/monthly sales, trends, top and slow-moving products, categories, payment methods, expenses, estimated profit, inventory valuation.
- **Restock Intelligence:** current stock, average daily sales, velocity, stockout estimate, reorder suggestions, safety stock, explainable recommendations.
- **Ask BolPay AI:** answers questions from real database data and calculations, never invented figures. Examples: today's sales, top products this week, what needs restocking, pending khata, monthly spend, estimated profit.
- **Reports:** sales, inventory, expense, customer statement and khata reports; CSV and PDF export; printable receipts.
- **Settings:** shop profile, UPI details, user, language, categories, payment, stock, authentication, roles and permissions architecture.

## Design
A polished, premium, commercially credible SaaS product, inspired by good fintech and POS dashboards without copying any. Modern typography and spacing, consistent design system, responsive with sidebar navigation, premium cards, smooth animation and micro-interactions, skeleton/empty/error states, confirmations, toasts, searchable and filterable tables, accessible contrast, keyboard friendly. Screens should not look like a generic template. Voice POS and checkout should be especially impressive.

- **Voice POS:** animated mic, waveform, listening and processing states, transcript, recognised products, confidence indicators, review states, editable cart.
- **Checkout:** customer-facing screen separable from the admin interface: total, products, QR, payment options, status, thank-you screen.

## Architecture
Inspect and reuse existing code first. Preferred unless the project has something better: React, Vite, TypeScript where practical, Tailwind, Framer Motion, Recharts; browser speech recognition with the existing NLP pipeline, modular; a browser barcode library; Node, Express, REST; MongoDB, Mongoose; JWT, protected routes, roles; IndexedDB and PWA later; LLM through the backend with tool/query access to real data; UPI URI and QR generation with a payment verification architecture. No secrets in frontend code.

## Engineering rules
1. Inspect existing code before modifying it.
2. Do not unnecessarily rewrite working code.
3. Reuse the existing NLP engine wherever possible.
4. Keep frontend and backend modular.
5. Do not put all logic in one component.
6. Build reusable components.
7. Validate properly.
8. Implement loading, error and empty states.
9. Use proper database relationships and references.
10. Use transaction-safe logic where appropriate.
11. Prevent duplicate sales.
12. Keep audit history for important actions.
13. Never permanently erase financial history through ordinary deletes.
14. Keep inventory consistent with sales, reversals and stock entries.
15. Do not fake production payment verification.
16. Never hardcode fake analytics into production-facing dashboards.
17. Clearly distinguish demo data from real data.
18. Keep API keys and secrets server-side.
19. Test each phase.
20. Do not break completed phases.
21. Update documentation when architecture or APIs change.
22. Avoid unnecessary dependencies.
23. Keep the application deployable.
24. Keep code understandable and maintainable.
25. Build incrementally.

## State at the final release (27 November 2026)

| Module | State |
|---|---|
| Dashboard, Voice POS, Checkout, Inventory, Customers and Khata, Settings | Built; speech, camera, printing and payments untested on real hardware or services |
| Barcode | Built except inventory/audit scanning and UPC-E |
| BolPay Pay | UPI QR and customer screen; payments are recorded, never verified; no gateway |
| BolPay Recall | Full reversal and refunds; no partial returns, stock-adjustment undo or activity feed |
| Suppliers, Expenses, Analytics, Restock | Built; profit is an estimate |
| Ask BolPay AI | Rule-based, no language model |
| Reports | Eleven reports with CSV and print; no PDF generation |
| PWA | Installable; no offline billing and no IndexedDB queue |
| Taxes, JWT | Not built. Cookie sessions replace JWT ([AUTH_ARCHITECTURE.md](AUTH_ARCHITECTURE.md)) |

## Process
Phases 0–11 as listed in [ROADMAP.md](ROADMAP.md). Never attempt all phases at once. For each phase: review the structure, identify reusable code, explain the plan briefly, implement only that phase and its necessary dependencies, leave completed phases alone unless needed, test, fix errors, update documentation, report. Ask only when genuinely blocked.

**Phase report contents:** implemented; files created; files modified; APIs created or changed; database changes; tests executed; test results; known issues; run instructions; what is ready for the next phase.

## Definition of done
Works end to end, integrates with the architecture, validates input, handles errors, has tests for important behaviour, breaks nothing, and documents changes. A finished-looking UI is not enough.

Goal: a polished, functional, demonstrable and technically strong platform for a major college project presentation and potential real-world use.
