import { Boxes, Plus, ScanLine } from "lucide-react";
import { useEffect, useRef } from "react";
import { ButtonLink } from "../components/ui/Button.tsx";
import { Card } from "../components/ui/Card.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { BillPanel } from "../features/sales/BillPanel.tsx";
import { ReviewList } from "../features/sales/ReviewList.tsx";
import { useSaleSession } from "../features/sales/SaleSession.tsx";
import { VoiceCapture } from "../features/sales/VoiceCapture.tsx";

export default function VoicePosPage() {
  const { speech, catalogue, loadCatalogue } = useSaleSession();
  const { user } = useAccount();
  const stop = useRef(speech.stop);
  stop.current = speech.stop;

  useEffect(loadCatalogue, [loadCatalogue]); // current prices and stock on every visit
  // Never leave the microphone on after leaving this page. The words heard so far are kept.
  useEffect(() => () => stop.current(), []);

  const { products, status } = catalogue;

  return (
    <>
      <PageHeader
        title="Voice POS"
        description="Speak or type a sale in English, Hinglish or Hindi"
        actions={
          <ButtonLink to="/scan" variant="secondary" icon={<ScanLine className="size-4" aria-hidden />}>
            Scan & Sell
          </ButtonLink>
        }
      />

      {status === "error" && <ErrorState message="Unable to load your products. Voice POS needs them to build a bill." onRetry={loadCatalogue} className="mb-4" />}

      {!products ? (
        status === "loading" && <SkeletonRows rows={5} label="Loading your products..." />
      ) : products.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Boxes className="size-5" aria-hidden />}
            title="Add products before billing"
            description={
              user.role === "owner"
                ? "Bills are made from your own products and prices. Your shop has no active products yet."
                : "Your shop has no active products yet. Ask the shop owner to add them."
            }
            action={
              user.role === "owner" ? (
                <ButtonLink to="/inventory/new" icon={<Plus className="size-4" aria-hidden />}>
                  Add a product
                </ButtonLink>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <VoiceCapture example={`2 ${products[0].name.toLowerCase()}`} />
          <div className="min-w-0 space-y-4">
            <ReviewList products={products} />
            <BillPanel products={products} />
          </div>
        </div>
      )}
    </>
  );
}
