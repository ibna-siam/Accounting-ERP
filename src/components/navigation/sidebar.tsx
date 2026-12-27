"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, Shield, X } from "lucide-react";
import { NAVIGATION_GROUPS } from "@/lib/navigation/nav-config";
import { useUiStore } from "@/lib/stores/ui-store";

export function Sidebar() {
  const pathname = usePathname();
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const mobileOpen = useUiStore((s) => s.mobileNavOpen);
  const setMobileOpen = useUiStore((s) => s.setMobileNavOpen);

  const navContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-md)]">
      <div className="flex h-14 items-center justify-between px-4">
        <Link
          href="/"
          onClick={() => isMobile && setMobileOpen(false)}
          className="flex items-center gap-2.5 min-w-0"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-primary)] text-white font-semibold text-sm">
            M
          </span>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <span className="block truncate text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                Meridian
              </span>
              <span className="block truncate text-[11px] font-medium text-[var(--text-secondary)]">
                Accounting ERP
              </span>
            </div>
          )}
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:inline-flex rounded-[var(--radius-sm)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav aria-label="Primary Navigation" className="flex-1 overflow-y-auto px-3 py-2 space-y-5">
        {NAVIGATION_GROUPS.map((group) => (
          <div key={group.id}>
            {(!collapsed || isMobile) && (
              <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                {group.label}
              </p>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => isMobile && setMobileOpen(false)}
                      title={collapsed && !isMobile ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={`group flex items-center justify-between gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-[13.5px] transition-colors duration-[var(--duration-fast)] ${
                        active
                          ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] font-semibold ring-1 ring-inset ring-[var(--brand-primary)]/20"
                          : "font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-xs)] transition-colors ${
                            active
                              ? "bg-[var(--brand-primary)] text-white"
                              : "text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {(!collapsed || isMobile) && (
        <div className="p-3">
          <div className="flex items-center gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
            <Shield className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
            <div className="min-w-0">
              <p className="font-semibold text-[var(--text-primary)] truncate">Meridian Ledger</p>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">Double-entry accounting</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Floating Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 ${
          collapsed ? "w-[88px]" : "w-[268px]"
        }`}
      >
        <div className="sticky top-0 h-dvh p-3">{navContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-76 max-w-[85vw] p-3">
            {navContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
