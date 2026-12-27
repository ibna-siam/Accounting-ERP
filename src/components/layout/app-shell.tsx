"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { Header } from "@/components/navigation/header";
import { Sidebar } from "@/components/navigation/sidebar";
import { ToastViewport } from "@/components/ui/toast";
import { ThemeMode, useUiStore } from "@/lib/stores/ui-store";

const AUTH_ROUTES = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/invitations/accept",
  "/select-company",
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const setTheme = useUiStore((s) => s.setTheme);

  React.useEffect(() => {
    const saved = (localStorage.getItem("erp-theme") as ThemeMode | null) ?? "system";
    setTheme(saved);
  }, [setTheme]);

  const isAuthRoute = AUTH_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));

  if (isAuthRoute) {
    const hasOwnBranding = pathname === "/login";
    return (
      <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
        {!hasOwnBranding && (
          <header className="flex h-16 items-center justify-between px-6 lg:px-10">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-primary)] text-white font-semibold text-sm shadow-[var(--shadow-sm)]">
                M
              </span>
              <div>
                <span className="block text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                  Meridian ERP
                </span>
                <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Cloud Accounting & Financial Management
                </span>
              </div>
            </div>
          </header>
        )}
        <main className={`flex-1 flex items-center justify-center px-4 ${hasOwnBranding ? "py-8" : "pb-12"}`}>
          {children}
        </main>
        <ToastViewport />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main className="flex-1 px-4 pt-2 pb-8 lg:px-6">{children}</main>
      </div>
      <ToastViewport />
    </div>
  );
}

export function PageContainer({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] sm:text-2xl">{title}</h1>
          {description && <p className="text-[13px] sm:text-sm text-[var(--text-secondary)]">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
