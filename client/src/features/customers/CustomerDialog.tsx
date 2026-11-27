// Adding or editing a customer. Only a name is required.
import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/account.ts";
import { createCustomer, updateCustomer, type Customer } from "../../api/customers.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Dialog } from "../../components/ui/Dialog.tsx";
import { Field, TextInput } from "../../components/ui/Form.tsx";
import { ErrorState } from "../../components/ui/States.tsx";

export function CustomerDialog({
  customer,
  initialName = "",
  onClose,
  onSaved
}: {
  /** Given when editing. */
  customer?: Customer;
  initialName?: string;
  onClose: () => void;
  onSaved: (customer: Customer) => void;
}) {
  const [form, setForm] = useState({ name: customer?.name ?? initialName, phone: customer?.phone ?? "", address: customer?.address ?? "", notes: customer?.notes ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    const found: Record<string, string> = {};
    if (form.name.trim().length < 2) found.name = "Enter the customer's name (at least 2 characters).";
    if (form.phone.trim() && !/^\+?\d{8,15}$/.test(form.phone.replace(/[\s-]/g, ""))) found.phone = "Enter a phone number with 8 to 15 digits.";
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length || busy) return;
    setBusy(true);
    try {
      const saved = customer ? await updateCustomer(customer.id, { ...form, status: customer.status }) : await createCustomer(form);
      onSaved(saved.customer);
    } catch (err) {
      const api = err as ApiError;
      setErrors(api.fields ?? {});
      setFailure(api.message);
      setBusy(false);
    }
  }

  const field = (key: keyof typeof form, label: string, maxLength: number, extra: { hint?: string; type?: string; autoFocus?: boolean } = {}) => (
    <Field label={label} error={errors[key]} hint={extra.hint}>
      {(props) => <TextInput {...props} type={extra.type} autoFocus={extra.autoFocus} maxLength={maxLength} autoComplete="off" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}
    </Field>
  );

  return (
    <Dialog open onClose={onClose} title={customer ? `Edit ${customer.name}` : "Add customer"}>
      <form noValidate onSubmit={submit} className="space-y-3 p-5">
        {field("name", "Name", 80, { autoFocus: true })}
        {field("phone", "Phone number (optional)", 20, { type: "tel" })}
        {field("address", "Address (optional)", 200)}
        {field("notes", "Notes (optional)", 300, { hint: "Do not record ID numbers or bank details." })}
        {failure && <ErrorState message={failure} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {customer ? "Save changes" : "Add customer"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
