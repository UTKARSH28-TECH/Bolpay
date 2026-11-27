// Adding or editing a supplier, and recording money paid to or received back from one.
import { useRef, useState, type FormEvent } from "react";
import { formatINR } from "../../analytics/helpers.js";
import { ApiError } from "../../api/account.ts";
import { createSupplier, paySupplier, recordSupplierRefund, SUPPLIER_METHOD_NAMES, SUPPLIER_METHODS, updateSupplier, type Supplier, type SupplierEntry, type SupplierMethod } from "../../api/purchasing.ts";
import { textPaise } from "../../checkout/checkout.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Dialog } from "../../components/ui/Dialog.tsx";
import { Field, Select, TextInput } from "../../components/ui/Form.tsx";
import { ErrorState } from "../../components/ui/States.tsx";
import { newSaleKey } from "../../voice/cart.ts";

export function SupplierDialog({ supplier, onClose, onSaved }: { supplier?: Supplier; onClose: () => void; onSaved: (supplier: Supplier) => void }) {
  const [form, setForm] = useState({
    name: supplier?.name ?? "",
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
    address: supplier?.address ?? "",
    gstin: supplier?.gstin ?? "",
    notes: supplier?.notes ?? ""
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation(); // the dialog may sit inside another form
    const found: Record<string, string> = {};
    if (form.name.trim().length < 2) found.name = "Enter the supplier's name (at least 2 characters).";
    if (form.phone.trim() && !/^\+?\d{8,15}$/.test(form.phone.replace(/[\s-]/g, ""))) found.phone = "Enter a phone number with 8 to 15 digits.";
    if (form.gstin.trim() && !/^[0-9A-Za-z]{15}$/.test(form.gstin.replace(/\s/g, ""))) found.gstin = "A GSTIN has 15 letters and digits.";
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length || sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const saved = supplier ? await updateSupplier(supplier.id, { ...form, status: supplier.status }) : await createSupplier(form);
      onSaved(saved.supplier);
    } catch (err) {
      const api = err as ApiError;
      setErrors(api.fields ?? {});
      setFailure(api.message);
      sending.current = false;
      setBusy(false);
    }
  }

  const field = (key: keyof typeof form, label: string, maxLength: number, extra: { hint?: string; type?: string; autoFocus?: boolean } = {}) => (
    <Field label={label} error={errors[key]} hint={extra.hint}>
      {(props) => <TextInput {...props} type={extra.type} autoFocus={extra.autoFocus} maxLength={maxLength} autoComplete="off" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}
    </Field>
  );

  return (
    <Dialog open onClose={onClose} title={supplier ? `Edit ${supplier.name}` : "Add supplier"}>
      <form noValidate onSubmit={submit} className="space-y-3 p-5">
        {field("name", "Supplier name", 100, { autoFocus: true })}
        {field("phone", "Phone number (optional)", 20, { type: "tel" })}
        {field("email", "Email (optional)", 254, { type: "email" })}
        {field("address", "Address (optional)", 200)}
        {field("gstin", "GSTIN (optional)", 20, { hint: "Kept for reference. BolPay calculates no tax." })}
        {field("notes", "Notes (optional)", 300)}
        {failure && <ErrorState message={failure} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {supplier ? "Save changes" : "Add supplier"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function SupplierMoneyDialog({
  supplier,
  kind,
  onClose,
  onSaved,
  onFailed
}: {
  supplier: Supplier;
  kind: "payment" | "refund";
  onClose: () => void;
  onSaved: (entry: SupplierEntry) => void;
  onFailed: () => void;
}) {
  const paying = kind === "payment";
  const openPaise = Math.max(0, Math.round(supplier.balance * 100) * (paying ? 1 : -1));
  const [requestId] = useState(newSaleKey); // one per opening, so a retry cannot record it twice
  const [method, setMethod] = useState<SupplierMethod>("cash");
  const [amount, setAmount] = useState(String(openPaise / 100));
  const [reference, setReference] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const sending = useRef(false);
  const paise = textPaise(amount);
  const problem = paise === null || paise <= 0 ? "Enter an amount with at most 2 decimals." : paise > openPaise ? `At most ${formatINR(openPaise / 100)}.` : "";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (problem || !done || sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailure("");
    try {
      const send = paying ? paySupplier : recordSupplierRefund;
      const { entry } = await send(supplier.id, { requestId, method, amount: paise! / 100, reference: reference.trim() });
      onSaved(entry);
    } catch (err) {
      setFailure((err as ApiError).message);
      sending.current = false;
      setBusy(false);
      onFailed();
    }
  }

  return (
    <Dialog open onClose={onClose} title={paying ? `Pay ${supplier.name}` : `Money back from ${supplier.name}`}>
      <form noValidate onSubmit={submit} className="space-y-4 p-5">
        <p className="text-sm text-muted">
          {paying ? "Payable" : "The supplier owes"} <strong className="text-ink">{formatINR(openPaise / 100)}</strong>. BolPay only records this; it does not send or check money.
        </p>
        <Field label={paying ? "Amount paid (₹)" : "Amount received (₹)"} error={problem || undefined}>
          {(props) => <TextInput {...props} inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label="How">
          {(props) => (
            <Select {...props} value={method} onChange={(e) => setMethod(e.target.value as SupplierMethod)}>
              {SUPPLIER_METHODS.map((m) => (
                <option key={m} value={m}>
                  {SUPPLIER_METHOD_NAMES[m]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Reference (optional)">{(props) => <TextInput {...props} maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} />}</Field>
        <label className="flex items-start gap-2 text-sm font-semibold">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--bp-brand)]" checked={done} onChange={(e) => setDone(e.target.checked)} />
          {paying ? "I have paid this money." : "I have received this money."}
        </label>
        {failure && <ErrorState message={failure} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={Boolean(problem) || !done} loading={busy}>
            {paying ? "Record payment" : "Record money received"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
