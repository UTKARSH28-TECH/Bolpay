import type { ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { Card } from "./Card.tsx";
import { Skeleton } from "./Skeleton.tsx";

export function StatCard({
  label,
  value,
  icon,
  loading,
  featured
}: {
  label: string;
  value: string;
  icon?: ReactNode;
  loading?: boolean;
  featured?: boolean;
}) {
  return (
    <Card className={cn("p-4 sm:p-5", featured && "!border-nav !bg-nav")}>
      <div className="flex items-center justify-between gap-2">
        <p className={cn("text-xs font-semibold", featured ? "text-nav-muted" : "text-muted")}>{label}</p>
        <span className={featured ? "text-accent" : "text-brand"}>{icon}</span>
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-24" />
      ) : (
        <p className={cn("mt-2 break-words text-xl font-extrabold tracking-tight sm:text-2xl 2xl:text-3xl", featured ? "text-nav-ink" : "text-ink")}>{value}</p>
      )}
    </Card>
  );
}
