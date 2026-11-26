import { Compass } from "lucide-react";
import { ButtonLink } from "../components/ui/Button.tsx";
import { Card } from "../components/ui/Card.tsx";
import { EmptyState } from "../components/ui/States.tsx";

export default function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        icon={<Compass className="size-5" aria-hidden />}
        title="Page not found"
        description="That address does not match any BolPay page."
        action={<ButtonLink to="/">Go to Dashboard</ButtonLink>}
      />
    </Card>
  );
}
