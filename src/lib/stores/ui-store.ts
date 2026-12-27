"use client";

import { create } from "zustand";

export type ThemeMode = "light" | "dark" | "system";
export type FinancialPeriod = "this_month" | "this_quarter" | "ytd" | "last_fy";

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: "success" | "error" | "warning" | "info";
}

interface UiState {
  theme: ThemeMode;
  resolvedTheme: "light" | "dark";
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  searchOpen: boolean;
  activeCompanyId: string;
  financialPeriod: FinancialPeriod;
  toasts: ToastMessage[];
  setTheme: (theme: ThemeMode) => void;
  setResolvedTheme: (resolved: "light" | "dark") => void;
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  setActiveCompanyId: (companyId: string) => void;
  setFinancialPeriod: (period: FinancialPeriod) => void;
  pushToast: (toast: Omit<ToastMessage, "id">) => void;
  dismissToast: (id: string) => void;
}

export const useUiStore = create<UiState>((set) => ({
  theme: "system",
  resolvedTheme: "light",
  sidebarCollapsed: false,
  mobileNavOpen: false,
  searchOpen: false,
  activeCompanyId: "",
  financialPeriod: "ytd",
  toasts: [],
  setTheme: (theme) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("erp-theme", theme);
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const resolved = theme === "system" ? (prefersDark ? "dark" : "light") : theme;
      document.documentElement.setAttribute("data-theme", resolved);
      document.documentElement.style.colorScheme = resolved;
      set({ theme, resolvedTheme: resolved });
      return;
    }
    set({ theme });
  },
  setResolvedTheme: (resolvedTheme) => set({ resolvedTheme }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setActiveCompanyId: (activeCompanyId) => set({ activeCompanyId }),
  setFinancialPeriod: (financialPeriod) => set({ financialPeriod }),
  pushToast: (toast) =>
    set((s) => ({
      toasts: [...s.toasts, { ...toast, id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }],
    })),
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
