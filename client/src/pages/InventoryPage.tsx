import { AlertTriangle, Boxes, IndianRupee, Info, Package, Plus, RotateCcw, SlidersHorizontal, XCircle } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { getOverview, listProducts, restoreProduct, type Overview, type Product, type ProductQuery } from "../api/products.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { SearchField, Select } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { StatCard } from "../components/ui/StatCard.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { AdjustStockDialog } from "../features/inventory/AdjustStockDialog.tsx";
import { MovementHistory } from "../features/inventory/MovementHistory.tsx";
import { formatQuantity, Pager, StockBadge } from "../features/inventory/shared.tsx";
import { cn } from "../lib/cn.ts";
import { useResource } from "../lib/useResource.ts";

const LIMIT = 25;
type View = "all" | "low" | "out" | "inactive" | "deleted";
const VIEWS: Array<{ value: View; label: string }> = [
  { value: "all", label: "All products" },
  { value: "low", label: "Low stock" },
  { value: "out", label: "Out of stock" },
  { value: "inactive", label: "Inactive" },
  { value: "deleted", label: "Deleted" }
];

const queryFor = (view: View): ProductQuery =>
  view === "low" || view === "out" ? { stock: view } : view === "inactive" ? { status: "inactive" } : view === "deleted" ? { deleted: true } : {};

function OverviewCards({ overview, loading, onView }: { overview: Overview | undefined; loading: boolean; onView: (view: View) => void }) {
  const waiting = loading && !overview;
  const value = (n: number | undefined) => (n === undefined ? "—" : String(n));
  const clickable = (view: View, label: string, card: ReactNode) => (
    <button type="button" onClick={() => onView(view)} aria-label={label} className="h-full rounded-2xl text-left transition hover:-translate-y-0.5 [&>section]:h-full">
      {card}
    </button>
  );
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard featured label="Total products" value={value(overview?.totalProducts)} loading={waiting} icon={<Boxes className="size-4" aria-hidden />} />
        {clickable(
          "low",
          `Show low stock (${value(overview?.lowStock)})`,
          <StatCard label="Low stock" value={value(overview?.lowStock)} loading={waiting} icon={<AlertTriangle className="size-4" aria-hidden />} />
        )}
        {clickable(
          "out",
          `Show out of stock (${value(overview?.outOfStock)})`,
          <StatCard label="Out of stock" value={value(overview?.outOfStock)} loading={waiting} icon={<XCircle className="size-4" aria-hidden />} />
        )}
        {overview && overview.stockValue === undefined ? (
          <StatCard label="Inactive" value={String(overview.inactiveProducts)} icon={<Package className="size-4" aria-hidden />} />
        ) : (
          <StatCard
            label="Stock value (at cost)"
            value={overview ? formatINR(overview.stockValue) : "—"}
            loading={waiting}
            icon={<IndianRupee className="size-4" aria-hidden />}
          />
        )}
      </div>
      {overview && (overview.stockByUnit.length > 0 || Boolean(overview.productsWithoutCost)) && (
        <p className="mt-2 text-xs text-muted">
          {overview.stockByUnit.length > 0 && <>Stock on hand: {overview.stockByUnit.map((u) => `${formatQuantity(u.quantity)} ${u.unit}`).join(" · ")}. </>}
          {Boolean(overview.productsWithoutCost) && <>{overview.productsWithoutCost} stocked product(s) have no purchase cost and are not in the value.</>}
        </p>
      )}
    </>
  );
}

