import { useState, type ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { SearchField } from "./Form.tsx";

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  align?: "right";
}

interface Props<T> {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** When given, a search box filters rows by this text. */
  searchText?: (row: T) => string;
}

export function DataTable<T>({ caption, columns, rows, rowKey, searchText }: Props<T>) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = searchText && needle ? rows.filter((r) => searchText(r).toLowerCase().includes(needle)) : rows;

  return (
    <div>
      {searchText && (
        <SearchField
          label={`Search ${caption.toLowerCase()}`}
          placeholder="Search..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="mb-3 max-w-xs"
        />
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-faint">
              {columns.map((c) => (
                <th key={c.header} scope="col" className={cn("py-2 pr-3 font-semibold last:pr-0", c.align === "right" && "text-right")}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={rowKey(row)} className="border-b border-line transition last:border-0 hover:bg-canvas">
                {columns.map((c) => (
                  <td key={c.header} className={cn("py-2.5 pr-3 align-top last:pr-0", c.align === "right" && "text-right tabular-nums")}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {visible.length === 0 && <p className="py-4 text-center text-sm text-faint">No matching rows.</p>}
    </div>
  );
}
