// Opening balance or correction of a customer or supplier account. It adds a ledger entry; nothing is edited.
import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "../../api/account.ts";
import { adjustBalance } from "../../api/business.ts";
import { textPaise } from "../../checkout/checkout.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Dialog } from "../../components/ui/Dialog.tsx";
import { Field, Select, TextInput } from "../../components/ui/Form.tsx";
import { ErrorState } from "../../components/ui/States.tsx";
import { newSaleKey } from "../../voice/cart.ts";

export function AdjustDialog({
  kind,
  account,
  onClose,
  onSaved
}: {
  kind: "customers" | "suppliers";
  account: { id: string; name: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [requestId] = useState(newSaleKey);
  const [direction, setDirection] = useState<"increase" | "decrease">("increase");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [failure, setFailure] = useState("");
  const paise = textPaise(amount);
  const ready = paise !== null && paise > 0 && reason.trim().length >= 3;
  const owes = kind === "customers" ? "what the customer owes" : "what the shop owes the supplier";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailure("");
    try {
      await adjustBalance(kind, account.id, { requestId, direction, amount: paise! / 100, reason: reason.trim() });
      onSaved();
    } catch (err) {
      setFailure((err as ApiError).message);
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Correct balance: ${account.name}`}>
      <form noValidate onSubmit={submit} className="space-y-4 p-5">
        <p className="text-sm text-muted">Use this for an opening balance, or to undo a wrong entry. It is added to the ledger with your name and reason, and no money is recorded.</p>
        <Field label="Change">
          {(props) => (
            <Select {...props} value={direction} onChange={(e) => setDirection(e.target.value as "increase" | "decrease")}>
              <option value="increase">Increase {owes}</option>
              <option value="decrease">Decrease {owes}</option>
            </Select>
          )}
        </Field>
        <Field label="Amount (₹)">{(props) => <TextInput {...props} inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
        <Field label="Reason" hint="For example: opening balance, or payment entered twice.">
          {(props) => <TextInput {...props} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        {failure && <ErrorState message={failure} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!ready} loading={busy}>
            Add correction
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
