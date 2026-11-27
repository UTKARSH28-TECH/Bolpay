# BolPay — API

All paths are under `/api`. JSON in and out. Responses include `success`; failures include `error`, sometimes `code` and, for form errors, `fields`.

**Writes** (`POST`, `PUT`, `DELETE`) must send `Content-Type: application/json`, even with an empty body `{}`.
**Sign-in** is the session cookie.

| Method and path | Needs | Purpose |
|---|---|---|
| `GET /health` | nothing | Database status |
| `POST /auth/register` | nothing | Create an account and sign in |
| `POST /auth/login` | nothing | Sign in |
| `POST /auth/logout` | nothing | Revoke the session and clear the cookie |
| `GET /auth/me` | session | Current user and shop |
| `POST /auth/password` | session | Change password |
| `GET /shop/me` | session | My shop |
| `PUT /shop/me` | session, owner | Create or replace my shop's details |
| `GET /transactions?limit=1..50` | session, shop | Latest sales of my shop |
| `POST /transactions` | session, shop | Checkout: save a sale and deduct stock |
| `GET /transactions/history` | session, shop | Search and page through sales |
| `GET /transactions/:id` | session, shop | One sale with its stock records |
| `POST /transactions/:id/reversal` | owner | Reverse a whole sale |
| `POST /transactions/:id/refunds` | owner | Record money handed back |
| `GET /products/catalogue` | session, shop | Active products for Voice POS |
| `GET /products/lookup?barcode=` | session, shop | Products carrying a barcode |
| `GET /analytics/today` | session, shop | Today's figures for my shop |
| `GET /customers`, `GET /customers/:id` | session, shop | List, search, details |
| `POST /customers`, `PUT /customers/:id` | session, shop (status: owner) | Add, edit, deactivate |
| `GET /customers/:id/ledger`, `.../ledger/:entryId` | session, shop | Khata entries |
| `GET /customers/:id/statement?from&to` | session, shop | Statement |
| `POST /customers/:id/repayments` | session, shop | Record money received |
| `POST /customers/:id/balance-refunds` | owner | Record money handed back |
| `GET`, `POST /suppliers`; `GET`, `PUT /suppliers/:id` | owner | List, add, details, edit |
| `GET /suppliers/:id/ledger`, `.../ledger/:entryId` | owner | Supplier ledger |
| `POST /suppliers/:id/payments`, `.../refunds-received` | owner | Record money paid or received back |
| `GET`, `POST /purchases`; `GET /purchases/:id` | owner | Search, receive, details |
| `POST /purchases/:id/reversal` | owner | Reverse a purchase |
| `GET /products`, `GET /products/:id` | session, shop | List, search, details |
| `POST /products`, `PUT /products/:id` | owner | Create, edit |
| `DELETE /products/:id`, `POST /products/:id/restore` | owner | Soft delete, restore |
| `GET /inventory` | session, shop | Overview |
| `GET /inventory/low-stock` | session, shop | Active products out of or low on stock |
| `GET /inventory/history` | session, shop | Stock movements |
| `POST /inventory/adjustments` | owner | Change stock |

No endpoint takes a shop or user id.

## Authentication

`POST /auth/register` — `{ "name", "email", "password" }` → 201
`POST /auth/login` — `{ "email", "password" }` → 200

```json
{ "success": true,
  "user": { "id": "…", "name": "…", "email": "…", "role": "owner" },
  "shop": null }
```

`GET /auth/me` returns the same shape. `POST /auth/password` — `{ "currentPassword", "newPassword" }`; a wrong current password is 400, not 401.

## Shop

`PUT /shop/me` → 201 when it creates, 200 when it updates. It **replaces** the editable details: omitted optional fields become empty.

```json
{ "name": "Sharma General Store", "category": "kirana",
  "phone": "9876543210", "email": "",
  "address": { "line1": "", "line2": "", "city": "Patna", "state": "", "pincode": "800001" },
  "language": "en", "currency": "INR", "timezone": "Asia/Kolkata" }
```

Only `name` (2–80) and `category` are required. Categories: `kirana`, `snacks_tea`, `bakery`, `pharmacy`, `stationery`, `electronics`, `clothing`, `other`. Language `en` or `hi`; currency `INR`.

## Expenses, insights, reports, assistant (owner only)

