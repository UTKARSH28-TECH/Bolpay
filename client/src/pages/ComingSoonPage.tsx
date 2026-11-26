import { Check, Mic } from "lucide-react";
import type { NavItem } from "../config/navigation.ts";
import { Badge } from "../components/ui/Badge.tsx";
import { ButtonLink } from "../components/ui/Button.tsx";
import { Card, CardBody } from "../components/ui/Card.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";

export default function ComingSoonPage({ item }: { item: NavItem }) {
  const plan = item.planned!;
  return (
    <>
      <PageHeader title={item.label} description={plan.summary} breadcrumbs={[item.group, item.label]} />
      <Card className="max-w-2xl">
        <CardBody className="sm:p-8">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <item.icon className="size-6" aria-hidden />
            </span>
            <Badge tone="warning">Not built yet · planned for Phase {plan.phase}</Badge>
          </div>
          <h2 className="mt-5 text-sm font-bold">What is planned</h2>
          <ul className="mt-3 space-y-2">
            {plan.features.map((feature) => (
              <li key={feature} className="flex items-center gap-2 text-sm text-muted">
                <Check className="size-4 text-brand" aria-hidden />
                {feature}
              </li>
            ))}
          </ul>
          <div className="mt-6">
            <ButtonLink to="/pos" icon={<Mic className="size-4" aria-hidden />}>
              Make a voice sale
            </ButtonLink>
          </div>
        </CardBody>
      </Card>
    </>
  );
}
