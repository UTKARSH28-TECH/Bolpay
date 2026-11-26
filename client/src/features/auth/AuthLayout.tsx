import { AudioLines, BarChart3, Mic, ShieldCheck } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { Brand } from "../../components/layout/Sidebar.tsx";
import { Card } from "../../components/ui/Card.tsx";

// Only things that work today.
const POINTS = [
  { icon: Mic, text: "Record sales by speaking or typing in Hindi, Hinglish or English" },
  { icon: BarChart3, text: "See today's sales and top products for your shop" },
  { icon: ShieldCheck, text: "Sales are visible only to people signed in to your shop" }
];

export function AuthLayout({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · BolPay`;
  }, [title]);

  return (
    <div className="flex min-h-screen flex-col lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="flex flex-col justify-between gap-10 bg-nav p-6 text-nav-ink lg:p-12">
        <Brand />
        <div className="hidden lg:block">
          <AudioLines className="mb-6 size-12 text-accent" aria-hidden />
          <p className="max-w-sm text-3xl font-extrabold leading-tight tracking-tight">Your shop's copilot, in the language you speak.</p>
          <ul className="mt-8 space-y-4">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex max-w-sm items-start gap-3 text-sm text-nav-muted">
                <Icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="hidden text-xs text-nav-muted lg:block">Speak. Scan. Sell. Grow.</p>
      </aside>

      <main className="flex items-start justify-center p-4 sm:p-8 lg:items-center">
        <div className="w-full max-w-md">
          <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted">{description}</p>
          <Card className="mt-6 p-5 sm:p-6">{children}</Card>
        </div>
      </main>
    </div>
  );
}
