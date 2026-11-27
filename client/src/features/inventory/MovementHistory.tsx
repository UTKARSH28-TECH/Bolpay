import { History } from "lucide-react";
import { useCallback, useState } from "react";
import { Link } from "react-router";
import { getHistory, type Movement } from "../../api/products.ts";
import { formatSaleTime } from "../../api/recentTransactions.ts";
import { Card, CardBody, CardHeader } from "../../components/ui/Card.tsx";
import { DataTable } from "../../components/ui/DataTable.tsx";
import { SkeletonRows } from "../../components/ui/Skeleton.tsx";
import { EmptyState, ErrorState } from "../../components/ui/States.tsx";
import { cn } from "../../lib/cn.ts";
import { useResource } from "../../lib/useResource.ts";
import { useAccount } from "../auth/AuthProvider.tsx";
import { formatQuantity, Pager } from "./shared.tsx";

const TYPE_LABELS: Record<Movement["type"], string> = {
  initial: "Opening stock",
  stock_in: "Stock added",
  stock_out: "Stock removed",
  correction: "Correction",
  count: "Stock count",
  sale: "Sale",
  sale_reversal: "Sale reversal",
  purchase: "Purchase",
  purchase_reversal: "Purchase reversal"
};

const LIMIT = 15;

/** The stock history of one product, or of the whole shop when no productId is given. */
export function MovementHistory({ productId, version = 0 }: { productId?: string; version?: number }) {
  const { shop } = useAccount();
  const [page, setPage] = useState(1);
  const load = useCallback(() => getHistory({ productId, page, limit: LIMIT }), [productId, page]);
  const { status, data, reload } = useResource(load, version);

  return (
    <Card>
      <CardHeader title="Stock history" description="Every change to stock, newest first. Records cannot be edited." />
      <CardBody>
        {status === "error" && <ErrorState message="Unable to load the stock history." onRetry={reload} className="mb-3" />}
        {!data ? (
          status === "loading" && <SkeletonRows label="Loading stock history..." />
        ) : data.total === 0 ? (
          <EmptyState icon={<History className="size-5" aria-hidden />} title="No stock changes yet" />
        ) : (
          <>
            <DataTable
              caption="Stock history"
              rows={data.movements}
              rowKey={(m) => m.id}
              columns={[
                {
                  header: "Change",
                  cell: (m) => (
                    <div className="min-w-40">
                      <span className="block font-semibold">{TYPE_LABELS[m.type]}</span>
                      {!productId && (
                        <Link to={`/inventory/${m.productId}`} className="block text-xs font-semibold text-brand hover:underline">
                          {m.productName}
                        </Link>
                      )}
                      {m.reason && m.type !== "initial" && <span className="block break-words text-xs text-muted">{m.reason}</span>}
                      <span className="block text-xs text-faint">
                        {formatSaleTime(m.createdAt, shop?.timezone ?? "Asia/Kolkata")} · {m.userName}
                      </span>
                    </div>
                  )
                },
                {
                  header: "Quantity",
                  align: "right",
                  cell: (m) => (
                    <span className={cn("font-bold", m.change > 0 && "text-success", m.change < 0 && "text-danger")}>
                      {m.change > 0 ? "+" : ""}
                      {formatQuantity(m.change)} {m.unitLabel}
                    </span>
                  )
                },
                { header: "Before → after", align: "right", cell: (m) => `${formatQuantity(m.before)} → ${formatQuantity(m.after)}` }
              ]}
            />
            <Pager page={page} limit={LIMIT} total={data.total} onPage={setPage} />
          </>
        )}
      </CardBody>
    </Card>
  );
}
