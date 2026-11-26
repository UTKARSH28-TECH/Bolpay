# BolPay Phase 4 — Audit and Implementation Plan (approved 26 November 2026)

## 0. Checkpoint
- Branch `main`, tree clean, HEAD `1e7e9ea` (before it: `4a3ca3b`, `1aa1d51`, `c842236`). No remote.
- All nine named documents exist, plus API.md, DATABASE.md and README.md.
- Baseline now: client 98 passed (52 logic, 46 component); server 107 passed with real MongoDB.
- The NLP and speech files are unchanged since the baseline commit.
- Live data: 13 old sales, no non-whole quantities, no accounts yet.
- Real speech has never been tested.

## 1. Current architecture
- **Voice POS** (`features/sales/`): `SaleSession` derives the whole sale from the current transcript. A new transcript replaces everything; starting the mic clears it. **There is no independent cart.** Items can't be removed or re-quantified, and there is no manual add.
- **Products** (Phase 3) are shop-scoped in MongoDB. Voice POS does not use them; it uses the built-in 11-item `nlp/catalogue.js`.
- **Sale save:** the browser computes prices and totals; `validateSale` checks only the arithmetic.
- **Sale record:** `items[] {productId (string), productName, quantity (min 1), unitPrice, subtotal, scores, decision}`, `total`, `transcript` (required), `shopId`. No unit, status or idempotency key. Money is floating-point rupees.
- **Auth/isolation:** shop comes from the session; all transaction access goes through `scopeToShop`.

## 2. Existing NLP pipeline
`normalizeText` → `segmentTokens` (exact alias, longest first; leftover words become their own items) → `extractQuantity` (first number word 1–10 or digits 1–100) → matcher `0.6 × Levenshtein + 0.4 × character TF-IDF` → `accept ≥ 0.85`, `review ≥ 0.60`, else `unresolved`. Both thresholds are untuned. The parser already accepts any catalogue.

## 3–5. Root causes (all reproduced)
- **`kar`:** the noise lists hold single words. `add`, `de`, `do` are listed; `kar`, `karo`, `bill`, `bana` are not. Leftover words become products by design.
- **Fractions and units:** (a) no `aadha`, `dedh`, `dhai`, `pone`; (b) unit words cover only containers, so `kilo`, `gram`, `litre`, `ml`, `dozen` become unknown products; (c) a quantity is one integer token with no unit; (d) **`normalizeText` replaces the decimal point with a space.**
- **Empty catalogue:** `rank()` returns `[]`, and `segmentation.js` / `parser.js` read `[0].combinedScore` → TypeError.

### Further defects found (more serious than the reported ones)
| Input | Current result |
|---|---|
| `1.5 litre milk` | read as `1 5`; **quantity 5** attached to an unknown "litre" |
| `do 7up` | `7up` split; "up" × 7 |
| `maggi daal do` (shop sells Daal) | **adds Daal**; "daal do" means "put in" |
| `ek chai`, two products share "chai" | **silently picks whichever is listed first, as "accept"** |
| `ek maggi masala`, two pack sizes | two unknown words, no candidates offered |
| `gyarah biscuit` | an unknown item, and Biscuit × 1 |

Server: a made-up product at any price is accepted; a retried save creates a second sale.

## 6. Matching and confidence today
Score only. No notion of ties, no margin to the runner-up, identical aliases not detected, up to 3 alternatives shown only in the explanation panel.

## 7. Proposed NLP improvements
Keep the pipeline and its public contract; extend it, and add a shop layer on top.

**Changes inside `nlp/`**
- Keep decimals and `1/2`; handle names that start with digits (`7up`) by matching aliases before reading numbers.
- Command **phrases** (`add kar do`, `add karo`, `daal do`, `jod do`, `laga do`, `de do`, `bhej do`, `bill bana do`, `chahiye`, `please`, `add`, `put`, `sell`), not a long stop-word list. A shop product always wins when the word follows a quantity or unit ("ek kilo daal"); "daal do" is a command only after a completed item.
- Numbers: 1–20, tens to 90, `pachees`, `sau`, "N sau", English equivalents, Devanagari forms. Other irregular Hindi numbers (21–99) go to review, not guessed.
- Fractions: `aadha/half`, `paav`, `sawa`, `dedh`, `dhai`, `saade N`, `paune N` / `pone`, `0.25`, `1/4`. A fraction word without a clear unit goes to review.
- Units, Latin and Devanagari, before or after the product.
- Adjacent unrecognised words form one unknown item.
- Empty catalogue returns no matches instead of throwing.
- A heard-quantity flag, so "no number spoken" is distinguishable from "1".

