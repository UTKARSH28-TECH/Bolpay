// All suppliers and what the shop owes them.
import { IndianRupee, PackagePlus, Truck, UserPlus } from "lucide-react";
import { useCallback, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { listSuppliers } from "../api/purchasing.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { SearchField } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { StatCard } from "../components/ui/StatCard.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { Pager } from "../features/inventory/shared.tsx";
import { OwnerOnly, PayableText, payableText } from "../features/suppliers/shared.tsx";
import { SupplierDialog } from "../features/suppliers/SupplierDialogs.tsx";
import { useResource } from "../lib/useResource.ts";

const VIEWS = [
  ["active", "All"],
  ["due", "To be paid"],
  ["inactive", "Inactive"]
] as const;

function Suppliers() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") ?? "active";
  const q = params.get("q") ?? "";
  const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
  const [adding, setAdding] = useState(false);
  const load = useCallback(
    () => listSuppliers({ q, page, status: view === "inactive" ? "inactive" : view === "due" ? "all" : "active", due: view === "due" }),
    [q, page, view]
  );
  const { status, data, reload } = useResource(load);

  const set = (change: Record<string, string>) => {
    const next = new URLSearchParams(params);
    if (!("page" in change)) next.delete("page");
    for (const [key, value] of Object.entries(change)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Who you buy from, and what you owe them"
        actions={
          <>
            <ButtonLink to="/purchases/new" variant="secondary" icon={<PackagePlus className="size-4" aria-hidden />}>
              New purchase
            </ButtonLink>
            <Button onClick={() => setAdding(true)} icon={<UserPlus className="size-4" aria-hidden />}>
              Add supplier
            </Button>
          </>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <StatCard featured label="Total payable" value={data ? formatINR(data.payable.amount) : "—"} loading={!data && status === "loading"} icon={<IndianRupee className="size-4" aria-hidden />} />
        <StatCard label="Suppliers to pay" value={data ? String(data.payable.suppliers) : "—"} loading={!data && status === "loading"} icon={<Truck className="size-4" aria-hidden />} />
      </div>

      <Card>
        <CardBody>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SearchField label="Search suppliers" placeholder="Name or phone" value={q} onChange={(e) => set({ q: e.target.value })} className="w-full sm:w-72" />
            {VIEWS.map(([key, label]) => (
              <Button key={key} size="sm" variant={view === key ? "primary" : "secondary"} aria-pressed={view === key} onClick={() => set({ view: key === "active" ? "" : key })}>
                {label}
              </Button>
            ))}
          </div>
          {status === "error" && <ErrorState message="Unable to load suppliers." onRetry={reload} className="mb-3" />}
          {!data ? (
            status === "loading" && <SkeletonRows rows={5} label="Loading suppliers..." />
          ) : data.total === 0 ? (
            <EmptyState icon={<Truck className="size-5" aria-hidden />} title={q ? "No supplier found" : view === "due" ? "Nothing to pay" : view === "inactive" ? "No inactive suppliers" : "No suppliers yet"} />
          ) : (
            <>
              <ul aria-label="Suppliers" className="divide-y divide-line">
                {data.suppliers.map((s) => (
                  <li key={s.id}>
                    <Link to={`/suppliers/${s.id}`} aria-label={`${s.name}, ${payableText(s.balance)}`} className="flex items-center justify-between gap-3 rounded-lg px-1 py-3 hover:bg-canvas">
                      <span className="min-w-0">
                        <span className="block truncate font-extrabold">{s.name}</span>
                        <span className="text-xs text-faint">
                          {s.code}
                          {s.phone ? ` · ${s.phone}` : ""}
                          {s.status === "inactive" ? " · Inactive" : ""}
                        </span>
                      </span>
                      <PayableText balance={s.balance} className="shrink-0 text-sm" />
                    </Link>
                  </li>
                ))}
              </ul>
              <Pager page={page} limit={data.limit} total={data.total} onPage={(next) => set({ page: String(next) })} />
            </>
          )}
        </CardBody>
      </Card>
      {adding && <SupplierDialog onClose={() => setAdding(false)} onSaved={(s) => navigate(`/suppliers/${s.id}`)} />}
    </>
  );
}

export default function SuppliersPage() {
  return (
    <OwnerOnly>
      <Suppliers />
    </OwnerOnly>
  );
}
