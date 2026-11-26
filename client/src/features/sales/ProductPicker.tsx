import { useState } from "react";
import { formatINR } from "../../analytics/helpers.js";
import { SearchField } from "../../components/ui/Form.tsx";
import type { CatalogueProduct } from "../../voice/types.ts";

const MAX_RESULTS = 8;

/** Manual search over the shop's products by name, alias, SKU or barcode. */
export function ProductPicker({ products, onPick, label }: { products: CatalogueProduct[]; onPick: (p: CatalogueProduct) => void; label: string }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? products.filter((p) => [p.name, p.sku, p.barcode, ...p.aliases].some((text) => text.toLowerCase().includes(needle)))
    : products;

  return (
    <div>
      <SearchField label={label} placeholder="Name, alias, SKU or barcode" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
      <ul aria-label="Search results" className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-line bg-surface">
        {matches.slice(0, MAX_RESULTS).map((p) => (
          <li key={p.id} className="border-b border-line last:border-0">
            <button type="button" onClick={() => onPick(p)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-brand-soft">
              <span className="min-w-0">
                <span className="block break-words font-semibold">{p.name}</span>
                <span className="block text-xs text-faint">
                  Stock: {p.stock} {p.unitLabel}
                </span>
              </span>
              <span className="shrink-0 text-xs font-bold">
                {formatINR(p.sellingPrice)} / {p.unitLabel}
              </span>
            </button>
          </li>
        ))}
        {matches.length === 0 && <li className="px-3 py-2 text-sm text-faint">No product found.</li>}
      </ul>
      {matches.length > MAX_RESULTS && <p className="mt-1 text-xs text-faint">Showing {MAX_RESULTS} of {matches.length}. Type to narrow down.</p>}
    </div>
  );
}
