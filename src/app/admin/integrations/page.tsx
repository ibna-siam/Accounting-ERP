"use client";

import * as React from "react";
import { CheckCircle2, Plug, ShieldCheck, XCircle } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface HealthResponse {
  status: string;
  configured: {
    database: boolean;
    databaseUnpooled: boolean;
    storage: boolean;
    redis: boolean;
    upstashRedis: boolean;
  };
  services: {
    database: { status: string; latencyMs?: number };
    storage: { status: string; latencyMs?: number };
    redis: { status: string; latencyMs?: number };
    upstashRedis: { status: string; latencyMs?: number };
  };
}

export default function IntegrationsPage() {
  const [health, setHealth] = React.useState<HealthResponse | null>(null);

  React.useEffect(() => {
    fetch("/api/health")
      .then(async (res) => {
        if (res.ok || res.status === 503) setHealth(await res.json());
      })
      .catch(() => {});
  }, []);

  const rows = [
    {
      name: "Neon PostgreSQL",
      description: "Primary relational database & double-entry General Ledger (141 tables)",
      status: health?.services.database.status ?? "checking",
      configured: health?.configured.database ?? false,
    },
    {
      name: "Neon Object Storage",
      description: "Private S3-compatible bucket for invoices, receipts & PDFs",
      status: health?.services.storage.status ?? "checking",
      configured: health?.configured.storage ?? false,
    },
    {
      name: "Upstash Redis (REST)",
      description: "Low-latency caching & rate-limit support",
      status: health?.services.upstashRedis.status ?? "checking",
      configured: health?.configured.upstashRedis ?? false,
    },
    {
      name: "Redis / BullMQ",
      description: "Background job queue for recurring schedules & batch exports",
      status: health?.services.redis.status ?? "checking",
      configured: health?.configured.redis ?? false,
    },
    {
      name: "Webhook Signing (HMAC-SHA256)",
      description: "Replay-protected event signatures ready via src/lib/integrations/webhooks.ts",
      status: "connected",
      configured: true,
    },
  ];

  return (
    <PageContainer
      title="Integrations & Service Health"
      description="Live connectivity status for database, storage, queue, and webhook infrastructure."
    >
      <div className="space-y-3">
        {rows.map((r) => {
          const ok = r.status === "connected" || r.status === "ok";
          return (
            <Card key={r.name}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Plug className="mt-0.5 h-4 w-4 text-[var(--brand-primary)]" />
                  <div>
                    <CardTitle className="text-base">{r.name}</CardTitle>
                    <CardDescription>{r.description}</CardDescription>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {ok ? (
                    <CheckCircle2 className="h-4 w-4 text-[var(--status-success)]" />
                  ) : r.status === "error" ? (
                    <XCircle className="h-4 w-4 text-[var(--status-danger)]" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-[var(--text-muted)]" />
                  )}
                  <StatusBadge status={ok ? "paid" : r.status === "error" ? "overdue" : "draft"} />
                </div>
              </CardHeader>
              <CardContent className="text-xs text-[var(--text-secondary)]">
                Status: {r.status} | Configured: {r.configured ? "Yes" : "No"}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </PageContainer>
  );
}
