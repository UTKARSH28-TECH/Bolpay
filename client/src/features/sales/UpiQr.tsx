// A UPI QR for an exact amount. Showing it is not a payment and proves nothing.
import { useEffect, useState } from "react";
import { upiLink } from "../../checkout/upi.ts";
import { cn } from "../../lib/cn.ts";

export function UpiQr({ upiId, name, amountPaise, className }: { upiId: string; name: string; amountPaise: number; className?: string }) {
  const link = upiLink({ upiId, name, amountPaise });
  const [drawn, setDrawn] = useState<{ link: string; rows: boolean[][] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    import("../../checkout/qr.ts").then(
      ({ qrModules }) => current && setDrawn({ link, rows: qrModules(link) }),
      () => current && setFailed(true)
    );
    return () => {
      current = false;
    };
  }, [link]);

  if (failed) return <p className="text-xs font-semibold text-danger">The QR code could not be drawn.</p>;
  const rows = drawn?.link === link ? drawn.rows : null; // never show the QR of an earlier amount
  const margin = 4;
  const size = (rows?.length ?? 21) + margin * 2;

  return (
    <figure className={cn("mx-auto w-48 text-center", className)}>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`UPI QR code for ₹${(amountPaise / 100).toFixed(2)}`}
        data-upi={rows ? link : undefined}
        shapeRendering="crispEdges"
        className="w-full rounded-lg bg-white"
      >
        {rows && <path fill="#000" d={rows.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + margin} ${y + margin}h1v1h-1z` : ""))).join("")} />}
      </svg>
      <figcaption className="mt-1 break-all text-xs text-muted">
        ₹{(amountPaise / 100).toFixed(2)} to {upiId}
      </figcaption>
    </figure>
  );
}
