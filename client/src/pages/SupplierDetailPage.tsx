// One supplier: payable balance, ledger, purchases and payments.
import { Banknote, FileText, PackagePlus, Pencil, Printer, Undo2 } from "lucide-react";
import { useCallback, useState } from "react";
import { Link, useParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { ApiError } from "../api/account.ts";
import { getSupplier, getSupplierLedger, listPurchases, SUPPLIER_METHOD_NAMES, updateSupplier, type Supplier, type SupplierEntry } from "../api/purchasing.ts";
import { Badge } from "../components/ui/Badge.tsx";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { ConfirmDialog } from "../components/ui/Dialog.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { AdjustDialog } from "../features/accounts/AdjustDialog.tsx";
import { effectText } from "../features/customers/shared.tsx";
import { Pager } from "../features/inventory/shared.tsx";
import { PurchaseList } from "../features/suppliers/PurchaseList.tsx";
import { OwnerOnly, PayableText, SUPPLIER_ENTRY_LABELS } from "../features/suppliers/shared.tsx";
import { SupplierDialog, SupplierMoneyDialog } from "../features/suppliers/SupplierDialogs.tsx";
import { dateTime } from "../features/transactions/shared.tsx";
import { useResource } from "../lib/useResource.ts";

type Tab = "ledger" | "purchases" | "payments";
const TABS: Array<[Tab, string]> = [
  ["ledger", "Ledger"],
  ["purchases", "Purchases"],
  ["payments", "Payments made"]
];
const running = (balance: number) => (balance < 0 ? `${formatINR(-balance)} in our favour` : formatINR(balance));

function Entries({ supplier, type, version }: { supplier: Supplier; type?: SupplierEntry["type"]; version: number }) {
  const [page, setPage] = useState(1);
  const load = useCallback(() => getSupplierLedger(supplier.id, { page, type }), [supplier.id, page, type]);
  const { status, data, reload } = useResource(load, version);
  if (status === "error") return <ErrorState message="Unable to load the ledger." onRetry={reload} />;
  if (!data) return <SkeletonRows label="Loading ledger..." />;
  if (data.total === 0) return <EmptyState title={type ? "No payments recorded" : "Nothing on this account yet"} />;
  return (
    <>
      <DataTable
        caption={type ? "Payments made" : "Supplier ledger"}
        rows={data.entries}
        rowKey={(e) => e.id}
        columns={[
          {
            header: "Entry",
            cell: (e) => (
              <>
                <span className="block font-semibold">{SUPPLIER_ENTRY_LABELS[e.type]}</span>
                <span className="block text-xs text-faint">
                  {dateTime(e.createdAt, data.timeZone)} · {e.recordedBy}
                  {e.method ? ` · ${SUPPLIER_METHOD_NAMES[e.method]}` : ""}
                </span>
                {e.purchaseId && (
                  <Link to={`/purchases/${e.purchaseId}`} className="mr-2 text-xs font-bold text-brand underline">
                    {e.purchaseNumber}
                  </Link>
                )}
                {e.number && (
                  <Link to={`/suppliers/${supplier.id}/payments/${e.id}`} className="inline-flex items-center gap-1 text-xs font-bold text-brand underline">
                    <Printer className="size-3" aria-hidden /> {e.number}
                  </Link>
                )}
                {e.type === "adjustment" && <span className="block text-xs text-muted">{e.description}</span>}
                {e.reference && <span className="block text-xs text-faint">Ref: {e.reference}</span>}
              </>
            )
          },
          { header: "Amount", align: "right", cell: (e) => <span className="whitespace-nowrap font-bold">{effectText(e.effect)}</span> },
          { header: "Payable", align: "right", cell: (e) => <span className="whitespace-nowrap">{running(e.balanceAfter)}</span> }
        ]}
      />
      <Pager page={page} limit={data.limit} total={data.total} onPage={setPage} />
    </>
  );
}

function Purchases({ supplierId }: { supplierId: string }) {
  const [page, setPage] = useState(1);
  const load = useCallback(() => listPurchases({ supplier: supplierId, page }), [supplierId, page]);
  const { status, data, reload } = useResource(load);
  if (status === "error") return <ErrorState message="Unable to load purchases." onRetry={reload} />;
  if (!data) return <SkeletonRows label="Loading purchases..." />;
  if (data.total === 0) return <EmptyState title="No purchases from this supplier" />;
  return (
    <>
      <PurchaseList purchases={data.purchases} />
      <Pager page={page} limit={data.limit} total={data.total} onPage={setPage} />
    </>
  );
}

function Detail({ supplier, reload }: { supplier: Supplier; reload: () => void }) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("ledger");
  const [dialog, setDialog] = useState<"edit" | "payment" | "refund" | "status" | "adjust" | null>(null);
  const [version, setVersion] = useState(0);
  const [recorded, setRecorded] = useState<SupplierEntry | null>(null);
  const active = supplier.status === "active";
  const changed = () => {
    setVersion((v) => v + 1);
    reload();
  };

  async function toggleStatus() {
    setDialog(null);
    try {
      const { name, phone, email, address, gstin, notes } = supplier;
      await updateSupplier(supplier.id, { name, phone, email, address, gstin, notes, status: active ? "inactive" : "active" });
      toast("success", active ? "Supplier deactivated." : "Supplier reactivated.");
      reload();
    } catch (e) {
      toast("error", (e as ApiError).message);
    }
  }

  return (
    <>
      <PageHeader
        title={supplier.name}
        breadcrumbs={["Management", "Suppliers", supplier.code]}
        description={[supplier.code, supplier.phone, supplier.email, supplier.address].filter(Boolean).join(" · ")}
        actions={
          <>
            {active && (
              <ButtonLink to={`/purchases/new?supplier=${supplier.id}`} variant="secondary" icon={<PackagePlus className="size-4" aria-hidden />}>
                New purchase
              </ButtonLink>
            )}
            <ButtonLink to={`/suppliers/${supplier.id}/statement`} variant="secondary" icon={<FileText className="size-4" aria-hidden />}>
              Statement
            </ButtonLink>
            <Button variant="ghost" onClick={() => setDialog("adjust")}>
              Correct balance
            </Button>
            <Button variant="secondary" onClick={() => setDialog("edit")} icon={<Pencil className="size-4" aria-hidden />}>
              Edit
            </Button>
            <Button variant="ghost" onClick={() => setDialog("status")}>
              {active ? "Deactivate" : "Reactivate"}
            </Button>
          </>
        }
      />
      <Card className="mb-4">
        <CardBody className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-muted">Account</p>
            <PayableText balance={supplier.balance} className="text-3xl" />
            {supplier.balance < 0 && <p className="text-xs text-muted">Record it when the supplier pays you back. It also counts against your next purchase.</p>}
            {!active && <Badge>Inactive: no new purchases</Badge>}
          </div>
          {supplier.balance > 0 && (
            <Button size="lg" onClick={() => setDialog("payment")} icon={<Banknote className="size-5" aria-hidden />}>
              Pay supplier
            </Button>
          )}
          {supplier.balance < 0 && (
            <Button onClick={() => setDialog("refund")} icon={<Undo2 className="size-4" aria-hidden />}>
              Money received back
            </Button>
          )}
        </CardBody>
      </Card>

      {recorded && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-success-soft p-4 text-sm font-semibold text-success">
          <span>
            {recorded.number}: {formatINR(recorded.amount)} recorded.
          </span>
          <ButtonLink to={`/suppliers/${supplier.id}/payments/${recorded.id}`} size="sm" variant="secondary" icon={<Printer className="size-4" aria-hidden />}>
            Print confirmation
          </ButtonLink>
        </div>
      )}
      {(supplier.gstin || supplier.notes) && <p className="mb-4 text-sm text-muted">{[supplier.gstin && `GSTIN: ${supplier.gstin}`, supplier.notes && `Notes: ${supplier.notes}`].filter(Boolean).join(" · ")}</p>}

      <div role="group" aria-label="Supplier records" className="mb-3 flex flex-wrap gap-2">
        {TABS.map(([key, label]) => (
          <Button key={key} size="sm" variant={tab === key ? "primary" : "secondary"} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </Button>
        ))}
      </div>
      <Card>
        <CardBody>
          {tab === "ledger" && <Entries key="all" supplier={supplier} version={version} />}
          {tab === "purchases" && <Purchases supplierId={supplier.id} />}
          {tab === "payments" && <Entries key="paid" supplier={supplier} type="payment" version={version} />}
        </CardBody>
      </Card>

      {dialog === "edit" && (
        <SupplierDialog
          supplier={supplier}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            toast("success", "Supplier saved.");
            reload();
          }}
        />
      )}
      {(dialog === "payment" || dialog === "refund") && (
        <SupplierMoneyDialog
          supplier={supplier}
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
          kind="suppliers"
          account={supplier}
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
        title={active ? `Deactivate ${supplier.name}?` : `Reactivate ${supplier.name}?`}
        message={active ? "No new purchases can be recorded. History and balance stay, and you can still pay." : "Purchases can be recorded again."}
        confirmLabel={active ? "Deactivate" : "Reactivate"}
        onCancel={() => setDialog(null)}
        onConfirm={() => void toggleStatus()}
      />
    </>
  );
}

function Supplier_() {
  const { supplierId = "" } = useParams();
  const load = useCallback(() => getSupplier(supplierId), [supplierId]);
  const { status, data, reload } = useResource(load);
  return (
    <>
      {status === "error" && <ErrorState message="Unable to load this supplier." onRetry={reload} className="mb-4" />}
      {data ? <Detail supplier={data.supplier} reload={reload} /> : status === "loading" && <SkeletonRows rows={6} label="Loading supplier..." />}
    </>
  );
}

export default function SupplierDetailPage() {
  return (
    <OwnerOnly>
      <Supplier_ />
    </OwnerOnly>
  );
}
