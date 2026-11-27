// What to reorder, with the reason for each suggestion.
import { PackageCheck, PackagePlus } from "lucide-react";
import { useCallback } from "react";
import { Link } from "react-router";
import { getInsights } from "../api/business.ts";
import { ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { EmptyState, ErrorState } from "../components/ui/States.tsx";
import { formatQuantity } from "../features/inventory/shared.tsx";
import { OwnerOnly } from "../features/suppliers/shared.tsx";
import { useResource } from "../lib/useResource.ts";

function Restock() {
  const load = useCallback(() => getInsights({ range: "30d" }), []);
  const { status, data, reload } = useResource(load);
  return (
    <>
      <PageHeader
        title="Restock Intelligence"
        breadcrumbs={["Intelligence", "Restock"]}
        description="From the last 30 days of sales and the stock on hand."
        actions={
          <ButtonLink to="/purchases/new" icon={<PackagePlus className="size-4" aria-hidden />}>
            New purchase
          </ButtonLink>
        }
      />
      {status === "error" && <ErrorState message="Unable to load suggestions." onRetry={reload} />}
      {!data && status === "loading" && <SkeletonRows rows={5} label="Loading suggestions..." />}
      {data && (
        <Card>
          <CardBody>
            {data.restock.length === 0 ? (
              <EmptyState icon={<PackageCheck className="size-5" aria-hidden />} title="Nothing looks low right now." description="Products appear here when they reach their low-stock level or are likely to run out within a week." />
            ) : (
              <DataTable
                caption="Restock suggestions"
                rows={data.restock}
                rowKey={(r) => r.productId}
                searchText={(r) => r.name}
                columns={[
                  {
                    header: "Product",
                    cell: (r) => (
                      <>
                        <Link to={`/inventory/${r.productId}`} className="font-bold text-brand underline">
                          {r.name}
                        </Link>
                        <span className="block text-xs text-muted">{r.reason}</span>
                      </>
                    )
                  },
                  { header: "In stock", align: "right", cell: (r) => <span className="whitespace-nowrap">{`${formatQuantity(r.stock)} ${r.unit}`}</span> },
                  { header: "Suggested", align: "right", cell: (r) => <span className="whitespace-nowrap font-bold">{r.suggested === null ? "—" : `${formatQuantity(r.suggested)} ${r.unit}`}</span> }
                ]}
              />
            )}
            <p className="mt-3 text-xs text-faint">Suggestions aim at about two weeks of stock. They are estimates; seasons, festivals and offers are not considered.</p>
          </CardBody>
        </Card>
      )}
    </>
  );
}

export default function RestockPage() {
  return (
    <OwnerOnly>
      <Restock />
    </OwnerOnly>
  );
}
