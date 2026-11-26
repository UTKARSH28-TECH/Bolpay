# BolPay — Database

MongoDB through Mongoose. A standalone server is enough for Phase 2.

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

## Not done yet
Money is still stored as floating-point rupees and there is no `status` field for reversals. Both were deferred to avoid rewriting financial records in this phase; see [ROADMAP.md](ROADMAP.md).
