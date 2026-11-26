import { ArrowLeft, Pencil, RotateCcw, SlidersHorizontal, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { useParams } from "react-router";
import { formatINR } from "../analytics/helpers.js";
import { deleteProduct, getProduct, restoreProduct, type Product } from "../api/products.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../components/ui/Card.tsx";
import { ConfirmDialog } from "../components/ui/Dialog.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { AdjustStockDialog } from "../features/inventory/AdjustStockDialog.tsx";
import { MovementHistory } from "../features/inventory/MovementHistory.tsx";
import { formatQuantity, StockBadge } from "../features/inventory/shared.tsx";
import { useResource } from "../lib/useResource.ts";

function Details({ product }: { product: Product }) {
  const rows: Array<[string, string]> = [
    ["Selling price", `${formatINR(product.sellingPrice)} per ${product.unitLabel}`],
    ...(product.costPrice === undefined
      ? []
      : [["Purchase cost", product.costPrice === null ? "Not added" : `${formatINR(product.costPrice)} per ${product.unitLabel}`] as [string, string]]),
    ["Minimum stock", product.minStock > 0 ? `${formatQuantity(product.minStock)} ${product.unitLabel}` : "No warning set"],
    ["Category", product.category || "Uncategorised"],
    ["SKU", product.sku || "Not added"],
    ["Barcode", product.barcode || "Not added"],
    ["Voice aliases", product.aliases.join(", ") || "None"],
    ["Description", product.description || "None"]
  ];
  return (
    <Card>
      <CardHeader title="Details" action={<StockBadge product={product} />} />
      <CardBody>
        <p className="text-xs font-semibold text-muted">In stock</p>
        <p className="mb-4 text-3xl font-extrabold tracking-tight">
          {formatQuantity(product.stock)} <span className="text-base font-bold text-muted">{product.unitLabel}</span>
        </p>
        <dl className="divide-y divide-line border-t border-line">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2 text-sm">
              <dt className="shrink-0 text-muted">{label}</dt>
              <dd className="min-w-0 break-words text-right font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}

export default function ProductDetailPage() {
  const { productId } = useParams();
  const { user } = useAccount();
  const toast = useToast();
  const owner = user.role === "owner";
  const [version, setVersion] = useState(0);
  const [adjusting, setAdjusting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const load = useCallback(() => getProduct(productId!), [productId]);
  const { status, data, reload } = useResource(load, version);
  const product = data?.product.id === productId ? data!.product : null;

  /** Runs a delete or restore, then reloads the product. */
  async function run(action: (id: string) => Promise<unknown>, done: string) {
    try {
      await action(product!.id);
      toast("success", done);
    } catch (err) {
      toast("error", (err as Error).message);
    }
    setVersion((v) => v + 1);
  }

  return (
    <>
      <PageHeader
        title={product?.name ?? "Product"}
        breadcrumbs={["Management", "Inventory", product?.name ?? "Product"]}
        actions={
          <>
            <ButtonLink to="/inventory" variant="ghost" icon={<ArrowLeft className="size-4" aria-hidden />}>
              Inventory
            </ButtonLink>
            {owner && product && !product.isDeleted && (
              <>
                <Button onClick={() => setAdjusting(true)} icon={<SlidersHorizontal className="size-4" aria-hidden />}>
                  Adjust stock
                </Button>
                <ButtonLink to={`/inventory/${product.id}/edit`} variant="secondary" icon={<Pencil className="size-4" aria-hidden />}>
                  Edit
                </ButtonLink>
                <Button variant="secondary" onClick={() => setConfirming(true)} icon={<Trash2 className="size-4" aria-hidden />}>
                  Delete
                </Button>
              </>
            )}
            {owner && product?.isDeleted && (
              <Button onClick={() => run(restoreProduct, "Product restored.")} icon={<RotateCcw className="size-4" aria-hidden />}>
                Restore
              </Button>
            )}
          </>
        }
      />

      {status === "error" && <ErrorState message="Unable to load this product. It may not exist in your shop." onRetry={reload} className="mb-4" />}
      {!product ? (
        status === "loading" && <SkeletonRows rows={6} label="Loading product..." />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Details product={product} />
          <MovementHistory productId={product.id} version={version} />
        </div>
      )}

      <AdjustStockDialog
        product={adjusting ? product : null}
        onClose={() => setAdjusting(false)}
        onDone={() => {
          setAdjusting(false);
          setVersion((v) => v + 1);
        }}
      />
      <ConfirmDialog
        open={confirming}
        title="Delete this product?"
        message={`${product?.name} will be hidden from your inventory. Its stock history is kept and you can restore it.`}
        confirmLabel="Delete product"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          run(deleteProduct, "Product deleted. You can restore it from the Deleted view.");
        }}
      />
    </>
  );
}
