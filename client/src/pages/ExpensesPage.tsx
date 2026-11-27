// Money spent running the shop. Entries are corrected or cancelled, never deleted.
import { Pencil, Plus, Wallet, XCircle } from "lucide-react";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { formatINR } from "../analytics/helpers.js";
import { ApiError } from "../api/account.ts";
import { cancelExpense, createExpense, EXPENSE_CATEGORIES, EXPENSE_METHODS, listExpenses, updateExpense, type Expense, type ExpenseCategory, type ExpenseMethod } from "../api/business.ts";
import { listSuppliers } from "../api/purchasing.ts";
import { textPaise } from "../checkout/checkout.ts";
import { Badge } from "../components/ui/Badge.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { Dialog } from "../components/ui/Dialog.tsx";
import { Field, SearchField, Select, TextInput } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { StatCard } from "../components/ui/StatCard.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { Pager } from "../features/inventory/shared.tsx";
import { OwnerOnly, shortDate } from "../features/suppliers/shared.tsx";
import { useResource } from "../lib/useResource.ts";
import { newSaleKey } from "../voice/cart.ts";

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([key, label]) => (
    <option key={key} value={key}>
      {label}
    </option>
  ));
const loadVendors = () => listSuppliers({ status: "active", limit: 50 });

