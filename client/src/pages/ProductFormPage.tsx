import { Save } from "lucide-react";
import { useCallback, useId, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { ApiError } from "../api/account.ts";
import { createProduct, getOverview, getProduct, updateProduct, type Product, type ProductInput } from "../api/products.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../components/ui/Card.tsx";
import { Field, Select, TextInput } from "../components/ui/Form.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { AliasEditor } from "../features/inventory/AliasEditor.tsx";
import { formatQuantity, isWholeUnit, UNIT_OPTIONS } from "../features/inventory/shared.tsx";
import { useResource } from "../lib/useResource.ts";

const initialForm = (p?: Product) => ({
  name: p?.name ?? "",
  category: p?.category ?? "",
  description: p?.description ?? "",
  sku: p?.sku ?? "",
  barcode: p?.barcode ?? "",
  unit: p?.unit ?? "piece",
  customUnit: p?.customUnit ?? "",
  sellingPrice: p ? String(p.sellingPrice) : "",
  costPrice: p?.costPrice === null || p?.costPrice === undefined ? "" : String(p.costPrice),
  stock: "",
  minStock: p && p.minStock > 0 ? String(p.minStock) : "",
  aliases: p?.aliases ?? [],
  status: p?.status ?? ("active" as const)
});

type Form = ReturnType<typeof initialForm>;

const Section = ({ title, description, children }: { title: string; description?: string; children: ReactNode }) => (
  <Card>
    <CardHeader title={title} description={description} />
    <CardBody className="grid gap-4 sm:grid-cols-2">{children}</CardBody>
  </Card>
);

function ProductForm({ product, categories }: { product?: Product; categories: string[] }) {
  const navigate = useNavigate();
  const toast = useToast();
  const categoriesId = useId();
  const [form, setForm] = useState(() => initialForm(product));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const back = product ? `/inventory/${product.id}` : "/inventory";

  const set = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));

  const input = (key: "name" | "sku" | "barcode" | "category" | "description" | "customUnit", label: string, maxLength: number, extra?: object, hint?: string) => (
    <Field label={label} error={errors[key]} hint={hint}>
      {(field) => <TextInput {...field} maxLength={maxLength} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} {...extra} />}
    </Field>
  );
  const number = (key: "sellingPrice" | "costPrice" | "stock" | "minStock", label: string, hint?: string) => (
    <Field label={label} error={errors[key]} hint={hint}>
      {(field) => <TextInput {...field} inputMode="decimal" value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />}
    </Field>
  );

  /** Checks what can be checked here; the server validates everything again. */
  function read(): ProductInput | null {
    const found: Record<string, string> = {};
    const parse = (key: "sellingPrice" | "costPrice" | "stock" | "minStock", quantity: boolean) => {
      const text = form[key].trim();
      if (!text) return null;
      const value = Number(text);
      if (!Number.isFinite(value) || value < 0) found[key] = "Enter a number, 0 or more.";
      else if (quantity && isWholeUnit(form.unit) && !Number.isInteger(value)) found[key] = "Enter a whole number.";
      return value;
    };
    const sellingPrice = parse("sellingPrice", false);
    const costPrice = parse("costPrice", false);
    const stock = product ? null : parse("stock", true);
    const minStock = parse("minStock", true);
    if (!form.name.trim()) found.name = "Enter the product name.";
    if (sellingPrice === null) found.sellingPrice = "Enter the selling price.";
    if (form.unit === "other" && !form.customUnit.trim()) found.customUnit = "Name the unit, for example bundle.";
    setErrors(found);
    if (Object.keys(found).length) return null;

    const { stock: _s, minStock: _m, sellingPrice: _p, costPrice: _c, ...text } = form;
    return { ...text, sellingPrice: sellingPrice!, costPrice, minStock: minStock ?? 0, ...(!product && { stock: stock ?? 0 }) };
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailure("");
    const values = read();
    if (!values) return setFailure("Please check the highlighted fields.");
    setBusy(true);
    try {
      const saved = product ? await updateProduct(product.id, values) : await createProduct(values);
      toast("success", product ? "Product updated." : "Product added.");
      const shared = saved.aliasWarnings[0];
      if (shared) toast("error", `Note: "${shared.alias}" is also used by ${shared.usedBy}. Voice selling could confuse them.`);
      navigate(`/inventory/${saved.product.id}`);
    } catch (err) {
      const api = err as ApiError;
      setErrors(api.fields ?? {});
      setFailure(api.message);
      setBusy(false);
    }
  }

  const unitName = form.unit === "other" ? form.customUnit || "unit" : form.unit;

  return (
    <form onSubmit={submit} noValidate className="max-w-3xl space-y-4">
      <Section title="Product">
        <div className="sm:col-span-2">{input("name", "Product name", 100, { autoFocus: !product })}</div>
        {input("category", "Category (optional)", 40, { list: categoriesId })}
        <datalist id={categoriesId}>
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Field label="Status" hint="Inactive products are kept but not counted as low or out of stock.">
          {(field) => (
            <Select {...field} value={form.status} onChange={(e) => set({ status: e.target.value as Form["status"] })}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          )}
        </Field>
        <div className="sm:col-span-2">{input("description", "Description (optional)", 500)}</div>
      </Section>

      <Section title="Unit and prices" description="Prices are per one unit, in rupees.">
        <Field label="Unit" error={errors.unit}>
          {(field) => (
            <Select {...field} value={form.unit} onChange={(e) => set({ unit: e.target.value })}>
              {UNIT_OPTIONS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {form.unit === "other" ? input("customUnit", "Unit name", 16) : <span className="hidden sm:block" />}
        {number("sellingPrice", "Selling price (₹)", "What the customer pays.")}
        {number("costPrice", "Purchase cost (₹, optional)", "What you pay your supplier.")}
      </Section>

      <Section title="Stock">
        {product ? (
          <div className="text-sm">
            <p className="text-xs font-semibold text-muted">Current stock</p>
            <p className="mt-1 font-bold">
              {formatQuantity(product.stock)} {product.unitLabel}
            </p>
            <p className="mt-1 text-xs text-faint">Change it with "Adjust stock" on the product page, so the change is recorded.</p>
          </div>
        ) : (
          number("stock", `Current stock (${unitName})`, "How much you have now. Empty means 0.")
        )}
        {number("minStock", `Minimum stock threshold (${unitName})`, "Warn at or below this. Empty means no warning.")}
      </Section>

      <Section title="Codes and voice names">
        {input("sku", "SKU (optional)", 40, undefined, "Your own product code.")}
        {input("barcode", "Barcode (optional)", 64, undefined, "The number under the bars. Camera scanning comes in Phase 5.")}
        <div className="sm:col-span-2">
          <AliasEditor value={form.aliases} onChange={(aliases) => set({ aliases })} error={errors.aliases} />
        </div>
      </Section>

      {failure && <ErrorState message={failure} />}
      <div className="flex gap-2">
        <Button type="submit" loading={busy} icon={<Save className="size-4" aria-hidden />}>
          {product ? "Save changes" : "Add product"}
        </Button>
        <ButtonLink to={back} variant="secondary">
          Cancel
        </ButtonLink>
      </div>
    </form>
  );
}

export default function ProductFormPage() {
  const { productId } = useParams();
  const { user } = useAccount();
  const load = useCallback(async () => {
    const [found, overview] = await Promise.all([productId ? getProduct(productId) : null, getOverview()]);
    return { product: found?.product, categories: overview.overview.categories };
  }, [productId]);
  const { status, data, reload } = useResource(load);

  if (user.role !== "owner") return <Navigate to="/inventory" replace />;
  const title = productId ? "Edit product" : "Add product";
  return (
    <>
      <PageHeader title={title} breadcrumbs={["Management", "Inventory", title]} />
      {status === "error" ? (
        <ErrorState message="Unable to load this form. The product may not exist." onRetry={reload} />
      ) : !data || (productId && data.product?.id !== productId) ? (
        <SkeletonRows rows={6} label="Loading product..." />
      ) : data.product?.isDeleted ? (
        <Navigate to={`/inventory/${productId}`} replace />
      ) : (
        <ProductForm key={productId ?? "new"} product={data.product} categories={data.categories} />
      )}
    </>
  );
}
