import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn.ts";

export function Card({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <section className={cn("min-w-0 rounded-2xl border border-line bg-surface shadow-card", className)} {...rest} />;
}

export function CardHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 px-5 pt-5">
      <div>
        <h2 className="text-sm font-bold text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-faint">{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5", className)} {...rest} />;
}
