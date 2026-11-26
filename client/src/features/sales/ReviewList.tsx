// Items that need the shopkeeper before they may enter the bill.
import { AlertTriangle, HelpCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatINR } from "../../analytics/helpers.js";
import { Badge } from "../../components/ui/Badge.tsx";
import { Button } from "../../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../../components/ui/Card.tsx";
import { Field, TextInput } from "../../components/ui/Form.tsx";
import { cn } from "../../lib/cn.ts";
import type { PendingMention } from "../../voice/cart.ts";
import type { CatalogueProduct } from "../../voice/types.ts";
import { isValidQuantity, toProductUnit, UNIT_NAMES } from "../../voice/units.ts";
import { ExplainPanel } from "./ExplainPanel.tsx";
import { ProductPicker } from "./ProductPicker.tsx";
import { useSaleSession } from "./SaleSession.tsx";

/** The quantity to pre-fill for a chosen product; empty when it must be typed. */
function suggestedQuantity(mention: PendingMention, product: CatalogueProduct): string {
  const { item } = mention;
  const converted = toProductUnit(item.quantity, item.unit, product);
  return "quantity" in converted ? String(converted.quantity) : "";
}

function ReviewCard({ mention, products }: { mention: PendingMention; products: CatalogueProduct[] }) {
  const { dispatch, setManualText, cart } = useSaleSession();
  const byId = new Map(products.map((p) => [p.id, p]));
  const only = mention.candidates.length === 1 ? byId.get(mention.candidates[0]) : undefined;

  const [chosenId, setChosenId] = useState(only?.id ?? "");
  const [quantity, setQuantity] = useState(only ? suggestedQuantity(mention, only) : "");
  const [searching, setSearching] = useState(false);
  const [explaining, setExplaining] = useState(false);

  const chosen = byId.get(chosenId);
  const listed = [...new Set([...mention.candidates, ...(chosenId ? [chosenId] : [])])].flatMap((id) => byId.get(id) ?? []);
  const value = quantity.trim() === "" ? NaN : Number(quantity);
  const ready = Boolean(chosen) && isValidQuantity(value, chosen!.unit) && cart.save.status !== "saving";
  const unknown = mention.status === "unknown";
  const { item } = mention;

  function choose(product: CatalogueProduct) {
    setChosenId(product.id);
    setQuantity(suggestedQuantity(mention, product));
    setSearching(false);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (ready) dispatch({ type: "resolve", id: mention.id, productId: chosen!.id, quantity: value });
  }

  return (
    <li aria-label={`Review ${item.productPhrase}`} className={cn("rounded-xl border p-3", unknown ? "border-danger/40 bg-danger-soft/40" : "border-warning/40 bg-warning-soft/40")}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-bold">"{item.segment}"</p>
        <Badge tone={unknown ? "danger" : "warning"} icon={unknown ? <AlertTriangle className="size-3" aria-hidden /> : <HelpCircle className="size-3" aria-hidden />}>
          {unknown ? "Unknown product" : "Needs review"}
        </Badge>
      </div>
      <p className="mt-1 text-sm font-semibold text-ink">{mention.reason}</p>
      <p className="text-xs text-muted">
        Quantity heard: {item.quantityHeard ? item.quantity : "none"} · Unit heard: {item.unit ? UNIT_NAMES[item.unit] ?? item.unit : "none"}
      </p>

      <form onSubmit={submit} className="mt-3 space-y-3">
        {listed.length > 0 && (
          <fieldset className="space-y-1.5">
            <legend className="mb-1 text-xs font-semibold text-muted">Which product?</legend>
            {listed.map((p) => (
              <label key={p.id} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border bg-surface px-3 py-2 text-sm", p.id === chosenId ? "border-brand" : "border-line")}>
                <input type="radio" name={`product-${mention.id}`} checked={p.id === chosenId} onChange={() => choose(p)} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">{p.name}</span>
                  <span className="block text-xs text-faint">
                    {formatINR(p.sellingPrice)} per {p.unitLabel} · Stock: {p.stock} {p.unitLabel}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {searching ? (
          <ProductPicker products={products} onPick={choose} label={`Search a product for ${item.productPhrase}`} />
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setSearching(true)}>
            Search products
          </Button>
        )}

        {chosen && (
          <Field label={`Quantity (${chosen.unitLabel})`}>
            {(field) => <TextInput {...field} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="max-w-40" />}
          </Field>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={!ready}>
            Add to bill
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setManualText(item.segment);
              dispatch({ type: "dismiss", id: mention.id });
              document.getElementById("sale-command")?.focus();
            }}
          >
            Edit text
          </Button>
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "dismiss", id: mention.id })}>
            Dismiss
          </Button>
        </div>
      </form>

      <button type="button" onClick={() => setExplaining((e) => !e)} aria-expanded={explaining} className="mt-2 rounded text-xs font-bold text-brand hover:underline">
        Why this match?
      </button>
      {explaining && <ExplainPanel item={item} meta={mention.meta} how={mention.how} />}
    </li>
  );
}

export function ReviewList({ products }: { products: CatalogueProduct[] }) {
  const { cart } = useSaleSession();
  if (cart.pending.length === 0) return null;
  return (
    <Card>
      <CardHeader title={`Needs your review (${cart.pending.length})`} description="Not in the bill and not in the total until you decide." />
      <CardBody>
        <ul className="space-y-3">
          {cart.pending.map((mention) => (
            <ReviewCard key={`${cart.saleKey}-${mention.id}`} mention={mention} products={products} />
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
