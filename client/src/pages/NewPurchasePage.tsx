// Recording goods as they arrive: supplier, products, prices, what was paid. Confirming adds stock.
import { PackageCheck, Plus, Trash2, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { ApiError } from "../api/account.ts";
import { getCatalogue } from "../api/products.ts";
import { createPurchase, listSuppliers, SUPPLIER_METHOD_NAMES, SUPPLIER_METHODS, type Supplier, type SupplierMethod } from "../api/purchasing.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../components/ui/Card.tsx";
import { Field, Select, TextInput } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { ProductPicker } from "../features/sales/ProductPicker.tsx";
import { OwnerOnly, payableText } from "../features/suppliers/shared.tsx";
import { SupplierDialog } from "../features/suppliers/SupplierDialogs.tsx";
import { purchaseUnits, purchaseView, type DraftLine } from "../purchasing/calc.ts";
import { newSaleKey } from "../voice/cart.ts";
import type { CatalogueProduct } from "../voice/types.ts";
import { UNIT_NAMES } from "../voice/units.ts";

const money = (paise: number) => formatINR(paise / 100);
const NOTHING_PAID: Record<SupplierMethod, string> = { cash: "", upi: "", bank: "" };

function NewPurchase() {
  const { shop } = useAccount();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: shop!.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  const [products, setProducts] = useState<CatalogueProduct[] | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setLoadFailed(false);
    Promise.all([getCatalogue(), listSuppliers({ limit: 50 })]).then(
      ([catalogue, list]) => {
        setProducts(catalogue.products);
        setSuppliers(list.suppliers);
      },
      () => setLoadFailed(true)
    );
  }, [attempt]);

  const [supplierId, setSupplierId] = useState(params.get("supplier") ?? "");
  const [date, setDate] = useState(today);
  const [invoiceNumber, setInvoice] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [picking, setPicking] = useState(false);
  const [discountType, setDiscountType] = useState<"none" | "amount" | "percent">("none");
  const [discountValue, setDiscountValue] = useState("");
  const [paid, setPaid] = useState(NOTHING_PAID);
  const [addingSupplier, setAddingSupplier] = useState(false);
  // One id for this purchase: confirming again after a lost answer cannot add the stock twice.
  const [requestId] = useState(newSaleKey);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const sending = useRef(false);

  const view = purchaseView(lines, discountType, discountValue, paid);
  const supplier = suppliers?.find((s) => s.id === supplierId);
  const dateProblem = !date ? "Enter the purchase date." : date > today ? "The date cannot be in the future." : "";
  const problem = !supplier ? "Choose a supplier." : dateProblem || view.problem;

  const change = (index: number, update: Partial<DraftLine>) => setLines((all) => all.map((l, i) => (i === index ? { ...l, ...update } : l)));

  async function confirm() {
    if (problem || sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailure("");
    try {
      const { purchase } = await createPurchase({
        requestId,
        supplierId,
        purchaseDate: date,
        invoiceNumber: invoiceNumber.trim(),
        notes: notes.trim(),
        items: view.rows.map((r) => ({ productId: r.line.productId, quantity: r.quantity, unit: r.line.unit, unitCost: r.costPaise! / 100 })),
        discount: view.discount,
        payments: view.payments
      });
      toast("success", `${purchase.number} saved. Stock has been added.`);
      navigate(`/purchases/${purchase.id}`);
    } catch (e) {
      setFailure((e as ApiError).message);
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="New purchase"
        breadcrumbs={["Management", "Purchases", "New purchase"]}
        description="Record goods you have received"
        actions={
          <ButtonLink to="/purchases" variant="ghost">
            Cancel
          </ButtonLink>
        }
      />
      {loadFailed && <ErrorState message="Unable to load your products and suppliers." onRetry={() => setAttempt((a) => a + 1)} className="mb-4" />}
      {!products || !suppliers ? (
        !loadFailed && <SkeletonRows rows={5} label="Loading..." />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-3">
          <div className="min-w-0 space-y-4 xl:col-span-2">
            <Card>
              <CardBody className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Field label="Supplier">
                    {(props) => (
                      <Select {...props} disabled={busy} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                        <option value="">Choose a supplier...</option>
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  {supplier && <p className="mt-1 text-xs text-muted">Account now: {payableText(supplier.balance)}</p>}
                  <button type="button" onClick={() => setAddingSupplier(true)} className="mt-1 inline-flex items-center gap-1.5 rounded text-xs font-bold text-brand hover:underline">
                    <UserPlus className="size-4" aria-hidden /> New supplier
                  </button>
                </div>
                <Field label="Purchase date" error={dateProblem || undefined}>
                  {(props) => <TextInput {...props} type="date" max={today} disabled={busy} value={date} onChange={(e) => setDate(e.target.value)} />}
                </Field>
                <Field label="Supplier's invoice number (optional)">{(props) => <TextInput {...props} maxLength={40} disabled={busy} value={invoiceNumber} onChange={(e) => setInvoice(e.target.value)} />}</Field>
                <Field label="Notes (optional)">{(props) => <TextInput {...props} maxLength={300} disabled={busy} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Products received" />
              <CardBody>
                {lines.length === 0 && !picking && <EmptyState title="No products yet" description={products.length === 0 ? "Add products in Inventory first." : undefined} />}
                <ul aria-label="Purchase lines" className="divide-y divide-line">
                  {view.rows.map((row, i) => (
                    <li key={`${row.line.productId}-${i}`} aria-label={row.line.name} className="py-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 break-words font-bold">{row.line.name}</p>
                        <p className="shrink-0 font-extrabold tabular-nums">{row.problem ? "—" : money(row.totalPaise)}</p>
                      </div>
                      <div className="mt-2 grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                        <Field label="Quantity">{(props) => <TextInput {...props} inputMode="decimal" disabled={busy} value={row.line.quantity} onChange={(e) => change(i, { quantity: e.target.value })} />}</Field>
                        <Field label="Unit">
                          {(props) => (
                            <Select {...props} disabled={busy} value={row.line.unit} onChange={(e) => change(i, { unit: e.target.value })}>
                              {purchaseUnits(row.line.stockUnit).map((u) => (
                                <option key={u} value={u}>
                                  {u === row.line.stockUnit ? row.line.stockUnitLabel : UNIT_NAMES[u]}
                                </option>
                              ))}
                            </Select>
                          )}
                        </Field>
                        <Field label="Price per unit (₹)">{(props) => <TextInput {...props} inputMode="decimal" disabled={busy} value={row.line.cost} onChange={(e) => change(i, { cost: e.target.value })} />}</Field>
                        <Button variant="ghost" aria-label={`Remove ${row.line.name}`} disabled={busy} onClick={() => setLines((all) => all.filter((_, at) => at !== i))} icon={<Trash2 className="size-4" aria-hidden />} />
                      </div>
                      {row.problem && (row.line.quantity !== "" || row.line.cost !== "") && <p className="mt-1 text-xs font-semibold text-danger">{row.problem}</p>}
                    </li>
                  ))}
                </ul>
                {picking ? (
                  <div className="mt-3">
                    <ProductPicker
                      products={products}
                      label="Search a product to add"
                      onPick={(p) => {
                        setLines((all) => [...all, { productId: p.id, name: p.name, stockUnit: p.unit, stockUnitLabel: p.unitLabel, quantity: "", unit: p.unit, cost: "" }]);
                        setPicking(false);
                      }}
                    />
                    <Button size="sm" variant="ghost" className="mt-1" onClick={() => setPicking(false)}>
                      Close search
                    </Button>
                  </div>
                ) : (
                  <Button size="sm" variant="secondary" className="mt-3" disabled={busy || lines.length >= 100} onClick={() => setPicking(true)} icon={<Plus className="size-4" aria-hidden />}>
                    Add product
                  </Button>
                )}
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader title="Amount and payment" />
            <CardBody className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Discount">
                  {(props) => (
                    <Select {...props} disabled={busy} value={discountType} onChange={(e) => setDiscountType(e.target.value as typeof discountType)}>
                      <option value="none">No discount</option>
                      <option value="amount">Amount (₹)</option>
                      <option value="percent">Percent (%)</option>
                    </Select>
                  )}
                </Field>
                {discountType !== "none" && (
                  <Field label={discountType === "amount" ? "Discount in ₹" : "Discount in %"} error={view.discountProblem || undefined}>
                    {(props) => <TextInput {...props} inputMode="decimal" disabled={busy} value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />}
                  </Field>
                )}
              </div>
              <fieldset disabled={busy}>
                <legend className="mb-1.5 text-xs font-semibold text-muted">Paid now (leave empty to pay later)</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {SUPPLIER_METHODS.map((m) => (
                    <Field key={m} label={`${SUPPLIER_METHOD_NAMES[m]} (₹)`}>
                      {(props) => <TextInput {...props} inputMode="decimal" value={paid[m]} onChange={(e) => setPaid({ ...paid, [m]: e.target.value })} />}
                    </Field>
                  ))}
                </div>
                <Button size="sm" variant="ghost" className="mt-1" disabled={view.totalPaise <= 0} onClick={() => setPaid({ ...NOTHING_PAID, cash: String(view.totalPaise / 100) })}>
                  Paid in full by cash
                </Button>
              </fieldset>

              <dl className="space-y-1 rounded-xl bg-nav px-4 py-3 text-sm text-nav-ink">
                <div className="flex justify-between">
                  <dt>Subtotal</dt>
                  <dd className="tabular-nums">{money(view.subtotalPaise)}</dd>
                </div>
                {view.discountPaise > 0 && (
                  <div className="flex justify-between">
                    <dt>Discount</dt>
                    <dd className="tabular-nums">− {money(view.discountPaise)}</dd>
                  </div>
                )}
                <div className="flex items-baseline justify-between">
                  <dt className="font-semibold">Total</dt>
                  <dd className="text-2xl font-extrabold tabular-nums">{money(view.totalPaise)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Paid now</dt>
                  <dd className="tabular-nums">{money(view.paidPaise)}</dd>
                </div>
                <div className="flex justify-between font-bold">
                  <dt>Left to pay</dt>
                  <dd className="tabular-nums">{money(view.payablePaise)}</dd>
                </div>
              </dl>

              <Button size="lg" className="w-full" disabled={Boolean(problem)} loading={busy} onClick={() => void confirm()} icon={<PackageCheck className="size-5" aria-hidden />}>
                Confirm & add stock
              </Button>
              {problem && <p className="text-xs font-semibold text-warning">{problem}</p>}
              {failure && <ErrorState message={failure} />}
              <p className="text-xs text-faint">Selling prices and cost prices of products are not changed. No tax is calculated.</p>
            </CardBody>
          </Card>
        </div>
      )}
      {addingSupplier && (
        <SupplierDialog
          onClose={() => setAddingSupplier(false)}
          onSaved={(s) => {
            setSuppliers((all) => [...(all ?? []), s]);
            setSupplierId(s.id);
            setAddingSupplier(false);
          }}
        />
      )}
    </>
  );
}

export default function NewPurchasePage() {
  return (
    <OwnerOnly>
      <NewPurchase />
    </OwnerOnly>
  );
}
