// One customer: balance, khata ledger, purchases and payments.
import { Banknote, FileText, Pencil, Printer, Undo2 } from "lucide-react";
import { useCallback, useState } from "react";
import { Link, useParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { ApiError } from "../api/account.ts";
import { getCustomer, getLedger, updateCustomer, type Customer, type Entry } from "../api/customers.ts";
import { searchSales } from "../api/sales.ts";
import { METHOD_NAMES } from "../checkout/checkout.ts";
import { Badge } from "../components/ui/Badge.tsx";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { ConfirmDialog } from "../components/ui/Dialog.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { AdjustDialog } from "../features/accounts/AdjustDialog.tsx";
import { CustomerDialog } from "../features/customers/CustomerDialog.tsx";
import { MoneyDialog } from "../features/customers/MoneyDialog.tsx";
import { BalanceText, effectText, ENTRY_LABELS, runningText } from "../features/customers/shared.tsx";
import { Pager } from "../features/inventory/shared.tsx";
import { dateTime, paymentLabel, StatusBadge } from "../features/transactions/shared.tsx";
import { useResource } from "../lib/useResource.ts";

type Tab = "ledger" | "purchases" | "payments";
const TABS: Array<[Tab, string]> = [
  ["ledger", "Khata ledger"],
  ["purchases", "Purchases"],
  ["payments", "Payments received"]
];

function Entries({ customer, type, version }: { customer: Customer; type?: Entry["type"]; version: number }) {
  const [page, setPage] = useState(1);
  const load = useCallback(() => getLedger(customer.id, { page, type }), [customer.id, page, type]);
  const { status, data, reload } = useResource(load, version);

  if (status === "error") return <ErrorState message="Unable to load the ledger." onRetry={reload} />;
  if (!data) return <SkeletonRows label="Loading ledger..." />;
  if (data.total === 0) return <EmptyState title={type ? "No payments recorded" : "Nothing in the khata yet"} />;

  return (
    <>
      <DataTable
        caption={type ? "Payments received" : "Khata ledger"}
        rows={data.entries}
        rowKey={(e) => e.id}
        columns={[
          {
            header: "Entry",
            cell: (e) => (
              <>
                <span className="block font-semibold">{ENTRY_LABELS[e.type]}</span>
                <span className="block text-xs text-faint">
                  {dateTime(e.createdAt, data.timeZone)} · {e.recordedBy}
                  {e.method ? ` · ${METHOD_NAMES[e.method]}` : ""}
                </span>
                {e.saleId && (
                  <Link to={`/transactions/${e.saleId}`} className="text-xs font-bold text-brand underline">
                    {e.saleNumber}
                  </Link>
                )}
                {e.number && (
                  <Link to={`/customers/${customer.id}/payments/${e.id}`} className="inline-flex items-center gap-1 text-xs font-bold text-brand underline">
                    <Printer className="size-3" aria-hidden /> {e.number}
                  </Link>
                )}
                {e.type === "adjustment" && <span className="block text-xs text-muted">{e.description}</span>}
                {e.reference && <span className="block text-xs text-faint">Ref: {e.reference}</span>}
              </>
            )
          },
          { header: "Amount", align: "right", cell: (e) => <span className="whitespace-nowrap font-bold">{effectText(e.effect)}</span> },
          { header: "Balance", align: "right", cell: (e) => <span className="whitespace-nowrap">{runningText(e.balanceAfter)}</span> }
        ]}
      />
      <Pager page={page} limit={data.limit} total={data.total} onPage={setPage} />
    </>
  );
}

function Purchases({ customerId, version }: { customerId: string; version: number }) {
  const [page, setPage] = useState(1);
  const load = useCallback(() => searchSales({ customer: customerId, page }), [customerId, page]);
  const { status, data, reload } = useResource(load, version);

  if (status === "error") return <ErrorState message="Unable to load purchases." onRetry={reload} />;
  if (!data) return <SkeletonRows label="Loading purchases..." />;
  if (data.total === 0) return <EmptyState title="No purchases linked to this customer" />;

  return (
    <>
      <ul aria-label="Purchases" className="divide-y divide-line">
        {data.sales.map((sale) => (
          <li key={sale.id}>
            <Link to={`/transactions/${sale.id}`} className="flex items-start justify-between gap-3 rounded-lg px-1 py-3 hover:bg-canvas">
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold">{sale.saleNumber}</span>
                  <StatusBadge status={sale.status} />
                </span>
                <span className="block truncate text-sm text-muted">{sale.itemNames.join(", ")}</span>
                <span className="block text-xs text-faint">
                  {dateTime(sale.confirmedAt, data.timeZone)} · {paymentLabel(sale.payments)}
                </span>
              </span>
              <span className="shrink-0 font-extrabold tabular-nums">{formatINR(sale.total)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Pager page={page} limit={data.limit} total={data.total} onPage={setPage} />
    </>
  );
}

function Detail({ customer, reload }: { customer: Customer; reload: () => void }) {
  const { user } = useAccount();
  const toast = useToast();
  const isOwner = user.role === "owner";
  const [tab, setTab] = useState<Tab>("ledger");
  const [dialog, setDialog] = useState<"edit" | "repayment" | "refund" | "status" | "adjust" | null>(null);
  const [version, setVersion] = useState(0);
  const [recorded, setRecorded] = useState<Entry | null>(null);
  const active = customer.status === "active";

  const changed = () => {
    setVersion((v) => v + 1);
    reload();
  };

  async function toggleStatus() {
    setDialog(null);
    try {
      const { name, phone, address, notes } = customer;
      await updateCustomer(customer.id, { name, phone, address, notes, status: active ? "inactive" : "active" });
      toast("success", active ? "Customer deactivated." : "Customer reactivated.");
      reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  }

  return (
    <>
      <PageHeader
        title={customer.name}
        breadcrumbs={["Management", "Customers", customer.code]}
        description={[customer.code, customer.phone, customer.address].filter(Boolean).join(" · ")}
        actions={
          <>
            <ButtonLink to={`/customers/${customer.id}/statement`} variant="secondary" icon={<FileText className="size-4" aria-hidden />}>
              Statement
            </ButtonLink>
            <Button variant="secondary" onClick={() => setDialog("edit")} icon={<Pencil className="size-4" aria-hidden />}>
              Edit
            </Button>
            {isOwner && (
              <Button variant="ghost" onClick={() => setDialog("adjust")}>
                Correct balance
              </Button>
            )}
            {isOwner && (
              <Button variant="ghost" onClick={() => setDialog("status")}>
                {active ? "Deactivate" : "Reactivate"}
              </Button>
            )}
          </>
        }
      />

      <Card className="mb-4">
        <CardBody className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-muted">Current balance</p>
            <BalanceText balance={customer.balance} className="text-3xl" />
            {customer.balance < 0 && <p className="text-xs text-muted">The shop owes this customer. It is also used up by their next credit purchase.</p>}
            {!active && <Badge>Inactive: no new sales</Badge>}
          </div>
          <div className="flex flex-wrap gap-2">
            {customer.balance > 0 && (
              <Button size="lg" onClick={() => setDialog("repayment")} icon={<Banknote className="size-5" aria-hidden />}>
                Record payment
              </Button>
            )}
            {customer.balance < 0 && isOwner && (
              <Button onClick={() => setDialog("refund")} icon={<Undo2 className="size-4" aria-hidden />}>
                Return money
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      {recorded && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-success-soft p-4 text-sm font-semibold text-success">
          <span>
            {recorded.number}: {formatINR(recorded.amount)} recorded.
          </span>
          <ButtonLink to={`/customers/${customer.id}/payments/${recorded.id}`} size="sm" variant="secondary" icon={<Printer className="size-4" aria-hidden />}>
            Print confirmation
          </ButtonLink>
        </div>
      )}
      {customer.notes && <p className="mb-4 text-sm text-muted">Notes: {customer.notes}</p>}

      <div role="group" aria-label="Customer records" className="mb-3 flex flex-wrap gap-2">
        {TABS.map(([key, label]) => (
          <Button key={key} size="sm" variant={tab === key ? "primary" : "secondary"} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </Button>
        ))}
      </div>
      <Card>
        <CardBody>
          {tab === "ledger" && <Entries key="all" customer={customer} version={version} />}
          {tab === "purchases" && <Purchases customerId={customer.id} version={version} />}
          {tab === "payments" && <Entries key="paid" customer={customer} type="repayment" version={version} />}
        </CardBody>
      </Card>

      {dialog === "edit" && (
        <CustomerDialog
          customer={customer}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            toast("success", "Customer saved.");
            reload();
          }}
        />
      )}
      {(dialog === "repayment" || dialog === "refund") && (
        <MoneyDialog
          customer={customer}
          kind={dialog}
          onClose={() => setDialog(null)}
          onFailed={changed}
          onSaved={(entry) => {
            setDialog(null);
            setRecorded(entry);
            changed();
          }}
        />
      )}
      {dialog === "adjust" && (
        <AdjustDialog
          kind="customers"
          account={customer}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            toast("success", "Correction added to the ledger.");
            changed();
          }}
        />
      )}
      <ConfirmDialog
        open={dialog === "status"}
        title={active ? `Deactivate ${customer.name}?` : `Reactivate ${customer.name}?`}
        message={
          active
            ? "No new sales can be linked. History and balance stay, and payments can still be recorded."
            : "Sales can be linked to this customer again."
        }
        confirmLabel={active ? "Deactivate" : "Reactivate"}
        onCancel={() => setDialog(null)}
        onConfirm={() => void toggleStatus()}
      />
    </>
  );
}

export default function CustomerDetailPage() {
  const { customerId = "" } = useParams();
  const load = useCallback(() => getCustomer(customerId), [customerId]);
  const { status, data, reload } = useResource(load);

  return (
    <>
      {status === "error" && <ErrorState message="Unable to load this customer." onRetry={reload} className="mb-4" />}
      {data ? <Detail customer={data.customer} reload={reload} /> : status === "loading" && <SkeletonRows rows={6} label="Loading customer..." />}
    </>
  );
}