**Shop layer (`client/src/voice/`)**: load the catalogue, match, convert units, merge, manage the cart.

**Devanagari:** product aliases are the source of truth. The hardcoded product map in `devanagari.js` is **switched off for shop catalogues** (connector words stay). So "चीनी" matches Sugar only if the product has that alias. The product form will say so.

**Matching, in order**
1. Exact normalised name or alias belonging to exactly one product → **matched**.
2. Same name/alias on two or more → **choose one** (all shown).
3. SKU or barcode typed exactly → matched. They are not fuzzy-matched from speech.
4. All spoken words contained in product names ("maggi masala") → candidates, **review**.
5. Existing similarity score ≥ 0.60 → **review** with up to 3 candidates. **Fuzzy matches are never added automatically**, whatever the score.
6. Otherwise **unknown**: manual search or edit the text.

The 0.60 threshold only decides "suggest" versus "unknown"; it will be documented as untuned. States shown: Matched, Needs review (with the reason), Unknown.

## 8. Quantity and unit representation
Quantities are integers in thousandths of the **product's** unit (as in inventory). Conversion is a fixed table:

| Spoken | Product unit | Result |
|---|---|---|
| g / kg | kg or g | ×/÷ 1000 |
| ml / L | L or ml | ×/÷ 1000 |
| dozen | piece | × 12 |
| dozen | dozen | same |
| pieces | dozen | only exact multiples of 12, else review |
| packet, box, bottle, piece, custom | same unit only | mismatch → review |
| none | piece, packet, bottle, box, dozen | that many |
| none | kg, g, L, ml | review ("2 cheeni": 2 what?) |

No spoken quantity → 1 pre-filled, **review**. Fractions are rejected for whole-only units. The server applies the same table; the parser cannot override it. Note: prices allow whole paise, so products priced per g or ml are imprecise; kg and L are recommended.

**Merging:** confirmed mentions of one product become one cart line (5 + 2 = 7; 2 kg + 0.5 kg = 2.5 kg; 1.5 L + 500 ml = 2 L), showing the spoken phrases. Unresolved mentions stay separate.

## 9. Sale schema compatibility
Additive only; **no data migration**.
- Item: add `unit`, `unitLabel`, `quantityMilli`, `unitPricePaise`, `subtotalPaise`. Keep `quantity`, `unitPrice`, `subtotal` filled (decimals) so existing screens and queries keep working. `quantity` minimum changes from 1 to above 0.
- Sale: add `totalPaise`, `idempotencyKey`, `requestHash`, `schemaVersion: 2`. Keep `total`. `transcript` becomes optional (a bill built by manual search has none), capped at 500 characters.
- New partial unique index `{ shopId, idempotencyKey }`; old records have no key and are excluded.
- Old sales are not rewritten and render as today (no unit shown).
- **Line total** = quantityMilli × unitPricePaise ÷ 1000, rounded half up, in exact integer (BigInt) arithmetic. Total = sum of lines. No rupee rounding, tax or discount.

**Effect on analytics (needs your decision):** adding 0.5 kg to 10 packets is meaningless. Proposed: "Items sold" counts quantities for counted units, and 1 per weighed or measured line; top products are ranked by **revenue** and show the unit. This changes existing behaviour and one existing test.

## 10. Server-authoritative pricing
Request:
```json
{ "idempotencyKey": "…", "transcript": "…",
  "items": [{ "productId": "…", "quantity": 0.5, "unit": "kg", "expectedUnitPrice": 46 }] }
```
Server order: session → shape → idempotency lookup → load products **by id and shop** → each must exist, be active and not deleted → validate unit and quantity → price from `sellingPricePaise` → total → insert.
- Missing, deleted or other-shop products give the same "not available" error per line; inactive says so.
- `expectedUnitPrice` is **only compared, never used**. If it differs: 409 `PRICE_CHANGED` with current prices; the cart updates and the shopkeeper confirms again.
- Max 50 lines. The 1,000 quantity cap rises to 1,000,000 (5,000 g must be possible).
- **Breaking change:** the old body (client prices and totals) is rejected. Keeping it would leave the hole open.

