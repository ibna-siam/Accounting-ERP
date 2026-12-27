"use client";

import * as React from "react";
import { CheckCircle2, Upload } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, Textarea, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface ImportBatchRow {
  id: string;
  fileName: string;
  status: string;
  totalRows: number;
  importedRows: number;
  duplicateRows: number;
  errorRows: number;
  createdAt: string;
}

interface BankOption {
  id: string;
  accountName: string;
}

interface PreviewData {
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  rows: Array<{
    rowNumber: number;
    transactionDate: string;
    description: string;
    signedAmount: string;
    isDuplicate: boolean;
    duplicateReason: string | null;
  }>;
  errors: Array<{ row: number; message: string }>;
}

export default function BankStatementImportsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [batches, setBatches] = React.useState<ImportBatchRow[]>([]);
  const [bankAccounts, setBankAccounts] = React.useState<BankOption[]>([]);
  const [bankAccountId, setBankAccountId] = React.useState("");
  const [fileName, setFileName] = React.useState("statement.csv");
  const [csvText, setCsvText] = React.useState("");
  const [dateColumn, setDateColumn] = React.useState("Date");
  const [descriptionColumn, setDescriptionColumn] = React.useState("Description");
  const [amountColumn, setAmountColumn] = React.useState("Amount");
  const [referenceColumn, setReferenceColumn] = React.useState("Reference");
  const [preview, setPreview] = React.useState<PreviewData | null>(null);
  const [loading, setLoading] = React.useState(false);

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [impRes, bRes] = await Promise.all([
      fetch(`/api/banking/imports?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/banking/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);
    if (impRes.ok) setBatches((await impRes.json()).imports ?? []);
    if (bRes.ok) setBankAccounts((await bRes.json()).accounts ?? []);
  }, []);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        loadData(org.id, comp.id);
      }
    });
  }, [loadData]);

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result ?? ""));
    reader.readAsText(file);
  }

  async function handlePreview() {
    const res = await fetch("/api/banking/imports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "preview",
        organizationId,
        companyId,
        bankAccountId,
        csvText,
        mapping: {
          dateColumn,
          descriptionColumn,
          amountColumn,
          referenceColumn: referenceColumn || undefined,
          dateFormat: "AUTO",
        },
      }),
    });
    if (res.ok) {
      setPreview((await res.json()).preview);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "CSV preview failed", variant: "error" });
    }
  }

  async function handleConfirmImport() {
    const res = await fetch("/api/banking/imports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "confirm",
        organizationId,
        companyId,
        bankAccountId,
        fileName,
        csvText,
        skipDuplicates: true,
        mapping: {
          dateColumn,
          descriptionColumn,
          amountColumn,
          referenceColumn: referenceColumn || undefined,
          dateFormat: "AUTO",
        },
      }),
    });
    if (res.ok) {
      pushToast({ title: "Statement imported as external evidence (no GL postings created)", variant: "success" });
      setPreview(null);
      setCsvText("");
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "CSV import failed", variant: "error" });
    }
  }

  const columns: ColumnDef<ImportBatchRow>[] = [
    { key: "file", header: "File Name", render: (r) => <span className="font-mono text-xs font-semibold">{r.fileName}</span> },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status === "IMPORTED" ? "posted" : "draft"} /> },
    { key: "imported", header: "Imported", align: "right", render: (r) => <span className="tabular-nums">{r.importedRows} / {r.totalRows}</span> },
    { key: "dupes", header: "Duplicates", align: "right", render: (r) => <span className="tabular-nums text-[var(--text-secondary)]">{r.duplicateRows}</span> },
    { key: "errors", header: "Errors", align: "right", render: (r) => <span className="tabular-nums text-[var(--danger)]">{r.errorRows}</span> },
    { key: "date", header: "Imported At", render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{new Date(r.createdAt).toLocaleString()}</span> },
  ];

  return (
    <PageContainer
      title="Bank Statement CSV Import"
      description="Upload and map CSV bank statements. Imported rows are stored as external statement evidence and never create duplicate GL entries."
    >
      <Card className="mb-5">
        <CardHeader>
          <CardTitle>Upload & Map CSV Statement</CardTitle>
          <CardDescription>Supports quoted descriptions, multiple date formats, and deterministic duplicate detection.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Select
              label="Target Bank Account"
              value={bankAccountId}
              onChange={(e) => setBankAccountId(e.target.value)}
              options={[{ value: "", label: "Select bank account..." }, ...bankAccounts.map((b) => ({ value: b.id, label: b.accountName }))]}
            />
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">CSV File</label>
              <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="block w-full text-xs" />
            </div>
            <TextInput label="Date Column" value={dateColumn} onChange={(e) => setDateColumn(e.target.value)} />
            <TextInput label="Description Column" value={descriptionColumn} onChange={(e) => setDescriptionColumn(e.target.value)} />
            <TextInput label="Signed Amount Column" value={amountColumn} onChange={(e) => setAmountColumn(e.target.value)} />
            <TextInput label="Reference Column (Optional)" value={referenceColumn} onChange={(e) => setReferenceColumn(e.target.value)} />
          </div>

          <Textarea
            label="CSV Content"
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={"Date,Description,Amount,Reference\n2026-12-01,Customer Wire Deposit,1500.00,WIRE-01\n2026-12-02,Monthly Bank Fee,-25.00,FEE-12"}
          />

          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={handlePreview} disabled={!bankAccountId || !csvText.trim()}>
              <Upload className="mr-1.5 h-3.5 w-3.5" /> Preview & Validate
            </Button>
            {preview && (
              <Button size="sm" onClick={handleConfirmImport}>
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Confirm Import ({preview.validRows} New Rows)
              </Button>
            )}
          </div>

          {preview && (
            <div className="rounded-lg border border-[var(--border-subtle)] p-3 text-xs space-y-2">
              <p className="font-semibold">
                Preview Summary: {preview.validRows} valid • {preview.duplicateRows} duplicate(s) • {preview.errorRows} error(s)
              </p>
              {preview.errors.length > 0 && (
                <ul className="list-disc pl-5 text-[var(--danger)]">
                  {preview.errors.slice(0, 5).map((e) => (
                    <li key={e.row}>Row {e.row}: {e.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <DataTable
        data={batches}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search import batches..."
        searchFilter={(r, q) => r.fileName.toLowerCase().includes(q)}
      />
    </PageContainer>
  );
}
