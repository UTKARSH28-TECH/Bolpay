// Reversing a sale and recording a refund. They are separate on purpose: returning goods to stock
// says nothing about whether the money has been handed back.
import { useRef, useState, type FormEvent } from "react";
import { formatINR } from "../../analytics/helpers.js";
import { ApiError } from "../../api/account.ts";
import { recordRefund, reverseSale, type Sale } from "../../api/sales.ts";
import { METHOD_NAMES, METHODS, textPaise, type MoneyMethod } from "../../checkout/checkout.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Dialog } from "../../components/ui/Dialog.tsx";
import { Field, Select, TextInput } from "../../components/ui/Form.tsx";
import { ErrorState } from "../../components/ui/States.tsx";
import { useToast } from "../../components/ui/Toast.tsx";
import { newSaleKey } from "../../voice/cart.ts";

interface Props {
  sale: Sale;
  onClose: () => void;
  /** Called after any answer from the server, so the page shows the current state. */
  onChanged: () => void;
}

function useSubmit(onClose: () => void, onChanged: () => void) {
  const toast = useToast();
  // One id for as long as the dialog is open: pressing again after a lost answer cannot repeat it.
  const [requestId] = useState(newSaleKey);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [failure, setFailure] = useState("");

  async function submit(send: (requestId: string) => Promise<unknown>, done: string) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailure("");
    try {
      await send(requestId);
      toast("success", done);
      onChanged();
      onClose();
    } catch (e) {
      setFailure((e as ApiError).message);
      sending.current = false;
      setBusy(false);
      onChanged(); // someone else may have changed the sale
    }
  }
  return { submit, busy, failure };
}

const Check = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: string }) => (
  <label className="flex items-start gap-2 text-sm font-semibold">
    <input type="checkbox" className="mt-0.5 size-4 accent-[var(--bp-brand)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    {children}
  </label>
);

export function ReverseDialog({ sale, onClose, onChanged }: Props) {
  const { submit, busy, failure } = useSubmit(onClose, onChanged);
  const [reason, setReason] = useState("");
  const [back, setBack] = useState(false);
  const ready = reason.trim().length >= 3 && back;

  return (
    <Dialog open onClose={onClose} title={`Reverse sale ${sale.saleNumber}`}>
      <form
        noValidate
        className="space-y-4 p-5"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (ready) void submit((requestId) => reverseSale(sale._id, { requestId, reason: reason.trim() }), "Sale reversed. Stock has been returned.");
        }}
      >
        <p className="text-sm text-muted">
          The whole sale is reversed and all its items go back into stock. The original sale is kept. <strong className="text-ink">This does not refund any money.</strong>
        </p>
        {Boolean(sale.creditPaise) && (
          <p className="text-sm text-muted">
            {formatINR(sale.creditPaise! / 100)} of khata credit will be taken off {sale.customer?.name}'s account. Payments they already made stay on record.
          </p>
        )}
        <Field label="Reason" hint="Required. 3 to 200 characters.">
          {(field) => <TextInput {...field} maxLength={200} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <Check checked={back} onChange={setBack}>
          The items are back with the shop, or never left it.
        </Check>
        {failure && <ErrorState message={failure} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Keep sale
          </Button>
          <Button type="submit" variant="danger" disabled={!ready} loading={busy}>
            Reverse sale
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function RefundDialog({ sale, onClose, onChanged }: Props) {
  const { submit, busy, failure } = useSubmit(onClose, onChanged);
  // Only money paid at the sale can be refunded here; credit is settled through the khata.
  const duePaise = (sale.totalPaise ?? 0) - (sale.creditPaise ?? 0) - (sale.refundedPaise ?? 0);
  const paidWith = sale.payments?.filter((p) => p.method !== "credit") ?? [];
  const [method, setMethod] = useState<MoneyMethod>(paidWith.length === 1 ? (paidWith[0].method as MoneyMethod) : "cash");
  const [amount, setAmount] = useState(String(duePaise / 100));
  const [reference, setReference] = useState("");
  const [given, setGiven] = useState(false);
  const paise = textPaise(amount);
  const problem = paise === null || paise <= 0 ? "Enter an amount with at most 2 decimals." : paise > duePaise ? `At most ${formatINR(duePaise / 100)} is left to refund.` : "";

  return (
    <Dialog open onClose={onClose} title={`Record a refund for ${sale.saleNumber}`}>
      <form
        noValidate
        className="space-y-4 p-5"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!problem && given) void submit((requestId) => recordRefund(sale._id, { requestId, method, amount: paise! / 100, reference: reference.trim() }), "Refund recorded.");
        }}
      >
        <p className="text-sm text-muted">BolPay only writes down what you did. It does not send money or check that any arrived.</p>
        <Field label="Refunded by">
          {(field) => (
            <Select {...field} value={method} onChange={(e) => setMethod(e.target.value as MoneyMethod)}>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {METHOD_NAMES[m]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Refund amount (₹)" error={problem || undefined}>
          {(field) => <TextInput {...field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label="Reference (optional)">{(field) => <TextInput {...field} maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} />}</Field>
        <Check checked={given} onChange={setGiven}>
          I have handed back or sent this money.
        </Check>
        {failure && <ErrorState message={failure} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={Boolean(problem) || !given} loading={busy}>
            Record refund
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
