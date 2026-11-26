import {
  BarChart3,
  Boxes,
  History,
  LayoutDashboard,
  Mic,
  ReceiptText,
  RotateCcw,
  ScanLine,
  Settings,
  Sparkles,
  TrendingUp,
  Truck,
  Users,
  type LucideIcon
} from "lucide-react";

export interface NavItem {
  path: string;
  label: string;
  group: "Main" | "Management" | "Intelligence" | "System";
  icon: LucideIcon;
  /** Set for modules that are not built yet. The page then only describes what is planned. */
  planned?: { phase: number; summary: string; features: string[] };
}

export const NAV_GROUPS = ["Main", "Management", "Intelligence", "System"] as const;

// Adding a module later: build its page, add a route in App.tsx and delete its `planned` block.
export const NAV_ITEMS: NavItem[] = [
  { path: "/", label: "Dashboard", group: "Main", icon: LayoutDashboard },
  { path: "/pos", label: "Voice POS", group: "Main", icon: Mic },
  {
    path: "/scan",
    label: "Scan & Sell",
    group: "Main",
    icon: ScanLine,
    planned: { phase: 5, summary: "Sell by scanning product barcodes with the camera.", features: ["EAN, UPC and Code 128 scanning", "Manual barcode entry", "Register unknown products"] }
  },
  {
    path: "/transactions",
    label: "Transactions",
    group: "Main",
    icon: ReceiptText,
    planned: { phase: 7, summary: "Browse, search and correct past sales. The latest sales already show on the Dashboard.", features: ["Full sales history with filters", "Receipt view", "Traceable corrections"] }
  },
  {
    path: "/inventory",
    label: "Inventory",
    group: "Management",
    icon: Boxes,
    planned: { phase: 3, summary: "Your product catalogue and stock.", features: ["Products, categories and aliases", "Stock entry and adjustment", "Low-stock alerts and valuation"] }
  },
  {
    path: "/customers",
    label: "Customers & Khata",
    group: "Management",
    icon: Users,
    planned: { phase: 8, summary: "Customer profiles and credit ledger.", features: ["Credit sales and repayments", "Outstanding balances", "Statements"] }
  },
  {
    path: "/suppliers",
    label: "Suppliers",
    group: "Management",
    icon: Truck,
    planned: { phase: 8, summary: "Who you buy from and what you owe.", features: ["Supplier profiles", "Purchase records", "Supplier dues"] }
  },
  {
    path: "/expenses",
    label: "Expenses",
    group: "Management",
    icon: History,
    planned: { phase: 8, summary: "Track what the shop spends.", features: ["Expense categories", "Daily and monthly totals", "Expense history"] }
  },
  { path: "/analytics", label: "Analytics & Reports", group: "Intelligence", icon: BarChart3 },
  {
    path: "/ask",
    label: "Ask BolPay AI",
    group: "Intelligence",
    icon: Sparkles,
    planned: { phase: 10, summary: "Ask questions about your shop and get answers from your own data.", features: ["Questions in Hindi, Hinglish or English", "Figures calculated from your records"] }
  },
  {
    path: "/restock",
    label: "Restock Intelligence",
    group: "Intelligence",
    icon: TrendingUp,
    planned: { phase: 9, summary: "Know what to reorder before it runs out.", features: ["Sales velocity", "Estimated stockout time", "Explained reorder suggestions"] }
  },
  {
    path: "/recall",
    label: "BolPay Recall",
    group: "Intelligence",
    icon: RotateCcw,
    planned: { phase: 7, summary: "Undo and correct mistakes without erasing history.", features: ["Reverse eligible sales", "Restore products", "Activity history"] }
  },
  {
    path: "/settings",
    label: "Settings",
    group: "System",
    icon: Settings,
    planned: { phase: 2, summary: "Shop profile, UPI details, users and preferences.", features: ["Shop profile and sign-in", "UPI and payment settings", "Language and stock settings"] }
  }
];

/** Pages matching a search query, by label or group. */
export function searchNav(query: string, items: NavItem[] = NAV_ITEMS): NavItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((item) => `${item.label} ${item.group}`.toLowerCase().includes(needle));
}
