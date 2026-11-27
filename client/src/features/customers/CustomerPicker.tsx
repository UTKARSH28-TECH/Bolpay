// Choosing who is buying, at checkout. Optional unless the sale goes on the khata.
import { UserRound, UserRoundPlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { listCustomers, type Customer } from "../../api/customers.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Field, TextInput } from "../../components/ui/Form.tsx";
import { CustomerDialog } from "./CustomerDialog.tsx";
import { BalanceText } from "./shared.tsx";

export type PickedCustomer = Pick<Customer, "id" | "name" | "code" | "balance">;

const pick = ({ id, name, code, balance }: Customer): PickedCustomer => ({ id, name, code, balance });

export function CustomerPicker({ selected, onSelect, disabled }: { selected: PickedCustomer | null; onSelect: (customer: PickedCustomer | null) => void; disabled?: boolean }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ q: string; customers: Customer[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const q = text.trim();

  useEffect(() => {
    if (!q) return;
    let current = true;
    const timer = setTimeout(() => {
      listCustomers({ q, limit: 5 }).then(
        ({ customers }) => {
          if (!current) return;
          setFailed(false);
          setFound({ q, customers });
        },
        () => current && setFailed(true)
      );
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [q]);

  const choose = (customer: Customer) => {
    onSelect(pick(customer));
    setText("");
    setFound(null);
    setAdding(false);
  };

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-subtle px-3 py-2">
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <UserRound className="size-4 shrink-0 text-brand" aria-hidden />
          <span className="min-w-0">
            <span className="block truncate font-bold">{selected.name}</span>
            <span className="text-xs">
              {selected.code} · <BalanceText balance={selected.balance} />
            </span>
          </span>
        </p>
        <Button size="sm" variant="ghost" disabled={disabled} aria-label={`Remove customer ${selected.name}`} onClick={() => onSelect(null)} icon={<X className="size-4" aria-hidden />} />
      </div>
    );
  }

  const results = found && found.q === q ? found.customers : null;

  return (
    <div>
      <Field label="Customer (optional)">
        {(props) => <TextInput {...props} type="search" autoComplete="off" placeholder="Name or phone" disabled={disabled} value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
      {failed && q && <p className="mt-1 text-xs font-semibold text-danger">Could not search customers.</p>}
      {q && results && (
        <ul aria-label="Matching customers" className="mt-1 divide-y divide-line rounded-xl border border-line">
          {results.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => choose(c)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-canvas">
                <span className="min-w-0 truncate">
                  <span className="font-semibold">{c.name}</span> <span className="text-xs text-faint">{c.phone || c.code}</span>
                </span>
                <BalanceText balance={c.balance} className="shrink-0 text-xs" />
              </button>
            </li>
          ))}
          {results.length === 0 && <li className="px-3 py-2 text-sm text-muted">No customer found.</li>}
        </ul>
      )}
      <button type="button" disabled={disabled} onClick={() => setAdding(true)} className="mt-1.5 inline-flex items-center gap-1.5 rounded text-xs font-bold text-brand hover:underline">
        <UserRoundPlus className="size-4" aria-hidden /> New customer
      </button>
      {adding && <CustomerDialog initialName={/\d/.test(q) ? "" : q} onClose={() => setAdding(false)} onSaved={choose} />}
    </div>
  );
}
