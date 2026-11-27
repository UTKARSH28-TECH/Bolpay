# BolPay — Inventory Architecture (Phase 3)

Related: [PRODUCT_MODEL.md](PRODUCT_MODEL.md), [API.md](API.md)

## Parts

| File | Role |
|---|---|
| `server/models/Product.js`, `StockMovement.js` | Data |
| `server/services/inventory.js` | Every stock change, stock status, overview |
| `server/services/units.js` | Units, exact quantity and money conversion |
| `server/routes/products.js`, `inventory.js` | Endpoints |
| `client/src/pages/InventoryPage.tsx`, `ProductDetailPage.tsx`, `ProductFormPage.tsx` | Screens |
| `client/src/features/inventory/` | Adjustment dialog, history, alias editor, badges |

## Adjustment rules

| Type | You give | Reason | Effect |
|---|---|---|---|
| `initial` | opening stock at creation | automatic | cannot be requested separately |
| `stock_in` | quantity > 0 | optional | adds |
| `stock_out` | quantity > 0 | required | removes |
| `correction` | the right stock level | required | fixes a wrong entry; must differ |
| `count` | the counted stock level | required | records a shelf count, even if it matches |

- Stock can never go below zero. There is no override.
- Stock changes only through these. `PUT /products/:id` refuses a `stock` field.
- Only the shop owner may adjust. Deleted products cannot be adjusted.
- A finalized sale deducts stock in the same transaction as the sale, as a `sale` movement ([PHASE6_REPORT.md](PHASE6_REPORT.md)). A sale that would take stock below zero is refused. Reversing a sale adds the quantities back as `sale_reversal` movements ([PHASE7_REPORT.md](PHASE7_REPORT.md)). Receiving a purchase adds stock as `purchase` movements, and reversing it takes it out ([PHASE9_REPORT.md](PHASE9_REPORT.md)).

## Stock movement history (`stockmovements`)

Each record: product, shop, name and unit at the time, type, change, stock before and after, reason, user id and name, optional request id, sequence number, time. There is no API to edit or delete records, and deleting a product keeps them. (Someone with direct database access still could.)

## Consistency without database transactions

The local MongoDB is a standalone server, which cannot update two collections in one transaction. So:

1. **One atomic update** of the product changes the stock and stores the movement on the same document (`pendingMovement`).
2. The movement is copied to `stockmovements` and cleared from the product.

If the server stops between the two, the movement is still on the product. It is copied before the next change to that product, and when the product or history is read. Copying twice is harmless (same record id). Result: stock cannot change without a history record, although that record can reach the history list a little later.

Until it is copied, the inventory overview already shows the new stock.

**Concurrent changes:** the update applies only if the product's `revision` is still the one the new stock was calculated from; otherwise it recalculates (up to 50 attempts, then 409). No change is lost and stock cannot go negative.

**Retries:** the screen sends a `requestId`. Re-sending the same change, for example after a lost connection, is answered with the original record and `repeated: true`. The id changes when the entry is edited.

Since Phase 6 MongoDB runs as a single-node replica set. Checkout uses real transactions; manual adjustments keep the method above.

## Stock status

- **Out of stock:** stock is 0.
- **Low:** above 0 and at or below the threshold (when a threshold is set).
- **In stock:** otherwise.

Low and out-of-stock counts and lists cover active, not deleted products. The overview totals stock separately per unit, and values stock at purchase cost (products without a cost are left out and counted).

## Shop isolation and roles

- The shop id always comes from the session (`req.auth.shopId`); none is accepted from the request.
- Every product and movement query includes it. Another shop's product id gives 404.
- Staff can view products and history. Only the owner can create, edit, delete, restore or adjust, and only the owner is sent purchase costs and stock value.
- Tests: `server/test/inventory.test.js`.

## Search

`GET /api/products?q=` matches part of the name, SKU, barcode or an alias, ignoring case; the text is never treated as a pattern. `?barcode=` is an exact match, ready for scanning in Phase 5. Matching is a scan within one shop's products, which suits a few thousand items; a larger catalogue would need a search index.
