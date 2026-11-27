// Says when the device has no network. Nothing is saved for later: BolPay never bills offline.
import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

const subscribe = (changed: () => void) => {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
};

export function OfflineNotice() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  if (online) return null;
  return (
    <div role="status" className="flex items-start gap-2 bg-warning-soft px-4 py-2 text-xs font-semibold text-warning print:hidden">
      <WifiOff className="size-4 shrink-0" aria-hidden />
      <p>You are offline. BolPay does not save sales or payments offline. Anything that needs the server will fail until it can be reached; check Transactions before entering a sale again.</p>
    </div>
  );
}