- `GET /expenses`: `q`, `category`, `from`, `to`, `status` (`active` default, `cancelled`, `all`), `page`. Also returns `filteredAmount`, `byCategory`, `todayAmount`, `monthAmount`, `today`.
- `POST /expenses`: `{ requestId, category, amount, date, description, method: cash|upi|card|bank, supplierId?, vendorName?, notes? }`. 201, 200 `repeated`, 409 `IDEMPOTENCY_KEY_REUSED`. `GET /expenses/:id`.
- `PUT /expenses/:id`: the same fields and `revision`; 409 `CHANGED`. `POST /expenses/:id/cancel`: `{ reason }`. There is no delete.
- `GET /insights?range=today|yesterday|7d|30d|week|month|lastmonth|custom&from&to` (custom: at most 366 days).
- `GET /reports/:type?range&from&to&q`, type: `sales`, `transactions`, `products`, `inventory`, `movements`, `purchases`, `payables`, `khata`, `expenses`, `profit`, `restock`.
- `GET /assistant` (suggestions), `POST /assistant` `{ question }` (200 characters; 60 a minute).

## Account corrections and supplier statements

- `POST /customers/:id/adjustments`, `POST /suppliers/:id/adjustments` (owner): `{ requestId, direction: increase|decrease, amount, reason }`. Adds an `adjustment` ledger entry.
- `GET /suppliers/:id/statement?from&to`: like the customer statement.

## Suppliers and purchases

Purchase body: `{ requestId, supplierId, purchaseDate: "YYYY-MM-DD", invoiceNumber?, notes?, items: [{ productId, quantity, unit, unitCost }], discount?, payments?: [{ method: cash|upi|bank, amount, reference? }] }`. Totals are calculated by the server. 201, or 200 `repeated`; 400 `INVALID_SUPPLIER`, `INVALID_ITEMS`, `INVALID_TOTAL`, `INVALID_DISCOUNT`; 409 `PAYMENT_EXCEEDS_TOTAL`, `DUPLICATE_INVOICE`, `IDEMPOTENCY_KEY_REUSED`. `GET /purchases`: `q`, `supplier`, `from`, `to`, `status` (`received`, `reversed`), `page`. Money body: `{ requestId, method, amount, reference? }`; 409 `EXCEEDS_PAYABLE`, `EXCEEDS_CREDIT`. Reversal: `{ requestId, reason }`; 409 `NOT_REVERSIBLE`, `ALREADY_REVERSED`.

## Customers and khata

Customer body: `name` (2–80), `phone`, `address`, `notes`, `status`. Balances are never read from a request. `GET /customers`: `q`, `status` (`active`, `inactive`, `all`), `due=true`, `page`, `limit`; also answers `outstanding: { amount, customers }`. Money body: `{ requestId, method: cash|upi|card, amount, reference? }`; 409 `EXCEEDS_BALANCE` / `EXCEEDS_ADVANCE` (`available`), `IDEMPOTENCY_KEY_REUSED`. 409 `DUPLICATE_PHONE`.

Checkout takes `customerId` (optional) and the payment method `credit` (needs a customer); 400 `INVALID_CUSTOMER`. `GET /transactions/history` also filters by `customer` and `method=credit`. A sale's refunds are limited to the amount less its `credit`.

## Checkout

`POST /transactions` also takes `discount` (optional: `{ "type": "amount" | "percent", "value" }`) and `payments` (required: `[{ "method": "cash" | "upi" | "card", "amount", "reference"?, "received"? }]`, each method once; UPI needs `received: true`). Payments must equal the subtotal less the discount.

| Answer | Meaning |
|---|---|
| 201 / 200 with `repeated` | Saved / this checkout was already saved |
| 409 `INSUFFICIENT_STOCK` | `items`: name, requested, available |
| 409 `PAYMENT_MISMATCH` | `payable` is the correct amount |
| 409 `PRICE_CHANGED`, `IDEMPOTENCY_KEY_REUSED` | As before |
| 400 `INVALID_ITEMS`, `INVALID_DISCOUNT` | Nothing saved |
| 503 `TRANSACTIONS_UNAVAILABLE` | MongoDB is not a replica set |

`PUT /shop/me` also accepts `upiId` and `upiName`; when not sent they are kept.

## History, reversal and refunds

