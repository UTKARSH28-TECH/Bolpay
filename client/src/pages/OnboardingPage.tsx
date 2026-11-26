import { ArrowLeft, ArrowRight, Check, LogOut } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ApiError } from "../api/account.ts";
import { Button } from "../components/ui/Button.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { AuthLayout } from "../features/auth/AuthLayout.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { ShopFields } from "../features/shop/ShopFields.tsx";
import { categoryLabel, emptyShop, SECTION_FIELDS, shopErrors, type Errors, type ShopSection } from "../features/shop/shopForm.ts";
import { cn } from "../lib/cn.ts";

// Step 1 (account) is the registration page.
const STEPS: Array<{ title: string; description: string; section?: ShopSection }> = [
  { title: "Your shop", description: "What is the shop called, and what does it sell?", section: "basics" },
  { title: "Contact details", description: "Optional. You can add these later in Settings.", section: "contact" },
  { title: "Address", description: "Optional. You can add this later in Settings.", section: "address" },
  { title: "Review and finish", description: "Check the details before you start." }
];

export default function OnboardingPage() {
  const { user, saveShop, logout } = useAccount();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [shop, setShop] = useState(emptyShop);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const current = STEPS[step];
  const optional = current.section === "contact" || current.section === "address";

  function next(e: FormEvent) {
    e.preventDefault();
    if (!current.section) return void finish();
    const found = shopErrors(shop, [current.section]);
    setErrors(found);
    if (Object.keys(found).length === 0) setStep(step + 1);
  }

  /** Leaves an optional step empty. */
  function skip() {
    const blank = emptyShop();
    setShop(current.section === "contact" ? { ...shop, phone: "", email: "" } : { ...shop, address: blank.address });
    setErrors({});
    setStep(step + 1);
  }

  async function finish() {
    setBusy(true);
    setFailure("");
    try {
      await saveShop(shop);
      toast("success", "Your shop is ready.");
    } catch (err) {
      const api = err as ApiError;
      setFailure(api.message);
      setErrors(api.fields ?? {});
      // Go back to the first step that has a rejected field.
      const bad = STEPS.findIndex((s) => s.section && SECTION_FIELDS[s.section].some((f) => api.fields?.[f]));
      if (bad >= 0) setStep(bad);
      setBusy(false);
    }
  }

  const summary: Array<[string, string]> = [
    ["Shop name", shop.name.trim()],
    ["Category", categoryLabel(shop.category)],
    ["Language", shop.language === "hi" ? "Hindi" : "English"],
    ["Phone", shop.phone || "Not added"],
    ["Email", shop.email || "Not added"],
    ["Address", Object.values(shop.address).filter((v) => v.trim()).join(", ") || "Not added"],
    ["Currency", "Indian rupee (₹)"],
    ["Time zone", "India (Asia/Kolkata)"]
  ];

  return (
    <AuthLayout title="Set up your shop" description={`Hello ${user.name}. Step ${step + 2} of 5.`}>
      <ol aria-label="Setup progress" className="mb-5 flex gap-1.5">
        {["Account", ...STEPS.map((s) => s.title)].map((title, i) => (
          <li key={title} aria-current={i === step + 1 ? "step" : undefined} className={cn("h-1.5 flex-1 rounded-full", i <= step + 1 ? "bg-brand" : "bg-subtle")}>
            <span className="sr-only">{title}</span>
          </li>
        ))}
      </ol>
      <h2 className="text-base font-bold">{current.title}</h2>
      <p className="mb-4 mt-0.5 text-sm text-muted">{current.description}</p>

      <form onSubmit={next} noValidate className="space-y-4">
        {current.section ? (
          <ShopFields section={current.section} value={shop} onChange={setShop} errors={errors} />
        ) : (
          <dl className="divide-y divide-line rounded-xl border border-line px-3">
            {summary.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-2 text-sm">
                <dt className="text-muted">{label}</dt>
                <dd className="min-w-0 break-words text-right font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {failure && <ErrorState message={failure} />}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {step > 0 ? (
            <Button variant="secondary" onClick={() => setStep(step - 1)} disabled={busy} icon={<ArrowLeft className="size-4" aria-hidden />}>
              Back
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            {optional && (
              <Button variant="ghost" onClick={skip}>
                Skip
              </Button>
            )}
            <Button type="submit" loading={busy} icon={current.section ? <ArrowRight className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}>
              {current.section ? "Continue" : "Finish setup"}
            </Button>
          </div>
        </div>
      </form>

      <button
        type="button"
        onClick={() => logout().catch((e: Error) => toast("error", e.message))}
        className="mx-auto mt-5 flex items-center gap-1.5 text-xs font-semibold text-faint hover:text-ink"
      >
        <LogOut className="size-3.5" aria-hidden /> Sign out
      </button>
    </AuthLayout>
  );
}
