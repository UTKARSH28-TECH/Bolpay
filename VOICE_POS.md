# BolPay — Voice POS (Phase 4)

Related: [API.md](API.md), [DATABASE.md](DATABASE.md), [PRODUCT_MODEL.md](PRODUCT_MODEL.md), [MICROPHONE_TEST.md](MICROPHONE_TEST.md), [PHASE4_PLAN.md](PHASE4_PLAN.md)

## Flow

speech or typing → parser (`nlp/`) → shop matching and units (`voice/interpret.ts`) → review or bill (`voice/cart.ts`) → `POST /api/transactions` → server prices and saves

- An utterance is processed once, when listening ends. Live text is never added.
- Each command **adds to** the bill.
- The bill survives moving between pages; it is lost on reload, sign-out or session expiry.
- Products, prices and stock are fetched when the page opens and after each save.
- The built-in sample list (`nlp/catalogue.js`) is used only by parser tests and `npm run nlp:demo`. A shop with no products cannot bill.

## What the parser understands

- **Commands** (dropped): add, add kar do, add karo, daal do, jod do, laga do, de do, bhej do, kar do, bill bana do, chahiye, please, put, sell, and Hindi forms.
- **Numbers:** 1–19, 20–90 in tens, 25, `sau`, "do sau", English words and "twenty five", digits, decimals. Other irregular Hindi numbers (for example *baais*, 22) are not known and show up as an unknown item.
- **Fractions:** aadha/half, paav, dedh, dhai, sawa, saade, paune/pone, `1/2`, `1/4`, `½`.
- **Units:** piece, packet, box, bottle, kg, g, L, ml, dozen, with Hindi forms. One-letter `g` and `l` count only after a number.
- A product's own name wins over a command word ("ek kilo daal"). "daal do" after a finished item means "put it in".
- `saath` is 60 only before a unit; otherwise it is left as an ordinary word.

Word lists are in `nlp/lexicon.js`.

## Matching rules, in order

| Rule | Result |
|---|---|
| Exact name or alias of one product | added, if the quantity is clear |
| Same name or alias on several products | review: choose one |
| Exact SKU or barcode | added, if the quantity is clear |
| All words appear in product names | review: candidates |
| Similarity score ≥ 0.60 | review: up to 3 suggestions |
| Otherwise | unknown: search, edit or dismiss |

Similar spellings are never added automatically, whatever the score. The score is `0.6 × Levenshtein + 0.4 × character TF-IDF`; the weight and 0.60 threshold are initial values, not tuned on real speech.

**Hindi:** the built-in Hindi product words are switched off for shops. "चीनी" finds Sugar only if Sugar has that alias.

## Quantity and unit rules

| Spoken unit | Product unit | Result |
|---|---|---|
| g, kg | kg, g | converted |
| ml, L | L, ml | converted |
| dozen | piece | × 12 |
| pieces | dozen | only multiples of 12 |
| packet, box, bottle, piece | a different one | review |
| none | piece, packet, bottle, box, dozen, custom | that many |
| none | kg, g, L, ml | review |

No spoken quantity always means review (1 is pre-filled for counted units). Whole-only units refuse fractions. The server applies the same conversions again.

Confirmed mentions of one product merge into one line.

## Saving

- The request names products, quantities and units. The server loads them from the signed-in shop and calculates every amount; line totals are rounded half up to the paisa.
- Unavailable, inactive or other-shop products refuse the whole sale.
- If a price changed since the item was shown, nothing is saved and the bill shows the new price to confirm.
- Each bill has one **idempotency key**. Saving again with the same items returns the first sale. The same key with different items is refused with "an earlier version was already saved". Keys are per shop and kept with the sale.
- Stock above the recorded level blocks the sale. Completed sales deduct stock (Phase 6).

## Speed

On the development machine, one command took about 7 ms (100 products), 33 ms (500), 134 ms (2,000) and 423 ms (5,000); the first command after loading takes about twice as long. Measured with synthetic names.

## Known limitations
- Real speech accuracy has not been measured.
- A reload loses the bill and its key; entering it again then creates a new sale.
- "5 kg atta" for a product named "Atta 5 kg" goes to review.
- Corrections by voice ("nahi, teen") are not understood; edit the bill instead.
- A spoken price ("50 rupay ki chips") is ignored.
- At most 50 lines per bill.
- A review choice is not remembered as a new alias.
