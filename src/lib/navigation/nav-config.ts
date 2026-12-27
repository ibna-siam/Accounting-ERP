import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  BadgeDollarSign,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  Calculator,
  CheckSquare,
  CreditCard,
  FileCheck2,
  FileMinus2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Landmark,
  Layers,
  LayoutDashboard,
  Package,
  Plug,
  Receipt,
  RotateCcw,
  Scale,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Users,
  Wallet,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export const NAVIGATION_GROUPS: NavGroup[] = [
  {
    id: "overview",
    label: "Overview",
    items: [
      { label: "Dashboard", href: "/", icon: LayoutDashboard },
      { label: "Contacts", href: "/contacts", icon: Users },
    ],
  },
  {
    id: "accounting",
    label: "Accounting",
    items: [
      { label: "Chart of Accounts", href: "/accounting/chart-of-accounts", icon: BookOpen },
      { label: "Journal Entries", href: "/accounting/journal-entries", icon: FileSpreadsheet },
      { label: "FX & Multi-Currency", href: "/accounting/fx-revaluation", icon: ArrowLeftRight },
      { label: "General Ledger", href: "/accounting/general-ledger", icon: Layers },
      { label: "Trial Balance", href: "/reports/trial-balance", icon: Scale },
    ],
  },
  {
    id: "sales",
    label: "Sales",
    items: [
      { label: "Customers", href: "/sales/customers", icon: Users },
      { label: "Estimates", href: "/sales/estimates", icon: FileText },
      { label: "Sales Orders", href: "/sales/orders", icon: ShoppingBag },
      { label: "Order Fulfillment", href: "/sales/fulfillment", icon: Truck },
      { label: "Invoices", href: "/sales/invoices", icon: Receipt },
      { label: "Credit Notes", href: "/sales/credit-notes", icon: FileMinus2 },
      { label: "Customer Returns", href: "/sales/returns", icon: RotateCcw },
      { label: "Customer Receipts", href: "/sales/receipts", icon: BadgeDollarSign },
      { label: "Accounts Receivable", href: "/sales/accounts-receivable", icon: Scale },
    ],
  },
  {
    id: "purchases",
    label: "Purchases",
    items: [
      { label: "Vendors", href: "/purchases/vendors", icon: Truck },
      { label: "Purchase Orders", href: "/procurement", icon: ShoppingBag },
      { label: "Bills", href: "/purchases/bills", icon: FileCheck2 },
      { label: "Supplier Credit Notes", href: "/purchases/credit-notes", icon: FileMinus2 },
      { label: "Supplier Payments", href: "/purchases/payments", icon: BadgeDollarSign },
      { label: "Accounts Payable", href: "/accounts-payable", icon: Scale },
      { label: "Expenses", href: "/expenses", icon: Wallet },
    ],
  },
  {
    id: "banking",
    label: "Banking",
    items: [
      { label: "Bank Accounts", href: "/banking/accounts", icon: Landmark },
      { label: "Statement Import", href: "/banking/imports", icon: FileSpreadsheet },
      { label: "Transactions", href: "/banking/transactions", icon: ArrowLeftRight },
      { label: "Transfers", href: "/banking/transfers", icon: ArrowLeftRight },
      { label: "Reconciliation", href: "/banking/reconciliation", icon: CheckSquare },
      { label: "Cash Management", href: "/cash-management", icon: Wallet },
    ],
  },
  {
    id: "business",
    label: "Business Management",
    items: [
      { label: "Products & Services", href: "/inventory/items", icon: Package },
      { label: "Inventory", href: "/inventory", icon: Layers },
      { label: "Projects", href: "/projects", icon: FolderKanban },
      { label: "Payroll", href: "/payroll", icon: Briefcase },
      { label: "Recurring & Automation", href: "/automation/recurring", icon: RotateCcw },
      { label: "Consolidation", href: "/consolidation", icon: Building2 },
      { label: "Fixed Assets", href: "/fixed-assets", icon: CreditCard },
    ],
  },
  {
    id: "financial",
    label: "Financial Management",
    items: [
      { label: "Financial Reports", href: "/reports", icon: BarChart3 },
      { label: "Profit & Loss", href: "/reports/profit-and-loss", icon: FileSpreadsheet },
      { label: "Balance Sheet", href: "/reports/balance-sheet", icon: Scale },
      { label: "Cash Flow", href: "/reports/cash-flow", icon: ArrowLeftRight },
      { label: "Management & Ratios", href: "/reports/management", icon: Calculator },
      { label: "Advanced & Compliance", href: "/reports/advanced", icon: ShieldCheck },
      { label: "Budgets", href: "/budgets", icon: Calculator },
      { label: "Tax & VAT", href: "/tax", icon: Scale },
    ],
  },
  {
    id: "administration",
    label: "Administration",
    items: [
      { label: "Organizations", href: "/admin/organizations", icon: Building2 },
      { label: "Companies", href: "/admin/companies", icon: Building2 },
      { label: "Users & Permissions", href: "/admin/users", icon: ShieldCheck },
      { label: "Integrations", href: "/admin/integrations", icon: Plug },
      { label: "Settings", href: "/admin/settings", icon: Settings },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAVIGATION_GROUPS.flatMap((g) => g.items);
