// The screen turned towards the customer. It only shows what the selling window sends.
import { useEffect, useState } from "react";
import { formatINR } from "../analytics/helpers.js";
import { openCustomerChannel, type CustomerView } from "../checkout/customerChannel.ts";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { UpiQr } from "../features/sales/UpiQr.tsx";

const money = (paise: number) => formatINR(paise / 100);

export default function CustomerDisplayPage() {
  const shop = useAccount().shop!; // only reachable with a shop (RequireShop)
  const [bill, setBill] = useState<CustomerView | null>(null);

  useEffect(() => {
    document.title = "Customer screen · BolPay";
    const channel = openCustomerChannel();
    if (!channel) return;
    channel.onmessage = ({ data }) => {
      if (data?.type === "bill" && data.view.shopId === shop.id) setBill(data.view);
    };
    channel.postMessage({ type: "hello" }); // ask the selling window for the current bill
    return () => channel.close();
  }, [shop.id]);

  const showing = bill && bill.status !== "empty" ? bill : null;
  const paid = showing?.status === "paid";

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-6">
      <h1 className="text-center text-2xl font-extrabold">{shop.name}</h1>
      {!showing ? (
        <p className="m-auto text-center text-lg text-muted">Welcome! Your bill will appear here.</p>
      ) : (
        <>
          <ul aria-label="Your items" className="divide-y divide-line rounded-2xl border border-line bg-surface px-4">
            {showing.items.map((item, i) => (
              <li key={i} className="flex justify-between gap-3 py-3 text-lg">
                <span className="min-w-0 break-words">
                  <span className="font-bold">{item.name}</span>{" "}
                  <span className="text-muted">
                    × {item.quantity} {item.unitLabel}
                  </span>
                </span>
                <span className="tabular-nums">{money(item.amountPaise)}</span>
              </li>
            ))}
          </ul>

          <dl className="rounded-2xl bg-nav px-5 py-4 text-nav-ink">
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd className="tabular-nums">{money(showing.subtotalPaise)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Discount</dt>
              <dd className="tabular-nums">− {money(showing.discountPaise)}</dd>
            </div>
            <div className="flex items-baseline justify-between">
              <dt className="text-lg font-bold">{paid ? "Total" : "To pay"}</dt>
              <dd className="text-4xl font-extrabold tabular-nums">{money(showing.payablePaise)}</dd>
            </div>
          </dl>

          {!paid && showing.upiPaise > 0 && shop.upiId && (
            <div className="text-center">
              <p className="mb-2 text-lg font-bold">Scan to pay by UPI</p>
              <UpiQr upiId={shop.upiId} name={shop.upiName || shop.name} amountPaise={showing.upiPaise} className="w-64" />
            </div>
          )}

          <p role="status" className="text-center text-lg font-bold">
            {paid ? "Sale complete. Payment recorded by the shop. Thank you!" : showing.status === "saving" ? "Completing your sale..." : "Payment not yet recorded"}
          </p>
        </>
      )}
    </main>
  );
}