## 11. Idempotency
- The client creates one random key per bill and keeps it until the save succeeds or the bill is cleared.
- Stored on the sale itself, so one atomic insert; no replica set needed.
- Hash of the canonical lines (product, quantity, unit). Same key and hash → 200 with the original sale, `repeated: true`, even if prices changed since. Same key, different lines → 409 `IDEMPOTENCY_KEY_REUSED` with the saved sale's summary: "An earlier version of this bill was already saved."
- Concurrent retries: unique index; the loser reads and returns the winner.
- Keys are shop-scoped and live as long as the sale (no expiry).
- Limit: a page reload loses the cart and key; re-entering the bill then is a new sale.

## 12. Stock warnings
Sum the cart quantity per product and compare with recorded stock; show "Recorded stock: 4 packet" on the line and in review candidates. Warn, never block, never deduct or reserve. The text will say sales do not reduce stock yet, so the figure can be higher than the shelf. Stock is refreshed when the page opens and after each save.

## 13. UI changes
- Persistent bill: each finished utterance or typed command is processed **once** and appended.
- Matched items go straight into the bill, highlighted and removable. Others wait in a "Needs review" list, excluded from the total. Save is disabled while that list has entries.
- Review card: spoken text, quantity, unit, candidates (name, unit, price, stock), reason, manual search, dismiss.
- Cart: change quantity, remove, manual product search and add, subtotal, clear with confirmation.
- Empty catalogue: explanation and link to Inventory (staff: ask the owner). Catalogue load failure: retry. Never the built-in list.
- Demo phrases are removed (they refer to the sample list).
- Existing hook, language selector, live transcript and "Why this match?" stay.
- Mobile layout without horizontal scrolling; keyboard operable; changes announced.
- An unsaved bill is still lost on reload, sign-out or session expiry.

## 14–15. Files
**Modify:** `nlp/{normalize,lexicon,quantities,segmentation,parser,similarity}.js`; `features/sales/{SaleSession,SaleReview,SaleLine,VoiceCapture,ExplainPanel,types}`; `pages/VoicePosPage.tsx`; `api/transactions.js`, `api/recentTransactions.ts`, `api/products.ts`; `analytics/helpers.js`; `features/dashboard/{RecentSales,TopProducts}.tsx`; server `models/Transaction.js`, `validation/validateSale.js`, `routes/{transactions,products}.js`, `services/{analytics,recentTransactions,shopScope}.js`, `app.js`; documents.
**Create:** `client/src/voice/{catalogue,units,match,cart}.ts`; components for the bill, review card and product search; server `services/saleBuilder.js`; tests; `VOICE_POS.md`.
**Unchanged:** speech hook, auth, inventory logic. `nlp/catalogue.js` remains for tests and the command-line demo only.

## 16. API changes
- `POST /api/transactions`: new body and responses above (201, 200 repeat, 400, 409).
- `GET /api/products/catalogue`: all active products with name, aliases, SKU, barcode, unit, selling price, stock; no purchase cost; any signed-in user of the shop.
- `GET /api/transactions` and analytics: add unit fields.

## 17. Database and migration risk
Additive fields and one partial index. No existing document is updated; no destructive step. Risk is low. Rolling back the code leaves new sales readable, though old code would show quantities without units. A copy of the database before the first run is still sensible. The 13 old, unassigned sales are unaffected.

## 18. Testing plan
- Parser: existing 42 cases unchanged; new cases for numbers, fractions, units, commands, decimals, collisions.
- Matching: exact, shared alias, partial name, fuzzy-never-adds, unknown, empty catalogue, built-in list never used for a shop.
- Units and cart: conversions, incompatibility, precision, merging, stock warnings, one-time processing.
- Server: pricing from the database, price change, deleted/inactive/foreign product, rounding, idempotent retry, concurrent retries, key reuse, cross-shop keys, old sales alongside new in analytics.
- UI: review, correction, manual add, edit, remove, clear, empty state, lost-response retry.
- Regressions: auth, inventory, dashboard, analytics; type check; build; browser at desktop and phone widths.
- **Existing tests that must change** because the contract changes: sale posts in six server test files, and `transactions.test.js`, `app.test.tsx`, `auth.test.tsx`. Each change will be listed. Their security and isolation assertions stay.
- **Microphone:** I cannot test it; the in-app browser blocks it. You run the phrases in Chrome or Edge in English and Hindi modes, recording what was said, what the browser wrote, and the result, so recognition errors are separated from parser errors. I will provide the sheet.

