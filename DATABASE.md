# BolPay — Database

MongoDB through Mongoose. A standalone server is enough so far.

## Collections

### users
`name`, `email` (unique, lowercase), `passwordHash` (not selected by default), `shopId` → shops (null until onboarding), `role` (`owner` | `staff`), `status` (`active` | `disabled`), `createdAt`, `updatedAt`.

### shops
`name`, `ownerId` → users, `category`, `phone`, `email`, `address { line1, line2, city, state, pincode }`, `currency` (INR), `timezone` (Asia/Kolkata), `language` (`en` | `hi`), timestamps.

### sessions
`tokenHash` (unique), `userId` → users, `expiresAt` (TTL index), timestamps.

### transactions
As before (`transcript`, `items[]`, `total`, `confirmedAt`, timestamps) plus **`shopId`** → shops. New index `{ shopId: 1, confirmedAt: -1 }`.

`shopId` is not marked required in the schema, so older records stay valid. Every write from the API sets it.

Starting the Phase 2 server creates the new collections and indexes. It does not change existing documents.

**Phase 4 fields** (all optional, absent on older sales): on each item `unit`, `unitLabel`, `quantityMilli`, `unitPricePaise`, `subtotalPaise`; on the sale `totalPaise`, `idempotencyKey`, `requestHash`, `schemaVersion: 2`. `quantity`, `unitPrice`, `subtotal` and `total` are still filled. Item quantity may now be below 1; `transcript` may be empty. New unique index `{ shopId, idempotencyKey }` for sales that have a key. No existing document is rewritten.

### products
Fields and rules: [PRODUCT_MODEL.md](PRODUCT_MODEL.md). Indexes: `{ shopId, isDeleted, name }`; unique `{ shopId, sku }` and `{ shopId, barcode }` for products that are not deleted and have the code.

### Checkout fields (Phase 6)
`transactions` gained `status`, `saleNumber`, `subtotalPaise`, `discount`, `payments`, `shop`, `soldBy`, and `items[].stockMovementId` (`schemaVersion` 3); unique index on (`shopId`, `saleNumber`). Older sales do not have these and were not changed. `shops` gained `upiId`, `upiName`. `stockmovements` gained type `sale` and `saleId`.

### Reversal fields (Phase 7)
`transactions.status` can be `reversed`, with `reversal` (`reason`, `reversedAt`, `reversedBy`, request id), `refunds[]` (`method`, `amountPaise`, `reference`, `recordedAt`, `recordedBy`, request id) and `refundedPaise`. `stockmovements` gained type `sale_reversal`, `reversalId`, and an index on (`shopId`, `saleId`). Nothing is deleted.

### customers (Phase 8)
`shopId`, `code` (unique per shop), `name`, `phone` (unique per shop when present), `address`, `notes`, `status`, `balancePaise`, `ledgerSeq`, `createdBy`, timestamps. Never deleted.

### ledgerentries (Phase 8)
Append-only. `shopId`, `customerId`, `seq` (unique per customer), `type`, `amountPaise`, `effectPaise`, `balanceAfterPaise`, `saleId`, `saleNumber`, `reversalId`, `number`, `method`, `reference`, `description`, `recordedBy`, `requestId`, `createdAt`. Unique (`shopId`, `saleId`, `type`) and (`shopId`, `requestId`).

`transactions` gained `customer` and `creditPaise`; `counters` gained `customerSeq` and `paymentSeq`. No existing record was changed.

### suppliers, purchases, supplierentries (Phase 9)
`suppliers`: `code`, `name`, `phone` (unique per shop when present), `email`, `address`, `gstin`, `notes`, `status`, `balancePaise`, `ledgerSeq`. `purchases`: `number`, supplier as it was, `invoiceNumber`, `purchaseDate`, `items`, `subtotalPaise`, `discount`, `totalPaise`, `payments`, `paidPaise`, `payablePaise`, `status`, `reversal`, `createdBy`, request id and fingerprint. `supplierentries`: append-only, like `ledgerentries`. `stockmovements` gained types `purchase`, `purchase_reversal` and `purchaseId`; `counters` gained `supplierSeq`, `purchaseSeq`, `supplierPaymentSeq`. No existing record was changed.

### counters
One document per shop: `shopId` (unique), `seq`, the last sale number used.

MongoDB must run as a replica set: [MONGODB_REPLICA_SET_SETUP.md](MONGODB_REPLICA_SET_SETUP.md).

### stockmovements
Append-only stock history: `shopId` → shops, `productId` → products, `productName`, `unit`, `unitLabel`, `type`, `deltaMilli`, `beforeMilli`, `afterMilli`, `reason`, `userId` → users, `userName`, `requestId`, `seq`, `createdAt`. Indexed by shop and time, by product and time, and unique on `{ productId, seq }`.

Phase 3 adds only these two collections. No existing document is changed and no migration is needed. Sales saved before Phase 4 refer to the built-in product list, not to these products.

## Migrating sales saved before accounts

Records without `shopId` belong to no shop and are shown to nobody. They are kept as they are until you assign them.

**State on 26 November 2026:** the local `bolpay` database holds 13 such records (total ₹625, dated 8 October 2026).

### Steps (PowerShell, in `server`)

1. Register in the app and finish shop setup.
2. Preview (changes nothing):

```powershell
node scripts/assign-legacy-transactions.js --email you@example.com
```

3. Apply. A backup is written to `server/backups/` first:

```powershell
node scripts/assign-legacy-transactions.js --email you@example.com --apply
```

4. To undo, pass the backup file that step 3 printed:

```powershell
node scripts/assign-legacy-transactions.js --revert backups/transactions-<time>.json
```

### What it does
- Adds `shopId` to records that have none. No other field changes, including `updatedAt`.
- Running it again finds nothing to do.
- Undo removes `shopId` only from the records in that backup that still belong to that shop.
- It assigns **all** unowned records to one shop; use it only if they are all that shop's.

Rehearsed on a copy of the 13 records: preview changed nothing, apply assigned 13, and undo returned a byte-identical collection. The real database was not changed.

For a full backup as well, use `mongodump` if MongoDB Database Tools are installed.

### Final release
`expenses` (new): `number`, `category`, `amountPaise`, `date`, `description`, `method`, `supplierId`, `vendorName`, `notes`, `status` (`active`, `cancelled`), `cancellation`, `history`, `revision`, `createdBy`, request id and fingerprint. `transactions.items.costPaise` (optional, new sales only), `counters.expenseSeq`, and ledger entry type `adjustment` in `ledgerentries` and `supplierentries`. No existing record was changed.

Backups: `node scripts/backup.js` ([DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)).

## Older records
New sales keep exact paise; sales saved before Phase 4 keep only floating-point rupees.
