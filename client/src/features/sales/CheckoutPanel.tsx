// Discount, payment and the button that finalizes the sale.
import { MonitorSmartphone } from "lucide-react";
import { Link } from "react-router";
import { formatINR } from "../../analytics/helpers.js";
import { METHOD_NAMES, SALE_METHODS, type Mode } from "../../checkout/checkout.ts";
import { Button } from "../../components/ui/Button.tsx";
import { Field, Select, TextInput } from "../../components/ui/Form.tsx";
import { ErrorState } from "../../components/ui/States.tsx";
import { cn } from "../../lib/cn.ts";
import { useAccount } from "../auth/AuthProvider.tsx";
import { CustomerPicker } from "../customers/CustomerPicker.tsx";
import { balanceText } from "../customers/shared.tsx";
import { useSaleSession } from "./SaleSession.tsx";
import { UpiQr } from "./UpiQr.tsx";

const MODES: Array<[Mode, string]> = [...SALE_METHODS.map((m) => [m, METHOD_NAMES[m]] as [Mode, string]), ["split", "Split"]];
const money = (paise: number) => formatINR(paise / 100);

export function CheckoutPanel() {
  const shop = useAccount().shop!; // only reachable with a shop (RequireShop)
  const { cart, view, checkout, setCheckout, totals, save, busy } = useSaleSession();
  const saving = cart.save.status === "saving";
  const { payablePaise, discountPaise, discountProblem, paymentProblem, upiPaise, upiReceived, creditPaise } = totals;
  const subtotalPaise = Math.round(view.total * 100);
  const short = view.lines.some((l) => l.stockWarning);
  const priced = view.lines.every((l) => !l.problem);

  return (
    <div className="mt-3 space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Discount">
          {(field) => (
            <Select {...field} disabled={saving} value={checkout.discountType} onChange={(e) => setCheckout({ discountType: e.target.value as typeof checkout.discountType })}>
              <option value="none">No discount</option>
              <option value="amount">Amount (₹)</option>
              <option value="percent">Percent (%)</option>
            </Select>
          )}
        </Field>
        {checkout.discountType !== "none" && (
          <Field label={checkout.discountType === "amount" ? "Discount in ₹" : "Discount in %"} error={discountProblem || undefined}>
            {(field) => <TextInput {...field} inputMode="decimal" disabled={saving} value={checkout.discountValue} onChange={(e) => setCheckout({ discountValue: e.target.value })} />}
          </Field>
        )}
      </div>

      <div className="rounded-xl bg-nav px-4 py-3 text-nav-ink">
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd className="tabular-nums">{money(subtotalPaise)}</dd>
          </div>
          {discountPaise > 0 && (
            <div className="flex justify-between">
              <dt>Discount</dt>
              <dd className="tabular-nums">− {money(discountPaise)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between">
            <dt className="font-semibold">To pay</dt>
            <dd className="text-2xl font-extrabold tabular-nums">{money(payablePaise)}</dd>
          </div>
        </dl>
      </div>

      <CustomerPicker selected={checkout.customer} disabled={saving} onSelect={(customer) => setCheckout({ customer })} />

      <fieldset disabled={saving}>
        <legend className="mb-1.5 text-xs font-semibold text-muted">Paid by</legend>
        <div className="grid grid-cols-5 gap-1">
          {MODES.map(([mode, label]) => (
            <label
              key={mode}
              className={cn(
                "cursor-pointer rounded-xl border px-1 py-2 text-center text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand",
                checkout.mode === mode ? "border-brand bg-brand-soft text-brand-strong" : "border-line-strong bg-surface text-muted"
              )}
            >
              <input type="radio" name="payment-mode" className="sr-only" checked={checkout.mode === mode} onChange={() => setCheckout({ mode })} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {checkout.mode === "split" && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {SALE_METHODS.map((m) => (
            <Field key={m} label={`${METHOD_NAMES[m]} (₹)`}>
              {(field) => <TextInput {...field} inputMode="decimal" disabled={saving} value={checkout.split[m]} onChange={(e) => setCheckout({ split: { ...checkout.split, [m]: e.target.value } })} />}
            </Field>
          ))}
        </div>
      )}

      {creditPaise > 0 && checkout.customer && (
        <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">
          {money(creditPaise)} goes on the khata. After this sale: {balanceText((Math.round(checkout.customer.balance * 100) + creditPaise) / 100)}
        </p>
      )}

      {totals.payments.some((p) => p.method === "card") && (
        <Field label="Card slip number (optional)">
          {(field) => <TextInput {...field} maxLength={40} disabled={saving} value={checkout.cardReference} onChange={(e) => setCheckout({ cardReference: e.target.value })} />}
        </Field>
      )}

      {upiPaise > 0 && priced && (
        <div className="space-y-2 rounded-xl border border-line p-3">
          {shop.upiId ? (
            <UpiQr upiId={shop.upiId} name={shop.upiName || shop.name} amountPaise={upiPaise} />
          ) : (
            <p className="text-sm text-muted">
              To show a payment QR, add your shop's UPI ID in{" "}
              <Link to="/settings" className="font-bold text-brand underline">
                Settings
              </Link>
              .
            </p>
          )}
          <label className="flex items-start gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--bp-brand)]"
              disabled={saving}
              checked={upiReceived}
              onChange={(e) => setCheckout({ upiReceivedPaise: e.target.checked ? upiPaise : null })}
            />
            I have received {money(upiPaise)} by UPI
          </label>
          <p className="text-xs text-faint">BolPay cannot check UPI payments. Confirm in your own bank or UPI app.</p>
          <Field label="UPI reference (optional)">
            {(field) => <TextInput {...field} maxLength={40} disabled={saving} value={checkout.upiReference} onChange={(e) => setCheckout({ upiReference: e.target.value })} />}
          </Field>
        </div>
      )}

      <Button size="lg" className="w-full" onClick={save} disabled={!view.canSave || Boolean(discountProblem || paymentProblem) || busy} loading={saving}>
        {saving ? "Saving..." : "Confirm & Save Sale"}
      </Button>
      {cart.pending.length > 0 && <p className="text-xs text-muted">Resolve or dismiss every item under review first.</p>}
      {short && <p className="text-xs font-semibold text-danger">Some items exceed the recorded stock. Reduce the quantity or correct the stock first.</p>}
      {!short && priced && paymentProblem && <p className="text-xs font-semibold text-warning">{paymentProblem}</p>}
      {cart.save.status === "error" && <ErrorState message={cart.save.error} />}

      <a href="/display" target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-xs font-bold text-brand hover:underline">
        <MonitorSmartphone className="size-4" aria-hidden /> Open customer screen
      </a>
    </div>
  );
}
