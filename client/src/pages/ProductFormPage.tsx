import { useCallback } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { getOverview, getProduct } from "../api/products.ts";
import { ButtonLink } from "../components/ui/Button.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SkeletonRows } from "../components/ui/Skeleton.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { ProductForm } from "../features/inventory/ProductForm.tsx";
import { useResource } from "../lib/useResource.ts";

export default function ProductFormPage() {
  const { productId } = useParams();
  const { user } = useAccount();
  const navigate = useNavigate();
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
        <ProductForm
          key={productId ?? "new"}
          product={data.product}
          categories={data.categories}
          onSaved={(saved) => navigate(`/inventory/${saved.id}`)}
          cancel={
            <ButtonLink to={data.product ? `/inventory/${data.product.id}` : "/inventory"} variant="secondary">
              Cancel
            </ButtonLink>
          }
        />
      )}
    </>
  );
}
