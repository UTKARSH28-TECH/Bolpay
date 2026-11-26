// Turns a validated request into a sale record, using the shop's own products for every price and rule.
import { createHash } from "node:crypto";
import { convertQuantity, fromMilli, fromPaise, linePaise, toMilli, toPaise, unitLabel } from "./units.js";

/** Identifies what was sold (not at what price), to tell a retry from a different bill. */
export const requestHash = (lines) =>
  createHash("sha256")
    .update(JSON.stringify(lines.map((l) => [l.productId, toMilli(l.quantity, l.unit), l.unit])))
    .digest("hex");

/**
 * Returns { sale } or { problems: [{ index, productId, error }] } or { priceChanges: [...] }.
 * `products` must already be limited to the signed-in shop and to products that are not deleted.
 */
export function buildSale(lines, products) {
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const problems = [];
  const priceChanges = [];
  const items = [];

  lines.forEach((line, index) => {
    const product = byId.get(line.productId);
    const problem = (error) => problems.push({ index, productId: line.productId, error });
    // Another shop's product, a deleted one and a made-up id are indistinguishable on purpose.
    if (!product) return problem("This product is not available.");
    if (product.status !== "active") return problem(`${product.name} is inactive and cannot be sold.`);

    const quantityMilli = convertQuantity(line.quantity, line.unit, product.unit);
    if (!(quantityMilli > 0)) {
      return problem(`${product.name} is sold per ${unitLabel(product.unit, product.customUnit)}; that quantity or unit does not fit.`);
    }
    // The browser's price is only compared, never used.
    if (line.expectedUnitPrice !== undefined && toPaise(line.expectedUnitPrice) !== product.sellingPricePaise) {
      priceChanges.push({ index, productId: line.productId, name: product.name, unitPrice: fromPaise(product.sellingPricePaise) });
    }

    const subtotalPaise = linePaise(quantityMilli, product.sellingPricePaise);
    items.push({
      productId: String(product._id),
      productName: product.name,
      unit: product.unit,
      unitLabel: unitLabel(product.unit, product.customUnit),
      quantityMilli,
      unitPricePaise: product.sellingPricePaise,
      subtotalPaise,
      // Decimal copies, read by the dashboard and analytics.
      quantity: fromMilli(quantityMilli),
      unitPrice: fromPaise(product.sellingPricePaise),
      subtotal: fromPaise(subtotalPaise),
      ...line.match
    });
  });

  if (problems.length) return { problems };
  if (priceChanges.length) return { priceChanges };
  const totalPaise = items.reduce((sum, item) => sum + item.subtotalPaise, 0);
  return { sale: { items, totalPaise, total: fromPaise(totalPaise), schemaVersion: 2 } };
}