export default function InventoryPage() {
  const { user } = useAccount();
  const toast = useToast();
  const owner = user.role === "owner";
  const [tab, setTab] = useState<"products" | "history">("products");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [view, setView] = useState<View>("all");
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [adjusting, setAdjusting] = useState<Product | null>(null);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [typed]);

  const loadList = useCallback(
    () => listProducts({ ...queryFor(view), q: search, category, page, limit: LIMIT }),
    [view, search, category, page]
  );
  const list = useResource(loadList, version);
  const overview = useResource(getOverview, version).data?.overview;
  const filtered = Boolean(search || category || view !== "all");

  const showView = (next: View) => {
    setTab("products");
    setView(next);
    setPage(1);
  };
  const clearFilters = () => {
    setTyped("");
    setSearch("");
    setCategory("");
    showView("all");
  };

  async function restore(product: Product) {
    try {
      await restoreProduct(product.id);
      toast("success", `${product.name} restored.`);
    } catch (err) {
      toast("error", (err as Error).message);
    }
    setVersion((v) => v + 1);
  }

  const addButton = (
    <ButtonLink to="/inventory/new" icon={<Plus className="size-4" aria-hidden />}>
      Add product
    </ButtonLink>
  );

  const actions = (p: Product) =>
    owner &&
    (p.isDeleted ? (
      <Button size="sm" variant="secondary" onClick={() => restore(p)} icon={<RotateCcw className="size-3.5" aria-hidden />}>
        Restore
      </Button>
    ) : (
      <Button size="sm" variant="secondary" onClick={() => setAdjusting(p)} aria-label={`Adjust stock of ${p.name}`} icon={<SlidersHorizontal className="size-3.5" aria-hidden />}>
        Adjust
      </Button>
    ));

  const codes = (p: Product) => [p.sku && `SKU ${p.sku}`, p.barcode && `Barcode ${p.barcode}`].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader title="Inventory" breadcrumbs={["Management", "Inventory"]} description="Your products and stock" actions={owner ? addButton : undefined} />

      <p className="mb-4 flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        Completed sales reduce stock automatically. Record other changes, such as deliveries or damage, with a stock adjustment or a count.
      </p>

      <OverviewCards overview={overview} loading={list.status === "loading"} onView={showView} />

      <div role="tablist" aria-label="Inventory views" className="mb-3 mt-5 flex gap-1 border-b border-line">
        {(["products", "history"] as const).map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-bold", tab === name ? "border-brand text-brand-strong" : "border-transparent text-muted hover:text-ink")}
          >
            {name === "products" ? "Products" : "Stock history"}
          </button>
        ))}
      </div>

      {tab === "history" ? (
        <MovementHistory version={version} />
      ) : (
        <Card>
          <CardBody>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem_11rem]">
              <SearchField label="Search products" placeholder="Name, SKU, barcode or alias" value={typed} maxLength={100} onChange={(e) => setTyped(e.target.value)} />
              <Select
                aria-label="Category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All categories</option>
                {overview?.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
              <Select aria-label="Show" value={view} onChange={(e) => showView(e.target.value as View)}>
                {VIEWS.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </Select>
            </div>

            <div role="status" className="mt-3 text-xs text-faint">
              {list.status === "loading" && list.data ? "Updating..." : list.data && filtered ? `${list.data.total} matching product(s)` : ""}
            </div>

            {list.status === "error" && <ErrorState message="Unable to load products." onRetry={list.reload} className="mt-2" />}

            {!list.data ? (
              list.status === "loading" && <SkeletonRows rows={5} label="Loading products..." />
            ) : list.data.products.length === 0 ? (
              filtered ? (
                <EmptyState
                  icon={<Package className="size-5" aria-hidden />}
                  title="No products match"
                  description="Try a different search or filter."
                  action={
                    <Button variant="secondary" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<Boxes className="size-5" aria-hidden />}
                  title="No products yet"
                  description={owner ? "Add the first thing you sell." : "The shop owner has not added products."}
                  action={owner ? addButton : undefined}
                />
              )
            ) : (
              <>
                {/* Wide screens: table */}
                <div className="mt-2 hidden overflow-x-auto lg:block">
                  <table className="w-full text-sm">
                    <caption className="sr-only">Products</caption>
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-faint">
                        <th scope="col" className="py-2 pr-3 font-semibold">Product</th>
                        <th scope="col" className="py-2 pr-3 font-semibold">Category</th>
                        <th scope="col" className="py-2 pr-3 text-right font-semibold">Stock</th>
                        <th scope="col" className="py-2 pr-3 text-right font-semibold">Selling price</th>
                        {owner && <th scope="col" className="py-2 pr-3 text-right font-semibold">Cost</th>}
                        <th scope="col" className="py-2 pr-3 font-semibold">Status</th>
                        {owner && <th scope="col" className="py-2 text-right font-semibold">Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {list.data.products.map((p) => (
                        <tr key={p.id} className="border-b border-line transition last:border-0 hover:bg-canvas">
                          <td className="py-2.5 pr-3">
                            <Link to={`/inventory/${p.id}`} className="font-bold text-ink hover:text-brand hover:underline">
                              {p.name}
                            </Link>
                            <span className="block break-all text-xs text-faint">{codes(p)}</span>
                          </td>
                          <td className="py-2.5 pr-3 text-muted">{p.category || "—"}</td>
                          <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">
                            {formatQuantity(p.stock)} {p.unitLabel}
                          </td>
                          <td className="py-2.5 pr-3 text-right tabular-nums">{formatINR(p.sellingPrice)}</td>
                          {owner && <td className="py-2.5 pr-3 text-right tabular-nums text-muted">{p.costPrice == null ? "—" : formatINR(p.costPrice)}</td>}
                          <td className="py-2.5 pr-3">
                            <StockBadge product={p} />
                          </td>
                          {owner && <td className="py-2.5 text-right">{actions(p)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Phones and tablets: list */}
                <ul aria-label="Product list" className="mt-2 divide-y divide-line lg:hidden">
                  {list.data.products.map((p) => (
                    <li key={p.id} className="py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link to={`/inventory/${p.id}`} className="break-words font-bold hover:text-brand">
                            {p.name}
                          </Link>
                          <p className="text-xs text-muted">
                            {p.category || "Uncategorised"} · {formatINR(p.sellingPrice)} per {p.unitLabel}
                            {owner && p.costPrice != null && ` · cost ${formatINR(p.costPrice)}`}
                          </p>
                          <p className="break-all text-xs text-faint">{codes(p)}</p>
                        </div>
                        <p className="shrink-0 text-right font-extrabold tabular-nums">
                          {formatQuantity(p.stock)} <span className="text-xs font-semibold text-muted">{p.unitLabel}</span>
                        </p>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <StockBadge product={p} />
                        {actions(p)}
                      </div>
                    </li>
                  ))}
                </ul>
                <Pager page={page} limit={LIMIT} total={list.data.total} onPage={setPage} />
              </>
            )}
          </CardBody>
        </Card>
      )}

      <AdjustStockDialog
        product={adjusting}
        onClose={() => setAdjusting(null)}
        onDone={() => {
          setAdjusting(null);
          setVersion((v) => v + 1);
        }}
      />
    </>
  );
}