`GET /transactions/history` query, all optional: `number` (`12` or `S-000012`), `amount` (exact), `from`, `to` (`YYYY-MM-DD` in the shop's time zone), `method` (`cash`, `upi`, `card` = includes it; `split`), `status` (`completed`, `reversed`), `page`, `limit` (1–50, default 20). Answers `{ sales, total, page, limit, timeZone }`.

`GET /transactions/:id` → `{ transaction, movements, reversible, reversalBlocked?, timeZone }`.

Reversal: `{ "requestId", "reason" }` (3–200). 201, or 200 `repeated`; 409 `ALREADY_REVERSED` or `NOT_REVERSIBLE`.

Refund: `{ "requestId", "method", "amount", "reference"? }`. 201, or 200 `repeated`; 409 `NOT_REVERSED`, `REFUND_TOO_LARGE` (`remaining`) or `IDEMPOTENCY_KEY_REUSED`.

## Sales

`POST /transactions` (changed in Phase 4; the old body with client prices is rejected):

```json
{ "idempotencyKey": "8-64 letters, numbers, - or _", "transcript": "optional, up to 500",
  "items": [{ "productId": "…", "quantity": 0.5, "unit": "kg", "expectedUnitPrice": 46, "decision": "accept" }] }
```

`expectedUnitPrice` is optional and only compared. `decision` is `accept` or `confirmed` (default); `matchedAlias` and the three scores are optional. 1–50 lines.

| Response | Meaning |
|---|---|
| 201 `{ transaction }` | Saved. Items carry `productName`, `quantity`, `unit`, `unitLabel`, `unitPrice`, `subtotal` and the exact `…Milli` / `…Paise` values |
| 200 `{ transaction, repeated: true }` | This key already saved these items |
| 400 `INVALID_ITEMS` with `items[]` | Product unavailable or inactive, or quantity/unit does not fit |
| 400 with `details[]` | Malformed request |
| 409 `PRICE_CHANGED` with `items[]` | Nothing saved; current prices given |
| 409 `IDEMPOTENCY_KEY_REUSED` | The key belongs to a different bill, already saved |

## Catalogue

`GET /products/catalogue` returns `{ products }`: `id`, `name`, `aliases`, `sku`, `barcode`, `unit`, `customUnit`, `unitLabel`, `sellingPrice`, `stock`. Active products only; no purchase cost; at most 5,000.

## Barcode lookup

`GET /products/lookup?barcode=…` → `{ barcode, matches }`. Spaces are removed; 3–64 printable characters, else 400. Only this shop's non-deleted products. A UPC-A also matches its EAN-13 form (leading zero); exact matches take priority. Each match has the catalogue fields plus `status` (`active` or `inactive`). An unknown barcode is `matches: []`, not an error.

## Recent sales and analytics

Items include `unitLabel` when recorded. In analytics, "items sold" adds the quantity of counted units and 1 for each weighed or measured line; top products are grouped by product and unit, carry `unit`, and are ranked by revenue.

## Products

`GET /products` query (all optional): `q` (name, SKU, barcode, alias), `barcode` (exact), `category`, `stock` (`all`, `in`, `low`, `out`), `status` (`all`, `active`, `inactive`), `deleted=true`, `page`, `limit` (1–200, default 50). With `stock=low` or `out` the status defaults to `active`. Returns `{ products, total, page, limit }`, sorted by name.

`POST /products` → 201. `PUT /products/:id` replaces the editable details; omitted optional fields are cleared and `stock` is refused.

```json
{ "name": "Sugar", "unit": "kg", "sellingPrice": 46, "costPrice": 41,
  "stock": 3.5, "minStock": 5, "sku": "SUG-1", "barcode": "890000000001",
  "category": "Grocery", "description": "", "aliases": ["cheeni"], "status": "active" }
```

Both return `{ product, aliasWarnings: [{ alias, usedBy }] }`. A product also has `id`, `unitLabel`, `stockStatus` (`in`, `low`, `out`), `isDeleted`, `deletedAt` and timestamps. `costPrice` is sent to owners only. Rules: [PRODUCT_MODEL.md](PRODUCT_MODEL.md).

## Inventory

`GET /inventory` returns `overview`: `totalProducts`, `inactiveProducts`, `deletedProducts`, `lowStock`, `outOfStock`, `stockByUnit`, `categories`, and for owners `stockValue`, `productsWithoutCost`.

`GET /inventory/history` query: `productId`, `page`, `limit` (1–100, default 20). Newest first.

`POST /inventory/adjustments` → 201, or 200 with `repeated: true` for a repeated `requestId`:

```json
{ "productId": "…", "type": "stock_out", "quantity": 2, "reason": "Damaged", "requestId": "8-64 characters" }
```

`correction` and `count` send `newStock` instead of `quantity`. Removing more than is in stock is 409. Rules: [INVENTORY_ARCHITECTURE.md](INVENTORY_ARCHITECTURE.md).

## Status codes

| Code | Meaning |
|---|---|
| 400 | Invalid input |
| 401 `UNAUTHENTICATED` | No valid session (also: wrong email or password at sign-in) |
| 403 `SHOP_REQUIRED` / `BAD_ORIGIN` | Onboarding unfinished / request from a disallowed site. Also: staff changing the shop, products or stock |
| 404 | Unknown path, `SHOP_REQUIRED` on `GET /shop/me`, or a product that is not in your shop |
| 409 | Email already used, shop already set up, `DUPLICATE_SKU`, `DUPLICATE_BARCODE`, or not enough stock |
| 413 / 415 | Body too large / not JSON |
| 429 `RATE_LIMITED` | Too many attempts |
| 503 | Database unavailable |
