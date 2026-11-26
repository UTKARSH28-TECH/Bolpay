// What happens to a scanned or typed barcode: look it up on the server, then add it to the one bill.
import { useCallback, useRef, useState } from "react";
import { lookupBarcode, type BarcodeMatch } from "../api/products.ts";
import { useSaleSession } from "../features/sales/SaleSession.tsx";
import type { CatalogueProduct } from "../voice/types.ts";
import { normalizeBarcode } from "./barcode.ts";
import { createScanGate, SCAN_COOLDOWN_MS } from "./gate.ts";

export type ScanSource = "camera" | "manual";

export type ScanResult =
  | { kind: "idle" }
  | { kind: "looking"; code: string }
  | { kind: "added"; product: CatalogueProduct; at: number }
  | { kind: "found"; product: CatalogueProduct } // typed by hand: added on request
  | { kind: "quantity"; product: CatalogueProduct } // loose goods: how much?
  | { kind: "choose"; code: string; matches: BarcodeMatch[] }
  | { kind: "inactive"; product: BarcodeMatch }
  | { kind: "unknown"; code: string }
  | { kind: "registered"; product: CatalogueProduct; sellable: boolean }
  | { kind: "error"; code: string; source: ScanSource; message: string };

/** Sold by weight or volume: one scan does not say how much. */
export const isMeasured = (unit: string) => ["kg", "g", "l", "ml"].includes(unit);

// While one of these waits for an answer, the camera's reads are ignored.
const WAITING = new Set<ScanResult["kind"]>(["unknown", "quantity", "choose"]);

export function useScanSession(cooldownMs: number = SCAN_COOLDOWN_MS) {
  const { cart, dispatch, upsertProduct } = useSaleSession();
  const [result, setResult] = useState<ScanResult>({ kind: "idle" });
  const waiting = useRef(false);
  const saving = useRef(false);
  saving.current = cart.save.status === "saving";
  const gate = useRef<ReturnType<typeof createScanGate> | null>(null);
  gate.current ??= createScanGate(cooldownMs);
  const inFlight = useRef(new Set<string>()); // one lookup per code at a time

  const show = useCallback((next: ScanResult) => {
    waiting.current = WAITING.has(next.kind);
    setResult(next);
  }, []);
  /** For answers that arrive later: never replaces a question the shopkeeper has not answered. */
  const report = useCallback(
    (next: ScanResult) => {
      if (!waiting.current) show(next);
    },
    [show]
  );

  const add = useCallback(
    (product: CatalogueProduct, quantity: number): boolean => {
      if (saving.current) return false;
      upsertProduct(product); // current name, price and stock
      dispatch({ type: "add", productId: product.id, quantity });
      navigator.vibrate?.(60);
      show({ kind: "added", product, at: Date.now() });
      return true;
    },
    [dispatch, upsertProduct, show]
  );

  const submit = useCallback(
    async (raw: string, source: ScanSource) => {
      const code = normalizeBarcode(raw);
      if (!code) return;
      // The gate sees every camera read, so a packet held in view never counts again later.
      if (source === "camera" && (!gate.current!.accept(code) || waiting.current)) return;
      if (inFlight.current.has(code)) return;
      inFlight.current.add(code);
      if (source === "manual") show({ kind: "looking", code });
      else report({ kind: "looking", code });

      try {
        const { matches } = await lookupBarcode(code);
        const active = matches.filter((m) => m.status === "active");
        if (matches.length === 0) report({ kind: "unknown", code });
        else if (active.length === 0) report({ kind: "inactive", product: matches[0] });
        else if (active.length > 1) report({ kind: "choose", code, matches: active });
        else {
          const product = active[0];
          upsertProduct(product);
          if (isMeasured(product.unit)) report({ kind: "quantity", product });
          else if (source === "manual") report({ kind: "found", product });
          else if (!add(product, 1)) report({ kind: "error", code, source, message: "The bill is being saved. Scan again in a moment." });
        }
      } catch (error) {
        report({ kind: "error", code, source, message: (error as Error).message });
      } finally {
        inFlight.current.delete(code);
      }
    },
    [add, report, show, upsertProduct]
  );

  const reset = useCallback(() => show({ kind: "idle" }), [show]);

  return { result, submit, add, show, reset };
}
