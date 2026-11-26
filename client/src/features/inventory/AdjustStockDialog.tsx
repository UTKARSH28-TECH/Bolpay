import { useId, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../../api/account.ts";
import { adjustStock, type Adjustment, type Product } from "../../api/products.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Dialog } from "../../components/ui/Dialog.tsx";
import { Field, Select, TextInput } from "../../components/ui/Form.tsx";
import { ErrorState } from "../../components/ui/States.tsx";
import { useToast } from "../../components/ui/Toast.tsx";
import { formatQuantity, isWholeUnit } from "./shared.tsx";

const TYPES: Array<{ value: Adjustment["type"]; label: string; hint: string }> = [
  { value: "stock_in", label: "Add stock", hint: "New stock arrived." },
  { value: "stock_out", label: "Remove stock", hint: "Damaged, expired, used or returned. Not for sales." },
  { value: "correction", label: "Correct a mistake", hint: "The recorded number was entered wrongly." },
  { value: "count", label: "Stock count", hint: "You counted the shelf and it differs (or matches)." }
];
const REASONS = ["Damaged", "Expired", "Used in shop", "Returned to supplier", "Lost", "Wrong entry", "Shelf count"];

const newRequestId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

function AdjustForm({ product, onDone, onCancel }: { product: Product; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const reasonsId = useId();
  const [type, setType] = useState<Adjustment["type"]>("stock_in");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  // The same id is re-sent only for an identical retry, so a lost response cannot add stock twice.
  const request = useRef({ content: "", id: "" });

  const setsLevel = type === "correction" || type === "count";
  const number = amount.trim() === "" ? NaN : Number(amount);
  const after = Number.isFinite(number) ? (setsLevel ? number : type === "stock_in" ? product.stock + number : product.stock - number) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!Number.isFinite(number) || number < 0 || (!setsLevel && number === 0)) {
      found.amount = setsLevel ? "Enter the stock level, 0 or more." : "Enter a quantity above 0.";
    } else if (isWholeUnit(product.unit) && !Number.isInteger(number)) {
      found.amount = "Enter a whole number.";
    } else if (after !== null && after < 0) {
      found.amount = `Only ${formatQuantity(product.stock)} ${product.unitLabel} in stock.`;
    }
    if (type !== "stock_in" && !reason.trim()) found.reason = "Give a reason for this change.";
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length) return;

    const content = JSON.stringify([type, number, reason.trim()]);
    if (request.current.content !== content) request.current = { content, id: newRequestId() };
    setBusy(true);
    try {
      const result = await adjustStock({
        productId: product.id,
        type,
        reason: reason.trim(),
        requestId: request.current.id,
        ...(setsLevel ? { newStock: number } : { quantity: number })
      });
      toast("success", result.repeated ? "That change was already recorded." : `Stock is now ${formatQuantity(result.product.stock)} ${product.unitLabel}.`);
      onDone();
    } catch (err) {
      const api = err as ApiError;
      setErrors({ ...api.fields, amount: api.fields?.quantity ?? api.fields?.newStock });
      setFailure(api.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 p-5">
      <p className="text-sm text-muted">
        {product.name}: <strong className="text-ink">{formatQuantity(product.stock)} {product.unitLabel}</strong> in stock
      </p>
      <Field label="What happened?" hint={TYPES.find((t) => t.value === type)?.hint}>
        {(field) => (
          <Select {...field} value={type} onChange={(e) => setType(e.target.value as Adjustment["type"])}>
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={setsLevel ? `Correct stock level (${product.unitLabel})` : `Quantity (${product.unitLabel})`} error={errors.amount}>
        {(field) => <TextInput {...field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}
      </Field>
      <Field label={type === "stock_in" ? "Reason or note (optional)" : "Reason"} error={errors.reason}>
        {(field) => <TextInput {...field} list={reasonsId} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Field>
      <datalist id={reasonsId}>
        {REASONS.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      {after !== null && after >= 0 && (
        <p role="status" className="rounded-xl bg-brand-soft p-3 text-sm text-brand-strong">
          Stock will change from {formatQuantity(product.stock)} to <strong>{formatQuantity(after)}</strong> {product.unitLabel}.
        </p>
      )}
      {failure && <ErrorState message={failure} />}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          Record change
        </Button>
      </div>
    </form>
  );
}

export function AdjustStockDialog({ product, onDone, onClose }: { product: Product | null; onDone: () => void; onClose: () => void }) {
  return (
    <Dialog open={Boolean(product)} onClose={onClose} title="Adjust stock">
      {product && <AdjustForm key={product.id} product={product} onDone={onDone} onCancel={onClose} />}
    </Dialog>
  );
}
