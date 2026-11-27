// The Voice POS session: speech, the shop's catalogue and the bill. It lives above the routes,
// so moving between pages loses nothing, and it is discarded on sign-out.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { getCatalogue } from "../../api/products.ts";
import { saveTransaction } from "../../api/transactions.js";
import { checkoutView, emptyCheckout, type CheckoutState } from "../../checkout/checkout.ts";
import { openCustomerChannel, type CustomerView } from "../../checkout/customerChannel.ts";
import { useToast } from "../../components/ui/Toast.tsx";
import { useSpeechRecognition } from "../../speech/useSpeechRecognition.js";
import { billView, cartReducer, emptyCart, salePayload } from "../../voice/cart.ts";
import { interpret } from "../../voice/interpret.ts";
import type { CatalogueProduct } from "../../voice/types.ts";

export interface Catalogue {
  status: "loading" | "ready" | "error";
  /** The last loaded list; null until the first successful load. */
  products: CatalogueProduct[] | null;
}

function useSaleState(defaultLang: string, shopId: string) {
  const [lang, setLang] = useState(defaultLang);
  // Follow the shop preference when it is changed in Settings.
  const [preferred, setPreferred] = useState(defaultLang);
  if (preferred !== defaultLang) {
    setPreferred(defaultLang);
    setLang(defaultLang);
  }
  const [manualText, setManualText] = useState("");
  const [savedVersion, setSavedVersion] = useState(0); // bumped after each saved sale so figures reload
  const [catalogue, setCatalogue] = useState<Catalogue>({ status: "loading", products: null });
  const [cart, dispatch] = useReducer(cartReducer, undefined, () => emptyCart());
  const speech = useSpeechRecognition(lang);
  const toast = useToast();

  const request = useRef(0);
  const loadCatalogue = useCallback(() => {
    const id = ++request.current; // ignore answers that arrive out of order
    setCatalogue((c) => ({ ...c, status: "loading" }));
    getCatalogue().then(
      ({ products }) => id === request.current && setCatalogue({ status: "ready", products }),
      () => id === request.current && setCatalogue((c) => ({ ...c, status: "error" }))
    );
  }, []);

  /** Puts one product's latest details into the loaded catalogue (after a scan or a new registration). */
  const upsertProduct = useCallback((product: CatalogueProduct) => {
    setCatalogue((c) => {
      if (!c.products) return c;
      const { id, name, aliases, sku, barcode, unit, customUnit, unitLabel, sellingPrice, stock } = product;
      const latest = { id, name, aliases, sku, barcode, unit, customUnit, unitLabel, sellingPrice, stock };
      const known = c.products.some((p) => p.id === id);
      return { ...c, products: known ? c.products.map((p) => (p.id === id ? latest : p)) : [...c.products, latest] };
    });
  }, []);

  const products = catalogue.products;
  const busy = speech.status !== "idle";

  /** Adds one finished utterance or typed command to the bill. */
  const addCommand = (text: string) => {
    if (!text || !products?.length) return;
    dispatch({ type: "heard", transcript: text, mentions: interpret(text, products) });
  };

  // Speech is processed once, when listening ends; live text is never added.
  const wasListening = useRef(false);
  const transcript: string = speech.transcript;
  useEffect(() => {
    if (busy) {
      wasListening.current = true;
    } else if (wasListening.current) {
      wasListening.current = false;
      addCommand(transcript);
    }
  }, [busy, transcript]);

  function submitTyped() {
    const text = manualText.trim();
    if (!text || busy) return;
    speech.setManualTranscript(text);
    addCommand(text);
    setManualText("");
  }

  const view = useMemo(() => billView(cart, products ?? []), [cart, products]);

  // Discount and payment choices belong to one bill and start afresh with the next.
  const [chosen, setChosen] = useState<{ key: string; state: CheckoutState }>({ key: cart.saleKey, state: emptyCheckout() });
  const checkout = chosen.key === cart.saleKey ? chosen.state : emptyCheckout();
  const setCheckout = (change: Partial<CheckoutState>) =>
    setChosen((c) => ({ key: cart.saleKey, state: { ...(c.key === cart.saleKey ? c.state : emptyCheckout()), ...change } }));
  const totals = checkoutView(Math.round(view.total * 100), checkout);

  // What the customer screen shows.
  const customer: CustomerView = {
    shopId,
    items: view.lines.flatMap((l) => (l.product && l.quantity !== null ? [{ name: l.product.name, quantity: l.quantity, unitLabel: l.product.unitLabel, amountPaise: l.totalPaise }] : [])),
    subtotalPaise: Math.round(view.total * 100),
    discountPaise: totals.discountPaise,
    payablePaise: cart.save.status === "saved" ? Math.round(cart.save.total * 100) : totals.payablePaise,
    upiPaise: totals.upiPaise,
    status: view.lines.length === 0 ? "empty" : cart.save.status === "saved" ? "paid" : cart.save.status === "saving" ? "saving" : "billing"
  };
  const shown = useRef(customer);
  shown.current = customer;
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const opened = openCustomerChannel();
    if (!opened) return;
    channel.current = opened;
    opened.onmessage = ({ data }) => data?.type === "hello" && opened.postMessage({ type: "bill", view: shown.current });
    return () => {
      opened.postMessage({ type: "bill", view: { ...shown.current, items: [], status: "empty" } }); // signing out clears it
      opened.close();
      channel.current = null;
    };
  }, []);
  const snapshot = JSON.stringify(customer);
  useEffect(() => {
    channel.current?.postMessage({ type: "bill", view: shown.current });
  }, [snapshot]);

  const saving = useRef(false); // blocks a second click before the button re-renders as disabled
  async function save() {
    if (!view.canSave || totals.discountProblem || totals.paymentProblem || busy || saving.current) return;
    saving.current = true;
    dispatch({ type: "save", save: { status: "saving" } });
    try {
      const { transaction, repeated } = await saveTransaction(salePayload(cart, products ?? [], { discount: totals.discount, payments: totals.payments, customerId: checkout.customer?.id }));
      dispatch({ type: "save", save: { status: "saved", transactionId: transaction._id, saleNumber: transaction.saleNumber, total: transaction.total, repeated } });
      setSavedVersion((v) => v + 1);
      toast("success", repeated ? "This bill had already been saved." : "Sale saved.");
      loadCatalogue();
    } catch (e) {
      const { message, code } = e as Error & { code?: string };
      dispatch({ type: "save", save: { status: "error", error: message, code } });
      toast("error", message);
      // Prices, products or stock changed on the server: show the current ones. The bill and its key are kept.
      if (["PRICE_CHANGED", "INVALID_ITEMS", "INSUFFICIENT_STOCK", "PAYMENT_MISMATCH"].includes(code ?? "")) loadCatalogue();
    } finally {
      saving.current = false;
    }
  }

  const { reset } = speech;
  const clear = useCallback(() => {
    reset();
    setManualText("");
    dispatch({ type: "clear" });
  }, [reset]);

  return { checkout, setCheckout, totals, speech, lang, setLang, manualText, setManualText, submitTyped, busy, catalogue, loadCatalogue, upsertProduct, cart, dispatch, view, save, clear, savedVersion };
}

const SaleContext = createContext<ReturnType<typeof useSaleState> | null>(null);

export function SaleSessionProvider({ children, defaultLang = "en-IN", shopId = "" }: { children: ReactNode; defaultLang?: string; shopId?: string }) {
  return <SaleContext.Provider value={useSaleState(defaultLang, shopId)}>{children}</SaleContext.Provider>;
}

export function useSaleSession() {
  const session = useContext(SaleContext);
  if (!session) throw new Error("useSaleSession must be used inside SaleSessionProvider");
  return session;
}
