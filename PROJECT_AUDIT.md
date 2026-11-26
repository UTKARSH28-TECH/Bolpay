# BolPay — Phase 0 Project Audit

Date: 26 November 2026. No application code was changed.
Related: [ROADMAP.md](ROADMAP.md), [SPEC.md](SPEC.md)

## 1. Summary

The minor project is a small, clean and well-tested prototype of **one flow**: speak or type a sale → interpret it → confirm → save → view today's analytics. That flow works. The NLP layer and the server's structure are good foundations.

Most of BolPay 2.0 does not exist yet: no products in the database, inventory, billing, payments, customers, suppliers, expenses, authentication or AI. Phases 2 onwards are mostly new work, not refactoring.

## 2. What was checked

| Check | Result |
|---|---|
| Source read | All client and server source, tests and configuration |
| Client tests (`npm test`) | 52 passed, 0 failed |
| Server tests, no database | 32 run: 30 passed, 2 skipped (need `MONGODB_TEST_URI`) |
| Server tests, real MongoDB (throwaway databases) | 41 passed, 0 failed, 0 skipped |
| Production build (output outside the project) | Succeeded; JS bundle 611 kB (183 kB gzipped) |
| Live run against a throwaway database | Typed sale → saved → shown in Analytics; no console errors |
| Mobile width (375 px) | Analytics screen only: layout holds |
| NLP probe | 25 extra phrases (section 6) |

