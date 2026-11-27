// All customers, who owes what, and adding new ones.
import { IndianRupee, UserRoundPlus, Users } from "lucide-react";
import { useCallback, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { listCustomers } from "../api/customers.ts";
import { Button } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { SearchField } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { StatCard } from "../components/ui/StatCard.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { CustomerDialog } from "../features/customers/CustomerDialog.tsx";
import { BalanceText, balanceText } from "../features/customers/shared.tsx";
import { Pager } from "../features/inventory/shared.tsx";
import { useResource } from "../lib/useResource.ts";

const VIEWS = [
  ["active", "All"],
  ["due", "Owing money"],
  ["inactive", "Inactive"]
] as const;

export default function CustomersPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") ?? "active";
  const q = params.get("q") ?? "";
  const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
  const [adding, setAdding] = useState(false);

  const load = useCallback(
    () => listCustomers({ q, page, status: view === "inactive" ? "inactive" : view === "due" ? "all" : "active", due: view === "due" }),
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
        title="Customers & Khata"
        description="Who buys from you, and who owes what"
        actions={
          <Button onClick={() => setAdding(true)} icon={<UserRoundPlus className="size-4" aria-hidden />}>
            Add customer
          </Button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <StatCard featured label="Total outstanding" value={data ? formatINR(data.outstanding.amount) : "—"} loading={!data && status === "loading"} icon={<IndianRupee className="size-4" aria-hidden />} />
        <StatCard label="Customers who owe" value={data ? String(data.outstanding.customers) : "—"} loading={!data && status === "loading"} icon={<Users className="size-4" aria-hidden />} />
      </div>

      <Card>
        <CardBody>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SearchField label="Search customers" placeholder="Name or phone" value={q} onChange={(e) => set({ q: e.target.value })} className="w-full sm:w-72" />
            {VIEWS.map(([key, label]) => (
              <Button key={key} size="sm" variant={view === key ? "primary" : "secondary"} aria-pressed={view === key} onClick={() => set({ view: key === "active" ? "" : key })}>
                {label}
              </Button>
            ))}
          </div>

          {status === "error" && <ErrorState message="Unable to load customers." onRetry={reload} className="mb-3" />}
          {!data ? (
            status === "loading" && <SkeletonRows rows={5} label="Loading customers..." />
          ) : data.total === 0 ? (
            <EmptyState
              icon={<Users className="size-5" aria-hidden />}
              title={q ? "No customer found" : view === "due" ? "Nobody owes you money" : view === "inactive" ? "No inactive customers" : "No customers yet"}
              description={q || view !== "active" ? undefined : "Add the people who buy on credit, or add them while billing."}
            />
          ) : (
            <>
              <ul aria-label="Customers" className="divide-y divide-line">
                {data.customers.map((c) => (
                  <li key={c.id}>
                    <Link to={`/customers/${c.id}`} aria-label={`${c.name}, ${balanceText(c.balance)}`} className="flex items-center justify-between gap-3 rounded-lg px-1 py-3 hover:bg-canvas">
                      <span className="min-w-0">
                        <span className="block truncate font-extrabold">{c.name}</span>
                        <span className="text-xs text-faint">
                          {c.code}
                          {c.phone ? ` · ${c.phone}` : ""}
                          {c.status === "inactive" ? " · Inactive" : ""}
                        </span>
                      </span>
                      <BalanceText balance={c.balance} className="shrink-0 text-sm" />
                    </Link>
                  </li>
                ))}
              </ul>
              <Pager page={page} limit={data.limit} total={data.total} onPage={(next) => set({ page: String(next) })} />
            </>
          )}
        </CardBody>
      </Card>

      {adding && <CustomerDialog onClose={() => setAdding(false)} onSaved={(c) => navigate(`/customers/${c.id}`)} />}
    </>
  );
}
