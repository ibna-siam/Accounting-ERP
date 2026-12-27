"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Globe, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, LoadingSkeleton } from "@/components/ui/states";
import { useSession } from "@/lib/auth/client";
import { useUiStore } from "@/lib/stores/ui-store";

interface CompanyItem {
  id: string;
  organizationId: string;
  displayName: string;
  legalName: string;
  baseCurrency: string;
  city?: string | null;
  country?: string | null;
  timezone?: string | null;
}

export default function SelectCompanyPage() {
  const router = useRouter();
  const { data: sessionData, isPending } = useSession();
  const setActiveCompanyId = useUiStore((s) => s.setActiveCompanyId);
  const pushToast = useUiStore((s) => s.pushToast);

  const [companies, setCompanies] = React.useState<CompanyItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [switchingId, setSwitchingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (isPending) return;
    if (!sessionData?.user) {
      router.push("/login?next=/select-company");
      return;
    }

    fetch("/api/organizations")
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("Unable to load available companies.");
        }
        const d = await res.json();
        setCompanies(d.companies ?? []);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load companies.");
      })
      .finally(() => setLoading(false));
  }, [sessionData?.user, isPending, router]);

  const handleSelect = async (c: CompanyItem) => {
    setSwitchingId(c.id);
    setError(null);
    try {
      const res = await fetch("/api/tenants/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId: c.organizationId, companyId: c.id }),
      });
      if (!res.ok) {
        throw new Error("Company switch was denied by the server.");
      }
      setActiveCompanyId(c.id);
      pushToast({
        title: `Opened ${c.displayName}`,
        description: `Base currency ${c.baseCurrency}`,
        variant: "success",
      });
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to switch company.");
    } finally {
      setSwitchingId(null);
    }
  };

  return (
    <div className="w-full max-w-3xl py-6">
      <div className="mb-6 text-center space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          Select a company
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Choose which company ledger you want to open. You can switch anytime from the top header.
        </p>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorState title="Could not open company" message={error} />
        </div>
      )}

      {loading || isPending ? (
        <LoadingSkeleton rows={2} />
      ) : companies.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No companies assigned</CardTitle>
            <CardDescription>
              Create your first organization and company to start recording transactions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/admin/organizations">
              <Button>Create Organization</Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {companies.map((c) => {
            const initials = c.displayName
              .split(" ")
              .filter(Boolean)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase())
              .join("");

            return (
              <Card
                key={c.id}
                className="flex flex-col justify-between transition-all hover:border-[var(--brand-primary)]/50 hover:shadow-[var(--shadow-md)]"
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-primary-soft)] text-sm font-semibold text-[var(--brand-primary)]">
                      {initials || <Building2 className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <CardTitle className="truncate">{c.displayName}</CardTitle>
                      <CardDescription className="truncate text-xs">{c.legalName}</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-3 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-mono font-semibold text-[var(--text-primary)]">
                      {c.baseCurrency}
                    </span>
                    {(c.city || c.country) && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {[c.city, c.country].filter(Boolean).join(", ")}
                      </span>
                    )}
                    {c.timezone && (
                      <span className="inline-flex items-center gap-1">
                        <Globe className="h-3.5 w-3.5" />
                        {c.timezone}
                      </span>
                    )}
                  </div>
                  <Button
                    className="w-full justify-between"
                    loading={switchingId === c.id}
                    onClick={() => handleSelect(c)}
                  >
                    <span>Open Workspace</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
