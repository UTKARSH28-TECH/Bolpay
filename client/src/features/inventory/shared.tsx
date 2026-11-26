import { AlertTriangle, Check, ChevronLeft, ChevronRight, XCircle } from "lucide-react";
import type { Product } from "../../api/products.ts";
import { Badge } from "../../components/ui/Badge.tsx";
import { Button } from "../../components/ui/Button.tsx";

export const UNIT_OPTIONS = [
  { value: "piece", label: "Piece", whole: true },
  { value: "packet", label: "Packet", whole: true },
  { value: "bottle", label: "Bottle", whole: true },
  { value: "box", label: "Box", whole: true },
  { value: "dozen", label: "Dozen", whole: true },
  { value: "kg", label: "Kilogram (kg)", whole: false },
  { value: "g", label: "Gram (g)", whole: true },
  { value: "l", label: "Litre (L)", whole: false },
  { value: "ml", label: "Millilitre (ml)", whole: true },
  { value: "other", label: "Other...", whole: false }
];

export const isWholeUnit = (unit: string) => UNIT_OPTIONS.find((u) => u.value === unit)?.whole ?? false;

export const formatQuantity = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 3 });

export function StockBadge({ product }: { product: Product }) {
  if (product.isDeleted) return <Badge>Deleted</Badge>;
  if (product.status === "inactive") return <Badge>Inactive</Badge>;
  if (product.stockStatus === "out") {
    return (
      <Badge tone="danger" icon={<XCircle className="size-3" aria-hidden />}>
        Out of stock
      </Badge>
    );
  }
  if (product.stockStatus === "low") {
    return (
      <Badge tone="warning" icon={<AlertTriangle className="size-3" aria-hidden />}>
        Low stock
      </Badge>
    );
  }
  return (
    <Badge tone="success" icon={<Check className="size-3" aria-hidden />}>
      In stock
    </Badge>
  );
}

export function Pager({ page, limit, total, onPage }: { page: number; limit: number; total: number; onPage: (page: number) => void }) {
  if (total === 0) return null;
  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
      <p>
        Showing {from}–{to} of {total}
      </p>
      {total > limit && (
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)} icon={<ChevronLeft className="size-3.5" aria-hidden />}>
            Previous
          </Button>
          <Button size="sm" variant="secondary" disabled={to >= total} onClick={() => onPage(page + 1)}>
            Next <ChevronRight className="size-3.5" aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}
