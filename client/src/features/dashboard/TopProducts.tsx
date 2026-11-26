import { Package } from "lucide-react";
import type { ReactNode } from "react";
import { formatINR } from "../../analytics/helpers.js";
import { Card, CardBody, CardHeader } from "../../components/ui/Card.tsx";
import { DataTable } from "../../components/ui/DataTable.tsx";
import { SkeletonRows } from "../../components/ui/Skeleton.tsx";
import { EmptyState } from "../../components/ui/States.tsx";
import type { TodayAnalytics } from "./TodayStats.tsx";

type Product = TodayAnalytics["topProducts"][number];

export function TopProducts({ products, loading, searchable, action }: { products: Product[] | null; loading: boolean; searchable?: boolean; action?: ReactNode }) {
  return (
    <Card>
      <CardHeader title="Top selling products" description="Today, ranked by revenue" action={action} />
      <CardBody>
        {!products ? (
          loading ? <SkeletonRows label="Loading top products..." /> : <p className="text-sm text-faint">Not available.</p>
        ) : products.length === 0 ? (
          <EmptyState icon={<Package className="size-5" aria-hidden />} title="No sales recorded today yet." />
        ) : (
          <DataTable
            caption="Top selling products"
            rows={products}
            rowKey={(p) => `${p.productName}|${p.unit ?? ""}`}
            searchText={searchable ? (p) => p.productName : undefined}
            columns={[
              { header: "Product", cell: (p) => <span className="font-semibold">{p.productName}</span> },
              { header: "Quantity", align: "right", cell: (p) => (p.unit ? `${p.quantity} ${p.unit}` : p.quantity) },
              { header: "Revenue", align: "right", cell: (p) => formatINR(p.revenue) }
            ]}
          />
        )}
      </CardBody>
    </Card>
  );
}
