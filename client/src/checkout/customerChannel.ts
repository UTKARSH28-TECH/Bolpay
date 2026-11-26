// The customer screen is a second window of this browser. The selling window sends it the bill over
// a BroadcastChannel; nothing goes through the network.

export interface CustomerView {
  shopId: string;
  items: Array<{ name: string; quantity: number; unitLabel: string; amountPaise: number }>;
  subtotalPaise: number;
  discountPaise: number;
  payablePaise: number;
  /** Amount to ask for by UPI; 0 when UPI is not being used. */
  upiPaise: number;
  status: "empty" | "billing" | "saving" | "paid";
}

export const CUSTOMER_CHANNEL = "bolpay-customer-display";
export const openCustomerChannel = () => (typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CUSTOMER_CHANNEL));
