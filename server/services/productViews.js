// What leaves the server for products and stock history. Purchase cost is sent to owners only.
import { stockStatus } from "./inventory.js";
import { fromMilli, fromPaise, unitLabel } from "./units.js";

export const publicProduct = (p, { includeCost }) => ({
  id: String(p._id),
  name: p.name,
  sku: p.sku ?? "",
  barcode: p.barcode ?? "",
  category: p.category,
  description: p.description,
  sellingPrice: fromPaise(p.sellingPricePaise),
  ...(includeCost && { costPrice: p.costPricePaise === null || p.costPricePaise === undefined ? null : fromPaise(p.costPricePaise) }),
  unit: p.unit,
  customUnit: p.customUnit,
  unitLabel: unitLabel(p.unit, p.customUnit),
  stock: fromMilli(p.stockMilli),
  minStock: fromMilli(p.minStockMilli),
  stockStatus: stockStatus(p),
  aliases: [...p.aliases],
  status: p.status,
  isDeleted: p.isDeleted,
  deletedAt: p.deletedAt,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt
});

export const publicMovement = (m) => ({
  id: String(m._id),
  productId: String(m.productId),
  productName: m.productName,
  unitLabel: m.unitLabel,
  type: m.type,
  change: fromMilli(m.deltaMilli),
  before: fromMilli(m.beforeMilli),
  after: fromMilli(m.afterMilli),
  reason: m.reason,
  userName: m.userName,
  createdAt: m.createdAt
});
