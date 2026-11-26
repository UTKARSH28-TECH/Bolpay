import { Mic } from "lucide-react";
import { useEffect, useState } from "react";
import { getOverview } from "../api/products.ts";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { ProductForm } from "../features/inventory/ProductForm.tsx";
import { BillPanel } from "../features/sales/BillPanel.tsx";
import { ReviewList } from "../features/sales/ReviewList.tsx";
import { useSaleSession } from "../features/sales/SaleSession.tsx";
import { MANUAL_INPUT_ID, ScannerPanel } from "../features/scan/ScannerPanel.tsx";
import { ScanResultPanel } from "../features/scan/ScanResultPanel.tsx";
import { useCamera } from "../scan/useCamera.ts";
import { useScanSession } from "../scan/useScanSession.ts";

/** Registration from an unknown barcode, using the same form as Inventory. */
function Register({ barcode, onDone, onCancel }: { barcode: string; onDone: ReturnType<typeof useScanSession>["show"]; onCancel: () => void }) {
  const { upsertProduct } = useSaleSession();
  const [categories, setCategories] = useState<string[]>([]);
  useEffect(() => {
    getOverview().then(
      ({ overview }) => setCategories(overview.categories),
      () => {} // only suggestions
    );
  }, []);

  return (
    <>
      <PageHeader title="Register product" breadcrumbs={["Main", "Scan & Sell", "Register product"]} description={`Barcode ${barcode}`} />
      <ProductForm
        categories={categories}
        initialBarcode={barcode}
        onSaved={(product) => {
          const sellable = product.status === "active";
          if (sellable) upsertProduct(product);
          onDone({ kind: "registered", product, sellable });
        }}
        cancel={
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        }
      />
    </>
  );
}

export default function ScanPage() {
  const { user } = useAccount();
  const { catalogue, loadCatalogue } = useSaleSession();
  const { result, submit, add, show, reset } = useScanSession();
  const scanner = useCamera((code) => void submit(code, "camera"));
  const [registering, setRegistering] = useState<string | null>(null);

  useEffect(loadCatalogue, [loadCatalogue]); // current prices and stock on every visit

  if (registering) {
    return (
      <Register
        barcode={registering}
        onDone={(next) => {
          setRegistering(null);
          show(next);
        }}
        onCancel={() => setRegistering(null)}
      />
    );
  }

  const { products, status } = catalogue;
  const paused = result.kind === "unknown" || result.kind === "quantity" || result.kind === "choose";
  const focusManual = () => {
    reset();
    document.getElementById(MANUAL_INPUT_ID)?.focus();
  };

  return (
    <>
      <PageHeader
        title="Scan & Sell"
        description="Scan barcodes into the same bill as Voice POS"
        actions={
          <ButtonLink to="/pos" variant="secondary" icon={<Mic className="size-4" aria-hidden />}>
            Voice POS
          </ButtonLink>
        }
      />
      {status === "error" && <ErrorState message="Unable to load your products. Scanning needs them to build a bill." onRetry={loadCatalogue} className="mb-4" />}

      {!products ? (
        status === "loading" && <SkeletonRows rows={5} label="Loading your products..." />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <ScannerPanel scanner={scanner} paused={paused} onManual={(code) => void submit(code, "manual")} />
            <ScanResultPanel
              result={result}
              isOwner={user.role === "owner"}
              onAdd={(product, quantity) => void add(product, quantity)}
              onShow={show}
              onRetry={(code, source) => void submit(code, source === "camera" ? "manual" : source)}
              onScanAgain={() => {
                reset();
                if (scanner.camera.status !== "on") void scanner.start();
              }}
              onManual={focusManual}
              onRegister={(code) => {
                scanner.stop(); // no camera while filling in a form
                reset();
                setRegistering(code);
              }}
              onCancel={reset}
            />
          </div>
          <div className="min-w-0 space-y-4">
            <ReviewList products={products} />
            <BillPanel products={products} />
          </div>
        </div>
      )}
    </>
  );
}
