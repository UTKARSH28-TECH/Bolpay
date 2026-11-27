# BolPay — UI Architecture (Phase 1)

Related: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), [ROADMAP.md](ROADMAP.md)

## Stack

React 19, Vite 8, Tailwind 4, Recharts 3, React Router 7, Framer Motion, lucide-react icons, self-hosted fonts.
New code is TypeScript (`strict`). The NLP pipeline, speech hook and older helpers are JavaScript (`allowJs`).

## Folders (`client/src`)

| Path | Contents |
|---|---|
| `main.tsx`, `App.tsx` | Entry point; providers and routes |
| `config/navigation.ts` | The single list of pages: sidebar, search, and titles |
| `components/ui/` | Reusable, feature-independent components |
| `components/layout/` | App shell, sidebar, top bar, page search |
| `components/charts/` | Chart wrappers |
| `features/sales/` | Sale state and the Voice POS panels |
| `features/dashboard/` | Stat cards, top products, recent sales |
| `pages/` | One component per route |
| `lib/` | `cn` (class names), `useResource` (load, reload, error) |
| `nlp/` | Speech text parser (extended in Phase 4) |
| `voice/` | Shop matching, unit rules, the bill |
| `scan/` | Camera, duplicate suppression, barcode lookup flow |
| `checkout/` | Discount and payment arithmetic, UPI link and QR, customer screen channel |
| `speech/`, `api/`, `analytics/` | Speech hook, API calls, formatting |
| `test/` | Component tests |

## Routes

| Path | Page | State |
|---|---|---|
| `/` | Dashboard | Works |
| `/pos` | Voice POS | Works |
| `/settings` | Shop profile and account | Works |
| `/scan` | Scan & Sell | Works (real camera untested) |
| `/receipts/:id` | Printable receipt, without the app frame | Works (printing untested) |
| `/display` | Customer screen, second window of the same browser | Works |
| `/transactions`, `/transactions/:id` | Past sales, details, reversal, refunds | Works |
| `/recall` | Quick bill finding | Works |
| `/customers`, `/customers/:id` | Customers, ledger, repayments | Works |
| `/customers/:id/statement`, `.../payments/:entryId` | Printable statement and confirmation | Works (printing untested) |
| `/suppliers`, `/suppliers/:id` | Suppliers, ledger, payments (owner) | Works |
| `/purchases`, `/purchases/new`, `/purchases/:id` | Purchases and receiving (owner) | Works |
| `/purchases/:id/print`, `/suppliers/:id/payments/:entryId` | Printable pages | Works (printing untested) |
| `/inventory`, `/inventory/new`, `/inventory/:id`, `/inventory/:id/edit` | Products and stock | Works (add and edit: owner) |
| `/login`, `/register` | Sign in, create account | Signed-out only |
| `/onboarding` | Shop setup | Signed in, no shop yet |
| `/expenses` | Expenses (owner) | Works |
| `/analytics`, `/reports`, `/restock`, `/ask` | Period analytics, reports, restock, assistant (owner; staff see today's analytics) | Works |
| `/suppliers/:id/statement` | Printable supplier statement (owner) | Works (printing untested) |
| anything else | Not found | |

All pages except sign in and create account require a session; the application pages also require a shop (see [AUTH_ARCHITECTURE.md](AUTH_ARCHITECTURE.md)).

Dashboard, Voice POS and Analytics are loaded lazily.

## Application shell

- Wide screens (1024 px and up): fixed sidebar. Smaller: a menu button opens the same navigation in a modal drawer.
- Top bar: page search (Ctrl/Cmd+K; searches **pages only**), notifications (empty, no source yet), shop and user menu with sign out.
- Skip-to-content link; the document title follows the route.
- Phones also get a bottom bar (Home, Speak, Scan, Bills); an offline notice appears under the top bar. The frame is hidden in print.
- PWA: `public/manifest.webmanifest`, `public/sw.js` (registered in production builds only), icons from `scripts/make-icons.mjs`.

## Voice POS state

`features/sales/SaleSession.tsx` wraps the application routes (one per signed-in user) and holds speech, language, typed text, the shop's catalogue and the bill. Rules: [VOICE_POS.md](VOICE_POS.md).

- The bill (`voice/cart.ts`) is independent of the transcript; each utterance or typed command adds to it.
- It is locked while saving. After a save, the next item starts a new bill with a new key.
- Everything is in memory: a page reload clears it.
- `savedVersion` increases after each save so figures reload.
- Components: `VoiceCapture`, `ReviewList`, `BillPanel`, `ProductPicker`, `ExplainPanel`.

## Data

| Data | Source |
|---|---|
| Today's totals, hourly sales, top products | `GET /api/analytics/today` (existing) |
| Recent transactions | `GET /api/transactions?limit=n` (new) |
| Save a sale | `POST /api/transactions` (existing, unchanged) |

Inventory screens use the product and inventory APIs ([API.md](API.md)). From 1024 px they show a product table, below that a card list.

There is no mock data. When a request fails, figures show "—" or the last loaded values with an error message.

### `GET /api/transactions`

Read-only. `limit` is 1–50 (default 5). Newest first by `confirmedAt`.

```json
{ "success": true, "timeZone": "Asia/Kolkata",
  "transactions": [{ "id": "…", "confirmedAt": "…", "total": 55,
    "items": [{ "productName": "Tea", "quantity": 1, "subtotal": 10 }] }] }
```

Transcripts and match scores are not returned. Since Phase 2 it requires a session and covers one shop; see [API.md](API.md).

## Behaviour changes from the old UI

1. Leaving Voice POS stops the microphone (the words heard are kept). Before, switching tabs left it listening.
2. "Clear" asks for confirmation if you had confirmed or chosen products by hand and not saved.
3. The old Analytics tab is now the Analytics page; its figures also appear on the Dashboard.
4. Each screen has its own address, so reload and back/forward work.

## Adding a module

1. Build the page in `pages/` and its parts in `features/<name>/`.
2. Add the route in `App.tsx`.
3. List it in `config/navigation.ts`.
4. Reuse `components/ui/` before creating new controls.

Deploying later needs the web server to serve `index.html` for unknown paths.

## Tests

`npm test` runs `node --test` for `*.test.js` (parser, save logic, helpers) and Vitest for `*.test.tsx` (shell, navigation, sale flow with a stubbed network and speech API). `npm run typecheck` checks types.
