"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { useExpenseTenant } from "@/components/expenses/expense-client";

interface CategoryRow {
  id: string;
  code: string;
  name: string;
  taxTreatment: string;
  requiresReceipt: boolean;
  requiresApproval: boolean;
  maxClaimAmount: string | null;
  status: string;
}

interface ProfileRow {
  id: string;
  employeeNumber: string;
  displayName: string;
  email: string | null;
  departmentCode: string | null;
  costCenterCode: string | null;
  maskedBankAccountNumber: string | null;
  userId: string | null;
  status: string;
}

export default function ExpenseCategoriesAndProfilesPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [categories, setCategories] = React.useState<CategoryRow[]>([]);
  const [profiles, setProfiles] = React.useState<ProfileRow[]>([]);
  const [expenseAccounts, setExpenseAccounts] = React.useState<Array<{ id: string; code: string; name: string }>>([]);

  const [catCode, setCatCode] = React.useState("");
  const [catName, setCatName] = React.useState("");
  const [catAccountId, setCatAccountId] = React.useState("");
  const [catMax, setCatMax] = React.useState("");
  const [taxTreatment, setTaxTreatment] = React.useState("EXCLUSIVE");

  const [empNumber, setEmpNumber] = React.useState("");
  const [empName, setEmpName] = React.useState("");
  const [empEmail, setEmpEmail] = React.useState("");
  const [empDept, setEmpDept] = React.useState("");
  const [empCC, setEmpCC] = React.useState("");
  const [empBank, setEmpBank] = React.useState("");

  const loadAll = React.useCallback(async () => {
    if (!tenant) return;
    const [cfgRes, accRes] = await Promise.all([
      fetch(`/api/expenses/configuration?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`),
      fetch(`/api/accounting/accounts?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`),
    ]);
    if (cfgRes.ok) {
      const cfg = await cfgRes.json();
      setCategories(cfg.categories ?? []);
      setProfiles(cfg.profiles ?? []);
    }
    if (accRes.ok) {
      const ad = await accRes.json();
      const list = (ad.accounts ?? ad.data ?? []).filter(
        (a: { category?: string; isPostable?: boolean }) =>
          a.category === "EXPENSE" && a.isPostable !== false
      );
      setExpenseAccounts(list);
      if (list[0] && !catAccountId) setCatAccountId(list[0].id);
    }
  }, [tenant, catAccountId]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function createCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant || !catAccountId) return;
    const res = await fetch("/api/expenses/configuration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_category",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        code: catCode,
        name: catName,
        defaultExpenseAccountId: catAccountId,
        taxTreatment,
        maxClaimAmount: catMax || null,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Category failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Expense category created", description: d.category.code, variant: "success" });
    setCatCode("");
    setCatName("");
    setCatMax("");
    loadAll();
  }

  async function createProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    const res = await fetch("/api/expenses/configuration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_profile",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        employeeNumber: empNumber,
        displayName: empName,
        email: empEmail || null,
        departmentCode: empDept || null,
        costCenterCode: empCC || null,
        bankAccountNumber: empBank || null,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Profile failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Employee profile created", description: d.profile.employeeNumber, variant: "success" });
    setEmpNumber("");
    setEmpName("");
    setEmpEmail("");
    setEmpBank("");
    loadAll();
  }

  return (
    <PageContainer
      title="Expense Categories & Employee Profiles"
      description="Configure expense account mappings and lightweight employee claimant profiles (supports staff with or without login access)."
      actions={
        <Link href="/expenses">
          <Button variant="secondary" size="sm">
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Overview
          </Button>
        </Link>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">New Expense Category</CardTitle>
          <CardDescription>Maps each category to an active postable EXPENSE account in the Chart of Accounts</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={createCategory} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <TextInput label="Code" value={catCode} onChange={(e) => setCatCode(e.target.value)} placeholder="TRAVEL" required />
            <TextInput label="Category Name" value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Travel & Airfare" required />
            <Select
              label="Expense GL Account"
              value={catAccountId}
              onChange={(e) => setCatAccountId(e.target.value)}
              options={expenseAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
            />
            <Select
              label="Tax Treatment"
              value={taxTreatment}
              onChange={(e) => setTaxTreatment(e.target.value)}
              options={[
                { value: "EXCLUSIVE", label: "Exclusive" },
                { value: "INCLUSIVE", label: "Inclusive" },
                { value: "EXEMPT", label: "Exempt" },
              ]}
            />
            <TextInput label="Max Limit (Optional)" type="number" step="0.01" value={catMax} onChange={(e) => setCatMax(e.target.value)} />
            <div className="flex justify-end sm:col-span-2 lg:col-span-5">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Create Category
              </Button>
            </div>
          </form>
          <div className="mt-4 space-y-2">
            {categories.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-2.5 text-sm">
                <div>
                  <span className="font-mono font-semibold">{c.code}</span> — {c.name} · {c.taxTreatment}
                  {c.maxClaimAmount ? ` · Max ${Number(c.maxClaimAmount).toFixed(2)}` : ""}
                </div>
                <StatusBadge status={c.status === "ACTIVE" ? "posted" : "voided"} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Employee Expense Profiles</CardTitle>
          <CardDescription>Reimbursement bank account numbers are masked on read; Better Auth user records are never duplicated</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={createProfile} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <TextInput label="Employee #" value={empNumber} onChange={(e) => setEmpNumber(e.target.value)} placeholder="EMP-001" required />
            <TextInput label="Display Name" value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="Alex Morgan" required />
            <TextInput label="Email (Optional)" type="email" value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} />
            <TextInput label="Department Code" value={empDept} onChange={(e) => setEmpDept(e.target.value)} placeholder="OPS" />
            <TextInput label="Cost Center" value={empCC} onChange={(e) => setEmpCC(e.target.value)} placeholder="CC-100" />
            <TextInput label="Reimbursement Bank # (Masked)" value={empBank} onChange={(e) => setEmpBank(e.target.value)} placeholder="Optional" />
            <div className="flex justify-end sm:col-span-2 lg:col-span-3">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Add Employee Profile
              </Button>
            </div>
          </form>
          <div className="mt-4 space-y-2">
            {profiles.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-2.5 text-sm">
                <div>
                  <span className="font-mono font-semibold">{p.employeeNumber}</span> — {p.displayName}
                  {p.departmentCode ? ` · ${p.departmentCode}` : ""}
                  {p.costCenterCode ? ` / ${p.costCenterCode}` : ""}
                  {p.maskedBankAccountNumber ? ` · Bank: ${p.maskedBankAccountNumber}` : ""}
                </div>
                <StatusBadge status={p.status === "ACTIVE" ? "posted" : "voided"} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
