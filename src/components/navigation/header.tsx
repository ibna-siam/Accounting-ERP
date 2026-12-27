"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Building2,
  ChevronDown,
  HelpCircle,
  Menu,
  Monitor,
  Moon,
  Search,
  Sun,
} from "lucide-react";
import { signOut, useSession } from "@/lib/auth/client";
import { ALL_NAV_ITEMS } from "@/lib/navigation/nav-config";
import { ThemeMode, useUiStore } from "@/lib/stores/ui-store";

interface LiveCompanyOption {
  id: string;
  organizationId: string;
  displayName: string;
  baseCurrency: string;
}

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: sessionData } = useSession();
  const setMobileNavOpen = useUiStore((s) => s.setMobileNavOpen);
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const activeCompanyId = useUiStore((s) => s.activeCompanyId);
  const setActiveCompanyId = useUiStore((s) => s.setActiveCompanyId);
  const pushToast = useUiStore((s) => s.pushToast);

  const [companies, setCompanies] = React.useState<LiveCompanyOption[]>([]);
  const [openMenu, setOpenMenu] = React.useState<"company" | "notif" | "help" | "theme" | "profile" | null>(null);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");

  React.useEffect(() => {
    if (!sessionData?.user) {
      setCompanies([]);
      return;
    }
    fetch("/api/organizations")
      .then(async (res) => {
        if (!res.ok) return;
        const d = await res.json();
        const list: LiveCompanyOption[] = (d.companies ?? []).map(
          (c: { id: string; organizationId: string; displayName?: string; legalName?: string; baseCurrency?: string }) => ({
            id: c.id,
            organizationId: c.organizationId,
            displayName: c.displayName ?? c.legalName ?? "Company",
            baseCurrency: c.baseCurrency ?? "USD",
          })
        );
        setCompanies(list);
      })
      .catch(() => {});
  }, [sessionData?.user]);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) &&
        !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)
      ) {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        setOpenMenu(null);
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const activeCompany = companies.find((c) => c.id === activeCompanyId) ?? companies[0] ?? null;
  const userName = sessionData?.user?.name || "Sign in";
  const userEmail = sessionData?.user?.email || "No active session";
  const initials = sessionData?.user?.name
    ? sessionData.user.name
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join("")
    : "→";

  const segments = pathname.split("/").filter(Boolean);
  const searchMatches = ALL_NAV_ITEMS.filter((item) =>
    item.label.toLowerCase().includes(searchQuery.toLowerCase())
  ).slice(0, 8);

  const cycleMenu = (name: typeof openMenu) => setOpenMenu((cur) => (cur === name ? null : name));

  const handleSwitchCompany = async (c: LiveCompanyOption) => {
    setOpenMenu(null);
    const res = await fetch("/api/tenants/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId: c.organizationId, companyId: c.id }),
    });
    if (!res.ok) {
      pushToast({ title: "Company switch failed", variant: "error" });
      return;
    }
    setActiveCompanyId(c.id);
    pushToast({
      title: `Switched to ${c.displayName}`,
      description: `Base currency ${c.baseCurrency}`,
      variant: "info",
    });
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 pt-3 pb-2 lg:px-6">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open navigation menu"
          className="inline-flex lg:hidden h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-sm)] cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Floating Search Pill */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="inline-flex h-10 w-full max-w-md items-center justify-between gap-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-[13px] text-[var(--text-secondary)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
            <span className="truncate">Search modules, ledger, or invoices...</span>
          </span>
          <kbd className="hidden sm:inline rounded-[var(--radius-xs)] border border-[var(--border-strong)]/60 bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
            ⌘ K
          </kbd>
        </button>

        {/* Subtle Breadcrumb on wide screens */}
        {segments.length > 0 && (
          <nav aria-label="Breadcrumb" className="hidden xl:flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
            <Link href="/" className="hover:text-[var(--text-primary)]">
              Overview
            </Link>
            <span className="text-[var(--text-muted)]">/</span>
            <span className="font-medium text-[var(--text-primary)] capitalize">
              {segments[segments.length - 1].replace(/-/g, " ")}
            </span>
          </nav>
        )}
      </div>

      {/* Right Utility Pills */}
      <div className="flex items-center gap-2">
        {/* Company Selector */}
        <div className="relative hidden md:block">
          <button
            type="button"
            onClick={() => cycleMenu("company")}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] shadow-[var(--shadow-sm)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Building2 className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
            <span className="max-w-[140px] truncate">
              {activeCompany ? activeCompany.displayName : "No company"}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          </button>
          {openMenu === "company" && (
            <div className="absolute right-0 mt-2 w-64 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-lg)]">
              <p className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                Switch company
              </p>
              {!companies.length ? (
                <div className="px-2.5 py-2 text-xs text-[var(--text-secondary)]">
                  <p>No companies available.</p>
                  <Link
                    href="/admin/organizations"
                    onClick={() => setOpenMenu(null)}
                    className="mt-1 inline-block text-[var(--brand-primary)] hover:underline"
                  >
                    Create organization & company
                  </Link>
                </div>
              ) : (
                companies.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSwitchCompany(c)}
                    className={`flex w-full items-center justify-between rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-xs cursor-pointer ${
                      c.id === activeCompany?.id
                        ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] font-semibold"
                        : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <span className="truncate">{c.displayName}</span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">{c.baseCurrency}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => cycleMenu("notif")}
            aria-label="Notifications"
            className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-sm)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Bell className="h-4 w-4" />
          </button>
          {openMenu === "notif" && (
            <div className="absolute right-0 mt-2 w-72 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-lg)]">
              <p className="px-2 py-1 text-xs font-semibold text-[var(--text-primary)]">Notifications</p>
              <p className="px-2 py-3 text-xs text-[var(--text-secondary)]">
                No unread notifications.
              </p>
            </div>
          )}
        </div>

        {/* Theme Switcher */}
        <div className="relative">
          <button
            type="button"
            onClick={() => cycleMenu("theme")}
            aria-label="Switch theme"
            className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-sm)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            {theme === "dark" ? <Moon className="h-4 w-4" /> : theme === "light" ? <Sun className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
          </button>
          {openMenu === "theme" && (
            <div className="absolute right-0 mt-2 w-40 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-lg)]">
              {(["light", "dark", "system"] as ThemeMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setTheme(mode);
                    setOpenMenu(null);
                  }}
                  className={`flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs capitalize cursor-pointer ${
                    theme === mode
                      ? "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] font-semibold"
                      : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  }`}
                >
                  {mode === "light" ? <Sun className="h-3.5 w-3.5" /> : mode === "dark" ? <Moon className="h-3.5 w-3.5" /> : <Monitor className="h-3.5 w-3.5" />}
                  <span>{mode}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Help */}
        <div className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => cycleMenu("help")}
            aria-label="Help and keyboard shortcuts"
            className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-sm)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
          {openMenu === "help" && (
            <div className="absolute right-0 mt-2 w-64 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs shadow-[var(--shadow-lg)]">
              <p className="font-semibold text-[var(--text-primary)]">Keyboard & Help</p>
              <ul className="mt-2 space-y-1.5 text-[var(--text-secondary)]">
                <li className="flex justify-between">
                  <span>Global Search</span>
                  <kbd className="rounded border border-[var(--border-subtle)] px-1.5 font-mono">/ or ⌘K</kbd>
                </li>
                <li className="flex justify-between">
                  <span>Close Overlay</span>
                  <kbd className="rounded border border-[var(--border-subtle)] px-1.5 font-mono">Esc</kbd>
                </li>
              </ul>
            </div>
          )}
        </div>

        {/* User Profile Pill */}
        <div className="relative">
          <button
            type="button"
            onClick={() => cycleMenu("profile")}
            aria-label="User profile menu"
            className="inline-flex h-10 items-center gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-1.5 pr-3 shadow-[var(--shadow-sm)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-primary-soft)] text-xs font-bold text-[var(--brand-primary)]">
              {initials}
            </span>
            <div className="hidden sm:block text-left leading-tight">
              <span className="block max-w-[140px] truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {userName}
              </span>
              <span className="block max-w-[140px] truncate text-[11px] text-[var(--text-secondary)]">
                {userEmail}
              </span>
            </div>
            <ChevronDown className="hidden sm:block h-3.5 w-3.5 text-[var(--text-muted)]" />
          </button>
          {openMenu === "profile" && (
            <div className="absolute right-0 mt-2 w-56 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-xs shadow-[var(--shadow-lg)]">
              <div className="border-b border-[var(--border-subtle)] px-2 pb-2">
                <p className="font-semibold text-[var(--text-primary)] truncate">{userName}</p>
                <p className="text-[11px] text-[var(--text-muted)] truncate">{userEmail}</p>
              </div>
              {sessionData?.user ? (
                <>
                  <Link
                    href="/account"
                    onClick={() => setOpenMenu(null)}
                    className="mt-1 block rounded-[var(--radius-sm)] px-2 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Account & Security
                  </Link>
                  <Link
                    href="/admin/settings"
                    onClick={() => setOpenMenu(null)}
                    className="block rounded-[var(--radius-sm)] px-2 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Workspace Settings
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      setOpenMenu(null);
                      await signOut();
                      router.push("/login");
                      router.refresh();
                    }}
                    className="mt-1 block w-full rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-[var(--status-danger)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setOpenMenu(null)}
                    className="mt-1 block rounded-[var(--radius-sm)] px-2 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setOpenMenu(null)}
                    className="block rounded-[var(--radius-sm)] px-2 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Create Account
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Global Search Palette */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Global module search"
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4"
        >
          <button
            type="button"
            aria-label="Close search dialog"
            onClick={() => setSearchOpen(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px] cursor-default"
          />
          <div className="relative z-10 w-full max-w-lg rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 shadow-[var(--shadow-lg)]">
            <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2.5">
              <Search aria-hidden="true" className="h-4 w-4 text-[var(--text-muted)]" />
              <label htmlFor="global-search-input" className="sr-only">
                Search modules
              </label>
              <input
                id="global-search-input"
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search modules (Invoices, Journal Entries, Reconciliation)..."
                className="w-full rounded-[var(--radius-xs)] bg-transparent px-1 py-0.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
              />
            </div>
            <ul className="mt-2 max-h-72 overflow-y-auto space-y-0.5">
              {searchMatches.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <button
                      type="button"
                      onClick={() => {
                        router.push(item.href);
                        setSearchOpen(false);
                        setSearchQuery("");
                      }}
                      className="flex w-full items-center justify-between rounded-[var(--radius-md)] px-3 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-[var(--brand-primary)]" />
                        <span>{item.label}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </header>
  );
}
