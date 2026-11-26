# BolPay — Product Model and Validation Rules

Related: [INVENTORY_ARCHITECTURE.md](INVENTORY_ARCHITECTURE.md), [API.md](API.md), [DATABASE.md](DATABASE.md)

## Fields (`products`)

| Stored field | API field | Rule |
|---|---|---|
| `shopId` | not exposed | From the signed-in user; never from the request |
| `name` | `name` | Required, up to 100 characters |
| `sku` | `sku` | Optional, up to 40; letters, numbers, spaces, `. _ / -`; stored in capitals |
| `barcode` | `barcode` | Optional, 3–64 characters without spaces |
| `category` | `category` | Optional free text, up to 40 |
| `description` | `description` | Optional, up to 500 |
| `sellingPricePaise` | `sellingPrice` | Required, ₹0–1,00,00,000, at most 2 decimals |
| `costPricePaise` | `costPrice` | Optional (`null` = unknown); same limits; owner only |
| `unit` | `unit` | `piece`, `packet`, `bottle`, `box`, `dozen`, `kg`, `g`, `l`, `ml`, `other` |
| `customUnit` | `customUnit` | Required when `unit` is `other`, up to 16 |
| `stockMilli` | `stock` | 0–10,00,000; accepted only when creating |
| `minStockMilli` | `minStock` | Same limits; 0 = no low-stock warning |
| `aliases` | `aliases` | Up to 20, each up to 60; lowercased, spaces tidied, duplicates removed |
| `status` | `status` | `active` (default) or `inactive` |
| `isDeleted`, `deletedAt` | `isDeleted` | Soft delete |
| `createdBy`, `createdAt`, `updatedAt` | timestamps | |
| `revision`, `pendingMovement` | not exposed | Internal (see the architecture document) |

All rules are enforced by the server (`validation/validateProduct.js`); the form repeats the basic ones for quicker feedback. Unlisted fields are ignored.

## Exact numbers

- **Money** is stored in whole paise. The API reads and writes rupees.
- **Quantities** are stored as whole thousandths of the product's unit (1.25 kg = `1250`). Piece, packet, bottle, box, dozen, g and ml accept whole numbers only; kg, L and custom units accept 3 decimals.
- Prices are per one unit. There is no conversion between units (g is not turned into kg).
- Old sales keep their floating-point rupee amounts; they were not migrated.

## Changing the unit
Allowed only while stock is 0, so that 5 kg cannot silently become 5 g. Set the stock to 0 with an adjustment first. History records keep the unit they were made in.

## SKU and barcode policy
- Both are optional. Blank values never clash.
- Each must be unique **within a shop** among products that are not deleted (inactive products still hold theirs). Different shops may use the same codes.
- Enforced by partial unique indexes, so two simultaneous requests cannot both succeed.
- A duplicate returns 409 `DUPLICATE_SKU` or `DUPLICATE_BARCODE`; nothing is overwritten or merged.
- **Deleted products release their codes.** Another product may then use them. Restoring the deleted product is refused (409) while its code is taken; change the other product's code first.
- Product names do not have to be unique.

## Barcode scanning
Scan & Sell matches `barcode` exactly (with the UPC-A / EAN-13 equivalence in [BARCODE_SCANNER.md](BARCODE_SCANNER.md)). Enter the number printed under the bars.

## Voice aliases
Used by Voice POS to match speech, and searchable. For Hindi speech mode, add the Devanagari spelling as an alias. Saving an alias that another product also uses is allowed but returns `aliasWarnings`, because Voice POS will have to ask which product was meant.