**Not checked:** real microphone input and speech accuracy; Hindi recognition mode in the browser; browsers other than the built-in one; mobile layout of the voice screen; dependency vulnerabilities (`npm audit` was not run); the presentation files and screenshots (the report's scope, limitation and results sections were read).

## 3. Current architecture

```
client/  React 19 + Vite 8 + Tailwind 4 + Recharts 3 (JavaScript)
  src/App.jsx                voice screen + tab switch
  src/components/            InterpretedSale, ExplainPanel, AnalyticsDashboard
  src/speech/                useSpeechRecognition (Web Speech API)
  src/nlp/                   parser pipeline, catalogue (11 products), lexicons
  src/api/, src/analytics/   fetch wrappers, formatting helpers
server/  Node + Express 5 + Mongoose 9
  app.js / index.js          app factory with injected model; startup
  routes/                    transactions, analytics
  services/                  analytics aggregation, business-day (IST) maths
  validation/validateSale.js
  models/Transaction.js      the only collection
presentation/, report/       minor-project submission material
start-bolpay.bat             starts both servers on Windows
```

Environment: Node 22.18.0, npm 10.8.2, MongoDB 9.0.2 as a Windows service, **standalone** (not a replica set). The Vite dev server proxies `/api` to port 5000.

### API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Database connection status |
| POST | `/api/transactions` | Validate and save a confirmed sale |
| GET | `/api/analytics/today` | Totals, top 10 products and hourly sales for the business day |

There is no way to list, read, edit or reverse a saved sale.

### Database

`transactions`: `transcript`, `items[]` (`productId` string, `productName`, `quantity` integer, `unitPrice`, `subtotal`, match scores, `decision`), `total`, `confirmedAt`, timestamps.

No indexes beyond `_id`. No product, shop, user, payment or status fields.

## 4. What works

- Voice capture hook with interim text, readable error messages and a typed fallback (voice itself not tested live).
- NLP: Hinglish, English and Devanagari input; quantities 1–10; "do" as a number versus "give"; price words not read as quantities; multi-word aliases; unknown words left unresolved.
- Human confirmation: uncertain items block saving until resolved.
- "Why this match?" explanation panel.
- Server validation of shape, quantity, subtotals and total; errors do not leak internals.
- Today's analytics computed in one aggregation, using the shop's time zone.
- Loading, empty and error states on the analytics screen.

## 5. What to reuse

| Part | Verdict | Notes |
|---|---|---|
| `nlp/` pipeline | **Keep** | `parseSaleTranscript` already accepts a `catalogue` argument, so database products can be plugged in. Extend the lexicons. |
| NLP tests | **Keep** | The regression safety net for Phase 4. |
| `useSpeechRecognition` | **Keep** | Small and self-contained. Put a recogniser interface around it later. |
| `ExplainPanel` | **Keep, restyle** | A distinctive feature. |
| `InterpretedSale` | **Rework** | Split into cart state and cart UI. |
| `App.jsx` | **Replace shell** | Move the voice screen into a routed page. |
| `AnalyticsDashboard` | **Reuse logic** | Basis for the new Dashboard. |
| `app.js` factory and route injection | **Keep** | Good testable pattern for new modules. |
| `businessDay.js` | **Keep** | Needed by all date-based reports. |
| `analytics.js` | **Extend** | Must later exclude reversed sales. |
| `Transaction` model, `validateSale` | **Evolve** | See section 7. |
| `catalogue.js` | **Move to database** | Use as seed data (marked as demo data). |

## 6. NLP gaps found by probing

| Input | Current result | Problem |
|---|---|---|
| `gyarah samosa`, `bees chai`, `twenty samosa`, `ग्यारह समोसा` | Number word becomes an unknown product; Samosa ×1 | No number words above 10 |
| `150 biscuit` | `150` unknown; Biscuit ×1 | Digits capped at 100 |
| `dozen biscuit` | Biscuit ×1 | No "dozen" |
| `aadha kilo cheeni`, `2 kilo chawal` | All unresolved | No weights or fractions |
| `टू समोसा`, `वन चाय` | Number unresolved | English numbers written in Devanagari not handled |
| `chai nahi samosa`, `ek chai cancel` | Chai still added; extra unknown item | No corrections or negation |
| `50 rupay ki chips` | 1 Chips at ₹20 | Spoken amount ignored |
| `teen kachodi` | Kachori ×3, needs review | Missing alias (review is the correct behaviour) |

The weight α = 0.6 and the thresholds 0.85 and 0.60 are untuned, and accuracy on real speech has never been measured (the report says the same).

## 7. What needs fixing

### High priority

| # | Issue | Evidence | Fix in |
|---|---|---|---|
| H1 | **No version control.** The folder is not a Git repository. | `git status` fails | Start of Phase 1 |
| H2 | **A wrong item cannot be removed, and quantity cannot be edited.** An unresolved word such as "gyarah" forces the user to assign it a product or clear the whole sale. | `InterpretedSale.jsx` has no remove or quantity control | Phase 4 |
| H3 | **Server trusts product and price.** A made-up product at ₹0.01 passes validation. It only checks that the arithmetic is consistent. | Probe of `validateSale` | Phase 3/4 (needs products in the database) |
| H4 | **No authentication, and the server listens on all network interfaces.** Anyone on the same network may be able to post sales, firewall permitting. | `app.listen(PORT)` with no host | Bind to localhost in Phase 2 setup; add JWT |
| H5 | **No duplicate protection.** If the response is lost after the save succeeds, retrying creates a second sale. | No idempotency key | Design in Phase 2, use from Phase 4 |
| H6 | **Standalone MongoDB cannot run multi-document transactions**, needed to keep sales, stock and khata consistent. | `hello` shows no replica set | Phase 2: single-node replica set or Atlas |

### Medium priority

- Money is stored as floating-point rupees. Move to integer paise before billing, tax and ledgers exist.
- Quantities are whole numbers only, so loose goods (kg, litre) cannot be sold.
- No index on `confirmedAt`.
- Catalogue, prices and aliases are hardcoded in the frontend.
- Editing the transcript remounts the sale and loses the user's confirmations.
- No README, setup guide or API documentation.
- No linting, component tests or end-to-end tests.

### Low priority

- Single 611 kB bundle; split by route in Phase 1.
- Emoji used as microphone icons; no shared design system or reusable UI components.
- Page title and layout are specific to the one voice screen.
- Empty log files (`vite.err.log`, `server.err.log`) and other logs sit in the project folders.

## 8. Current stack against the preferred stack

| Area | Preferred | Now |
|---|---|---|
| React, Vite, Tailwind, Recharts | ✔ | Present |
| Node, Express, MongoDB, Mongoose | ✔ | Present |
| TypeScript | Where practical | Not used |
| Framer Motion, routing | ✔ | Not present |
| Barcode, QR libraries | ✔ | Not present |
| JWT, roles | ✔ | Not present |
| IndexedDB, PWA | Later | Not present |
| LLM integration | Phase 10 | Not present |

There is no reason to change stack.

## 9. A note for the viva

The report states that the server re-checks all amounts. It does recompute subtotals and totals, but it does not check unit prices against a catalogue (H3). Describe it as arithmetic validation until H3 is fixed.
