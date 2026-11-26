// The standard UPI payment link that a QR code carries. It only asks for money: nothing here can
// tell whether a payment happened.
export function upiLink({ upiId, name, amountPaise }: { upiId: string; name: string; amountPaise: number }) {
  const query = [
    `pa=${encodeURIComponent(upiId).replace("%40", "@")}`,
    `pn=${encodeURIComponent(name)}`,
    `am=${(amountPaise / 100).toFixed(2)}`,
    "cu=INR"
  ];
  return `upi://pay?${query.join("&")}`;
}