## 19. Acceptance matrix
Test catalogue: Parle-G, Maggi, Biscuit (packet); Sugar, Rice, Potato, Paneer, Flour, Tomato (kg); Milk (L); Eggs (piece); Water (bottle); with Hinglish and Hindi aliases.

| # | Phrase | Now | Planned |
|---|---|---|---|
| 1 | 10 Parle-G aur 5 Maggi add kar do | right + `kar` | Parle-G 10, Maggi 5 |
| 2 | 2 Maggi add karo | right + `karo` | Maggi 2 |
| 3 | 3 packet Maggi de do | right | Maggi 3 packet |
| 4 | Aadha kilo cheeni | wrong | Sugar 0.5 kg |
| 5 | Ek kilo chawal | wrong | Rice 1 kg |
| 6 | Do kilo aloo add kar do | wrong | Potato 2 kg |
| 7 | 250 gram paneer | wrong | Paneer 0.25 kg |
| 8 | Dedh litre doodh | wrong | Milk 1.5 L |
| 9 | Dhai kilo aata | wrong | Flour 2.5 kg |
| 10 | Pone kilo tamatar | wrong | Tomato 0.75 kg |
| 11 | Ek dozen anda | wrong | Eggs 12 piece |
| 12 | Gyarah biscuit packet | wrong | Biscuit 11 packet |
| 13 | Bees bottle paani | wrong | Water 20 bottle |
| 14 | Maggi aur Parle G add kar do | adds 1 each + `kar` | both in review, 1 pre-filled |
| 15 | 5 parle g aur 2 parle g | two lines | one line, 7 |
| 16 | 2 kilo cheeni aur aadha kilo cheeni | wrong | Sugar 2.5 kg |
| 17 | 1.5 litre milk aur 500 ml milk | wrong (qty 5) | Milk 2 L |
| 18 | 5 unknown product add karo | three unknowns | one unknown, 5, review |
| 19 | 10 Maggi add kar do | right + `kar` | Maggi 10, warning if stock < 10 |
| 20 | 5 packet Maggi, 2 kilo cheeni, aur 3 bottle paani bill bana do | wrong | Maggi 5, Sugar 2 kg, Water 3, no extras |

Each also gets a Devanagari variant. Any phrase that cannot be made reliable will be reported, not forced to pass.

## 20. Risks and trade-offs
- The browser may write words differently from the test text (brand names especially). Typed tests do not prove speech accuracy.
- Hindi mode depends on shops adding Hindi aliases.
- Never auto-adding fuzzy matches means more taps and fewer wrong bills.
- Command words that are also products (daal, paav) need context rules that cannot cover every sentence; doubtful cases go to review.
- `saath` can mean 60 or "with": treated as 60 only before a unit.
- Parsing runs in the browser: the server controls prices, units and ownership, not which product the shopkeeper chose.
- Large catalogues (thousands) may make matching slow; to be measured.
- A product named with its size ("Atta 5 kg") versus loose weight ("5 kg atta") is ambiguous → review.
- On the changeover day, analytics may list an old sample item and a real product separately.

## 21. Sequence
1. Parser: decimals, numbers, units, commands, empty list, tests. (medium)
2. Server: sale schema, pricing, idempotency, analytics, catalogue endpoint, tests. (medium)
3. Shop matching, units and cart logic, tests. (medium)
4. Voice POS screens. (large)
5. Regression, browser checks, documents, microphone sheet. (medium)

Steps 2 and 4 must land together for saving to work from the UI.

## 22. Git checkpoints
Start from `1e7e9ea`. One commit after step 1 (self-contained), one after steps 2–4 together, one for documents and fixes. Alternative: a `phase-4` branch merged after your review. I commit only if your approval says to.

## Decisions needed
1. Fuzzy matches are never added without a tap. **(recommended)**
2. No spoken quantity → review with 1 pre-filled. **(recommended)**
3. A bare number for a kg/L product → review. **(recommended)**
4. Reject the old sale request format. **(recommended)**
5. Analytics: new "items sold" rule and ranking by revenue. **(recommended)**
6. Price changed since the item was added → stop and re-confirm. **(recommended)**
7. Keep storing the transcript (optional, 500 characters), to improve matching later; or stop storing it. **(recommended: keep)**
8. Commit at the three checkpoints. **(recommended)**

Not included unless you ask: saving a corrected phrase as a new product alias from the review screen.
