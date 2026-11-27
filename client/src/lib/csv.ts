// CSV for spreadsheets. A cell starting like a formula is made plain text, so a customer's name
// or a note can never run as a formula when the file is opened.
const cell = (value: string | number) => {
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (rows: Array<Array<string | number>>) => rows.map((row) => row.map(cell).join(",")).join("\r\n");

export function downloadCsv(name: string, rows: Array<Array<string | number>>) {
  const url = URL.createObjectURL(new Blob(["﻿", toCsv(rows)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
