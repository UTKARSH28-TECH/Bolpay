// Recording money received from a customer, or handed back when the shop owes them.
import { useRef, useState, type FormEvent } from "react";
import { formatINR } from "../../analytics/helpers.js";
import { ApiError } from "../../api/account.ts";
import { recordBalanceRefund, recordRepayment, type Customer, type Entry } from "../../api/customers.ts";
import { METHOD_NAMES, METHODS, textPaise, type MoneyMethod } from "../../checkout/checkout.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Dialog } from "../../components/ui/Dialog.tsx";
import { Field, Select, TextInput } from "../../components/ui/Form.tsx";
import { ErrorState } from "../../components/ui/States.tsx";
import { newSaleKey } from "../../voice/cart.ts";

export function MoneyDialog({
  customer,
  kind,
  onClose,
  onSaved,
  onFailed
}: {
  customer: Customer;
  kind: "repayment" | "refund";
  onClose: () => void;
  onSaved: (entry: Entry) => void;
  /** The balance may have changed under us: reload it. */
  onFailed: () => void;
}) {
  const receiving = kind === "repayment";
  const openPaise = Math.max(0, Math.round(customer.balance * 100) * (receiving ? 1 : -1));
  // One id while the dialog is open: pressing again after a lost answer cannot record it twice.
  const [requestId] = useState(newSaleKey);
  const [method, setMethod] = useState<MoneyMethod>("cash");
  const [amount, setAmount] = useState(String(openPaise / 100));
  const [reference, setReference] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // blocks a second press before the button re-renders
  const [failure, setFailure] = useState("");
  const paise = textPaise(amount);
  const problem =
    paise === null || paise <= 0 ? "Enter an amount with at most 2 decimals." : paise > openPaise ? `At most ${formatINR(openPaise / 100)}.` : "";
  const title = receiving ? `Payment from ${customer.name}` : `Return money to ${customer.name}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (problem || !done || sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailure("");
    try {
      const send = receiving ? recordRepayment : recordBalanceRefund;
      const { entry } = await send(customer.id, { requestId, method, amount: paise! / 100, reference: reference.trim() });
      onSaved(entry);
    } catch (err) {
      setFailure((err as ApiError).message);
      sending.current = false;
      setBusy(false);
      onFailed();
    }
  }

  return (
    <Dialog open onClose={onClose} title={title}>
      <form noValidate onSubmit={submit} className="space-y-4 p-5">
        <p className="text-sm text-muted">
          {receiving ? "Outstanding" : "The shop owes"} <strong className="text-ink">{formatINR(openPaise / 100)}</strong>. BolPay only records this; it does not check any payment.
        </p>
        <Field label={receiving ? "Amount received (₹)" : "Amount returned (₹)"} error={problem || undefined}>
          {(props) => <TextInput {...props} inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label="How">
          {(props) => (
            <Select {...props} value={method} onChange={(e) => setMethod(e.target.value as MoneyMethod)}>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {METHOD_NAMES[m]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Reference (optional)">{(props) => <TextInput {...props} maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} />}</Field>
        <label className="flex items-start gap-2 text-sm font-semibold">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--bp-brand)]" checked={done} onChange={(e) => setDone(e.target.checked)} />
          {receiving ? "I have received this money." : "I have handed back or sent this money."}
        </label>
        {failure && <ErrorState message={failure} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={Boolean(problem) || !done} loading={busy}>
            {receiving ? "Record payment" : "Record return"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
