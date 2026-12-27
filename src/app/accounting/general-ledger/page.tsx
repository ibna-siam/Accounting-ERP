"use client";

import * as React from "react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { DateInput, Select } from "@/components/ui/form-controls";
import { FilterToolbar } from "@/components/ui/states";

interface LedgerLineRow {
  lineId: string;
  journalEntryId: string;
  journalNumber: number;
  transactionDate: string;
  referenceNumber: string | null;
  entryDescription: string;
  accountCode: string;
  accountName: string;
  debitAmount: string;
  creditAmount: string;
  runningBalance: string;
}

export default function GeneralLedgerPage() {
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [accounts, setAccounts] = React.useState<{ id: string; code: string; name: string }[]>([]);
  const [accountId, setAccountId] = React.useState("");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [items, setItems] = React.useState<(LedgerLineRow & { id: string })[]>([]);

  const loadLedger = React.useCallback(
    async (orgId: string, compId: string) => {
      if (!orgId || !compId) return;
      const qs = new URLSearchParams({ organizationId: orgId, companyId: compId });
      if (accountId) qs.set("accountId", accountId);
      if (dateFrom) qs.set("dateFrom", dateFrom);
      if (dateTo) qs.set("dateTo", dateTo);
      const res = await fetch(`/api/accounting/ledger?${qs.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setItems((d.items ?? []).map((r: LedgerLineRow) => ({ ...r, id: r.lineId })));
      }
    },
    [accountId, dateFrom, dateTo]
  );

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (res.ok) {
        const d = await res.json();
        const org = d.organizations?.[0];
        const comp = d.companies?.[0];
        if (org?.id && comp?.id) {
          setOrganizationId(org.id);
          setCompanyId(comp.id);
          const aRes = await fetch(`/api/accounting/accounts?organizationId=${org.id}&companyId=${comp.id}`);
          if (aRes.ok) setAccounts((await aRes.json()).items ?? []);
          loadLedger(org.id, comp.id);
        }
      }
    });
  }, [loadLedger]);

  const columns: ColumnDef<LedgerLineRow & { id: string }>[] = [
    {
      key: "date",
      header: "Date",
      render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{r.transactionDate}</span>,
    },
    {
      key: "journal",
      header: "Journal",
      render: (r) => <span className="font-mono text-xs font-medium">JRN-{r.journalNumber}</span>,
    },
    {
      key: "account",
      header: "Account",
      render: (r) => (
        <span className="text-xs font-medium text-[var(--text-primary)]">
          {r.accountCode} · {r.accountName}
        </span>
      ),
    },
    {
      key: "desc",
      header: "Description",
      render: (r) => <span className="text-xs text-[var(--text-secondary)]">{r.entryDescription}</span>,
    },
    {
      key: "debit",
      header: "Debit",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.debitAmount)} showZero={false} />,
    },
    {
      key: "credit",
      header: "Credit",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.creditAmount)} showZero={false} />,
    },
    {
      key: "balance",
      header: "Running Balance",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.runningBalance)} className="font-medium" />,
    },
  ];

  return (
    <PageContainer title="General Ledger" description="Authoritative posted journal lines and running account balances.">
      <div className="space-y-4">
        <FilterToolbar>
          <div className="w-60">
            <Select
              aria-label="Account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              options={[
                { value: "", label: "All Accounts" },
                ...accounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
              ]}
            />
          </div>
          <DateInput aria-label="From date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          <DateInput aria-label="To date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          <Button size="sm" onClick={() => loadLedger(organizationId, companyId)} disabled={!companyId}>
            Apply Filters
          </Button>
        </FilterToolbar>

        <DataTable
          data={items}
          columns={columns}
          emptyTitle="No posted ledger lines"
          emptyDescription="Post a balanced journal entry to view General Ledger activity and running balances."
        />
      </div>
    </PageContainer>
  );
}
