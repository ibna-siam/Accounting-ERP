import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Layers } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ALL_NAV_ITEMS } from "@/lib/navigation/nav-config";

export default async function ModulePlaceholderPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const href = `/${slug.join("/")}`;
  const item = ALL_NAV_ITEMS.find((i) => i.href === href);

  if (!item) {
    notFound();
  }

  return (
    <PageContainer
      title={item.label}
      description={`Module route registered in the Meridian Accounting ERP shell.`}
      actions={<StatusBadge status="draft" />}
    >
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
              <Layers className="h-4 w-4" />
            </span>
            <div>
              <CardTitle>{item.label} — Route Placeholder</CardTitle>
              <p className="text-xs text-[var(--text-secondary)]">
                Specified in docs/architecture/MODULE_ARCHITECTURE.md
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-[var(--text-secondary)]">
          <p>
            This navigation route is currently not backed by a dedicated page handler. No fake accounting logic or unbacked database operations are exposed.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/">
              <Button variant="primary" size="sm">
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to Dashboard
              </Button>
            </Link>
            <Link href="/accounting/chart-of-accounts">
              <Button variant="secondary" size="sm">
                View Chart of Accounts
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
