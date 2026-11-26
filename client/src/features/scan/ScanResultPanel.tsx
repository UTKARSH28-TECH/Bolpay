// What the last barcode turned out to be, and what can be done about it.
import { AlertTriangle, CheckCircle2, Loader2, PackageSearch, Plus, ScanLine } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { formatINR } from "../../analytics/helpers.js";
import { Button } from "../../components/ui/Button.tsx";
import { Card, CardBody } from "../../components/ui/Card.tsx";
import { Field, TextInput } from "../../components/ui/Form.tsx";
import { ErrorState } from "../../components/ui/States.tsx";
import { isMeasured, type ScanResult, type ScanSource } from "../../scan/useScanSession.ts";
import type { CatalogueProduct } from "../../voice/types.ts";
import { isValidQuantity } from "../../voice/units.ts";
import { ProductPicker } from "../sales/ProductPicker.tsx";
import { useSaleSession } from "../sales/SaleSession.tsx";

interface Props {
  result: ScanResult;
  isOwner: boolean;
  onAdd: (product: CatalogueProduct, quantity: number) => void;
  onShow: (result: ScanResult) => void;
  onRetry: (code: string, source: ScanSource) => void;
  onScanAgain: () => void;
  onManual: () => void;
  onRegister: (code: string) => void;
  onCancel: () => void;
}

function ProductSummary({ product }: { product: CatalogueProduct }) {
  return (
    <div>
      <p className="break-words text-lg font-extrabold">{product.name}</p>
      <p className="text-sm text-muted">
        {formatINR(product.sellingPrice)} per {product.unitLabel} · Stock: {product.stock} {product.unitLabel}
      </p>
    </div>
  );
}

function QuantityForm({ product, onAdd, onCancel }: { product: CatalogueProduct; onAdd: Props["onAdd"]; onCancel: () => void }) {
  const [text, setText] = useState("");
  const value = text.trim() === "" ? NaN : Number(text);
  const valid = isValidQuantity(value, product.unit);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (valid) onAdd(product, value);
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <ProductSummary product={product} />
      <Field label={`How much? (${product.unitLabel})`} hint="Sold by weight or volume, so a scan does not say the amount.">
        {(field) => <TextInput {...field} inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} className="max-w-40" />}
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={!valid} icon={<Plus className="size-4" aria-hidden />}>
          Add to bill
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Unknown({ code, ...props }: Props & { code: string }) {
  const { catalogue } = useSaleSession();
  const [searching, setSearching] = useState(false);

  function pick(product: CatalogueProduct) {
    // A product chosen by hand from the catalogue is added only after this explicit choice.
    props.onShow(isMeasured(product.unit) ? { kind: "quantity", product } : { kind: "found", product });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <PackageSearch className="size-6 shrink-0 text-warning" aria-hidden />
        <div>
          <p className="font-extrabold">Product not found in your inventory.</p>
          <p className="break-all font-mono text-sm">{code}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {props.isOwner && (
          <Button size="sm" onClick={() => props.onRegister(code)} icon={<Plus className="size-3.5" aria-hidden />}>
            Register product
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={() => setSearching((s) => !s)} aria-expanded={searching}>
          Search catalogue
        </Button>
        <Button size="sm" variant="secondary" onClick={props.onManual}>
          Enter barcode by hand
        </Button>
        <Button size="sm" variant="secondary" onClick={props.onScanAgain} icon={<ScanLine className="size-3.5" aria-hidden />}>
          Scan again
        </Button>
        <Button size="sm" variant="ghost" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
      {!props.isOwner && <p className="text-xs text-muted">Only the shop owner can register products.</p>}
      {searching && <ProductPicker products={catalogue.products ?? []} onPick={pick} label="Search your catalogue" />}
    </div>
  );
}

export function ScanResultPanel(props: Props) {
  const { result, onAdd, onCancel, isOwner } = props;
  const { cart, view } = useSaleSession();
  const saving = cart.save.status === "saving";

  let content: ReactNode;
  switch (result.kind) {
    case "idle":
      content = <p className="text-sm text-faint">Scanned products appear here and go into the bill.</p>;
      break;
    case "looking":
      content = (
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Looking up {result.code}...
        </p>
      );
      break;
    case "added": {
      const entry = view.lines.find((l) => l.line.productId === result.product.id);
      content = (
        <div key={result.at} className="rounded-xl bg-success-soft p-3">
          <p className="flex items-center gap-2 font-extrabold text-success">
            <CheckCircle2 className="size-5" aria-hidden /> Added to the bill
          </p>
          <ProductSummary product={result.product} />
          {entry && (
            <p className="text-sm font-semibold">
              Now in the bill: {entry.line.quantity} {result.product.unitLabel}
            </p>
          )}
          {entry?.stockWarning && (
            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-warning">
              <AlertTriangle className="size-4" aria-hidden /> More than in stock. {entry.stockWarning}
            </p>
          )}
        </div>
      );
      break;
    }
    case "found":
      content = (
        <div className="space-y-3">
          <ProductSummary product={result.product} />
          <div className="flex gap-2">
            <Button disabled={saving} onClick={() => onAdd(result.product, 1)} icon={<Plus className="size-4" aria-hidden />}>
              Add to bill
            </Button>
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </div>
      );
      break;
    case "quantity":
      content = <QuantityForm key={result.product.id} product={result.product} onAdd={onAdd} onCancel={onCancel} />;
      break;
    case "choose":
      content = (
        <div>
          <p className="font-extrabold">More than one product has this barcode. Which one?</p>
          <p className="break-all font-mono text-sm">{result.code}</p>
          <ProductPicker
            products={result.matches}
            label="Filter these products"
            onPick={(p) => (isMeasured(p.unit) ? props.onShow({ kind: "quantity", product: p }) : onAdd(p, 1))}
          />
          <Button size="sm" variant="ghost" className="mt-2" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      );
      break;
    case "inactive":
      content = (
        <div className="rounded-xl bg-warning-soft p-3 text-warning">
          <p className="font-extrabold">{result.product.name} is inactive, so it cannot be sold.</p>
          {isOwner && (
            <Link to={`/inventory/${result.product.id}`} className="text-sm font-bold underline">
              Open the product
            </Link>
          )}
        </div>
      );
      break;
    case "unknown":
      content = <Unknown key={result.code} code={result.code} {...props} />;
      break;
    case "registered":
      content = (
        <div className="space-y-3">
          <p className="flex items-center gap-2 font-extrabold text-success">
            <CheckCircle2 className="size-5" aria-hidden /> Product registered. It is not in the bill yet.
          </p>
          <ProductSummary product={result.product} />
          <div className="flex gap-2">
            {result.sellable &&
              (isMeasured(result.product.unit) ? (
                <Button onClick={() => props.onShow({ kind: "quantity", product: result.product })}>Add to bill</Button>
              ) : (
                <Button disabled={saving} onClick={() => onAdd(result.product, 1)} icon={<Plus className="size-4" aria-hidden />}>
                  Add to bill
                </Button>
              ))}
            <Button variant="secondary" onClick={props.onScanAgain}>
              Back to scanning
            </Button>
          </div>
        </div>
      );
      break;
    case "error":
      content = <ErrorState message={result.message} onRetry={() => props.onRetry(result.code, result.source)} />;
      break;
  }

  return (
    <Card>
      <CardBody>
        <div aria-live="polite" aria-label="Scan result" role="region">
          {content}
        </div>
      </CardBody>
    </Card>
  );
}
