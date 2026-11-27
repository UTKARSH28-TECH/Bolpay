// Discount and payment arithmetic for the checkout screen, in whole paise.
// The server calculates the same things again from its own prices and has the last word.

export type MoneyMethod = "cash" | "upi" | "card";
/** "credit" is not money: it goes on the customer's khata. */
export type Method = MoneyMethod | "credit";
export type Mode = Method | "split";
export const METHODS: MoneyMethod[] = ["cash", "upi", "card"];
export const SALE_METHODS: Method[] = [...METHODS, "credit"];
export const METHOD_NAMES: Record<Method, string> = { cash: "Cash", upi: "UPI", card: "Card", credit: "Khata" };

export interface CheckoutState {
  discountType: "none" | "amount" | "percent";
  discountValue: string;
  mode: Mode;
  split: Record<Method, string>;
  /** The UPI amount the shopkeeper marked as received. A changed amount has to be marked again. */
  upiReceivedPaise: number | null;
  upiReference: string;
  cardReference: string;
  customer: { id: string; name: string; code: string; balance: number } | null;
}

export const emptyCheckout = (): CheckoutState => ({
  discountType: "none",
  discountValue: "",
  mode: "cash",
  split: { cash: "", upi: "", card: "", credit: "" },
  upiReceivedPaise: null,
  upiReference: "",
  cardReference: "",
  customer: null
});

export interface PaymentInput {
  method: Method;
  amount: number;
  reference?: string;
  received?: true;
}

/** Paise for typed rupees with up to two decimals; 0 when empty; null when it is not such a number. */
export function textPaise(text: string): number | null {
  const value = text.trim();
  if (value === "") return 0;
  if (!/^\d{1,8}(\.\d{0,2})?$/.test(value)) return null;
  return Math.round(Number(value) * 100);
}

export function checkoutView(subtotalPaise: number, state: CheckoutState) {
  let discountPaise = 0;
  let discountProblem = "";
  let discount: { type: "amount" | "percent"; value: number } | undefined;
  if (state.discountType !== "none") {
    const hundredths = textPaise(state.discountValue);
    if (hundredths === null) discountProblem = "Enter the discount as a number with at most 2 decimals.";
    else if (hundredths > 0) {
      const off = state.discountType === "amount" ? hundredths : Number((BigInt(subtotalPaise) * BigInt(hundredths) + 5000n) / 10000n);
      if (off >= subtotalPaise || (state.discountType === "percent" && hundredths >= 10000)) discountProblem = "The discount must be less than the bill amount.";
      else {
        discountPaise = off;
        discount = { type: state.discountType, value: hundredths / 100 };
      }
    }
  }
  const payablePaise = subtotalPaise - discountPaise;

  const amounts: Array<[Method, number | null]> =
    state.mode === "split" ? SALE_METHODS.map((m) => [m, textPaise(state.split[m])]) : [[state.mode, payablePaise]];
  const invalid = amounts.some(([, paise]) => paise === null);
  const used = amounts.filter((a): a is [Method, number] => (a[1] ?? 0) > 0);
  const remainingPaise = payablePaise - used.reduce((sum, [, paise]) => sum + paise, 0);
  const upiPaise = used.find(([m]) => m === "upi")?.[1] ?? 0;
  const upiReceived = upiPaise > 0 && state.upiReceivedPaise === upiPaise;
  const creditPaise = used.find(([m]) => m === "credit")?.[1] ?? 0;

  const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  const paymentProblem = invalid
    ? "Enter amounts with at most 2 decimals."
    : remainingPaise > 0
      ? `${rupees(remainingPaise)} is still to be paid.`
      : remainingPaise < 0
        ? `That is ${rupees(-remainingPaise)} more than the amount to pay.`
        : creditPaise > 0 && !state.customer
          ? "Choose a customer to put this on the khata."
          : upiPaise > 0 && !upiReceived
          ? "Mark the UPI payment as received once the money has arrived."
          : "";

  const payments: PaymentInput[] = used.map(([method, paise]) => {
    const reference = (method === "upi" ? state.upiReference : method === "card" ? state.cardReference : "").trim();
    return { method, amount: paise / 100, ...(reference && { reference }), ...(method === "upi" && upiReceived && { received: true as const }) };
  });

  return { discount, discountPaise, discountProblem, payablePaise, payments, upiPaise, upiReceived, creditPaise, remainingPaise, paymentProblem };
}