function ExpenseDialog({ expense, today, onClose, onSaved }: { expense?: Expense; today: string; onClose: () => void; onSaved: () => void }) {
  const [requestId] = useState(newSaleKey);
  const vendors = useResource(loadVendors);
  const [form, setForm] = useState({
    amount: expense ? String(expense.amount) : "",
    category: expense?.category ?? ("other" as ExpenseCategory),
    date: expense?.date ?? today,
    description: expense?.description ?? "",
    method: expense?.method ?? ("cash" as ExpenseMethod),
    supplierId: expense?.supplierId ?? "",
    vendorName: expense?.vendorName ?? "",
    notes: expense?.notes ?? ""
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    const paise = textPaise(form.amount);
    if (paise === null || paise <= 0) found.amount = "Enter an amount with at most 2 decimals.";
    if (form.description.trim().length < 2) found.description = "Say what it was for.";
    if (!form.date || form.date > today) found.date = "Choose today or an earlier date.";
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length || sending.current) return;
    sending.current = true;
    setBusy(true);
    const input = { ...form, amount: paise! / 100 };
    try {
      if (expense) await updateExpense(expense.id, { ...input, revision: expense.revision });
      else await createExpense({ ...input, requestId });
      onSaved();
    } catch (err) {
      const api = err as ApiError;
      setErrors(api.fields ?? {});
      setFailure(api.message);
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={expense ? `Edit ${expense.number}` : "Add expense"}>
      <form noValidate onSubmit={submit} className="space-y-3 p-5">
        <Field label="Amount (₹)" error={errors.amount}>
          {(props) => <TextInput {...props} inputMode="decimal" autoFocus value={form.amount} onChange={set("amount")} />}
        </Field>
        <Field label="What was it for" error={errors.description}>
          {(props) => <TextInput {...props} maxLength={120} value={form.description} onChange={set("description")} />}
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Category">
            {(props) => (
              <Select {...props} value={form.category} onChange={set("category")}>
                {options(EXPENSE_CATEGORIES)}
              </Select>
            )}
          </Field>
          <Field label="Paid by">
            {(props) => (
              <Select {...props} value={form.method} onChange={set("method")}>
                {options(EXPENSE_METHODS)}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Date" error={errors.date}>
          {(props) => <TextInput {...props} type="date" max={today} value={form.date} onChange={set("date")} />}
        </Field>
        <Field label="Supplier (optional)" error={errors.supplierId} hint="Only links the name; the supplier's account does not change.">
          {(props) => (
            <Select {...props} value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value, vendorName: "" })}>
              <option value="">None</option>
              {vendors.data?.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {!form.supplierId && <Field label="Paid to (optional)">{(props) => <TextInput {...props} maxLength={100} value={form.vendorName} onChange={set("vendorName")} />}</Field>}
        <Field label="Notes (optional)">{(props) => <TextInput {...props} maxLength={300} value={form.notes} onChange={set("notes")} />}</Field>
        {failure && <ErrorState message={failure} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {expense ? "Save changes" : "Save expense"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function CancelDialog({ expense, onClose, onDone }: { expense: Expense; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      await cancelExpense(expense.id, reason.trim());
      onDone();
    } catch (err) {
      setFailure((err as ApiError).message);
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={`Cancel ${expense.number}?`}>
      <form noValidate onSubmit={submit} className="space-y-3 p-5">
        <p className="text-sm text-muted">
          {formatINR(expense.amount)} for {expense.description} is left out of totals. The record stays, with your reason.
        </p>
        <Field label="Reason">{(props) => <TextInput {...props} autoFocus maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        {failure && <ErrorState message={failure} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Keep it
          </Button>
          <Button type="submit" variant="danger" loading={busy} disabled={reason.trim().length < 3}>
            Cancel expense
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Row({ e, onEdit, onCancel }: { e: Expense; onEdit: () => void; onCancel: () => void }) {
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-bold">{e.description}</p>
          <p className="text-xs text-muted">
            {shortDate(e.date)} · {EXPENSE_CATEGORIES[e.category]} · {EXPENSE_METHODS[e.method]}
            {e.vendorName ? ` · ${e.vendorName}` : ""}
          </p>
          <p className="text-xs text-faint">
            {e.number} · {e.createdBy}
          </p>
          {e.notes && <p className="break-words text-xs text-faint">{e.notes}</p>}
          {e.history.length > 0 && (
            <details className="text-xs text-muted">
              <summary className="cursor-pointer font-semibold">Corrected {e.history.length}×</summary>
              <ul>
                {e.history.map((h, i) => (
                  <li key={i}>
                    Was {formatINR(h.amount)}, {h.description}, {shortDate(h.date)} (changed by {h.replacedBy})
                  </li>
                ))}
              </ul>
            </details>
          )}
          {e.cancellation && (
            <p className="text-xs text-danger">
              Cancelled by {e.cancellation.by}: {e.cancellation.reason}
            </p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <p className="font-extrabold tabular-nums">{formatINR(e.amount)}</p>
          {e.status === "cancelled" ? (
            <Badge tone="danger">Cancelled</Badge>
          ) : (
            <div className="mt-1 flex justify-end gap-1">
              <Button size="sm" variant="ghost" aria-label={`Edit ${e.number}`} onClick={onEdit} icon={<Pencil className="size-3.5" aria-hidden />} />
              <Button size="sm" variant="ghost" aria-label={`Cancel ${e.number}`} onClick={onCancel} icon={<XCircle className="size-3.5" aria-hidden />} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function Expenses() {
  const toast = useToast();
  const [filters, setFilters] = useState({ q: "", category: "", from: "", to: "", status: "active" });
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [dialog, setDialog] = useState<{ kind: "add" } | { kind: "edit" | "cancel"; expense: Expense } | null>(null);
  const backwards = Boolean(filters.from && filters.to && filters.from > filters.to);
  const load = useCallback(() => listExpenses({ ...filters, ...(backwards && { from: "", to: "" }), page }), [filters, backwards, page]);
  const { status, data, reload } = useResource(load, version);
  const set = (key: keyof typeof filters) => (e: { target: { value: string } }) => {
    setFilters({ ...filters, [key]: e.target.value });
    setPage(1);
  };
  const done = (message: string) => {
    setDialog(null);
    toast("success", message);
    setVersion((v) => v + 1);
  };
  const filtered = Boolean(filters.q || filters.category || filters.from || filters.to || filters.status !== "active");

  return (
    <>
      <PageHeader
        title="Expenses"
        breadcrumbs={["Management", "Expenses"]}
        description="What the shop spends to run. Stock you buy belongs under Purchases."
        actions={
          <Button disabled={!data} onClick={() => setDialog({ kind: "add" })} icon={<Plus className="size-4" aria-hidden />}>
            Add expense
          </Button>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Today" value={data ? formatINR(data.todayAmount) : "—"} icon={<Wallet className="size-4" aria-hidden />} />
        <StatCard label="This month" value={data ? formatINR(data.monthAmount) : "—"} />
        <StatCard label={filtered ? "Matching filters" : "All time"} value={data ? formatINR(data.filteredAmount) : "—"} />
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-5">
        <div className="col-span-2 lg:col-span-1">
          <Field label="Search">{(props) => <SearchField {...props} label="Search expenses" placeholder="Description, vendor, number" value={filters.q} maxLength={60} onChange={set("q")} />}</Field>
        </div>
        <Field label="Category">
          {(props) => (
            <Select {...props} value={filters.category} onChange={set("category")}>
              <option value="">All categories</option>
              {options(EXPENSE_CATEGORIES)}
            </Select>
          )}
        </Field>
        <Field label="From">{(props) => <TextInput {...props} type="date" value={filters.from} onChange={set("from")} />}</Field>
        <Field label="To" error={backwards ? "Before the start date." : undefined}>
          {(props) => <TextInput {...props} type="date" value={filters.to} onChange={set("to")} />}
        </Field>
        <Field label="Show">
          {(props) => (
            <Select {...props} value={filters.status} onChange={set("status")}>
              <option value="active">Current</option>
              <option value="cancelled">Cancelled</option>
              <option value="all">All</option>
            </Select>
          )}
        </Field>
      </div>
      {status === "error" && <ErrorState message="Unable to load expenses." onRetry={reload} className="mb-3" />}
      <Card>
        <CardBody>
          {!data ? (
            status === "loading" && <SkeletonRows label="Loading expenses..." />
          ) : data.total === 0 ? (
            <EmptyState icon={<Wallet className="size-5" aria-hidden />} title={filtered ? "No matching expenses" : "No expenses recorded yet"} />
          ) : (
            <>
              <ul aria-label="Expenses" className="divide-y divide-line">
                {data.expenses.map((e) => (
                  <Row key={e.id} e={e} onEdit={() => setDialog({ kind: "edit", expense: e })} onCancel={() => setDialog({ kind: "cancel", expense: e })} />
                ))}
              </ul>
              <Pager page={page} limit={data.limit} total={data.total} onPage={setPage} />
            </>
          )}
        </CardBody>
      </Card>
      {data && data.byCategory.length > 0 && (
        <Card className="mt-4">
          <CardBody>
            <h2 className="mb-2 text-sm font-bold">By category</h2>
            <dl className="divide-y divide-line text-sm">
              {data.byCategory.map((c) => (
                <div key={c.category} className="flex justify-between gap-3 py-1.5">
                  <dt className="text-muted">{EXPENSE_CATEGORIES[c.category]}</dt>
                  <dd className="font-bold tabular-nums">{formatINR(c.amount)}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>
      )}

      {data && (dialog?.kind === "add" || dialog?.kind === "edit") && (
        <ExpenseDialog expense={dialog.kind === "edit" ? dialog.expense : undefined} today={data.today} onClose={() => setDialog(null)} onSaved={() => done("Expense saved.")} />
      )}
      {dialog?.kind === "cancel" && <CancelDialog expense={dialog.expense} onClose={() => setDialog(null)} onDone={() => done("Expense cancelled.")} />}
    </>
  );
}

export default function ExpensesPage() {
  return (
    <OwnerOnly>
      <Expenses />
    </OwnerOnly>
  );
}
