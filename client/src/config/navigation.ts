import {
  BarChart3,
  Boxes,
  FileSpreadsheet,
  LayoutDashboard,
  Mic,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
  ScanLine,
  Settings,
  Sparkles,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  type LucideIcon
} from "lucide-react";

export interface NavItem {
  path: string;
  label: string;
  group: "Main" | "Management" | "Intelligence" | "System";
  icon: LucideIcon;
}

export const NAV_GROUPS = ["Main", "Management", "Intelligence", "System"] as const;

// Adding a module: build its page, add a route in App.tsx and list it here.
export const NAV_ITEMS: NavItem[] = [
  { path: "/", label: "Dashboard", group: "Main", icon: LayoutDashboard },
  { path: "/pos", label: "Voice POS", group: "Main", icon: Mic },
  { path: "/scan", label: "Scan & Sell", group: "Main", icon: ScanLine },
  {
    path: "/transactions",
    label: "Transactions",
    group: "Main",
    icon: ReceiptText
  },
  { path: "/inventory", label: "Inventory", group: "Management", icon: Boxes },
  {
    path: "/customers",
    label: "Customers & Khata",
    group: "Management",
    icon: Users
  },
  {
    path: "/suppliers",
    label: "Suppliers",
    group: "Management",
    icon: Truck
  },
  { path: "/purchases", label: "Purchases", group: "Management", icon: ShoppingBag },
  { path: "/expenses", label: "Expenses", group: "Management", icon: Wallet },
  { path: "/analytics", label: "Analytics", group: "Intelligence", icon: BarChart3 },
  { path: "/reports", label: "Reports", group: "Intelligence", icon: FileSpreadsheet },
  { path: "/ask", label: "Ask BolPay AI", group: "Intelligence", icon: Sparkles },
  { path: "/restock", label: "Restock Intelligence", group: "Intelligence", icon: TrendingUp },
  {
    path: "/recall",
    label: "BolPay Recall",
    group: "Intelligence",
    icon: RotateCcw
  },
  { path: "/settings", label: "Settings", group: "System", icon: Settings }
];

/** Pages matching a search query, by label or group. */
export function searchNav(query: string, items: NavItem[] = NAV_ITEMS): NavItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((item) => `${item.label} ${item.group}`.toLowerCase().includes(needle));
}
