// The bill being built. It is independent of the transcript: each finished utterance adds to it.
import type { PaymentInput } from "../checkout/checkout.ts";
import { addQuantities, isValidQuantity, linePaise } from "./units.ts";
import type { CatalogueProduct, MatchKind, Mention, ParsedMeta, ParserItem } from "./types.ts";

export interface CartLine {
  productId: string;
  /** Text, so the field can be edited freely; validated before saving. */
  quantity: string;
  /** What was said for this line (empty when added by hand). */
  phrases: string[];
  decision: "accept" | "confirmed";
  explain: Array<{ item: ParserItem; meta: ParsedMeta; how: MatchKind }>;
}

export type PendingMention = Mention & { id: number };

export type SaveState =
  | { status: "idle" | "saving" }
  | { status: "saved"; transactionId: string; saleNumber?: string; total: number; repeated: boolean }
  | { status: "error"; error: string; code?: string };

export interface Cart {
  lines: CartLine[];
  pending: PendingMention[];
  heard: string[];
  /** One per bill: re-sent on every save attempt, so a retry cannot create a second sale. */
  saleKey: string;
  save: SaveState;
  nextId: number;
}

export const newSaleKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export const emptyCart = (saleKey = newSaleKey()): Cart => ({ lines: [], pending: [], heard: [], saleKey, save: { status: "idle" }, nextId: 1 });

export type CartAction =
  | { type: "heard"; transcript: string; mentions: Mention[] }
  | { type: "resolve"; id: number; productId: string; quantity: number }
  | { type: "dismiss"; id: number }
  | { type: "add"; productId: string; quantity: number }
  | { type: "quantity"; productId: string; quantity: string }
  | { type: "remove"; productId: string }
  | { type: "save"; save: SaveState }
  | { type: "clear" };

function merge(lines: CartLine[], added: Omit<CartLine, "quantity"> & { quantity: number }): CartLine[] {
  const existing = lines.find((l) => l.productId === added.productId);
  if (!existing) return [...lines, { ...added, quantity: String(added.quantity) }];
  const current = Number(existing.quantity);
  return lines.map((l) =>
    l !== existing
      ? l
      : {
          ...l,
          quantity: String(Number.isFinite(current) && current > 0 ? addQuantities(current, added.quantity) : added.quantity),
          phrases: [...l.phrases, ...added.phrases],
          decision: l.decision === "accept" && added.decision === "accept" ? "accept" : "confirmed",
          explain: [...l.explain, ...added.explain]
        }
  );
}

export function cartReducer(cart: Cart, action: CartAction): Cart {
  if (action.type === "clear") return emptyCart();
  if (action.type === "save") return { ...cart, save: action.save };
  // Nothing changes while a save is on its way. After a save, speaking or adding starts the next bill.
  if (cart.save.status === "saving") return cart;
  if (cart.save.status === "saved") {
    if (action.type !== "heard" && action.type !== "add") return cart;
    return cartReducer(emptyCart(), action);
  }
  const edited: Cart = { ...cart, save: { status: "idle" } };

  switch (action.type) {
    case "heard": {
      let { lines, pending, nextId } = edited;
      for (const mention of action.mentions) {
        if (mention.status === "ready") {
          lines = merge(lines, {
            productId: mention.candidates[0],
            quantity: mention.quantity!,
            phrases: [mention.item.segment],
            decision: "accept",
            explain: [{ item: mention.item, meta: mention.meta, how: mention.how }]
          });
        } else {
          pending = [...pending, { ...mention, id: nextId++ }];
        }
      }
      return { ...edited, lines, pending, nextId, heard: [...cart.heard, action.transcript] };
    }
    case "resolve": {
      const mention = cart.pending.find((m) => m.id === action.id);
      if (!mention) return cart;
      return {
        ...edited,
        pending: cart.pending.filter((m) => m !== mention),
        lines: merge(cart.lines, {
          productId: action.productId,
          quantity: action.quantity,
          phrases: [mention.item.segment],
          decision: "confirmed",
          explain: [{ item: mention.item, meta: mention.meta, how: mention.how }]
        })
      };
    }
    case "dismiss":
      return { ...edited, pending: cart.pending.filter((m) => m.id !== action.id) };
    case "add":
      return { ...edited, lines: merge(cart.lines, { productId: action.productId, quantity: action.quantity, phrases: [], decision: "confirmed", explain: [] }) };
    case "quantity":
      return {
        ...edited,
        lines: cart.lines.map((l) => (l.productId === action.productId ? { ...l, quantity: action.quantity, decision: "confirmed" } : l))
      };
    case "remove":
      return { ...edited, lines: cart.lines.filter((l) => l.productId !== action.productId) };
  }
}

export interface BillLine {
  line: CartLine;
  /** Undefined when the product is no longer available. */
  product?: CatalogueProduct;
  quantity: number | null;
  totalPaise: number;
  problem: string;
  stockWarning: string;
}

/** Joins the bill with current product data. Prices shown here are provisional until the server saves. */
export function billView(cart: Cart, products: CatalogueProduct[]) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines: BillLine[] = cart.lines.map((line) => {
    const product = byId.get(line.productId);
    const value = line.quantity.trim() === "" ? NaN : Number(line.quantity);
    const quantity = product && isValidQuantity(value, product.unit) ? value : null;
    const problem = !product ? "This product is no longer available. Remove it." : quantity === null ? `Enter a valid quantity of ${product.unitLabel}.` : "";
    return {
      line,
      product,
      quantity,
      totalPaise: product && quantity !== null ? linePaise(quantity, product.sellingPrice) : 0,
      problem,
      stockWarning:
        product && quantity !== null && quantity > product.stock ? `Recorded stock: ${product.stock} ${product.unitLabel}.` : ""
    };
  });
  const total = lines.reduce((sum, l) => sum + l.totalPaise, 0) / 100;
  // Stock can never go below zero, so a short line blocks the sale (the server checks again).
  const canSave = lines.length > 0 && cart.pending.length === 0 && lines.every((l) => !l.problem && !l.stockWarning) && cart.save.status !== "saving" && cart.save.status !== "saved";
  return { lines, total, canSave };
}

/** The request body. Prices are sent only so the server can say if they have changed. */
export function salePayload(
  cart: Cart,
  products: CatalogueProduct[],
  paid: { discount?: { type: "amount" | "percent"; value: number }; payments: PaymentInput[]; customerId?: string } = { payments: [] }
) {
  const { lines } = billView(cart, products);
  return {
    idempotencyKey: cart.saleKey,
    transcript: cart.heard.join(" | ").slice(0, 500),
    ...(paid.discount && { discount: paid.discount }),
    payments: paid.payments,
    ...(paid.customerId && { customerId: paid.customerId }),
    items: lines.map(({ line, product, quantity }) => {
      // Parser scores are kept only when its best candidate is the product on the line.
      const match = line.explain.map((e) => e.item).find((item) => item.bestCandidate?.productId === line.productId);
      const score = (n: number | undefined) => (n === undefined ? null : Math.min(1, Math.max(0, Math.round(n * 1e6) / 1e6)));
      return {
        productId: line.productId,
        quantity: quantity!,
        unit: product!.unit,
        expectedUnitPrice: product!.sellingPrice,
        decision: line.decision,
        matchedAlias: match?.matchedAlias ?? null,
        levenshteinScore: score(match?.levenshteinScore),
        tfidfScore: score(match?.tfidfScore),
        combinedScore: score(match?.combinedScore)
      };
    })
  };
}
