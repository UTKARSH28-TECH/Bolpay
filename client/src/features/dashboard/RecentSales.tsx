import { Mic, ReceiptText } from "lucide-react";
import { Link } from "react-router";
import { formatINR } from "../../analytics/helpers.js";
import { fetchRecentTransactions, formatSaleTime } from "../../api/recentTransactions.ts";
import { ButtonLink } from "../../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../../components/ui/Card.tsx";
import { DataTable } from "../../components/ui/DataTable.tsx";
import { SkeletonRows } from "../../components/ui/Skeleton.tsx";
import { EmptyState, ErrorState } from "../../components/ui/States.tsx";
import { useResource } from "../../lib/useResource.ts";
import { StatusBadge } from "../transactions/shared.tsx";

const loadRecent = () => fetchRecentTransactions(6);

export function RecentSales({ version }: { version: number }) {
  const { status, data, reload } = useResource(loadRecent, version);

  return (
    <Card>
      <CardHeader
        title="Recent transactions"
        description="The latest saved sales"
        action={
          <ButtonLink to="/transactions" size="sm" variant="ghost">
            View all
          </ButtonLink>
        }
      />
      <CardBody>
        {status === "error" && <ErrorState message="Unable to load recent transactions." onRetry={reload} className="mb-3" />}
        {!data ? (
          status === "loading" && <SkeletonRows label="Loading recent transactions..." />
        ) : data.transactions.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="size-5" aria-hidden />}
            title="No sales saved yet"
            description="Your confirmed sales will appear here."
            action={
              <ButtonLink to="/pos" size="sm" icon={<Mic className="size-4" aria-hidden />}>
                Make a sale
              </ButtonLink>
            }
          />
        ) : (
          <DataTable
            caption="Recent transactions"
            rows={data.transactions}
            rowKey={(t) => t.id}
            columns={[
              {
                header: "Sale",
                cell: (t) => (
                  <>
                    {t.status === "reversed" && <StatusBadge status="reversed" />}
                    <span className="block font-semibold">{t.items.map((i) => `${i.productName} × ${i.quantity}${i.unitLabel ? ` ${i.unitLabel}` : ""}`).join(", ")}</span>
                    <span className="block text-xs text-faint">
                      {formatSaleTime(t.confirmedAt, data.timeZone)}
                      {t.saleNumber && (
                        <>
                          {" · "}
                          <Link to={`/receipts/${t.id}`} className="font-bold text-brand underline">
                            Receipt {t.saleNumber}
                          </Link>
                        </>
                      )}
                    </span>
                  </>
                )
              },
              { header: "Total", align: "right", cell: (t) => <span className="font-bold">{formatINR(t.total)}</span> }
            ]}
          />
        )}
      </CardBody>
    </Card>
  );
}
