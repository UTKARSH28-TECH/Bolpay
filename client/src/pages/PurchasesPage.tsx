// All purchases, searched and filtered by the server.
import { PackagePlus, ShoppingBag, Truck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { listPurchases, listSuppliers, type Supplier } from "../api/purchasing.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { Field, SearchField, Select, TextInput } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { Pager } from "../features/inventory/shared.tsx";
import { PurchaseList } from "../features/suppliers/PurchaseList.tsx";
import { OwnerOnly } from "../features/suppliers/shared.tsx";
import { useResource } from "../lib/useResource.ts";

function Purchases() {
  const [params, setParams] = useSearchParams();
  const value = (key: string) => params.get(key) ?? "";
  const filtered = ["q", "supplier", "from", "to", "status"].some((k) => value(k));
  const page = Math.max(1, Math.floor(Number(value("page"))) || 1);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  useEffect(() => {
    listSuppliers({ status: "all", limit: 50 }).then(
      (d) => setSuppliers(d.suppliers),
      () => {} // the filter is only a convenience; the search box also finds supplier names
    );
  }, []);

  const search = params.toString();
  const backwards = Boolean(value("from") && value("to") && value("from") > value("to"));
  const load = useCallback(() => listPurchases(Object.fromEntries(new URLSearchParams(search))), [search]);
  const { status, data, reload } = useResource(load);

  const apply = (change: Record<string, string>) => {
    const next = new URLSearchParams(params);
    if (!("page" in change)) next.delete("page");
    for (const [key, v] of Object.entries(change)) {
      if (v) next.set(key, v);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        title="Purchases"
        description="Goods received from your suppliers"
        actions={
          <>
            <ButtonLink to="/suppliers" variant="secondary" icon={<Truck className="size-4" aria-hidden />}>
              Suppliers
            </ButtonLink>
            <ButtonLink to="/purchases/new" icon={<PackagePlus className="size-4" aria-hidden />}>
              New purchase
            </ButtonLink>
          </>
        }
      />
      <Card className="mb-4">
        <CardBody className="space-y-3">
          <SearchField label="Search purchases" placeholder="Purchase no., invoice no. or supplier" value={value("q")} onChange={(e) => apply({ q: e.target.value })} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Supplier">
              {(props) => (
                <Select {...props} value={value("supplier")} onChange={(e) => apply({ supplier: e.target.value })}>
                  <option value="">All suppliers</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="From date">{(props) => <TextInput {...props} type="date" value={value("from")} onChange={(e) => apply({ from: e.target.value })} />}</Field>
            <Field label="To date" error={backwards ? "Before the start date." : undefined}>
              {(props) => <TextInput {...props} type="date" value={value("to")} onChange={(e) => apply({ to: e.target.value })} />}
            </Field>
            <Field label="Status">
              {(props) => (
                <Select {...props} value={value("status")} onChange={(e) => apply({ status: e.target.value })}>
                  <option value="">All</option>
                  <option value="received">Received</option>
                  <option value="reversed">Reversed</option>
                </Select>
              )}
            </Field>
          </div>
          {filtered && (
            <Button size="sm" variant="ghost" onClick={() => setParams({}, { replace: true })}>
              Clear filters
            </Button>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardBody>
          {status === "error" && !backwards && <ErrorState message="Unable to load purchases." onRetry={reload} className="mb-3" />}
          {status === "loading" ? (
            <SkeletonRows rows={5} label="Loading purchases..." />
          ) : !data || backwards ? null : data.total === 0 ? (
            <EmptyState icon={<ShoppingBag className="size-5" aria-hidden />} title={filtered ? "No purchases match" : "No purchases yet"} description={filtered ? undefined : "Record goods when they arrive, and stock goes up."} />
          ) : (
            <>
              <PurchaseList purchases={data.purchases} />
              <Pager page={page} limit={data.limit} total={data.total} onPage={(next) => apply({ page: String(next) })} />
            </>
          )}
        </CardBody>
      </Card>
    </>
  );
}

export default function PurchasesPage() {
  return (
    <OwnerOnly>
      <Purchases />
    </OwnerOnly>
  );
}
