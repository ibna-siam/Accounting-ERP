"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Layers,
  ShieldCheck,
  Building2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, SuccessState } from "@/components/ui/states";
import { signIn, useSession } from "@/lib/auth/client";
import { useUiStore } from "@/lib/stores/ui-store";

const DEMO_MODE_ENABLED = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

const DEMO_ACCOUNTS = [
  { role: "Organization Owner", email: "owner@meridian-demo.com", scope: "Both Companies" },
  { role: "Accountant", email: "accountant@meridian-demo.com", scope: "Both Companies" },
  { role: "Sales Manager", email: "sales@bengal-demo.com", scope: "Bengal Office Supplies" },
  { role: "Project Manager", email: "projects@meghna-demo.com", scope: "Meghna Digital" },
  { role: "Auditor (Read-Only)", email: "auditor@meridian-demo.com", scope: "Both Companies" },
];

function sanitizeRedirectPath(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

export default function LoginPage() {
  const router = useRouter();
  const { data: sessionData } = useSession();
  const pushToast = useUiStore((s) => s.pushToast);

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [rememberMe, setRememberMe] = React.useState(true);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [emailError, setEmailError] = React.useState<string | null>(null);
  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = React.useState<string | null>(null);

  const validate = () => {
    let valid = true;
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setEmailError("Enter a valid email address.");
      valid = false;
    } else {
      setEmailError(null);
    }
    if (!password) {
      setPasswordError("Enter your password.");
      valid = false;
    } else {
      setPasswordError(null);
    }
    return valid;
  };

  const handleCopyEmail = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setEmail(value);
      setEmailError(null);
      setCopiedEmail(value);
      setTimeout(() => setCopiedEmail((c) => (c === value ? null : c)), 1800);
    } catch {
      setEmail(value);
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    setError(null);
    try {
      const res = await signIn.email({
        email: email.trim(),
        password,
        rememberMe,
      });
      if (res.error) {
        setError(res.error.message ?? "Invalid email or password.");
        return;
      }

      pushToast({ title: "Signed in", description: "Session established.", variant: "success" });

      const explicitNext = sanitizeRedirectPath(
        typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("next") : null
      );

      if (explicitNext && explicitNext !== "/") {
        router.push(explicitNext);
        router.refresh();
        return;
      }

      // Check how many companies the user can access
      try {
        const orgRes = await fetch("/api/organizations");
        if (orgRes.ok) {
          const d = await orgRes.json();
          const companies = d.companies ?? [];
          if (companies.length > 1) {
            router.push("/select-company");
            router.refresh();
            return;
          }
        }
      } catch {
        // Fallback to dashboard
      }

      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reach authentication server.");
    } finally {
      setLoading(false);
    }
  };

  if (sessionData?.user) {
    return (
      <div className="w-full max-w-md rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-md)]">
        <div className="space-y-1.5 mb-5">
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Active Session
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Signed in as <span className="font-medium text-[var(--text-primary)]">{sessionData.user.email}</span>
          </p>
        </div>
        <SuccessState title="Authenticated" message="Your accounting workspace session is active." />
        <div className="mt-5 flex gap-2.5">
          <Link href="/select-company" className="flex-1">
            <Button className="w-full">Select Company</Button>
          </Link>
          <Link href="/" className="flex-1">
            <Button variant="secondary" className="w-full">Open Dashboard</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid w-full max-w-[1120px] grid-cols-1 overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] lg:grid-cols-12">
      {/* Left Executive Financial Visual Panel */}
      <section
        aria-label="Platform overview"
        className="relative hidden flex-col justify-between overflow-hidden bg-[#0f172a] p-10 text-white lg:col-span-6 lg:flex"
      >
        {/* Subtle Animated Ambient Background */}
        <div
          aria-hidden="true"
          className="login-glow pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-[#3b5bdb]/35 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="login-glow pointer-events-none absolute -bottom-28 -left-24 h-80 w-80 rounded-full bg-[#6741d9]/30 blur-3xl"
          style={{ animationDelay: "3s" }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #e2e8f0 1px, transparent 1px), linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />

        {/* Brand Identity */}
        <div className="relative z-10 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[#3b5bdb] font-semibold text-base text-white shadow-sm">
            M
          </span>
          <div>
            <p className="text-[15px] font-semibold tracking-tight text-white">Meridian ERP</p>
            <p className="text-xs text-slate-300">Cloud Accounting & Financial Management</p>
          </div>
        </div>

        {/* Center Abstract Financial Visual Card */}
        <div className="relative z-10 my-8 space-y-6">
          <div className="space-y-3">
            <h2 className="text-[28px] font-semibold leading-[1.2] tracking-[-0.025em] text-white">
              Double-entry precision across every entity.
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-slate-300">
              Manage multi-company accounting, inventory, procurement, payroll, tax compliance, and consolidated financial reporting from a single auditable ledger.
            </p>
          </div>

          <div className="login-float rounded-[var(--radius-lg)] border border-white/15 bg-white/[0.06] p-5 backdrop-blur-md">
            <div className="flex items-center justify-between text-xs text-slate-300 mb-4">
              <span className="font-medium text-white">Ledger Integrity Monitor</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Double-Entry Active
              </span>
            </div>
            {/* Abstract Architectural Chart Illustration (non-fabricated metrics) */}
            <svg
              viewBox="0 0 360 110"
              className="h-24 w-full"
              role="img"
              aria-label="Abstract financial trend illustration"
            >
              <defs>
                <linearGradient id="loginAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7c93ff" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#7c93ff" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <line x1="0" y1="25" x2="360" y2="25" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
              <line x1="0" y1="60" x2="360" y2="60" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
              <line x1="0" y1="95" x2="360" y2="95" stroke="rgba(255,255,255,0.08)" />
              <path
                d="M0 84 C45 78, 70 52, 115 58 C160 64, 195 36, 240 40 C285 44, 320 18, 360 22 L360 105 L0 105 Z"
                fill="url(#loginAreaGrad)"
              />
              <path
                d="M0 84 C45 78, 70 52, 115 58 C160 64, 195 36, 240 40 C285 44, 320 18, 360 22"
                fill="none"
                stroke="#7c93ff"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <path
                d="M0 92 C50 88, 95 76, 145 79 C195 82, 235 66, 285 68 C315 69, 340 58, 360 56"
                fill="none"
                stroke="#b197fc"
                strokeWidth="1.75"
                strokeDasharray="4 4"
                strokeLinecap="round"
              />
            </svg>
            <div className="mt-4 grid grid-cols-3 gap-3 border-t border-white/10 pt-3.5 text-[11px] text-slate-300">
              <div className="flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-indigo-300" />
                <span>Immutable GL</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-indigo-300" />
                <span>Multi-Entity</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-300" />
                <span>Scoped RBAC</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <p className="relative z-10 text-xs text-slate-400">
          PostgreSQL General Ledger · Exact Decimal Precision · Role-Based Access Control
        </p>
      </section>

      {/* Right Authentication Panel */}
      <section aria-label="Sign in form" className="flex flex-col justify-center p-7 sm:p-10 lg:col-span-6">
        {/* Mobile Brand Header */}
        <div className="mb-6 flex items-center gap-2.5 lg:hidden">
          <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-primary)] font-semibold text-sm text-white">
            M
          </span>
          <div>
            <p className="text-[15px] font-semibold text-[var(--text-primary)]">Meridian ERP</p>
            <p className="text-[11px] text-[var(--text-secondary)]">Cloud Accounting & Financial Management</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Welcome back
          </h1>
          <p className="text-[13.5px] text-[var(--text-secondary)]">
            Sign in with your workspace credentials to access your organizations and companies.
          </p>
        </div>

        <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
          {error && <ErrorState title="Authentication failed" message={error} />}

          {/* Email */}
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="block text-xs font-semibold text-[var(--text-primary)]">
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              autoFocus
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? "login-email-error" : undefined}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(null);
              }}
              placeholder="name@company.com"
              className={`h-10 w-full rounded-[var(--radius-md)] border bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--brand-primary)] ${
                emailError ? "border-[var(--status-danger)]" : "border-[var(--border-strong)]"
              }`}
            />
            {emailError && (
              <p id="login-email-error" role="alert" className="text-xs text-[var(--status-danger)]">
                {emailError}
              </p>
            )}
          </div>

          {/* Password with Visibility Toggle */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="block text-xs font-semibold text-[var(--text-primary)]">
                Password
              </label>
              <Link href="/forgot-password" className="text-xs font-medium text-[var(--brand-primary)] hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                aria-invalid={Boolean(passwordError)}
                aria-describedby={passwordError ? "login-password-error" : undefined}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                placeholder="Enter your password"
                className={`h-10 w-full rounded-[var(--radius-md)] border bg-[var(--bg-surface)] pl-3.5 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--brand-primary)] ${
                  passwordError ? "border-[var(--status-danger)]" : "border-[var(--border-strong)]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {passwordError && (
              <p id="login-password-error" role="alert" className="text-xs text-[var(--status-danger)]">
                {passwordError}
              </p>
            )}
          </div>

          {/* Remember Me */}
          <label className="inline-flex items-center gap-2 text-[13px] text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--brand-primary)]"
            />
            <span>Keep me signed in on this device</span>
          </label>

          <Button type="submit" size="lg" className="w-full" loading={loading}>
            <Lock className="h-4 w-4" />
            <span>{loading ? "Signing in..." : "Sign In"}</span>
          </Button>
        </form>

        <p className="mt-5 text-center text-[13px] text-[var(--text-secondary)]">
          Need an account?{" "}
          <Link href="/register" className="font-semibold text-[var(--brand-primary)] hover:underline">
            Create workspace account
          </Link>
        </p>

        {/* Explicit Demo Mode Directory (Never exposes passwords in frontend bundles) */}
        {DEMO_MODE_ENABLED && (
          <div className="mt-6 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Demo Environment Accounts
              </p>
              <span className="rounded-full bg-[var(--brand-primary-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--brand-primary)]">
                Demo Mode
              </span>
            </div>
            <ul className="space-y-1.5">
              {DEMO_ACCOUNTS.map((acct) => (
                <li
                  key={acct.email}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs border border-[var(--border-subtle)]"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-primary)] truncate">
                      {acct.role}{" "}
                      <span className="font-normal text-[var(--text-muted)]">· {acct.scope}</span>
                    </p>
                    <p className="font-mono text-[11px] text-[var(--text-secondary)] truncate">{acct.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyEmail(acct.email)}
                    aria-label={`Use and copy ${acct.email}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-xs)] px-2 py-1 text-[11px] font-medium text-[var(--brand-primary)] hover:bg-[var(--brand-primary-soft)] cursor-pointer"
                  >
                    {copiedEmail === acct.email ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Used</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Use</span>
                      </>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-[11px] text-[var(--text-secondary)]">
              Demo passwords are stored locally in your ignored <code className="font-mono">.env.local</code> file and never bundled into client code.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
